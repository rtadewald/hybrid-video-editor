# /// script
# requires-python = ">=3.11"
# dependencies = []
# ///
"""O servidor local (:8724): a API que a interface lê (contrato em `servidor/api.md`) e os arquivos de `projetos/` e
`biblioteca/` com Range. Não decide nada: lê os arquivos, chama os mesmos comandos do `ed` (`motor/comandos.py`) e avisa
a interface das mudanças (SSE). Só biblioteca padrão.

    uv run servidor/servidor.py [porta]
"""
import base64
import gzip
import json
import math
import mimetypes
import os
import queue
import re
import subprocess
import sys
import threading
import time
import uuid
from datetime import datetime
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlparse

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from motor import banco as banco_m, biblioteca, comandos, encaixe  # noqa: E402
from motor.base import BIBLIOTECA, PROJETOS, RAIZ, Recusa, ffmpeg, gravar_json, ler_json  # noqa: E402
from motor.projeto import (Projeto, catalogo, desfazer, efetiva, ultimo_do_historico, validar_comentarios,  # noqa: E402
                           versoes, voltar_versao)

PORTA = 8724
LIXEIRA = RAIZ / 'lixeira'
EXPORTAR = Path(__file__).with_name('exportar.py')
TIPOS = {'.mp4': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
         '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.json': 'application/json',
         '.wav': 'audio/wav', '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.html': 'text/html; charset=utf-8',
         '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.cube': 'text/plain; charset=utf-8',
         '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8'}


class Erro(Exception):
    def __init__(self, mensagem: str, status: int = 400):
        super().__init__(mensagem)
        self.status = status



_MEDIDAS: dict = {}


def _medidas(arq: str) -> tuple[int, int]:
    """A largura e a altura de um vídeo (ffprobe, uma vez por arquivo)."""
    if arq not in _MEDIDAS:
        r = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', arq],
                           capture_output=True, text=True)
        try:
            w, h = (int(x) for x in r.stdout.strip().split(',')[:2])
        except ValueError:
            w, h = 0, 0
        _MEDIDAS[arq] = (w, h)
    return _MEDIDAS[arq]

_RAIZ_STR = str(RAIZ) + os.sep


def url(caminho: Path | str | None) -> str | None:
    """A URL `/midia/…` de um arquivo de projetos/ ou biblioteca/ (ou `None` se não existe). Em texto, não em Path: o
    detalhe de uma VSL chama isto mil vezes, e o pathlib era metade do tempo dele."""
    if not caminho:
        return None
    s = os.fspath(caminho)
    if not os.path.exists(s):
        return None
    if s.startswith(_RAIZ_STR):
        return '/midia/' + s[len(_RAIZ_STR):].replace(os.sep, '/')
    return '/midia/' + Path(s).resolve().relative_to(RAIZ).as_posix()


def _iso(ts: float) -> str:
    return datetime.fromtimestamp(ts).isoformat(timespec='seconds')


# ---------------------------------------------------------------- os projetos

def pasta_do(slug: str) -> Path:
    p = PROJETOS / slug
    if not re.fullmatch(r'[\w.-]+', slug) or slug.startswith('.') or not (p / 'projeto.json').is_file():
        raise Erro(f'Projeto não encontrado: {slug}', 404)
    return p


def capa(p: Path, proj: dict, cortes: dict) -> str | None:
    """Um quadro do vídeo (`capa.jpg` na pasta do projeto), tirado do proxy na primeira vez."""
    arq = p / 'capa.jpg'
    if not arq.exists():
        fonte = next(iter(proj.get('fontes') or []), None)
        proxy = p / (fonte.get('proxy') or fonte.get('arquivo') or '') if fonte else None
        if not proxy or not proxy.is_file():
            return None
        t = ((cortes.get('clipes') or [{}])[0].get('inicio') or 0) + 0.5
        try:
            ffmpeg('-ss', f'{t:.2f}', '-i', str(proxy), '-frames:v', '1', '-vf', 'scale=360:-2', '-q:v', '4', str(arq))
        except (RuntimeError, FileNotFoundError):
            return None
    return url(arq)


def resumo(p: Path) -> dict:
    proj = ler_json(p / 'projeto.json')
    cortes = ler_json(p / 'cortes.json', {}) or {}
    clipes = cortes.get('clipes') or []
    vel = proj.get('velocidade') or 1.0
    duracao = sum(c['fim'] - c['inicio'] for c in clipes) / vel if clipes else sum(f.get('duracao') or 0 for f in proj.get('fontes') or [])
    vs = versoes(p)
    comentarios = (ler_json(p / 'comentarios.json', {}) or {}).get('comentarios') or []
    return {'slug': p.name, 'nome': proj.get('nome') or p.name, 'categoria': proj.get('categoria'), 'formato': proj.get('formato'),
            'estado': proj.get('estado'), 'duracao': round(duracao, 3), 'versao': vs[-1] if vs else None,
            'cenas': len((ler_json(p / 'cenas.json', {}) or {}).get('cenas') or []),
            'pendentes': sum(1 for c in comentarios if not c.get('resolvido')), 'capa': capa(p, proj, cortes),
            'atualizado': _iso(max(x.stat().st_mtime for x in p.glob('*.json'))), 'tamanho': tamanho(p)}


def tamanho(p: Path) -> int:
    """Os bytes que a pasta do projeto ocupa (o bruto, as derivadas, os finais; os inserts moram no banco e não contam)."""
    total = 0
    for raiz, _, arqs in os.walk(p):
        for a in arqs:
            try:
                total += os.lstat(os.path.join(raiz, a)).st_size
            except OSError:
                pass
    return total


def lista_projetos() -> list[dict]:
    out = [resumo(p) for p in PROJETOS.iterdir() if p.is_dir() and not p.name.startswith('.') and (p / 'projeto.json').is_file()]
    return sorted(out, key=lambda x: x['atualizado'], reverse=True)


_MIDIAS: dict = {}


def _data(arq: str) -> int | None:
    try:
        return os.stat(arq).st_mtime_ns
    except OSError:
        return None


def midia_info(codigo: str) -> dict:
    """O que a interface mostra de uma mídia do banco. Guardada por código enquanto os arquivos de que ela depende (o
    item.json, o do pai, o vídeo e a miniatura) não mudam: o detalhe de uma VSL pede a mesma mídia centenas de vezes, e
    reler os JSONs a cada uma levava metade do tempo dele. O cache de exportação (que muda à parte) é conferido sempre."""
    i = (biblioteca.codigos().get(codigo) or {}).get('id')
    g = _MIDIAS.get(codigo)
    if not (g and g[0] == i and g[2] == tuple(map(_data, g[1]))):
        info, base_id, a, deps = _midia_info(codigo, i)
        g = _MIDIAS[codigo] = (i, deps, tuple(map(_data, deps)), info, base_id, a)
    info, base_id, a = g[3], g[4], g[5]
    exp = None
    # o cache de exportação (motor/banco.py), se já há um que cobre o que a mídia toca: o render usa ele, no quadro exato
    if base_id and (achado := banco_m.cache_para(base_id, a)):
        exp = {'url': url(achado[2]), 'desde': achado[0], 'ate': achado[1]}
    return {**info, 'exportacao': exp}


def _midia_info(codigo: str, i: str | None) -> tuple[dict, str | None, float, tuple[str, ...]]:
    """A mídia lida do disco (um trecho usa o arquivo do pai, cortado com `#t=ini,fim`), sem o cache de exportação; e o
    id do vídeo de base com o ponto de partida (para o cache de exportação) e os arquivos de que a resposta depende."""
    m = ler_json(BIBLIOTECA / 'banco' / i / 'item.json', {}) if i else {}
    m = m or {}
    pai = ler_json(BIBLIOTECA / 'banco' / m['pai'] / 'item.json', {}) or {} if m.get('pai') else {}
    base = pai if pai and not m.get('proxy') else m
    pasta_base = BIBLIOTECA / 'banco' / (base.get('id') or i or '-')
    arquivo = pasta_base / (base.get('proxy') or base.get('arquivo') or '-')
    u = url(arquivo) if arquivo.is_file() else None
    duracao = m.get('duracao')
    if m.get('pai') and m.get('inicio') is not None:
        duracao = round(m['fim'] - m['inicio'], 3)
        if u:
            u += f'#t={m["inicio"]},{m["fim"]}'
    video = (base.get('tipo') or m.get('tipo')) == 'video' and base.get('id')
    deps = tuple(str(x) for x in (BIBLIOTECA / 'banco' / (i or '-') / 'item.json', BIBLIOTECA / 'banco' / (m.get('pai') or '-') / 'item.json',
                                  arquivo, BIBLIOTECA / 'banco' / (i or '-') / 'miniatura.jpg'))
    info = {'codigo': codigo, 'id': i, 'nome': m.get('nome') or codigo, 'tipo': m.get('tipo') or base.get('tipo'),
            'formato': m.get('formato') or base.get('formato'), 'duracao': duracao,
            'largura': m.get('largura') or base.get('largura'), 'altura': m.get('altura') or base.get('altura'),
            'recorte': m.get('recorte'), 'miniatura': url(BIBLIOTECA / 'banco' / i / 'miniatura.jpg') if i else None, 'url': u}
    return info, base['id'] if video else None, float(m.get('inicio') or 0) if m.get('pai') else 0.0, deps


def _ler_motion(arq: Path) -> dict:
    """O cabeçalho de um motion (`<script type="application/json" id="preset">` e `id="campos"`)."""
    texto = arq.read_text(encoding='utf-8', errors='ignore')[:20000]
    out = {}
    for nome in ('preset', 'campos'):
        m = re.search(rf'<script[^>]*id="{nome}"[^>]*>(.*?)</script>', texto, re.S)
        try:
            out[nome] = json.loads(m.group(1)) if m else {}
        except ValueError:
            out[nome] = {}
    return out


def motion_info(codigo: str, completo: bool = False) -> dict:
    r = biblioteca.codigos().get(codigo) or {}
    i = r.get('id') or codigo
    arq = BIBLIOTECA / 'motions' / 'presets' / f'{i}.html'
    cab = _ler_motion(arq) if arq.is_file() else {'preset': {}, 'campos': {}}
    out = {'codigo': codigo, 'id': i, 'nome': cab['preset'].get('nome') or i,
           'previa': url(BIBLIOTECA / 'motions' / 'previas' / f'{i}.mp4'),
           # escreve na tela as palavras ditas (um lettering): a legenda some na cena (VSL 19, k78)
           'escreve_fala': bool(cab['preset'].get('escreve_fala')) or i.startswith('lettering')}
    if completo:
        out |= {'descricao': cab['preset'].get('descricao'), 'campos': cab['campos'], 'html': url(arq)}
    return out


def detalhe(slug: str) -> dict:
    pasta = pasta_do(slug)
    p = Projeto(pasta)
    tempo = p.tempo()
    ws = p['palavras']['palavras']
    palavras, t_de = [], {}
    for w in ws:
        ini = tempo.da_palavra(w['id'])
        if ini is not None:
            t_de[w['id']] = ini
            palavras.append({'id': w['id'], 'texto': w['texto'], 'ini': ini, 'fim': tempo.da_palavra(w['id'], 'fim')})
    pos = {w['id']: i for i, w in enumerate(ws)}

    def t_da(wid: str) -> float | None:  # uma palavra cortada: o instante da próxima que toca
        for w in ws[pos.get(wid, len(ws)):]:
            if w['id'] in t_de:
                return t_de[w['id']]
        return tempo.total if wid in pos else None

    cenas_brutas = p['cenas']['cenas']
    # a transição de entrada que vale em cada cena: a escolhida ou, sem escolha, a automática (as favoritas do par, sem
    # três efeitos seguidos; `biblioteca.transicoes_automaticas`), calculada uma vez para o vídeo todo
    entradas = comandos.entradas(cenas_brutas)
    cenas = []
    for n, (k, (ini, fim)) in enumerate(zip(cenas_brutas, tempo.das_cenas(cenas_brutas)), 1):
        a, b = pos[k['palavras'][0]], pos[k['palavras'][1]]
        ef = efetiva(k)
        ef['entrada'], ef['entrada_do_par'] = entradas[n - 1]
        if n > 1:  # o grupo do par (a chave das favoritas em transicoes/ordem.json) e quem escolheu
            ef['entrada_familia'] = biblioteca.familia_do_par(efetiva(cenas_brutas[n - 2])['disposicao'], ef['disposicao'])
            ef['entrada_autor'] = comandos.autor_da_entrada(k)
        info = []
        for o in k.get('opcoes') or []:
            info.append({'midias': [midia_info(m) for m in o.get('midias') or []],
                         'motion': motion_info(o['motion']) if o.get('motion') else None})
        formatos = [encaixe.formato_da_midia(m) for m in ef['midias']]
        linha = encaixe.linha(ef['disposicao'], formatos, len(formatos)) if formatos and None not in formatos else None
        cenas.append({'n': n, **k, 'efetiva': ef, 'ini': ini, 'fim': fim,
                      'fala': ' '.join(w['texto'] for w in ws[a:b + 1] if w['id'] in t_de), 'opcoes_info': info,
                      'encaixe_linha': {'padrao': linha['padrao'], 'permitidos': linha['permitidos'], 'sempre': encaixe.tabela().get('sempre', [])} if linha else None})
    comentarios = [{**c, 't': t_da(c['palavra']), **({'fim': t_da(c['ate'])} if c.get('ate') else {})}
                   for c in p['comentarios']['comentarios']]
    def aberto(f: dict) -> dict | None:
        """O bruto deitado de onde saiu o recorte 9:16 (o `enquadramento`), com o proxy dele de 720p: a tela dividida
        abre o ator (o quadro mais largo atrás do recorte). `R`: quantas vezes a largura do recorte; `x`: onde ele fica."""
        enq = p['projeto'].get('enquadramento') or {}
        orig, prox = enq.get('original'), pasta / 'midia' / 'proxy' / f'{f["id"]}_deitado.mp4'
        if not orig or not prox.is_file() or not (pasta / orig).is_file() or not f.get('largura') or not f.get('altura'):
            return None
        w, h = _medidas(str(pasta / orig))
        if not w or not h:
            return None
        return {'proxy': url(prox), 'original': url(pasta / orig), 'R': round((w / h) / (f['largura'] / f['altura']), 5), 'x': enq.get('x', 0.5)}
    fontes = {f['id']: {'proxy': url(pasta / f['proxy']) if f.get('proxy') else url(pasta / f['arquivo']),
                        'original': url(pasta / f['arquivo']) if f.get('arquivo') else None,
                        'rosto': url(pasta / f['rosto']) if f.get('rosto') else None,
                        # só a pessoa (motor/recorte.py), quando já existe: a prévia e a exportação; o HD só na exportação
                        'recorte': url(pasta / 'midia' / 'recorte' / f'{f["id"]}_pessoa.webm') if (pasta / 'midia' / 'recorte' / f'{f["id"]}_pessoa.webm').is_file() else None,
                        'recorte_hd': url(pasta / 'midia' / 'recorte' / f'{f["id"]}_pessoa_hd.webm') if (pasta / 'midia' / 'recorte' / f'{f["id"]}_pessoa_hd.webm').is_file() else None,
                        'largura': f.get('largura'), 'altura': f.get('altura'), 'duracao': f.get('duracao'), 'aberto': aberto(f)}
              for f in p['projeto'].get('fontes') or []}
    # os intercalados (um vídeo de fora, com o som dele, entre duas falas): a fonte é a mídia do banco (o arquivo do pai, se
    # é um trecho); a prévia toca ela no lugar do ator, e o desenho põe a tela do intercalado (o motion e a tradução)
    intercalados = []
    for x in p['cortes'].get('intercalados') or []:
        c = next((c for c in tempo.intercalados if c['fonte'] == x['midia'] and c['id'] == f"i-{x['depois']}"), None)
        arq = banco_m.arquivo_de(x['midia'])
        if not c or not arq:
            continue
        prox = arq.parent / 'proxy.mp4'
        fontes[x['midia']] = {'proxy': url(prox if prox.is_file() else arq), 'original': url(arq), 'rosto': None, 'recorte': None,
                              'recorte_hd': None, 'largura': None, 'altura': None, 'duracao': None, 'aberto': None, 'intercalado': True}
        intercalados.append({'midia': x['midia'], 'depois': x['depois'], 'ini': c['t'], 'fim': round(c['t'] + c['dur'], 3),
                             'inicio': x['inicio'], 'motion': x.get('motion'), 'campos': x.get('campos') or {}})
    clipes = [{'id': c.get('id'), 'fonte': c['fonte'], 'inicio': c['inicio'], 'fim': c['fim'], 'ini': c['t'],
               'fim_saida': round(c['t'] + c['dur'], 3), 'palavra_ini': c.get('palavra_ini'), 'palavra_fim': c.get('palavra_fim'),
               **({'intercalado': True} if c.get('intercalado') else {})}
              for c in tempo.clipes]
    # a transcrição inteira do bruto, com o que ficou (etapas Transcrição e Cortes); `t`: o instante na saída
    transcricao = [{'id': w['id'], 'texto': w['texto'], 'inicio': w.get('inicio'), 'fim': w.get('fim'),
                    'fica': w['id'] in t_de, 't': t_de.get(w['id'])} for w in ws]
    return {'slug': slug, 'transcricao': transcricao, 'projeto': p['projeto'], 'cortes': p['cortes'], 'legenda': p['legenda'], 'comentarios': comentarios,
            'duracao': tempo.total, 'clipes': clipes, 'fontes': fontes, 'intercalados': intercalados, 'palavras': palavras, 'cenas': cenas,
            'versoes': versoes(pasta), 'historico': ultimo_do_historico(pasta), 'trava': p['projeto'].get('trava')}


def _travado(pasta: Path) -> None:
    trava = (ler_json(pasta / 'projeto.json') or {}).get('trava')
    if trava:
        quem = 'Claude' if trava.get('de', 'claude') == 'claude' else trava['de']
        raise Erro(f'O {quem} está editando este projeto: espere ele terminar (o criador só assiste).', 423)


# ---------------------------------------------------------------- os comentários

def _comentarios(pasta: Path) -> dict:
    return ler_json(pasta / 'comentarios.json', {'comentarios': []}) or {'comentarios': []}


def _gravar_comentarios(pasta: Path, d: dict) -> None:
    erros = validar_comentarios(d, ler_json(pasta / 'palavras.json'))
    if erros:
        raise Recusa('\n'.join(erros))
    gravar_json(pasta / 'comentarios.json', d)


def comentar(slug: str, corpo: dict) -> dict:
    pasta = pasta_do(slug)
    d = _comentarios(pasta)
    ns = [int(c['id'][1:]) for c in d['comentarios'] if re.fullmatch(r'k\d+', c.get('id', ''))]
    cid = f'k{max(ns, default=0) + 1}'
    if not isinstance(corpo.get('texto'), str) or not corpo.get('palavra'):
        raise Recusa('O comentário pede {palavra, texto}.')
    ids = {w['id'] for w in ler_json(pasta / 'palavras.json')['palavras']}
    for chave in ('palavra', 'ate'):
        if corpo.get(chave) and corpo[chave] not in ids:
            raise Recusa(f'A palavra {corpo[chave]} não está na transcrição: o comentário fica preso a uma palavra dela.')
    midias = corpo.get('midias') or []
    for m in midias:
        if e := biblioteca.conferir(m, 'midia'):
            raise Recusa(e)
    anexos = []
    for k, a in enumerate(corpo.get('anexos') or [], 1):
        ext = (Path(a.get('nome') or '').suffix or '.png').lower()
        if not re.fullmatch(r'\.[a-z0-9]{1,5}', ext):
            raise Recusa(f'Anexo com extensão estranha: {a.get("nome")!r}')
        dados = a.get('dados') or ''
        dados = dados.split(',', 1)[1] if dados.startswith('data:') else dados
        rel = f'comentarios/{cid}-{k}{ext}'
        (pasta / 'comentarios').mkdir(exist_ok=True)
        (pasta / rel).write_bytes(base64.b64decode(dados))
        anexos.append(rel)
    c = {'id': cid, 'palavra': corpo['palavra'], 'texto': corpo['texto'], 'autor': 'criador', 'anexos': anexos, 'midias': midias,
         'criado_em': datetime.now().isoformat(timespec='seconds'), 'resolvido': False}
    # um trecho (I e O no app): até a palavra `ate`; um comentário geral (sobre o vídeo todo) leva geral: true
    if corpo.get('geral'):
        c['geral'] = True
    elif corpo.get('ate') and corpo['ate'] != corpo['palavra']:
        c['ate'] = corpo['ate']
    d['comentarios'].append(c)
    try:
        _gravar_comentarios(pasta, d)
    except Recusa:
        for rel in anexos:
            (pasta / rel).unlink(missing_ok=True)
        raise
    return c


def mudar_comentario(slug: str, cid: str, corpo: dict) -> dict:
    pasta = pasta_do(slug)
    d = _comentarios(pasta)
    c = next((x for x in d['comentarios'] if x['id'] == cid), None)
    if c is None:
        raise Erro(f'Comentário não encontrado: {cid}', 404)
    if 'resolvido' in corpo:
        c['resolvido'] = bool(corpo['resolvido'])
        c.pop('andamento', None)
    if 'texto' in corpo:
        c['texto'] = str(corpo['texto'])
    # o veredito do criador sobre o que o Claude corrigiu (em revisão): aprovado, ou recusado (`refazer`: volta a ficar
    # aberto para o Claude, com a resposta anterior junto); desfazer o veredito devolve à revisão
    if 'aprovado' in corpo:
        c.pop('refazer', None)
        c['resolvido'] = True
        if corpo['aprovado']:
            c['aprovado'] = True
        else:
            c.pop('aprovado', None)
    if 'refazer' in corpo:
        c.pop('aprovado', None)
        if corpo['refazer']:
            c['refazer'], c['resolvido'] = True, False
        else:
            c.pop('refazer', None)
            c['resolvido'] = True
    _gravar_comentarios(pasta, d)
    return c


def apagar_comentario(slug: str, cid: str) -> dict:
    pasta = pasta_do(slug)
    d = _comentarios(pasta)
    c = next((x for x in d['comentarios'] if x['id'] == cid), None)
    if c is None:
        raise Erro(f'Comentário não encontrado: {cid}', 404)
    d['comentarios'].remove(c)
    _gravar_comentarios(pasta, d)
    for rel in c.get('anexos') or []:
        (pasta / rel).unlink(missing_ok=True)
    if (pasta / 'comentarios').is_dir() and not any((pasta / 'comentarios').iterdir()):
        (pasta / 'comentarios').rmdir()
    return {'ok': True}


# ---------------------------------------------------------------- a exportação (servidor/exportar.py, em subprocesso)

_exportando: dict[str, subprocess.Popen] = {}
_erros_exportacao: dict[str, str] = {}


def exportar(slug: str) -> dict:
    pasta = pasta_do(slug)
    if not EXPORTAR.is_file():
        return {'estado': 'erro', 'erro': 'exportação ainda não implementada'}
    if (proc := _exportando.get(slug)) and proc.poll() is None:
        return {'ok': True, 'estado': 'rodando'}
    _erros_exportacao.pop(slug, None)
    log = open(pasta / 'exportacao.log', 'w')
    proc = subprocess.Popen(['uv', 'run', str(EXPORTAR), slug], cwd=RAIZ, stdout=log, stderr=subprocess.STDOUT)
    _exportando[slug] = proc

    def esperar():
        if proc.wait():
            fim = (pasta / 'exportacao.log').read_text(errors='ignore').strip().splitlines()[-1:] or ['sem mensagem']
            _erros_exportacao[slug] = f'a exportação parou (código {proc.returncode}): {fim[0][:300]}'
        log.close()
    threading.Thread(target=esperar, daemon=True).start()
    return {'ok': True}


def exportacao(slug: str) -> dict:
    pasta = pasta_do(slug)
    out = {'estado': 'parada', 'progresso': 0, 'arquivo': None, 'erro': None}
    out |= ler_json(pasta / 'exportacao.json', {}) or {}
    proc = _exportando.get(slug)
    if proc and proc.poll() is None:
        out['estado'] = 'rodando'
    elif slug in _erros_exportacao and out['estado'] != 'pronta':
        out |= {'estado': 'erro', 'erro': _erros_exportacao[slug]}
    if out.get('arquivo') and not str(out['arquivo']).startswith('/midia/'):
        out['arquivo'] = url(pasta / out['arquivo']) or out['arquivo']
    return out


# ---------------------------------------------------------------- a biblioteca

def _codigos_por_id(tipos: set[str]) -> dict[str, str]:
    return {v['id']: k for k, v in biblioteca.codigos().items() if v.get('tipo') in tipos}


def usos_do_banco() -> dict[str, list[dict]]:
    """Em que projetos e cenas cada código BAN (e MOT, o motion de uma opção) está de fato aplicado: só a opção
    escolhida de cada cena (as alternativas não contam). Lido a cada pedido: tirou da cena, o uso some."""
    usos: dict[str, list[dict]] = {}
    for c in PROJETOS.glob('*/cenas.json'):
        for n, k in enumerate((ler_json(c, {}) or {}).get('cenas') or [], 1):
            ops = k.get('opcoes') or []
            esc = k.get('escolhida') or 0
            for o in ops[esc:esc + 1] if esc < len(ops) else ops[:1]:
                for m in [*(o.get('midias') or []), *([o['motion']] if isinstance(o.get('motion'), str) else [])]:
                    x = {'projeto': c.parent.name, 'cena': n}
                    if x not in usos.setdefault(m, []):
                        usos[m].append(x)
    return usos


_BANCO: dict = {'chave': None, 'linhas': {}}


def _banco_estatico() -> dict[str, dict]:
    """As linhas do banco que só mudam quando um item.json muda (ler 2 mil arquivos a cada pedido levava ~0,4 s): ficam
    guardadas e se refazem quando a data de algum item.json, a lista de pastas ou o registro de códigos muda."""
    pasta = BIBLIOTECA / 'banco'
    datas = []
    for d in pasta.iterdir():
        try:
            datas.append((d.name, (d / 'item.json').stat().st_mtime_ns))
        except OSError:
            pass
    chave = (tuple(sorted(datas)), (BIBLIOTECA / 'codigos.json').stat().st_mtime_ns)
    if _BANCO['chave'] == chave:
        return _BANCO['linhas']
    cod = _codigos_por_id({'midia', 'trecho'})
    itens = {n: m for n, _ in datas if (m := ler_json(pasta / n / 'item.json'))}
    linhas = {}
    for i, m in itens.items():
        pai = itens.get(m.get('pai')) or {}
        base = pai if m.get('pai') and not m.get('proxy') else m
        arq = BIBLIOTECA / 'banco' / (base.get('id') or i) / (base.get('proxy') or base.get('arquivo') or '-')
        u = url(arq) if arq.is_file() else None
        trecho = m.get('pai') and m.get('inicio') is not None
        if trecho and u:
            u += f'#t={m["inicio"]},{m["fim"]}'
        c = cod.get(i)
        linhas[i] = {'codigo': c, 'id': i, 'nome': m.get('nome') or i, 'descricao': m.get('descricao') or pai.get('descricao'),
                    'tipo': m.get('tipo') or base.get('tipo'), 'formato': m.get('formato') or base.get('formato'),
                    'duracao': round(m['fim'] - m['inicio'], 3) if trecho else m.get('duracao'),
                    'largura': m.get('largura') or base.get('largura'), 'altura': m.get('altura') or base.get('altura'),
                    'tags': m.get('tags') or [], 'miniatura': url(BIBLIOTECA / 'banco' / i / 'miniatura.jpg'), 'url': u,
                    'pai': m.get('pai'), 'recorte': m.get('recorte'), 'proporcao': m.get('proporcao'),
                    'estado': m.get('estado'), 'favorito': bool(m.get('favorito')), 'criado_em': m.get('criado_em')}
    _BANCO.update(chave=chave, linhas=linhas)
    return linhas


def banco() -> list[dict]:
    usos = usos_do_banco()
    out = []
    est = _banco_estatico()
    # um vídeo conta como usado quando um trecho dele foi usado (o filtro Usados / Não usados olha a família)
    pais_usados = {x['pai'] for x in est.values() if x.get('pai') and x['codigo'] and usos.get(x['codigo'])}
    for x in est.values():
        usado = usos.get(x['codigo'], []) if x['codigo'] else []
        x = {**x, 'trecho_usado': x['id'] in pais_usados}
        # o estado é o do item: aprovado, revisar (o padrão) ou recusado; "usado" é o filtro, pelo usado_em
        e = str(x['estado'] or '')
        out.append({**x, 'estado': 'recusado' if e.startswith('recusad') else 'aprovado' if e.startswith('aprovad') else 'revisar', 'usado_em': usado})
    return sorted(out, key=lambda x: x.get('criado_em') or '', reverse=True)


def presets() -> list[dict]:
    cod = _codigos_por_id({'preset'})
    out = []
    for f in sorted((BIBLIOTECA / 'presets').glob('*.json')):
        d = ler_json(f) or {}
        if 'receita' not in d:
            continue
        out.append({'codigo': cod.get(d.get('id', f.stem)), 'id': d.get('id', f.stem), 'nome': d.get('nome'),
                    'descricao': d.get('descricao'), 'formato': d.get('formato'), 'receita': d['receita'],
                    'aprovado': d.get('aprovado'), 'previa': url(BIBLIOTECA / 'presets' / 'clipes' / f'{f.stem}.mp4'),
                    **{k: d[k] for k in ('fontes', 'formatos', 'usos', 'rapidos', 'divisao_tipo') if k in d},
                    # sem o clipe recortado, o trecho no vídeo da referência (quando ele está aqui): a página toca de `inicio` a `fim`
                    'referencia': next(({'url': u, 'inicio': x['inicio'], 'fim': x['fim']} for x in d.get('fontes') or []
                                        if (u := url(BIBLIOTECA / 'referencias' / x['ref'] / 'proxy.mp4'))), None)})
    return sorted(out, key=lambda x: x['codigo'] or 'ZZZ')


def editar_preset(codigo: str, corpo: dict) -> dict:
    """O que a página Presets muda num preset (como o PATCH do 18): `nome`, `aprovado` e `sons` (os sons por momento da
    receita: `[{momento, som, opcoes?, intensidade, atraso}]`) e `receita` (o "Salvar como padrão do preset" de uma cena:
    os ajustes rápidos dela passam a valer no preset). Onde ele vale é a tabela de encaixe (`PUT /api/encaixe`)."""
    r = biblioteca.codigos().get(codigo.upper())
    i = r['id'] if r and r.get('tipo') == 'preset' else codigo
    arq = BIBLIOTECA / 'presets' / f'{i}.json'
    d = ler_json(arq)
    if not d or 'receita' not in d:
        raise Erro('preset não encontrado', 404)
    if 'nome' in corpo:
        nome = str(corpo['nome'] or '').strip()[:120]
        if not nome:
            raise Recusa('O nome não pode ficar vazio.')
        d['nome'] = nome
    if 'aprovado' in corpo:
        d['aprovado'] = bool(corpo['aprovado'])
    if 'sons' in corpo:
        sons = corpo['sons']
        momentos = {'entrada', 'troca', 'saida', 'mergulho', 'zoom'}
        if not isinstance(sons, list) or any(not isinstance(x, dict) or x.get('momento') not in momentos
                                             or x.get('intensidade', 'baixo') not in ('baixo', 'medio') for x in sons):
            raise Recusa('sons é [{momento: entrada|troca|saida|mergulho|zoom, som, opcoes?, intensidade: baixo|medio, atraso}].')
        ids = {x['id'] for x in ler_json(BIBLIOTECA / 'sons' / 'catalogo.json', []) or []}
        for x in sons:
            for s_ in [x.get('som'), *(x.get('opcoes') or [])]:
                if s_ is not None and s_ not in ids:
                    raise Recusa(f'{s_!r} não é um som da biblioteca.')
        d['receita']['sons'] = [{'momento': x['momento'], 'som': x.get('som'), **({'opcoes': x['opcoes']} if x.get('opcoes') else {}),
                                 'intensidade': x.get('intensidade', 'baixo'), 'atraso': float(x.get('atraso') or 0)} for x in sons]
    if 'rapidos' in corpo:  # "Ajustes na edição do insert": quais ajustes rápidos a cena mostra
        rap = corpo['rapidos']
        if not (isinstance(rap, list) and all(isinstance(x, str) for x in rap)) or len(rap) > 9:
            raise Recusa('rapidos é a lista dos ajustes rápidos que a cena mostra (até 9).')
        d['rapidos'] = rap
    if 'receita' in corpo:  # "Salvar como padrão do preset": a receita com os ajustes rápidos de uma cena aplicados
        rc = corpo['receita']
        if not (isinstance(rc, dict) and isinstance(rc.get('cards'), list) and rc['cards']
                and all(isinstance(c, dict) and isinstance(c.get('repouso'), dict) for c in rc['cards'])):
            raise Recusa('receita é {formato, fundo, duracao_ref, cards: [{repouso, entrada, saida, …}], …}.')
        d['receita'] = {**rc, 'sons': d['receita'].get('sons', rc.get('sons', []))}  # os sons seguem os da página Presets
    gravar_json(arq, d)
    return next(x for x in presets() if x['id'] == i)


def pares_de_transicao() -> dict:
    """Os pares vistos nas referências (`transicoes/pares.json`, do 18: as situações de plano de lá, `de>para`, com
    quantos cortes, as classes, os sons e os cortes) e a ordem das favoritas por grupo (`familia:<de>><para>` em
    `ordem.json`; a 1ª é o padrão do par). `familias`: o grupo de cada disposição do 24. `refs`: as referências que têm
    o vídeo aqui (para tocar os cortes)."""
    pasta = BIBLIOTECA / 'referencias'
    pares = ler_json(BIBLIOTECA / 'transicoes' / 'pares.json', {}) or {}
    refs = {c['ref']: url(pasta / c['ref'] / 'proxy.mp4') for p in pares.values() for c in p.get('cortes') or []
            if (pasta / c['ref'] / 'proxy.mp4').is_file()}
    return {'pares': pares, 'ordem': ler_json(BIBLIOTECA / 'transicoes' / 'ordem.json', {}) or {},
            'familias': biblioteca.FAMILIA, 'refs': refs}


def definir_ordem_transicoes(par: str, corpo: dict) -> dict:
    """A ordem e as favoritas (até 2) de um grupo de pares (`familia:ator>dividida`), como no 18."""
    m = re.fullmatch(r'familia:(ator|dividida|cheia)>(ator|dividida|cheia)', par)
    validos = {f.stem for f in (BIBLIOTECA / 'transicoes').glob('*.json') if 'efeito' in (ler_json(f) or {})}
    ids, fav = corpo.get('ids'), corpo.get('favoritas')
    if not m or not isinstance(ids, list) or not set(ids) <= validos or not isinstance(fav, int) or not 0 <= fav <= min(2, len(ids)):
        raise Recusa('A ordem é {ids: [transições], favoritas: 0 a 2} num par familia:<ator|dividida|cheia>><…>.')
    arq = BIBLIOTECA / 'transicoes' / 'ordem.json'
    o = ler_json(arq, {}) or {}
    if ids:
        o[par] = {'ids': list(dict.fromkeys(ids)), 'favoritas': fav}
    else:
        o.pop(par, None)
    gravar_json(arq, o)
    return o


def gravar_estilos(corpo: dict) -> dict:
    """Os estilos de edição (`biblioteca/estilos.json`): `{estilos: [{id, nome, descricao, cenas: [{id, nome, o_que_e}]}]}`.
    O facecam é o padrão e não sai; um estilo com vídeos na Calibragem também não."""
    lista, vale = corpo.get('estilos'), re.compile(r'[a-z0-9]+(-[a-z0-9]+)*')
    if not isinstance(lista, list) or not all(isinstance(e, dict) and isinstance(e.get('cenas'), list) for e in lista):
        raise Recusa('Os estilos são {estilos: [{id, nome, descricao, cenas: [{id, nome, o_que_e}]}]}.')
    out = []
    for e in lista:
        novo = {'id': str(e.get('id') or ''), 'nome': str(e.get('nome') or '').strip(), 'descricao': str(e.get('descricao') or '').strip(),
                'cenas': [{k: str(c.get(k) or '').strip() for k in ('id', 'nome', 'o_que_e')} for c in e['cenas'] if isinstance(c, dict)]}
        if not vale.fullmatch(novo['id']) or not novo['nome']:
            raise Recusa('Cada categoria tem um nome.')
        if not novo['cenas']:
            raise Recusa(f'{novo["nome"]}: escolha pelo menos uma cena.')
        if any(not vale.fullmatch(c['id']) or not c['nome'] for c in novo['cenas']):
            raise Recusa(f'{novo["nome"]}: cada cena tem um nome.')
        if len({c['id'] for c in novo['cenas']}) != len(novo['cenas']):
            raise Recusa(f'{novo["nome"]}: duas cenas iguais.')
        out.append(novo)
    ids = {e['id'] for e in out}
    if len(ids) != len(out):
        raise Recusa('Duas categorias com o mesmo nome.')
    if not {biblioteca.ESTILO_PADRAO, biblioteca.ESTILO_ADS} <= ids:
        raise Recusa('Facecam e Ads não saem da lista.')
    usados = {biblioteca.estilo_de(ler_json(f, {}) or {}) for c in COLECOES for f in (BIBLIOTECA / c).glob('*.json')}
    if fora := usados - ids:
        raise Recusa(f'Há vídeos da Calibragem em {", ".join(sorted(fora))}: mude a categoria deles antes de apagar.')
    gravar_json(BIBLIOTECA / 'estilos.json', out)
    return {'estilos': biblioteca.estilos()}


def _estilo_valido(v) -> str:
    if v not in {e['id'] for e in biblioteca.estilos()}:
        raise Recusa(f'Estilo desconhecido: {v}.')
    return v


def gravar_motivos(corpo: dict) -> dict:
    """A lista dos motivos das transições especiais (`transicoes/motivos.json`): `{motivos: [{id, nome}]}`, conferida
    (ids únicos, em minúsculas com hífen; nomes não vazios). Um id que sai continua gravado nas cenas que o usavam."""
    lista = corpo.get('motivos')
    if not isinstance(lista, list) or not all(isinstance(m, dict) and isinstance(m.get('id'), str) and isinstance(m.get('nome'), str) for m in lista):
        raise Recusa('Os motivos são {motivos: [{id, nome}]}.')
    out = [{'id': m['id'].strip(), 'nome': m['nome'].strip()} for m in lista]
    if any(not re.fullmatch(r'[a-z0-9]+(-[a-z0-9]+)*', m['id']) or not m['nome'] for m in out):
        raise Recusa('Cada motivo tem um id em minúsculas com hífen (fecha-ponto) e um nome.')
    if len({m['id'] for m in out}) != len(out):
        raise Recusa('Dois motivos com o mesmo id.')
    gravar_json(BIBLIOTECA / 'transicoes' / 'motivos.json', out)
    return {'motivos': biblioteca.motivos()}


_TAMANHOS: dict = {}


def _tamanho(arq: Path) -> tuple[int, int] | None:
    """Largura e altura de um vídeo (guardadas enquanto o arquivo não muda)."""
    try:
        chave = (str(arq), arq.stat().st_mtime_ns)
    except OSError:
        return None
    if chave not in _TAMANHOS:
        r = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height',
                            '-of', 'csv=p=0', str(arq)], capture_output=True, text=True)
        w, _, h = r.stdout.strip().partition(',')
        _TAMANHOS[chave] = (int(w), int(h.split(',')[0])) if w.isdigit() and h.split(',')[0].isdigit() else None
    return _TAMANHOS[chave]


def motions() -> list[dict]:
    """Os motions com o que os filtros do app usam (como no Banco): as tags (`biblioteca/motions/_tags.json`), o formato
    (da prévia gravada), a duração, onde foram usados e o estado (aprovado = o cabeçalho sem `a_revisar`; senão usado,
    se alguma cena usa)."""
    from concurrent.futures import ThreadPoolExecutor
    cod = _codigos_por_id({'motion'})
    tags = ler_json(BIBLIOTECA / 'motions' / '_tags.json', {}) or {}
    usos = usos_do_banco()
    estados = ler_json(BIBLIOTECA / 'motions' / '_estados.json', {}) or {}
    arqs = sorted((BIBLIOTECA / 'motions' / 'presets').glob('*.html'))
    previas = [BIBLIOTECA / 'motions' / 'previas' / f'{f.stem}.mp4' for f in arqs]
    with ThreadPoolExecutor(8) as ex:
        tamanhos = list(ex.map(lambda a: _tamanho(a) if a.is_file() else None, previas))
    out = []
    for f, tam in zip(arqs, tamanhos):
        c = cod.get(f.stem)
        x = motion_info(c or f.stem, completo=True) | {'codigo': c}
        cab = _ler_motion(f)['preset']
        usado = usos.get(c, []) if c else []
        w, h = tam or (None, None)
        x |= {'tags': tags.get(f.stem) or [], 'usado_em': usado, 'largura': w, 'altura': h,
              'formato': f'{w // math.gcd(w, h)}:{h // math.gcd(w, h)}' if w and h else None,
              'duracao': cab.get('duracao'), 'tipo': 'motion',
              'estado': (estados.get(f.stem) or {}).get('estado') or ('aprovado' if not cab.get('a_revisar') or cab.get('estado') == 'aprovado' else 'revisar'),
              'favorito': bool((estados.get(f.stem) or {}).get('favorito'))}
        out.append(x)
    return sorted(out, key=lambda x: x['codigo'] or 'ZZZ')


def transicoes() -> list[dict]:
    cod = _codigos_por_id({'transicao'})
    out = []
    for f in sorted((BIBLIOTECA / 'transicoes').glob('*.json')):
        d = ler_json(f) or {}
        if 'efeito' not in d:  # ordem.json e pares.json
            continue
        out.append({'codigo': cod.get(f.stem), 'id': f.stem, 'nome': d.get('nome'), 'descricao': d.get('descricao'),
                    'efeito': d.get('efeito'), 'som': d.get('som'), 'aprovado': d.get('aprovado'),
                    'url': url(BIBLIOTECA / 'transicoes' / 'clipes' / f'{f.stem}.mp4')})
    return sorted(out, key=lambda x: x['codigo'] or 'ZZZ')


def _arquivo_de(pasta: Path, i: str) -> Path | None:
    return next((x for x in sorted(pasta.glob(f'{i}.*')) if x.suffix != '.json'), None)


def sons() -> list[dict]:
    cod = _codigos_por_id({'som'})
    pasta = BIBLIOTECA / 'sons'
    return sorted(({'codigo': cod.get(s['id']), **s, 'url': url(_arquivo_de(pasta, s['id']))}
                   for s in ler_json(pasta / 'catalogo.json', []) or []), key=lambda x: x['codigo'] or 'ZZZ')


def trilhas() -> list[dict]:
    cod = _codigos_por_id({'trilha'})
    pasta = BIBLIOTECA / 'trilhas'
    faixas = (ler_json(pasta / 'catalogo.json', {}) or {}).get('faixas') or []
    return sorted(({'codigo': cod.get(t['id']), 'id': t['id'], 'nome': t.get('nome'), 'clima': t.get('clima'), 'bpm': t.get('bpm'),
                    'duracao': t.get('duracao'), 'url': url(_arquivo_de(pasta, t['id']))} for t in faixas),
                  key=lambda x: x['codigo'] or 'ZZZ')


def luts() -> list[dict]:
    return [{'codigo': None, 'id': f.stem, 'nome': f.stem.replace('-', ' ').capitalize(), 'url': url(f)}
            for f in sorted((BIBLIOTECA / 'luts').glob('*.cube'))]


COLECOES = {'exemplos': 'exemplo', 'referencias': 'referencia'}  # a Calibragem (aprovados do app, REF) e as Referências (VID)


def _arq_exemplo(id: str) -> Path | None:
    return next((BIBLIOTECA / c / f'{id}.json' for c in COLECOES if (BIBLIOTECA / c / f'{id}.json').exists()), None)


def calibragem(colecao: str = 'exemplos') -> list[dict]:
    """Os exemplos da heurística, cada um com a sua pasta de mídia ao lado (`exemplos/<id>/`: miniatura.jpg, proxy.mp4,
    quadros/ de cada cena, palavras.json, roteiro.md = a direção em texto corrido)."""
    out = []
    for f in sorted((BIBLIOTECA / colecao).glob('*.json')):
        e = {'id': f.stem, **(ler_json(f) or {})}
        e['codigo'] = _codigos_por_id({COLECOES[colecao]}).get(f.stem)
        p = BIBLIOTECA / colecao / f.stem
        e['miniatura'], e['video'], e['palavras'] = url(p / 'miniatura.jpg'), url(p / 'proxy.mp4'), url(p / 'palavras.json')
        e['roteiro'] = (p / 'roteiro.md').read_text() if (p / 'roteiro.md').exists() else None
        a = e.get('analise')
        if a and a.get('estado') in ('na_fila', 'analisando') and not _vivo(a.get('pid')):
            a.update(estado='erro', erro=a.get('erro') or 'a decupagem parou no meio (o servidor reiniciou?): tente de novo')
        for c in e.get('cenas', []):
            if c.get('quadro'): c['quadro'] = url(p / c['quadro'])
        out.append(e)
    return out


# a decupagem de um vídeo novo (ferramentas/calibragem.py decupar, em subprocesso; o andamento fica no JSON do exemplo)
CALIBRAGEM = RAIZ / 'ferramentas' / 'calibragem.py'
_decupando: dict[str, subprocess.Popen] = {}


def _vivo(pid) -> bool:
    try:
        os.kill(int(pid), 0)
        return True
    except (TypeError, ValueError, ProcessLookupError, PermissionError):
        return False


def _disparar_decupagem(args: list[str], chave: str) -> None:
    (BIBLIOTECA / '_envios').mkdir(parents=True, exist_ok=True)
    log = open(BIBLIOTECA / '_envios' / f'{chave}.log', 'w')
    _decupando[chave] = subprocess.Popen(['uv', 'run', str(CALIBRAGEM), 'decupar', *args], cwd=RAIZ, stdout=log, stderr=subprocess.STDOUT)


def enviar_para_calibragem(h, colecao: str = 'exemplos') -> dict:
    """O vídeo vem cru no corpo (?nome=…&categoria=…&arquivo=…), é gravado aos pedaços e a decupagem começa."""
    q = {k: v[0] for k, v in parse_qs(urlparse(h.path).query).items()}
    nome, categoria, arquivo = (q.get('nome') or '').strip(), q.get('categoria'), q.get('arquivo') or 'video.mp4'
    ext = Path(arquivo).suffix.lower()
    if ext not in ('.mp4', '.mov', '.m4v', '.webm', '.mkv'):
        raise Recusa('Mande um vídeo (MP4, MOV, WebM).')
    if categoria not in (None, 'Reels', 'Ad', 'VSL'):
        raise Recusa('A categoria é Reels, Ad ou VSL.')
    estilo = _estilo_valido(q.get('estilo') or biblioteca.estilo_da(categoria))
    if estilo == biblioteca.ESTILO_ADS:
        categoria = 'Ad'
    n = int(h.headers.get('Content-Length') or 0)
    if not n:
        raise Recusa('O vídeo veio vazio.')
    envios = BIBLIOTECA / '_envios'
    envios.mkdir(parents=True, exist_ok=True)
    destino = envios / f'{uuid.uuid4().hex[:10]}{ext}'
    with destino.open('wb') as f:
        while n > 0:
            pedaco = h.rfile.read(min(n, 1 << 20))
            if not pedaco:
                break
            f.write(pedaco)
            n -= len(pedaco)
    _disparar_decupagem([str(destino), '--nome', nome or Path(arquivo).stem, *(['--categoria', categoria] if categoria else []), '--estilo', estilo,
                         *(['--referencia'] if colecao == 'referencias' else [])], destino.stem)
    return {'ok': True}


_CAMPOS_CENA = {'disposicao': str, 'aparece': str, 'insert': str, 'midias': list, 'motion': str, 'preset': str,
                'entrada': str, 'destaque': str, 'sons': str, 'texto_na_tela': list, 'transicao': dict,
                'mostra': str, 'favorito': bool, 'estado': str}


def _transicao_do_exemplo(v: dict) -> dict:
    """A transição especial marcada num corte de um exemplo (a aba Transições da Calibragem): `{codigo: TRA-…, motivo:
    id da lista ou null}`. O corte seco não se marca: é tirar a chave."""
    codigo, motivo = v.get('codigo'), v.get('motivo') or None
    if set(v) - {'codigo', 'motivo'} or (erro := biblioteca.conferir(codigo, 'transicao')):
        raise Recusa(erro if set(v) <= {'codigo', 'motivo'} else 'transicao é {codigo: TRA-…, motivo}.')
    if biblioteca.codigos()[codigo]['id'] == 'corte-seco':
        raise Recusa('O corte seco é o padrão: para voltar a ele, mande transicao vazia.')
    if motivo is not None and motivo not in {m['id'] for m in biblioteca.motivos()}:
        raise Recusa(f'Motivo desconhecido: {motivo} (vale um id de /api/transicoes/motivos).')
    return {'codigo': codigo, 'motivo': motivo}


def editar_cena_exemplo(id: str, n: str, corpo: dict) -> dict:
    """O criador corrige uma cena de um exemplo na Calibragem: grava, marca `editado` (a reescrita automática do "o que
    inserir" não passa por cima) e refaz o `usado` e o roteiro.md."""
    arq = _arq_exemplo(id)
    e = ler_json(arq) if arq else None
    if not e:
        raise Erro('Exemplo não encontrado', 404)
    cena = next((c for c in e.get('cenas', []) if str(c.get('n')) == n), None)
    if not cena:
        raise Erro('Cena não encontrada', 404)
    disps = {d['id'] for d in catalogo()['formatos']['9:16']['disposicoes']} | {
        c['id'] for x in biblioteca.estilos() if x['id'] == biblioteca.estilo_de(e) for c in x['cenas']}
    for k, v in corpo.items():
        if k not in _CAMPOS_CENA:
            raise Recusa(f'O campo {k} não se edita aqui.')
        if v in (None, '', [], {}, False):
            cena.pop(k, None)
            continue
        if not isinstance(v, _CAMPOS_CENA[k]):
            raise Recusa(f'{k}: formato errado.')
        if k == 'disposicao' and v not in disps:
            raise Recusa(f'Disposição desconhecida: {v}.')
        if k == 'estado' and v not in ('aprovado', 'revisar', 'recusado'):
            raise Recusa('O estado é aprovado, revisar ou recusado.')
        if k == 'favorito':
            cena[k] = True
            continue
        if k == 'transicao':
            cena[k] = _transicao_do_exemplo(v)
            continue
        cena[k] = [str(x).strip() for x in v if str(x).strip()] if isinstance(v, list) else v.strip()
    if set(corpo) - {'transicao', 'mostra', 'favorito', 'estado'}:  # marcar o corte ou a referência não é corrigir a direção da cena
        cena['editado'] = True
    gravar_json(arq, e)
    if set(corpo) <= {'favorito', 'estado'}:  # a estrela da página Referências não muda o roteiro.md
        return {'ok': True}
    mod = _calibragem_ferramenta()
    mod.roteiro(id)
    if 'transicao' in corpo:
        mod.transicoes_md(e.get('categoria') or 'Reels', biblioteca.estilo_de(e))
    return {'ok': True}


def tentar_decupar(id: str) -> dict:
    """Decupa de novo: retoma a que deu erro, ou refaz a pronta (quando o estilo mudou, as cenas são outras)."""
    arq = _arq_exemplo(id)
    if not arq:
        raise Erro('Exemplo não encontrado', 404)
    if (x := _decupando.get(id)) and x.poll() is None:
        return {'ok': True}
    if not next(arq.with_suffix('').glob('original.*'), None) and not (arq.with_suffix('') / 'proxy.mp4').exists():
        raise Recusa('O vídeo deste exemplo não está aqui: não dá para decupar de novo.')
    _disparar_decupagem(['--id', id], id)
    return {'ok': True}


def _calibragem_ferramenta():
    import importlib.util
    spec = importlib.util.spec_from_file_location('calibragem_ferramenta', CALIBRAGEM)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def mudar_exemplo(id: str, corpo: dict) -> dict:
    """O menu do botão direito na Calibragem e nas Referências: o nome, a categoria, o estilo, a estrela e o arquivar (o
    arquivado não ensina mais: sai das Referências, da ficha e das transições do agente)."""
    arq = _arq_exemplo(id)
    if not arq:
        raise Erro('Exemplo não encontrado', 404)
    e = ler_json(arq) or {}
    if 'nome' in corpo:
        if not str(corpo['nome']).strip():
            raise Recusa('O nome não pode ficar vazio.')
        e['nome'] = str(corpo['nome']).strip()
    if 'categoria' in corpo:
        if corpo['categoria'] not in ('Reels', 'Ad', 'VSL'):
            raise Recusa('A categoria é Reels, Ad ou VSL.')
        e['categoria'] = corpo['categoria']
    if 'estilo' in corpo:
        e['estilo'] = _estilo_valido(corpo['estilo'])
        # Reels, Ad ou VSL é o tipo que a direção lê: segue a ida e a volta dos Ads
        if e['estilo'] == biblioteca.ESTILO_ADS:
            e['categoria'] = 'Ad'
        elif e.get('categoria') == 'Ad':
            e['categoria'] = 'Reels'
    for k in ('favorito', 'arquivado'):
        if k in corpo:
            e.pop(k, None)
            if corpo[k]:
                e[k] = True
    gravar_json(arq, e)
    if 'arquivado' in corpo:
        _calibragem_ferramenta().transicoes_md(e.get('categoria') or 'Reels', biblioteca.estilo_de(e))
    return {'ok': True}


def apagar_exemplo(id: str) -> dict:
    """O exemplo (o JSON e a pasta de mídia) vai para a lixeira; a página Lixeira restaura os dois."""
    arq = _arq_exemplo(id)
    if not arq:
        raise Erro('Exemplo não encontrado', 404)
    e = ler_json(arq) or {}
    if (e.get('analise') or {}).get('estado') in ('na_fila', 'analisando') and _vivo((e.get('analise') or {}).get('pid')):
        raise Recusa('Ainda está sendo decupado: espere terminar.')
    pasta = arq.with_suffix('')
    tipo = 'referência' if arq.parent.name == 'referencias' else 'exemplo'
    return para_lixeira(pasta, tipo, e.get('nome') or id, (arq,)) if pasta.is_dir() else para_lixeira(arq, tipo, e.get('nome') or id)


def gravar_encaixe(corpo: dict) -> dict:
    """A tabela inteira, conferida: chaves únicas, presets do registro, o padrão entre os permitidos."""
    linhas = corpo.get('linhas')
    if not isinstance(linhas, list):
        raise Recusa('A tabela é {"linhas": [{disposicao, formato_midia, quantas, permitidos, padrao}]}.')
    disps = {d['id']: d for d in catalogo()['formatos']['9:16']['disposicoes']}
    vistos, erros = set(), []
    for n, l in enumerate(linhas, 1):
        chave = (l.get('disposicao'), l.get('formato_midia'), l.get('quantas'))
        if l.get('disposicao') not in disps or 'midia' not in disps[l['disposicao']]['aceita']:
            erros.append(f'linha {n}: a disposição {l.get("disposicao")!r} não recebe mídia')
        if l.get('formato_midia') not in ('paisagem', 'retrato', 'quadrado'):
            erros.append(f'linha {n}: formato_midia é paisagem, retrato ou quadrado')
        if l.get('quantas') not in (1, 2, 3):
            erros.append(f'linha {n}: quantas é 1, 2 ou 3 (3 = 3 ou mais)')
        if chave in vistos:
            erros.append(f'linha {n}: repetida ({", ".join(map(str, chave))})')
        vistos.add(chave)
        perm = l.get('permitidos')
        if not isinstance(perm, list) or not perm:
            erros.append(f'linha {n}: permitidos é uma lista de PRE-… (sem nenhum, tire a linha)')
        else:
            erros += [f'linha {n}: {e}' for e in (biblioteca.conferir(p, 'preset') for p in perm) if e]
            if l.get('padrao') not in perm:
                erros.append(f'linha {n}: o padrão tem de ser um dos permitidos')
    if erros:
        raise Recusa('\n'.join(erros[:12]))
    atual = encaixe.tabela()
    gravar_json(encaixe.ARQUIVO, {**{k: v for k, v in atual.items() if k != 'linhas'}, **corpo})
    return encaixe.tabela()


# ---------------------------------------------------------------- a lixeira (lixeira/<id>/ + lixeira/<id>.json)

def para_lixeira(caminho: Path, tipo: str, nome: str, extras: tuple[Path, ...] = ()) -> dict:
    """Move um arquivo ou pasta de projetos/ ou biblioteca/ para a lixeira, com o caminho de volta. `extras`: o que vai
    junto e volta junto (o JSON de um exemplo, ao lado da pasta dele)."""
    i = uuid.uuid4().hex[:10]
    (LIXEIRA / i).mkdir(parents=True)
    extras = tuple(x for x in extras if Path(x).exists())
    meta = {'id': i, 'tipo': tipo, 'nome': nome, 'apagado_em': datetime.now().isoformat(timespec='seconds'),
            'origem': Path(caminho).relative_to(RAIZ).as_posix(),
            **({'extras': [Path(x).relative_to(RAIZ).as_posix() for x in extras]} if extras else {})}
    for x in (caminho, *extras):
        os.replace(x, LIXEIRA / i / Path(x).name)
    gravar_json(LIXEIRA / f'{i}.json', meta)
    return meta


def enviar_ao_banco(h) -> dict:
    """Um arquivo solto no app (?arquivo=<nome>&tags=a,b) vem cru no corpo, é gravado aos pedaços e vira mídia nova do
    banco (`banco.adicionar`: o próximo BAN, a versão leve e a miniatura). Devolve o código."""
    q = {k: v[0] for k, v in parse_qs(urlparse(h.path).query).items()}
    arquivo = Path(q.get('arquivo') or 'midia').name
    ext = Path(arquivo).suffix.lower()
    if ext not in banco_m.EXT_VIDEO + banco_m.EXT_IMAGEM:
        raise Recusa(f'{arquivo}: use MP4, MOV, WebM, PNG, JPG ou WebP.')
    n = int(h.headers.get('Content-Length') or 0)
    if not n:
        raise Recusa(f'{arquivo} veio vazio.')
    envios = BIBLIOTECA / '_envios'
    envios.mkdir(parents=True, exist_ok=True)
    destino = envios / f'{uuid.uuid4().hex[:10]}{ext}'
    with destino.open('wb') as f:
        while n > 0:
            pedaco = h.rfile.read(min(n, 1 << 20))
            if not pedaco:
                break
            f.write(pedaco)
            n -= len(pedaco)
    try:
        return banco_m.adicionar(destino, Path(arquivo).stem, [t for t in (q.get('tags') or '').split(',') if t.strip()])
    finally:
        destino.unlink(missing_ok=True)


def apagar_do_banco(corpo: dict) -> dict:
    """Manda mídias do banco para a lixeira (`{codigos: [BAN-…]}`). Recusa a que alguma cena usa; um vídeo pai leva os
    trechos junto (eles tocam o arquivo dele), e é recusado se algum trecho estiver em uso. O código fica no registro,
    para o Restaurar da Lixeira trazê-la de volta com o mesmo código."""
    codigos = corpo.get('codigos')
    if not isinstance(codigos, list) or not codigos:
        raise Recusa('Mande {"codigos": ["BAN-…", …]}.')
    reg, usos, pasta = biblioteca.codigos(), usos_do_banco(), BIBLIOTECA / 'banco'
    por_id = {v['id']: k for k, v in reg.items() if v.get('tipo') in ('midia', 'trecho')}
    filhos: dict[str, list[str]] = {}
    for d in pasta.iterdir():
        pai = (ler_json(d / 'item.json', {}) or {}).get('pai') if (d / 'item.json').is_file() else None
        if pai:
            filhos.setdefault(pai, []).append(d.name)
    apagados, recusados = [], []
    for c in dict.fromkeys(codigos):
        r = reg.get(c)
        if not r or r.get('tipo') not in ('midia', 'trecho') or not (pasta / r['id'] / 'item.json').is_file():
            recusados.append({'codigo': c, 'motivo': 'não está no banco'})
            continue
        junto = [r['id'], *filhos.get(r['id'], [])]
        em_uso = [f'{por_id.get(i, i)} em {u["projeto"]} (cena {u["cena"]})' for i in junto for u in usos.get(por_id.get(i, ''), [])]
        if em_uso:
            recusados.append({'codigo': c, 'motivo': 'em uso: ' + ', '.join(em_uso[:3])})
            continue
        for i in junto:
            if (pasta / i).is_dir():
                nome = (ler_json(pasta / i / 'item.json', {}) or {}).get('nome') or i
                para_lixeira(pasta / i, 'midia', f'{por_id.get(i, i)} · {nome}')
                apagados.append(por_id.get(i, i))
    return {'apagados': apagados, 'recusados': recusados}


# os trechos e recortes de uma mídia do banco: sem arquivo próprio, tocam o original do pai (no intervalo e no
# recorte); cada um ganha o código do pai com um sufixo (BAN-074.15). A lógica mora em motor/banco.py.
def _item_do_banco(codigo: str) -> tuple[str, dict]:
    r = biblioteca.codigos().get(codigo)
    m = ler_json(BIBLIOTECA / 'banco' / r['id'] / 'item.json') if r and r.get('tipo') in ('midia', 'trecho') else None
    if not m:
        raise Erro(f'{codigo} não está no banco', 404)
    return r['id'], m


def criar_trecho(codigo: str, corpo: dict) -> dict:
    """`{inicio?, fim?, recorte?, nome?}`: uma saída nova do vídeo/imagem `codigo`, sem arquivo (motor/banco.py)."""
    return banco_m.criar_trecho(codigo, corpo)


def editar_midia(codigo: str, corpo: dict) -> dict:
    """`{nome?, estado?, favorito?, inicio?, fim?, recorte?}`: o nome, o estado (aprovado, revisar, recusado) e o
    favorito; num trecho, também o intervalo e o recorte (motor/banco.py)."""
    return banco_m.editar(codigo, corpo)


def editar_motion(codigo: str, corpo: dict) -> dict:
    """`{estado?, favorito?}` de um motion, em `biblioteca/motions/_estados.json` (o HTML não muda)."""
    r = biblioteca.codigos().get(codigo) or {}
    if r.get('tipo') != 'motion':
        raise Recusa(f'{codigo} não é um motion.')
    arq = BIBLIOTECA / 'motions' / '_estados.json'
    tudo = ler_json(arq, {}) or {}
    e = tudo.setdefault(r['id'], {})
    if 'estado' in corpo:
        if corpo['estado'] not in ('aprovado', 'revisar', 'recusado'):
            raise Recusa('O estado é aprovado, revisar ou recusado.')
        e['estado'] = corpo['estado']
    if 'favorito' in corpo:
        e['favorito'] = bool(corpo['favorito'])
    gravar_json(arq, tudo)
    return {'codigo': codigo, **e}


def aparar_midia(codigo: str, corpo: dict) -> dict:
    """`{inicio, fim, executar?}`: regrava o original só com o intervalo (o antigo vai para a Lixeira) e rebaseia os
    trechos; sem `executar: true`, só diz o que faria (motor/banco.py)."""
    if corpo.get('inicio') is None or corpo.get('fim') is None:
        raise Recusa('Mande {"inicio": s, "fim": s}.')
    return banco_m.aparar(codigo, float(corpo['inicio']), float(corpo['fim']), executar=bool(corpo.get('executar')))


def tira_do_banco(codigo: str) -> dict:
    """A tira de quadros de um vídeo (24 quadros numa linha), o fundo da linha do tempo dos trechos; feita uma vez."""
    i, m = _item_do_banco(codigo)
    if m.get('tipo') != 'video' or m.get('pai'):
        raise Recusa('Só um vídeo original tem a tira de quadros.')
    alvo = BIBLIOTECA / 'banco' / i / 'tira.jpg'
    if not alvo.exists():
        dur = max(float(m.get('duracao') or 1.0), 0.1)
        ffmpeg('-i', str(BIBLIOTECA / 'banco' / i / (m.get('proxy') or m['arquivo'])), '-vf', f'fps={24 / dur:.6f},scale=-2:90,tile=24x1',
               '-frames:v', '1', '-q:v', '5', str(alvo))
    return {'url': url(alvo)}


def lixeira() -> list[dict]:
    return sorted((ler_json(f) for f in LIXEIRA.glob('*.json')), key=lambda x: x.get('apagado_em', ''), reverse=True)


def restaurar(i: str) -> dict:
    meta = ler_json(LIXEIRA / f'{i}.json') if re.fullmatch(r'[\w-]+', i) else None
    if not meta:
        raise Erro(f'Não está na lixeira: {i}', 404)
    destinos = [RAIZ / o for o in (meta['origem'], *meta.get('extras', []))]
    if any(d.exists() for d in destinos):
        raise Recusa(f'Já existe {meta["origem"]}: não restaurei por cima.')
    for destino in destinos:
        destino.parent.mkdir(parents=True, exist_ok=True)
        os.replace(LIXEIRA / i / destino.name, destino)
    (LIXEIRA / i).rmdir()
    (LIXEIRA / f'{i}.json').unlink()
    return {'ok': True, 'origem': meta['origem']}


def contagens() -> dict:
    return {'projetos': len(lista_projetos()), 'banco': sum(1 for d in (BIBLIOTECA / 'banco').iterdir() if (d / 'item.json').is_file()),
            'presets': len(presets()), 'motions': len(list((BIBLIOTECA / 'motions' / 'presets').glob('*.html'))),
            'transicoes': len(transicoes()), 'sons': len(sons()), 'calibragem': len(list((BIBLIOTECA / 'exemplos').glob('*.json'))),
            'referencias': len(list((BIBLIOTECA / 'referencias').glob('*.json'))),
            'lixeira': len(list(LIXEIRA.glob('*.json')))}


def claude() -> dict:
    for p in sorted(PROJETOS.glob('*/projeto.json')):
        trava = (ler_json(p) or {}).get('trava')
        if trava:
            return {'estado': 'editando', 'projeto': p.parent.name, 'detalhe': trava.get('detalhe')}
    return {'estado': 'parado', 'projeto': None, 'detalhe': None}


# ---------------------------------------------------------------- os eventos (SSE)

_ouvintes: set[queue.Queue] = set()
_ouvintes_trava = threading.Lock()


def _vigiar() -> None:
    """A cada ~0,5 s, o mtime de cada .json dos projetos; o que mudou vai para todos os ouvintes."""
    vistos: dict[Path, float] = {}
    primeira = True
    while True:
        agora = {}
        for f in PROJETOS.glob('*/*.json'):
            try:
                agora[f] = f.stat().st_mtime
            except FileNotFoundError:
                pass
        if not primeira:
            for f in set(agora) | set(vistos):
                if agora.get(f) != vistos.get(f):
                    ev = {'slug': f.parent.name, 'arquivo': f.stem}
                    with _ouvintes_trava:
                        for q in _ouvintes:
                            q.put(ev)
        vistos, primeira = agora, False
        time.sleep(0.5)


# ---------------------------------------------------------------- as rotas

ROTAS = []


PICOS_POR_SEGUNDO = 200  # um pico a cada 5 ms, como no 18: dá para ver milissegundos com zoom


def picos(slug: str) -> dict:
    """A forma de onda do bruto (a linha vertical do Pré-processamento): a amplitude máxima a cada 5 ms, em 0–255, com a
    raiz para a fala baixa aparecer ao lado da alta (o `midia.picos` do 18). Calculada uma vez e guardada em
    `midia/picos.json`."""
    import array
    import wave
    p = pasta_do(slug)
    cache = p / 'midia' / 'picos.json'
    audio = p / 'midia' / 'audio.wav'
    if cache.exists() and (not audio.exists() or cache.stat().st_mtime >= audio.stat().st_mtime):
        return ler_json(cache)
    if not audio.exists():
        raise Erro('O projeto não tem midia/audio.wav', 404)
    with wave.open(str(audio), 'rb') as w:
        taxa, canais, n = w.getframerate(), w.getnchannels(), w.getnframes()
        x = array.array('h', w.readframes(n))
    if canais > 1:
        x = x[::canais]
    janela = max(1, taxa // PICOS_POR_SEGUNDO)
    out = [round((max(max(x[i:i + janela]), -min(x[i:i + janela])) / 32768) ** 0.5 * 255) for i in range(0, len(x) - janela + 1, janela)]
    d = {'por_segundo': PICOS_POR_SEGUNDO, 'picos': out}
    gravar_json(cache, d)
    return d


def picos_da_midia(h) -> dict:
    """A forma de onda de qualquer vídeo servido em `/midia/…` (as Referências e a Calibragem não têm `audio.wav`): a
    amplitude máxima a cada 10 ms, em 0–255 com a raiz, como a do projeto. O ffmpeg lê só o áudio, mono a 8 kHz; fica
    guardada ao lado do arquivo (`<nome>.picos.json`)."""
    import array
    q = {k: v[0] for k, v in parse_qs(urlparse(h.path).query).items()}
    rel = unquote(q.get('midia', ''))
    partes = rel[len('/midia/'):].split('/') if rel.startswith('/midia/') else []
    if not partes or '..' in partes or partes[0] not in ('projetos', 'biblioteca'):
        raise Erro('midia inválida', 400)
    arq = RAIZ.joinpath(*partes)
    if not arq.is_file():
        raise Erro('mídia não encontrada', 404)
    cache = arq.with_name(arq.name + '.picos.json')
    if cache.exists() and cache.stat().st_mtime >= arq.stat().st_mtime:
        return ler_json(cache)
    por_segundo, taxa = 100, 8000
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(arq), '-vn', '-ac', '1', '-ar', str(taxa), '-f', 's16le', '-'], capture_output=True)
    if r.returncode:
        raise Erro(f'ffmpeg: {r.stderr.decode(errors="replace")[-200:]}', 500)
    x = array.array('h', r.stdout)
    janela = taxa // por_segundo
    out = [round((max(max(x[i:i + janela]), -min(x[i:i + janela])) / 32768) ** 0.5 * 255) for i in range(0, len(x) - janela + 1, janela)]
    d = {'por_segundo': por_segundo, 'picos': out}
    gravar_json(cache, d)
    return d


def rota(metodo: str, padrao: str):
    def registrar(f):
        ROTAS.append((metodo, re.compile(f'^{padrao}$'), f))
        return f
    return registrar


S = r'([\w.-]+)'
rota('GET', '/api/projetos')(lambda h: lista_projetos())
rota('GET', f'/api/projetos/{S}')(lambda h, s: detalhe(s))
rota('POST', f'/api/projetos/{S}/comentarios')(lambda h, s: comentar(s, h.corpo()))
rota('PATCH', f'/api/projetos/{S}/comentarios/{S}')(lambda h, s, c: mudar_comentario(s, c, h.corpo()))
rota('DELETE', f'/api/projetos/{S}/comentarios/{S}')(lambda h, s, c: apagar_comentario(s, c))
rota('POST', f'/api/projetos/{S}/exportar')(lambda h, s: exportar(s))


@rota('POST', f'/api/projetos/{S}/finder')
def _finder(h, slug):
    # abre a pasta do projeto no Finder, com a final/ selecionada (onde ficam os exportados)
    pasta = pasta_do(slug)
    final = pasta / 'final'
    subprocess.run(['open', '-R', str(final)] if final.is_dir() else ['open', str(pasta)], check=False)
    return {'ok': True}

rota('GET', f'/api/projetos/{S}/exportacao')(lambda h, s: exportacao(s))
rota('GET', f'/api/projetos/{S}/picos')(lambda h, s: picos(s))
rota('GET', '/api/picos')(picos_da_midia)
rota('GET', '/api/claude')(lambda h: claude())
rota('GET', '/api/catalogo')(lambda h: catalogo())
rota('GET', '/api/encaixe')(lambda h: encaixe.tabela())
rota('PUT', '/api/encaixe')(lambda h: gravar_encaixe(h.corpo()))
rota('GET', '/api/banco')(lambda h: banco())
rota('POST', '/api/banco/apagar')(lambda h: apagar_do_banco(h.corpo()))
rota('POST', '/api/banco/enviar')(enviar_ao_banco)
rota('PATCH', f'/api/banco/{S}')(lambda h, c: editar_midia(c, h.corpo()))
rota('POST', f'/api/banco/{S}/trechos')(lambda h, c: criar_trecho(c, h.corpo()))
rota('POST', f'/api/banco/{S}/aparar')(lambda h, c: aparar_midia(c, h.corpo()))
rota('GET', f'/api/banco/{S}/tira')(lambda h, c: tira_do_banco(c))
rota('GET', '/api/presets')(lambda h: presets())
rota('PATCH', f'/api/presets/{S}')(lambda h, c: editar_preset(c, h.corpo()))
rota('GET', '/api/transicoes/pares')(lambda h: pares_de_transicao())
rota('PUT', '/api/transicoes/ordem/([^/]+)')(lambda h, par: definir_ordem_transicoes(unquote(par), h.corpo()))
rota('GET', '/api/motions')(lambda h: motions())
rota('PATCH', f'/api/motions/{S}')(lambda h, c: editar_motion(c, h.corpo()))
rota('GET', '/api/transicoes')(lambda h: transicoes())
rota('GET', '/api/estilos')(lambda h: {'estilos': biblioteca.estilos()})
rota('PUT', '/api/estilos')(lambda h: gravar_estilos(h.corpo()))
rota('GET', '/api/transicoes/motivos')(lambda h: {'motivos': biblioteca.motivos()})
rota('PUT', '/api/transicoes/motivos')(lambda h: gravar_motivos(h.corpo()))
rota('GET', '/api/sons')(lambda h: sons())
rota('GET', '/api/trilhas')(lambda h: trilhas())
rota('GET', '/api/luts')(lambda h: luts())
rota('GET', '/api/calibragem')(lambda h: calibragem())
rota('GET', '/api/referencias')(lambda h: calibragem('referencias'))
rota('POST', '/api/referencias/enviar')(lambda h: enviar_para_calibragem(h, 'referencias'))
rota('POST', '/api/calibragem/enviar')(enviar_para_calibragem)
rota('POST', f'/api/calibragem/{S}/tentar')(lambda h, i: tentar_decupar(i))
rota('PATCH', f'/api/calibragem/{S}')(lambda h, i: mudar_exemplo(i, h.corpo()))
rota('DELETE', f'/api/calibragem/{S}')(lambda h, i: apagar_exemplo(i))


@rota('POST', f'/api/calibragem/{S}/finder')
def _finder_exemplo(h, i):
    arq = _arq_exemplo(i)
    if not arq:
        raise Erro('Exemplo não encontrado', 404)
    pasta = arq.with_suffix('')
    subprocess.run(['open', str(pasta)] if pasta.is_dir() else ['open', '-R', str(arq)], check=False)
    return {'ok': True}


rota('PATCH', f'/api/calibragem/{S}/cenas/{S}')(lambda h, i, n: editar_cena_exemplo(i, n, h.corpo()))
rota('GET', '/api/lixeira')(lambda h: lixeira())
rota('POST', f'/api/lixeira/{S}/restaurar')(lambda h, i: restaurar(i))
rota('GET', '/api/contagens')(lambda h: contagens())


@rota('POST', f'/api/projetos/{S}/comando')
def _comando(h, slug):
    pasta = pasta_do(slug)
    _travado(pasta)
    corpo = h.corpo()
    args = corpo.get('args')
    if not isinstance(args, list) or not args:
        raise Recusa('O comando é {"args": ["cena", "4", "opcao", "2"]}.')
    return {'texto': comandos.executar(pasta, [str(a) for a in args], autor='criador', a_pedido=bool(corpo.get('a_pedido')))}


@rota('DELETE', f'/api/projetos/{S}')
def _apagar_projeto(h, slug):
    """O projeto inteiro vai para a lixeira (a página Lixeira restaura). Recusa se o Claude estiver editando."""
    pasta = pasta_do(slug)
    _travado(pasta)
    nome = (ler_json(pasta / 'projeto.json') or {}).get('nome') or slug
    return para_lixeira(pasta, 'projeto', nome)


@rota('POST', f'/api/projetos/{S}/desfazer')
def _desfazer(h, slug):
    pasta = pasta_do(slug)
    _travado(pasta)
    return {'texto': f'Desfeito: {desfazer(pasta, "criador")["comando"]}'}


@rota('POST', rf'/api/projetos/{S}/versoes/(\d+)/voltar')
def _voltar(h, slug, n):
    pasta = pasta_do(slug)
    _travado(pasta)
    r = voltar_versao(Projeto(pasta), int(n), 'criador')
    return {'texto': f'Voltou à versão {n}.' if r else f'O projeto já está como a versão {n}.'}


class Handler(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def log_message(self, format, *args):  # noqa: A002 — silencioso: o <video> faz muitos pedidos
        pass

    def _cabecalhos_comuns(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Cache-Control', 'no-store')

    def _json(self, dados, status=200):
        corpo = json.dumps(dados, ensure_ascii=False, separators=(',', ':')).encode()
        # comprimido quando vale a pena: o projeto de uma VSL são ~2,7 MB, refeitos a cada mudança (pela rede, no celular)
        gz = len(corpo) > 4096 and 'gzip' in (self.headers.get('Accept-Encoding') or '')
        if gz:
            corpo = gzip.compress(corpo, compresslevel=4)
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        if gz:
            self.send_header('Content-Encoding', 'gzip')
            self.send_header('Vary', 'Accept-Encoding')
        self.send_header('Content-Length', str(len(corpo)))
        self._cabecalhos_comuns()
        self.end_headers()
        self.wfile.write(corpo)

    def corpo(self) -> dict:
        n = int(self.headers.get('Content-Length') or 0)
        try:
            d = json.loads(self.rfile.read(n) or b'{}')
        except ValueError as e:
            raise Erro('JSON inválido no corpo', 400) from e
        if not isinstance(d, dict):
            raise Erro('O corpo é um objeto JSON', 400)
        return d

    def _api(self, metodo: str):
        caminho = urlparse(self.path).path
        achou = None
        for m, padrao, f in ROTAS:
            if (x := padrao.match(caminho)) and m == metodo:
                achou = (f, x.groups())
                break
        if not achou:
            return self._json({'erro': 'rota inválida'}, 404)
        f, grupos = achou
        try:
            self._json(f(self, *(unquote(g) for g in grupos)))
        except Erro as e:
            self._json({'erro': str(e)}, e.status)
        except Recusa as e:
            self._json({'erro': str(e)}, 422)
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as e:  # noqa: BLE001 — a interface mostra a mensagem em vez de ficar sem resposta
            self._json({'erro': f'{type(e).__name__}: {e}'}, 500)

    def do_OPTIONS(self):
        self.send_response(204)
        self._cabecalhos_comuns()
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, Range')
        self.send_header('Content-Length', '0')
        self.end_headers()

    def do_GET(self):
        caminho = urlparse(self.path).path
        if caminho == '/api/eventos':
            return self._eventos()
        if caminho.startswith('/midia/'):
            return self._midia(caminho)
        if caminho.startswith('/api/motions/fonte/'):
            return self._fonte_do_mac(caminho.rsplit('/', 1)[1])
        self._api('GET')

    def _fonte_do_mac(self, qual: str):
        """As fontes SF que os motions usam (do 19): lidas do próprio Mac, nunca copiadas para o projeto."""
        arq = Path('/System/Library/Fonts') / {'pro': 'SFNS.ttf', 'rounded': 'SFNSRounded.ttf', 'mono': 'SFNSMono.ttf'}.get(qual, '-')
        if not arq.is_file():
            return self._json({'erro': 'fonte não encontrada'}, 404)
        corpo = arq.read_bytes()
        self.send_response(200)
        self.send_header('Content-Type', 'font/ttf')
        self.send_header('Content-Length', str(len(corpo)))
        self._cabecalhos_comuns()
        self.end_headers()
        self.wfile.write(corpo)

    def do_HEAD(self):
        caminho = urlparse(self.path).path
        if caminho.startswith('/midia/'):
            return self._midia(caminho, corpo=False)
        self.send_response(405)
        self.send_header('Content-Length', '0')
        self.end_headers()

    def do_POST(self):
        self._api('POST')

    def do_PUT(self):
        self._api('PUT')

    def do_PATCH(self):
        self._api('PATCH')

    def do_DELETE(self):
        self._api('DELETE')

    def _eventos(self):
        q: queue.Queue = queue.Queue()
        with _ouvintes_trava:
            _ouvintes.add(q)
        self.send_response(200)
        self.send_header('Content-Type', 'text/event-stream')
        self.send_header('Connection', 'keep-alive')
        self._cabecalhos_comuns()
        self.end_headers()
        self.close_connection = True
        try:
            self.wfile.write(b': ok\n\n')
            self.wfile.flush()
            while True:
                try:
                    ev = q.get(timeout=15)
                    self.wfile.write(f'data: {json.dumps(ev, ensure_ascii=False)}\n\n'.encode())
                except queue.Empty:
                    self.wfile.write(b': ping\n\n')
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, OSError):
            pass
        finally:
            with _ouvintes_trava:
                _ouvintes.discard(q)

    def _midia(self, caminho: str, corpo: bool = True):
        rel = unquote(caminho[len('/midia/'):])
        partes = rel.split('/')
        if '..' in partes or not partes or partes[0] not in ('projetos', 'biblioteca') or any(p.startswith('.') and p != '.' for p in partes[1:2]):
            return self._erro_midia(404)
        arq = RAIZ.joinpath(*partes)
        if not arq.is_file():
            return self._erro_midia(404)
        tamanho = arq.stat().st_size
        tipo = TIPOS.get(arq.suffix.lower()) or mimetypes.guess_type(arq.name)[0] or 'application/octet-stream'
        ini, fim, status = 0, tamanho - 1, 200
        if rng := self.headers.get('Range'):
            m = re.fullmatch(r'bytes=(\d*)-(\d*)', rng.strip())
            if m and (m.group(1) or m.group(2)):
                if m.group(1):
                    ini = int(m.group(1))
                    fim = min(int(m.group(2)), tamanho - 1) if m.group(2) else tamanho - 1
                else:  # bytes=-N: os últimos N
                    ini = max(tamanho - int(m.group(2)), 0)
                if ini > fim or ini >= tamanho:
                    self.send_response(HTTPStatus.REQUESTED_RANGE_NOT_SATISFIABLE)
                    self.send_header('Content-Range', f'bytes */{tamanho}')
                    self.send_header('Content-Length', '0')
                    self.end_headers()
                    return
                status = 206
        self.send_response(status)
        self.send_header('Content-Type', tipo)
        self.send_header('Accept-Ranges', 'bytes')
        self.send_header('Content-Length', str(fim - ini + 1))
        if status == 206:
            self.send_header('Content-Range', f'bytes {ini}-{fim}/{tamanho}')
        self._cabecalhos_comuns()
        self.end_headers()
        if not corpo:
            return
        with open(arq, 'rb') as f:
            f.seek(ini)
            resta = fim - ini + 1
            try:
                while resta > 0:
                    bloco = f.read(min(1 << 20, resta))
                    if not bloco:
                        break
                    self.wfile.write(bloco)
                    resta -= len(bloco)
            except (BrokenPipeError, ConnectionResetError):
                pass

    def _erro_midia(self, status: int):
        corpo = b'nao encontrado'
        self.send_response(status)
        self.send_header('Content-Type', 'text/plain')
        self.send_header('Content-Length', str(len(corpo)))
        self.end_headers()
        self.wfile.write(corpo)


def main() -> None:
    porta = int(sys.argv[1]) if len(sys.argv) > 1 else int(os.environ.get('PORTA', PORTA))
    threading.Thread(target=_vigiar, daemon=True).start()
    srv = ThreadingHTTPServer(('127.0.0.1', porta), Handler)
    srv.daemon_threads = True
    print(f'API do editor: http://localhost:{porta}/api/projetos', flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()
