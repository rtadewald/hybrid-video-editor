"""O banco de inserts como mídia única com várias saídas (o que o servidor e o `ed banco …` chamam).

Um vídeo (ou imagem) do banco dá quantas saídas precisar sem arquivo novo: um **trecho** (`inicio`/`fim`, s do vídeo) e/ou
um **recorte** (`recorte: {x, y, w, h}`, fração do quadro do pai), gravados num `item.json` com `pai` e código próprio
(`BAN-N.k`). A prévia e a exportação tocam o arquivo do pai e aplicam os dois; a largura, a altura e o formato do item
já são os do recorte (a divisão de tela, o encaixe e a busca leem esses). Aqui também: aparar as pontas do original
(regrava só o intervalo, rebaseia os trechos), o cache de exportação por intervalo (só quando um export precisa) e a
limpeza dele, a busca que agrupa o vídeo com os trechos e recortes que ele já tem, e a conversão das cópias em trechos.
"""
import json
import math
import os
import re
import subprocess
import uuid
from datetime import datetime
from pathlib import Path

from . import biblioteca
from .base import BIBLIOTECA, PROJETOS, RAIZ, TRAVA_CODIGOS, Recusa, ffmpeg, gravar_json, inspecionar, ler_json, trava

BANCO = BIBLIOTECA / 'banco'
LIXEIRA = RAIZ / 'lixeira'
MIN_TRECHO = 0.2
PROPORCOES = {'9:16': 9 / 16, '4:5': 4 / 5, '1:1': 1.0, '16:9': 16 / 9}
MARGEM_CACHE = 0.5  # s a mais em cada ponta do cache de exportação


# ---------------------------------------------------------------- miudezas

def item(i: str) -> dict:
    return ler_json(BANCO / i / 'item.json', {}) or {}


def do_codigo(codigo: str) -> tuple[str, dict]:
    r = biblioteca.codigos().get(codigo.strip().upper())
    m = item(r['id']) if r and r.get('tipo') in ('midia', 'trecho') else None
    if not m:
        raise Recusa(f'{codigo} não está no banco')
    return r['id'], m


def arquivo_de(codigo: str) -> Path | None:
    """O vídeo cheio de uma mídia (o do pai, se é um trecho: os tempos do trecho são os do arquivo do pai)."""
    try:
        i, m = do_codigo(codigo)
    except Recusa:
        return None
    base = m.get('pai') or i
    arq = BANCO / base / ((item(base) if m.get('pai') else m).get('arquivo') or 'original.mp4')
    return arq if arq.is_file() else None


def codigo_de(i: str) -> str | None:
    return next((k for k, v in biblioteca.codigos().items() if v.get('id') == i and v.get('tipo') in ('midia', 'trecho')), None)


def para_lixeira(caminho: Path, tipo: str, nome: str) -> dict:
    """Como o `para_lixeira` do servidor: move para `lixeira/<id>/`, com o caminho de volta (Restaurar, na Lixeira)."""
    i = uuid.uuid4().hex[:10]
    (LIXEIRA / i).mkdir(parents=True)
    meta = {'id': i, 'tipo': tipo, 'nome': nome, 'apagado_em': datetime.now().isoformat(timespec='seconds'),
            'origem': Path(caminho).relative_to(RAIZ).as_posix()}
    os.replace(caminho, LIXEIRA / i / Path(caminho).name)
    gravar_json(LIXEIRA / f'{i}.json', meta)
    return meta


def _tamanho(p: Path) -> int:
    try:
        return p.stat().st_size
    except OSError:
        return 0


def gb(n: int) -> str:
    return f'{n / 1e9:.2f} GB'.replace('.', ',')


def usos() -> dict[str, list[dict]]:
    """Onde cada código BAN aparece: nas mídias de alguma opção (`{projeto, cena, opcao, escolhida}`) ou nos campos de um
    motion (`motion: True`: o motion toca o item inteiro)."""
    out: dict[str, list[dict]] = {}
    reg = biblioteca.codigos()
    por_id = {v['id']: k for k, v in reg.items() if v.get('tipo') in ('midia', 'trecho')}
    for c in sorted(PROJETOS.glob('*/cenas.json')):
        for n, k in enumerate((ler_json(c, {}) or {}).get('cenas') or [], 1):
            for j, o in enumerate(k.get('opcoes') or []):
                for m in o.get('midias') or []:
                    out.setdefault(m, []).append({'projeto': c.parent.name, 'cena': n, 'opcao': j, 'escolhida': j == k.get('escolhida', 0)})
                texto = json.dumps(o.get('campos') or {})
                for x in set(re.findall(r'BAN-\d+(?:\.\d+)?|\b[0-9a-f]{10}\b', texto)):
                    cod = x if x.startswith('BAN-') else por_id.get(x)
                    if cod:
                        out.setdefault(cod, []).append({'projeto': c.parent.name, 'cena': n, 'opcao': j, 'motion': True})
    return out


# ---------------------------------------------------------------- o recorte

def _num(x) -> float:
    return float(str(x).replace(',', '.'))


def recorte_da_proporcao(prop: str, largura: int, altura: int, cx: float = 0.5, cy: float = 0.5, escala: float = 1.0) -> dict:
    """O maior retângulo na proporção `prop` (9:16, 4:5, 1:1, 16:9 ou "a:b") dentro do quadro, vezes `escala` (≤ 1),
    centrado em (cx, cy) e empurrado para dentro. Em fração do quadro."""
    a = PROPORCOES.get(prop)
    if a is None:
        m = re.fullmatch(r'(\d+(?:[.,]\d+)?):(\d+(?:[.,]\d+)?)', prop.strip())
        if not m:
            raise Recusa(f'Proporção {prop!r}: vale {", ".join(PROPORCOES)} ou "a:b".')
        a = _num(m[1]) / _num(m[2])
    fonte = largura / altura
    w, h = (a / fonte, 1.0) if a < fonte else (1.0, fonte / a)
    escala = min(max(escala, 0.05), 1.0)
    w, h = w * escala, h * escala
    x = min(max(cx - w / 2, 0.0), 1 - w)
    y = min(max(cy - h / 2, 0.0), 1 - h)
    return {'x': round(x, 4), 'y': round(y, 4), 'w': round(w, 4), 'h': round(h, 4)}


def ler_recorte(valor, largura: int, altura: int) -> tuple[dict | None, str | None]:
    """O recorte pedido → (`{x, y, w, h}`, a proporção escolhida). Aceita o objeto `{x, y, w, h[, proporcao]}` (frações), o
    texto `1:1`, `1:1@cx,cy`, `1:1@cx,cy,escala` (o centro e o tamanho, frações) ou `x,y,w,h`; `-`/None tira o recorte."""
    if valor in (None, '', '-', 'nenhum'):
        return None, None
    prop = None
    if isinstance(valor, dict):
        prop = valor.get('proporcao')
        r = {k: _num(valor[k]) for k in ('x', 'y', 'w', 'h')}
    else:
        s = str(valor).strip()
        if '@' in s or re.fullmatch(r'\d+(?:[.,]\d+)?:\d+(?:[.,]\d+)?', s):
            prop, _, resto = s.partition('@')
            nums = [_num(x) for x in resto.split(',') if x.strip()] if resto else []
            r = recorte_da_proporcao(prop, largura, altura, *(nums + [0.5, 0.5, 1.0][len(nums):3]))
        else:
            nums = [_num(x) for x in s.split(',')]
            if len(nums) != 4:
                raise Recusa(f'Recorte {s!r}: vale "1:1", "1:1@cx,cy[,escala]" ou "x,y,w,h" (frações do quadro).')
            r = dict(zip('xywh', nums))
    r = {k: round(min(max(v, 0.0), 1.0), 4) for k, v in r.items()}
    r['w'], r['h'] = min(r['w'], 1 - r['x']), min(r['h'], 1 - r['y'])
    if r['w'] * largura < 16 or r['h'] * altura < 16:
        raise Recusa('Recorte pequeno demais (mínimo 16 px de cada lado).')
    if r == {'x': 0.0, 'y': 0.0, 'w': 1.0, 'h': 1.0}:
        return None, None
    return r, (prop or 'livre')


def _formato(lw: int, lh: int, prop: str | None) -> str:
    if prop and prop != 'livre':
        return prop
    g = math.gcd(lw, lh) or 1
    a, b = lw // g, lh // g
    return f'{a}:{b}' if max(a, b) <= 32 else (f'{lw / lh:.2f}:1' if lw >= lh else f'1:{lh / lw:.2f}')


def _aplicar_recorte(m: dict, pai: dict, r: dict | None, prop: str | None) -> None:
    """Grava o recorte no item e as medidas efetivas (as do recorte); sem recorte, o item volta a herdar as do pai."""
    for k in ('recorte', 'proporcao', 'largura', 'altura', 'formato'):
        m.pop(k, None)
    if r:
        lw, lh = max(round(pai['largura'] * r['w']), 1), max(round(pai['altura'] * r['h']), 1)
        m.update(recorte=r, proporcao=prop, largura=lw, altura=lh, formato=_formato(lw, lh, prop))


def religar_filhos(m: dict, pai: dict, reg: dict) -> list[str]:
    """Os trechos têm um nível só: quando `m` vira trecho de `pai`, os trechos que eram de `m` passam a ser de `pai`, com o
    intervalo somado ao de `m` e o recorte composto com o dele (um filho sem recorte herda o de `m`)."""
    feitos = []
    for d in sorted(BANCO.iterdir()) if BANCO.is_dir() else []:
        f = item(d.name) if (d / 'item.json').is_file() else {}
        if f.get('pai') != m['id']:
            continue
        f['pai'] = pai['id']
        if f.get('inicio') is not None and m.get('inicio') is not None:
            f['inicio'], f['fim'] = round(f['inicio'] + m['inicio'], 3), round(f['fim'] + m['inicio'], 3)
        rm, rf = m.get('recorte'), f.get('recorte')
        r = ({'x': round(rm['x'] + rf['x'] * rm['w'], 4), 'y': round(rm['y'] + rf['y'] * rm['h'], 4),
              'w': round(rf['w'] * rm['w'], 4), 'h': round(rf['h'] * rm['h'], 4)} if rm and rf else rf or rm)
        _aplicar_recorte(f, pai, r, f.get('proporcao') or m.get('proporcao'))
        gravar_json(d / 'item.json', f)
        c = codigo_de(f['id'])
        if c and c in reg:
            reg[c] = {**reg[c], 'pai': pai['id']}
        feitos.append(c or f['id'])
    return feitos


def filtro_recorte(r: dict | None) -> str:
    return f"crop=trunc(iw*{r['w']}/2)*2:trunc(ih*{r['h']}/2)*2:iw*{r['x']}:ih*{r['y']}," if r else ''


def miniatura(tid: str, pai: dict, ini: float | None, fim: float | None, r: dict | None) -> None:
    """A miniatura do trecho/recorte: o quadro do meio (de uma imagem, ela), já recortada."""
    pasta = BANCO / pai['id']
    if pai.get('tipo') == 'imagem':
        ffmpeg('-i', str(pasta / pai['arquivo']), '-frames:v', '1', '-vf', f'{filtro_recorte(r)}scale=-2:360', '-q:v', '4',
               str(BANCO / tid / 'miniatura.jpg'))
        return
    ffmpeg('-ss', f'{((ini or 0) + (fim if fim is not None else pai.get("duracao") or 0)) / 2:.3f}',
           '-i', str(pasta / (pai.get('proxy') or pai['arquivo'])), '-frames:v', '1', '-vf', f'{filtro_recorte(r)}scale=-2:360',
           '-q:v', '4', str(BANCO / tid / 'miniatura.jpg'))


# ---------------------------------------------------------------- trechos e recortes

def _intervalo(pai: dict, corpo: dict, atual: dict | None = None) -> tuple[float, float]:
    dur = float(pai.get('duracao') or 0)
    ini = round(max(float(corpo.get('inicio', (atual or {}).get('inicio', 0)) or 0), 0.0), 3)
    fim = corpo.get('fim', (atual or {}).get('fim'))
    fim = round(min(float(dur if fim is None else fim), dur), 3)
    if fim - ini < MIN_TRECHO:
        raise Recusa(f'Trecho curto demais (mínimo {MIN_TRECHO} s; o vídeo tem {pai.get("duracao")} s).')
    return ini, fim


EXT_VIDEO = ('.mp4', '.mov', '.m4v', '.webm')
EXT_IMAGEM = ('.png', '.jpg', '.jpeg', '.webp')


def adicionar(arquivo: Path, nome: str, tags: list[str] | None = None) -> dict:
    """Um arquivo solto no app (arrastado para o Banco ou para a escolha de mídia de uma cena) vira mídia nova do banco,
    com o próximo BAN: o original movido para a pasta dele, a versão leve (vídeo) e a miniatura, como o `banco.py
    adicionar` do 19. A descrição fica para o Claude (`ia.status: pendente`)."""
    ext = arquivo.suffix.lower()
    if ext not in EXT_VIDEO + EXT_IMAGEM:
        raise Recusa(f'Formato não aceito ({ext or "sem extensão"}): use MP4, MOV, WebM, PNG, JPG ou WebP.')
    bid = uuid.uuid4().hex[:10]
    pasta = BANCO / bid
    pasta.mkdir(parents=True)
    alvo = pasta / f'original{ext}'
    arquivo.rename(alvo)
    tipo = 'video' if ext in EXT_VIDEO else 'imagem'
    try:
        info = inspecionar(alvo)
        if tipo == 'video':
            ffmpeg('-i', str(alvo), '-vf', "scale='if(gt(iw,ih),min(1280,iw),-2)':'if(gt(iw,ih),-2,min(1280,ih))'",
                   '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '23', '-preset', 'veryfast', '-g', '12', '-keyint_min', '12',
                   '-sc_threshold', '0', '-tune', 'fastdecode', '-c:a', 'aac', '-movflags', '+faststart', str(pasta / 'proxy.mp4'))
            ffmpeg('-ss', str(min(1.0, (info.get('duracao') or 0) / 2)), '-i', str(pasta / 'proxy.mp4'), '-frames:v', '1',
                   '-vf', 'scale=-2:360', '-q:v', '4', str(pasta / 'miniatura.jpg'))
        else:
            ffmpeg('-i', str(alvo), '-vf', "scale='min(640,iw)':-2,crop=iw:'min(ih,iw*2)':0:0", '-q:v', '4', str(pasta / 'miniatura.jpg'))
    except Exception:
        import shutil
        shutil.rmtree(pasta, ignore_errors=True)
        raise
    w, h = info.get('largura'), info.get('altura')
    formato = _formato(w, h, None) if w and h else None
    item = {'id': bid, 'nome': nome.strip()[:200] or 'Sem nome', 'descricao': '', 'palavras': [], 'tags': [str(t) for t in tags or []],
            'tipo': tipo, 'arquivo': alvo.name, 'proxy': 'proxy.mp4' if tipo == 'video' else None, 'proxy_v': 2,
            'largura': w, 'altura': h, 'duracao': (info.get('duracao') or 0.0) if tipo == 'video' else 0.0, 'formato': formato,
            'origem': {'tipo': 'upload', 'nome_original': nome}, 'fonte': 'upload', 'projeto': None,
            'criado_em': datetime.now().isoformat(timespec='seconds'), 'ia': {'status': 'pendente', 'erro': None}}
    gravar_json(pasta / 'item.json', item)
    with trava(TRAVA_CODIGOS):
        biblioteca.codigos.cache_clear()
        reg = dict(biblioteca.codigos())
        n = max([int(k[4:]) for k in reg if re.fullmatch(r'BAN-\d+', k)] or [0]) + 1
        reg[f'BAN-{n}'] = {'tipo': 'midia', 'id': bid}
        gravar_json(BIBLIOTECA / 'codigos.json', reg)
        biblioteca.codigos.cache_clear()
    return {'codigo': f'BAN-{n}', 'id': bid, 'nome': item['nome'], 'tipo': tipo}


def criar_trecho(codigo: str, corpo: dict) -> dict:
    """`{inicio?, fim?, recorte?, nome?, tags?}`: uma saída nova do vídeo ou imagem `codigo`, sem arquivo próprio, com o
    próximo código do pai (BAN-074.15). Num vídeo, sem início e fim = o vídeo inteiro (só o recorte); numa imagem, o
    recorte é obrigatório."""
    pid, pai = do_codigo(codigo)
    codigo = codigo.strip().upper()
    if pai.get('pai') or pai.get('tipo') not in ('video', 'imagem'):
        raise Recusa('Só um vídeo ou uma imagem original do banco (não um trecho) dá trechos e recortes.')
    if not (pai.get('largura') and pai.get('altura')):
        raise Recusa(f'{codigo} não tem largura e altura no item.json.')
    r, prop = ler_recorte(corpo.get('recorte'), pai['largura'], pai['altura'])
    tid = uuid.uuid4().hex[:10]
    m = {'id': tid, 'pai': pid}
    if pai['tipo'] == 'video':
        m['inicio'], m['fim'] = _intervalo(pai, corpo)
    elif not r:
        raise Recusa('Uma imagem só dá saída recortada: diga o recorte (ex.: 1:1 ou 1:1@0.5,0.3).')
    with trava(TRAVA_CODIGOS):
        return _gravar_trecho(codigo, pai, pid, tid, m, r, prop, corpo)


def _gravar_trecho(codigo: str, pai: dict, pid: str, tid: str, m: dict, r: dict | None, prop: str | None, corpo: dict) -> dict:
    biblioteca.codigos.cache_clear()
    reg = dict(biblioteca.codigos())
    sub = max([int(k.rsplit('.', 1)[1]) for k in reg if k.startswith(codigo + '.') and k.rsplit('.', 1)[1].isdigit()] or [0]) + 1
    tipo = ' · '.join(x for x in ('trecho' if pai['tipo'] == 'video' else None, f'recorte {prop}' if r else None) if x)
    m['nome'] = str(corpo.get('nome') or '').strip()[:200] or f'{pai.get("nome") or codigo} · {tipo} {sub}'
    tags = corpo.get('tags')
    m['tags'] = [str(t) for t in tags] if isinstance(tags, list) and tags else (pai.get('tags') or [])
    m['criado_em'] = datetime.now().isoformat(timespec='seconds')
    _aplicar_recorte(m, pai, r, prop)
    (BANCO / tid).mkdir(parents=True)
    miniatura(tid, pai, m.get('inicio'), m.get('fim'), r)
    gravar_json(BANCO / tid / 'item.json', m)
    reg[f'{codigo}.{sub}'] = {'tipo': 'trecho', 'id': tid, 'pai': pid}
    gravar_json(BIBLIOTECA / 'codigos.json', reg)
    biblioteca.codigos.cache_clear()
    return {'codigo': f'{codigo}.{sub}', 'id': tid, 'nome': m['nome'], 'inicio': m.get('inicio'), 'fim': m.get('fim'),
            'recorte': m.get('recorte'), 'largura': m.get('largura'), 'altura': m.get('altura')}


def editar(codigo: str, corpo: dict) -> dict:
    """`{nome?, inicio?, fim?, recorte?}`: o nome de uma mídia; num trecho, também o intervalo e o recorte (`recorte: null`
    tira), com a miniatura refeita."""
    i, m = do_codigo(codigo)
    if 'estado' in corpo:
        if corpo['estado'] not in ('aprovado', 'revisar', 'recusado'):
            raise Recusa('O estado é aprovado, revisar ou recusado.')
        m['estado'] = corpo['estado']
    if 'favorito' in corpo:
        m['favorito'] = bool(corpo['favorito'])
    if 'nome' in corpo:
        nome = str(corpo.get('nome') or '').strip()[:200]
        if not nome:
            raise Recusa('O nome não pode ficar vazio.')
        m['nome'] = nome
    mexe_tempo, mexe_recorte = 'inicio' in corpo or 'fim' in corpo, 'recorte' in corpo
    if mexe_tempo or mexe_recorte:
        if not m.get('pai'):
            raise Recusa('Só um trecho tem início, fim e recorte (num original, crie um trecho: o vídeo inteiro com o recorte).')
        pai = item(m['pai'])
        if mexe_tempo:
            if pai.get('tipo') != 'video':
                raise Recusa('Uma imagem não tem início e fim.')
            m['inicio'], m['fim'] = _intervalo(pai, corpo, m)
        if mexe_recorte:
            r, prop = ler_recorte(corpo.get('recorte'), pai['largura'], pai['altura'])
            if not r and pai.get('tipo') == 'imagem':
                raise Recusa('Uma imagem recortada sem recorte seria a própria imagem: apague o recorte.')
            _aplicar_recorte(m, pai, r, prop)
        miniatura(i, pai, m.get('inicio'), m.get('fim'), m.get('recorte'))
    gravar_json(BANCO / i / 'item.json', m)
    return {'codigo': codigo, 'id': i, 'nome': m.get('nome'), 'inicio': m.get('inicio'), 'fim': m.get('fim'),
            'estado': m.get('estado'), 'favorito': bool(m.get('favorito')), 'recorte': m.get('recorte'), 'largura': m.get('largura'), 'altura': m.get('altura')}


# ---------------------------------------------------------------- aparar as pontas do original

def _durs_de_uso(cod: str, lista: list[dict]) -> float:
    """Quanto do começo de `cod` (s) as cenas que o usam tocam: a duração da cena mais longa (a mídia toca do começo)."""
    from .projeto import Projeto
    maior = 0.0
    for u in lista:
        if u.get('motion'):
            return math.inf
        p = Projeto(PROJETOS / u['projeto'])
        cenas = p['cenas']['cenas']
        ini, fim = p.tempo().das_cenas(cenas)[u['cena'] - 1]
        if ini is not None and fim is not None:
            maior = max(maior, fim - ini)
    return maior


def aparar(codigo: str, inicio: float, fim: float, executar: bool = True) -> dict:
    """Regrava o original de um vídeo só com [inicio, fim] (libera disco), refaz o proxy, a miniatura e a tira, e rebaseia
    os trechos filhos. Recusa se um trecho ou um uso cai fora. O original antigo vai para a Lixeira."""
    pid, m = do_codigo(codigo)
    if m.get('pai') or m.get('tipo') != 'video':
        raise Recusa('Só um vídeo original do banco se apara (um trecho já é só um intervalo).')
    dur = float(m.get('duracao') or 0)
    a, b = round(max(float(inicio), 0.0), 3), round(min(float(fim), dur), 3)
    if b - a < MIN_TRECHO:
        raise Recusa('Intervalo curto demais.')
    if a <= 0.001 and b >= dur - 0.001:
        raise Recusa('O intervalo é o vídeo inteiro: nada a aparar.')
    us = usos()
    filhos = [(d.name, item(d.name)) for d in BANCO.iterdir() if (d / 'item.json').is_file() and item(d.name).get('pai') == pid]
    fora = []
    for fid, f in filhos:
        if f.get('inicio') is not None and (f['inicio'] < a - 0.001 or f['fim'] > b + 0.001):
            fora.append(f'{codigo_de(fid) or fid} ({f["inicio"]}–{f["fim"]} s)')
    proprio = us.get(codigo.strip().upper(), [])
    if proprio:
        if a > 0.001:
            fora.append(f'{codigo} é usado inteiro (do começo) em {", ".join(sorted({u["projeto"] for u in proprio}))}')
        elif (precisa := _durs_de_uso(codigo, proprio)) > b + 0.001:
            fora.append(f'{codigo} toca até {precisa:.2f} s numa cena ({", ".join(sorted({u["projeto"] for u in proprio}))})')
    if fora:
        raise Recusa('Fica fora do intervalo: ' + '; '.join(fora[:6]) + '. Ajuste o intervalo ou os trechos antes.')
    pasta = BANCO / pid
    orig = pasta / m['arquivo']
    antes = _tamanho(orig) + _tamanho(pasta / (m.get('proxy') or '-')) + _tamanho(pasta / 'exportacao.mp4')
    out = {'codigo': codigo, 'de': [0, dur], 'para': [a, b], 'trechos_rebaseados': len([f for _, f in filhos if f.get('inicio') is not None]),
           'antes': antes}
    if not executar:
        return out
    fps = _fps(orig)
    a = math.floor(a * fps + 1e-6) / fps  # num quadro do original: os trechos rebaseados caem no mesmo quadro
    novo = pasta / f'aparado.tmp{orig.suffix if orig.suffix in (".mp4", ".mov") else ".mp4"}'
    ffmpeg('-ss', f'{a:.3f}', '-i', str(orig), '-t', f'{b - a:.3f}', '-map', '0:v:0', '-map', '0:a?', '-c:v', 'libx264', '-preset', 'medium',
           '-crf', '16', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', str(novo))
    info = inspecionar(novo)
    nome = f'{codigo} · {m.get("nome") or pid} (original antes de aparar em {a:g}–{b:g} s)'
    para_lixeira(orig, 'midia', nome)
    destino = pasta / ('original.mp4' if orig.suffix != '.mp4' or orig.name != 'original.mp4' else orig.name)
    os.replace(novo, destino)
    m['arquivo'] = destino.name
    m['duracao'] = info['duracao']
    if m.get('proxy'):
        ffmpeg('-i', str(destino), '-map', '0:v:0', '-map', '0:a?', '-vf', 'scale=-2:min(1280\\,ih)', '-c:v', 'libx264', '-preset', 'veryfast',
               '-crf', '23', '-g', '12', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart', str(pasta / 'proxy.tmp.mp4'))
        os.replace(pasta / 'proxy.tmp.mp4', pasta / m['proxy'])
    for velho in ('exportacao.mp4', 'tira.jpg', 'analise.mp4'):
        (pasta / velho).unlink(missing_ok=True)
    for c in (pasta / '.cache').glob('exp-*.mp4') if (pasta / '.cache').is_dir() else []:
        c.unlink()
    ffmpeg('-ss', f'{min(1.0, info["duracao"] / 2):.3f}', '-i', str(destino), '-frames:v', '1', '-vf', 'scale=-2:360', '-q:v', '4', str(pasta / 'miniatura.jpg'))
    m.setdefault('aparado', []).append({'de': [0, dur], 'para': [a, b], 'quando': datetime.now().isoformat(timespec='seconds')})
    gravar_json(pasta / 'item.json', m)
    for fid, f in filhos:
        if f.get('inicio') is not None:
            f['inicio'], f['fim'] = round(max(f['inicio'] - a, 0), 3), round(min(f['fim'] - a, info['duracao']), 3)
            gravar_json(BANCO / fid / 'item.json', f)
    out['depois'] = _tamanho(destino) + _tamanho(pasta / (m.get('proxy') or '-'))
    return out


# ---------------------------------------------------------------- o cache de exportação, por intervalo

def _fps(arq: Path) -> float:
    r = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=avg_frame_rate', '-of', 'csv=p=0', str(arq)],
                       capture_output=True, text=True)
    n, _, d = r.stdout.strip().partition('/')
    try:
        return float(n) / float(d or 1) or 30.0
    except ValueError:
        return 30.0


def caches(base_id: str) -> list[tuple[float, float, Path]]:
    pasta = BANCO / base_id / '.cache'
    out = []
    for c in pasta.glob('exp-*.mp4') if pasta.is_dir() else []:
        mt = re.fullmatch(r'exp-([\d.]+)-([\d.]+)\.mp4', c.name)
        if mt:
            out.append((float(mt[1]), float(mt[2]), c))
    return out


def cache_que_cobre(base_id: str, ini: float, fim: float) -> tuple[float, Path] | None:
    """O cache já feito que cobre [ini, fim] do original (o menor), como (o instante do original em que ele começa, arquivo)."""
    bons = [(b - a, a, c) for a, b, c in caches(base_id) if a <= ini + 1e-3 and b >= fim - 1e-3]
    return (min(bons)[1], min(bons)[2]) if bons else None


def cache_para(base_id: str, ini: float) -> tuple[float, float, Path] | None:
    """O cache que o render toca para uma mídia que começa em `ini` do original: dos que começam até `ini`, o que vai mais
    longe (a exportação já fez, em `preparar_exportacao`, um que cobre tudo o que a cena toca)."""
    bons = [(a, b, c) for a, b, c in caches(base_id) if a <= ini + 1e-3 and b > ini]
    return max(bons, key=lambda x: x[1]) if bons else None


def garantir_cache(base_id: str, ini: float, fim: float) -> Path:
    """O cache de exportação de [ini, fim] (+ margem) do original: H.264 crf 14 com quadro-chave a cada 6 quadros (a busca
    quadro a quadro do render fica rápida e exata), começando num quadro do original. Feito só se nenhum cobre."""
    m = item(base_id)
    if (achado := cache_que_cobre(base_id, ini, fim)):
        os.utime(achado[1])  # a data de uso, para a limpeza
        return achado[1]
    orig = BANCO / base_id / m['arquivo']
    fps = _fps(orig)
    dur = float(m.get('duracao') or 0)
    a = max(math.floor((ini - MARGEM_CACHE) * fps) / fps, 0.0)
    b = min(math.ceil((fim + MARGEM_CACHE) * fps) / fps, dur)
    destino = BANCO / base_id / '.cache' / f'exp-{a:.3f}-{b:.3f}.mp4'
    destino.parent.mkdir(exist_ok=True)
    tmp = destino.with_suffix('.tmp.mp4')
    ffmpeg('-ss', f'{a:.6f}', '-i', str(orig), '-t', f'{b - a:.6f}', '-map', '0:v:0', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2',
           '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '14', '-g', '6', '-keyint_min', '6', '-pix_fmt', 'yuv420p', '-an',
           '-movflags', '+faststart', str(tmp))
    os.replace(tmp, destino)
    return destino


def preparar_exportacao(pasta_projeto: Path) -> list[str]:
    """Os caches que a exportação de um projeto vai tocar: de cada mídia de vídeo das opções escolhidas, só o intervalo que
    a cena usa (o trecho, ou o começo do vídeo até a duração da cena). Devolve o que fez."""
    from .projeto import Projeto, efetiva
    p = Projeto(pasta_projeto)
    cenas = p['cenas']['cenas']
    precisa: dict[str, list[float]] = {}
    for k, (ini, fim) in zip(cenas, p.tempo().das_cenas(cenas)):
        if ini is None or fim is None:
            continue
        for cod in efetiva(k)['midias']:
            r = biblioteca.codigos().get(cod) or {}
            m = item(r.get('id') or '-')
            base = item(m['pai']) if m.get('pai') else m
            if base.get('tipo') != 'video' or not (BANCO / base['id'] / (base.get('arquivo') or '-')).is_file():
                continue
            a = float(m.get('inicio') or 0)
            b = min(float(m['fim']) if m.get('fim') is not None else float(base.get('duracao') or 0), a + (fim - ini))
            x = precisa.setdefault(base['id'], [a, b])
            x[0], x[1] = min(x[0], a), max(x[1], b)
    feitos = []
    for bid, (a, b) in precisa.items():
        ja = cache_que_cobre(bid, a, b)
        c = garantir_cache(bid, a, b)
        feitos.append(f'{codigo_de(bid) or bid}: {c.name}' + (' (já havia)' if ja else ''))
    return feitos


def limpar_caches(dias: float = 30, executar: bool = False) -> dict:
    """Os caches de exportação sem uso há `dias` (pela data de uso) e todos os `exportacao.mp4` herdados do 19 (o 24 não
    os lê). Sem `executar`, só conta (o dry-run)."""
    import time
    limite = time.time() - dias * 86400
    velhos, legado = [], []
    for d in BANCO.iterdir():
        if (d / 'exportacao.mp4').is_file():
            legado.append(d / 'exportacao.mp4')
        for _, _, c in caches(d.name) if d.is_dir() else []:
            if c.stat().st_mtime < limite:
                velhos.append(c)
    out = {'legado_19': len(legado), 'legado_bytes': sum(map(_tamanho, legado)), 'caches_velhos': len(velhos),
           'caches_bytes': sum(map(_tamanho, velhos)), 'dias': dias, 'apagado': False}
    if executar:
        for c in [*legado, *velhos]:
            c.unlink(missing_ok=True)
        out['apagado'] = True
    return out


# ---------------------------------------------------------------- a busca: o vídeo com o que ele já dá

def _texto(m: dict) -> str:
    return ' '.join([m.get('nome') or '', m.get('descricao') or '', *(m.get('tags') or [])]).lower()


def buscar(termos: list[str], limite: int = 20) -> str:
    """O banco agrupado pelo original: cada vídeo/imagem que casa com os termos (ele ou um trecho dele) aparece com os
    trechos e recortes que já tem (código, intervalo, recorte, medidas e onde foi usado), para o agente decidir se um
    deles serve, ou se um trecho/recorte novo do mesmo vídeo serve, antes de buscar mídia nova."""
    reg = biblioteca.codigos()
    por_id = {v['id']: k for k, v in reg.items() if v.get('tipo') in ('midia', 'trecho')}
    itens = {d.name: m for d in BANCO.iterdir() if (m := item(d.name))}
    filhos: dict[str, list[dict]] = {}
    for m in itens.values():
        if m.get('pai') in itens:
            filhos.setdefault(m['pai'], []).append(m)
    us = usos()
    ts = [t.lower() for t in termos]
    casa = lambda m: all(t in _texto(m) for t in ts)  # noqa: E731
    raizes = []
    for i, m in itens.items():
        if m.get('pai') in itens or m.get('estado', '').startswith('recusad'):
            continue
        if casa(m) or any(casa(f) for f in filhos.get(i, [])):
            raizes.append(m)

    def peso(m):
        cod = por_id.get(m['id'])
        usado = bool(us.get(cod)) or any(us.get(por_id.get(f['id'])) for f in filhos.get(m['id'], []))
        return (not str(m.get('estado') or '').startswith('aprovad'), not usado, -len(filhos.get(m['id'], [])))

    raizes.sort(key=peso)
    linhas = [f'{len(raizes)} original(is) casam com {" ".join(termos)!r}' + (f' (mostrando {limite})' if len(raizes) > limite else '')]
    for m in raizes[:limite]:
        cod = por_id.get(m['id'], m['id'])
        dims = f"{m.get('largura')}×{m.get('altura')}" if m.get('largura') else '?'
        dur = f" · {m['duracao']:.1f} s".replace('.', ',') if m.get('duracao') else ''
        u = us.get(cod, [])
        linhas.append(f"{cod} · {m.get('tipo')} {m.get('formato') or ''} {dims}{dur} · {m.get('estado') or '-'}"
                      f"{f' · usado em {len(u)} cena(s)' if u else ''} | {m.get('nome')}")
        if m.get('descricao'):
            linhas.append(f'    {m["descricao"][:180]}')
        for f in sorted(filhos.get(m['id'], []), key=lambda f: (f.get('inicio') or 0, f.get('fim') or 0)):
            fc = por_id.get(f['id'], f['id'])
            partes = []
            if f.get('inicio') is not None:
                partes.append(f"{f['inicio']:g}–{f['fim']:g} s")
            if f.get('recorte'):
                r = f['recorte']
                partes.append(f"recorte {f.get('proporcao') or 'livre'} ({f.get('largura')}×{f.get('altura')}) x{r['x']} y{r['y']} w{r['w']} h{r['h']}")
            if f.get('arquivo') and (BANCO / f['id'] / f['arquivo']).is_file():
                partes.append('cópia com arquivo próprio')
            fu = us.get(fc, [])
            linhas.append(f"  └ {fc} · {' · '.join(partes) or 'sem intervalo'}{f' · usado em {len(fu)} cena(s)' if fu else ''} | {f.get('nome')}")
    if not raizes:
        linhas.append('Nada: tente sinônimos (PT e EN) e o nome do produto.')
    return '\n'.join(linhas)


# ---------------------------------------------------------------- as cópias que viram trechos

HERDADOS = ('arquivo', 'proxy', 'proxy_v', 'largura', 'altura', 'formato', 'duracao', 'cortes', 'tipo', 'nome_pai')


def trechos_quebrados() -> list[dict]:
    """Trechos (com `pai`) que trazem os campos de arquivo do pai copiados (`arquivo`, `proxy`…) sem ter o arquivo: o
    servidor procurava o vídeo na pasta do trecho e não achava (sem `url`, a prévia ficava vazia). Basta tirar os campos."""
    out = []
    for d in BANCO.iterdir():
        m = item(d.name)
        if m.get('pai') and m.get('arquivo') and not (d / m['arquivo']).is_file():
            out.append(m)
    return out


def _cv():
    import cv2  # noqa: F401  (só a conversão das cópias usa: `uv run --with opencv-python-headless`)
    import numpy  # noqa: F401
    return cv2, numpy


def _quadros(arq: Path, fps: float, largura: int, de: float = 0, ate: float | None = None):
    """Quadros em cinza, `largura` px, a `fps` (para comparar)."""
    _, np = _cv()
    info = inspecionar(arq)
    w, h = info.get('largura') or 2, info.get('altura') or 2
    lh = max(round(h * largura / w / 2) * 2, 2)
    args = ['ffmpeg', '-v', 'error', '-ss', f'{de:.3f}', '-i', str(arq)] + (['-t', f'{ate - de:.3f}'] if ate else []) + \
           ['-vf', f'fps={fps},scale={largura}:{lh}', '-f', 'rawvideo', '-pix_fmt', 'gray', '-']
    raw = subprocess.run(args, capture_output=True).stdout
    n = len(raw) // (largura * lh)
    return np.frombuffer(raw[:n * largura * lh], np.uint8).reshape(n, lh, largura), (w, h)


def casar_copia(copia: dict, pai: dict) -> dict | None:
    """Confere, pelos quadros, se a cópia é só um trecho (e um recorte) do pai, sem outro tratamento: acha o recorte pelo
    quadro do meio (casamento de modelo em algumas escalas), o início pelo deslocamento no tempo, e confirma em 3 quadros.
    Devolve `{inicio, fim, recorte, nota}` ou None."""
    cv2, np = _cv()
    arq_c, arq_p = BANCO / copia['id'] / copia['arquivo'], BANCO / pai['id'] / pai['arquivo']
    if copia.get('tipo') != pai.get('tipo') or not arq_c.is_file() or not arq_p.is_file():
        return None
    W = 480  # o pai reduzido a 480 px de largura
    if pai['tipo'] == 'imagem':
        P = cv2.imread(str(arq_p), cv2.IMREAD_GRAYSCALE)
        C = cv2.imread(str(arq_c), cv2.IMREAD_GRAYSCALE)
        if P is None or C is None:
            return None
        k = W / P.shape[1]
        Pq = [cv2.resize(P, (W, round(P.shape[0] * k)))]
        Cq, cw, ch = [C], C.shape[1], C.shape[0]
        pw, ph = P.shape[1], P.shape[0]
        fps = 1.0
    else:
        fps = min(_fps(arq_p), 30.0)
        Pq, (pw, ph) = _quadros(arq_p, fps, W)
        ic = inspecionar(arq_c)
        cd = float(ic['duracao'])
        Cq, (cw, ch) = _quadros(arq_c, fps, max(min(ic.get('largura') or 2, 960) // 2 * 2, 2))
        if len(Pq) == 0 or len(Cq) == 0:
            return None
        if cd > float(pai.get('duracao') or 0) + 0.1:
            return None
        if abs(_fps(arq_c) - _fps(arq_p)) > 0.05:  # outro fps (minterpolate, pulldown tirado, 30→24): não é só um corte
            return None
    k = W / pw
    meio = Cq[len(Cq) // 2]
    melhor = None
    for s in sorted({1.0, pw / cw, ph / ch}):  # a cópia na escala do pai: igual, ou esticada para a largura/altura dele
        tw, th = round(cw * s * k), round(ch * s * k)
        if tw < 12 or th < 12 or tw > Pq[0].shape[1] or th > Pq[0].shape[0]:
            continue
        t = cv2.resize(meio, (tw, th), interpolation=cv2.INTER_AREA)
        for j in range(len(Pq)):
            res = cv2.matchTemplate(Pq[j], t, cv2.TM_CCOEFF_NORMED)
            _, v, _, (x, y) = cv2.minMaxLoc(res)
            if not melhor or v > melhor[0]:
                melhor = (v, j, x, y, tw, th)
    if not melhor or melhor[0] < 0.95:
        return None
    v, j, x, y, tw, th = melhor
    inicio = max(j / fps - (len(Cq) // 2) / fps, 0.0) if pai['tipo'] == 'video' else None
    # confirma: 8 quadros espalhados da cópia (do 1º ao último), no mesmo recorte, no instante deslocado
    if pai['tipo'] == 'video':
        j0 = round(inicio * fps)
        for kk in sorted({round(i * (len(Cq) - 1) / 7) for i in range(8)}):
            jj = j0 + kk
            if jj >= len(Pq):
                return None
            a = Pq[jj][y:y + th, x:x + tw].astype('float32')
            b = cv2.resize(Cq[kk], (tw, th), interpolation=cv2.INTER_AREA).astype('float32')
            if a.std() < 2 or b.std() < 2:
                continue
            if float(np.corrcoef(a.ravel(), b.ravel())[0, 1]) < 0.95:
                return None
    Ph, Pw = Pq[0].shape
    r = {'x': round(x / Pw, 4), 'y': round(y / Ph, 4), 'w': round(tw / Pw, 4), 'h': round(th / Ph, 4)}
    if r['w'] > 0.985 and r['h'] > 0.985:
        r = None
    out = {'recorte': r, 'nota': f'casamento {v:.3f}'}
    if pai['tipo'] == 'video':
        dur_c = len(Cq) / fps
        out |= {'inicio': round(inicio, 3), 'fim': round(min(inicio + dur_c, float(pai.get('duracao') or 0)), 3)}
    return out


def candidatas() -> list[tuple[dict, dict]]:
    """Itens com arquivo próprio que citam outro item do banco (pelo id de 10 hex ou pelo código BAN, na descrição, na
    origem ou no `pai`): os candidatos a cópia recortada. A conferência pelos quadros (`casar_copia`) decide."""
    ids = {d.name for d in BANCO.iterdir()}
    por_codigo = {k: v['id'] for k, v in biblioteca.codigos().items() if v.get('tipo') == 'midia'}
    out = []
    for d in sorted(BANCO.iterdir()):
        m = item(d.name)
        if not m or not m.get('arquivo') or not (d / m['arquivo']).is_file():
            continue
        texto = json.dumps({k: v for k, v in m.items() if k != 'id'}, ensure_ascii=False)
        achados = re.findall(r'\b[0-9a-f]{10}\b', texto) + [por_codigo.get(c, '') for c in re.findall(r'\bBAN-\d+\b', texto)]
        refs = [r for r in dict.fromkeys(achados) if r in ids and r != m['id']]
        if m.get('pai') in ids:
            refs = [m['pai'], *[r for r in refs if r != m['pai']]]
        if re.search(r'minterpolate|pulldown|decimate|\bfps\b|acelerad|câmera lenta|clarea|desfoc|montagem|lado a lado', texto, re.I):
            continue  # a própria descrição diz que houve tratamento além do corte
        for r in refs[:3]:
            p = item(r)
            if p.get('arquivo') and not p.get('pai') and p.get('tipo') == m.get('tipo'):
                out.append((m, p))
    return out


def converter_copias(executar: bool = False, so: list[str] | None = None, pares: list[tuple[dict, dict]] | None = None) -> dict:
    """As cópias recortadas viram trechos do pai: o item.json ganha `pai`, `inicio/fim` e `recorte` (o mesmo código BAN e
    os usos nos projetos seguem valendo) e os arquivos dela (original, proxy, exportacao, tira) vão para a Lixeira. Inclui
    os trechos quebrados (campos de arquivo do pai copiados sem o arquivo). Sem `executar`: o dry-run. `pares`: (cópia, pai)
    achados de outro jeito (pelos quadros do banco inteiro, sem citação), no lugar de `candidatas()`."""
    from concurrent.futures import ThreadPoolExecutor
    quebrados = trechos_quebrados()
    pares = [(c, p) for c, p in (candidatas() if pares is None else pares) if not so or c['id'] in so]
    vistos, conferidas = set(), []

    def um(cp):
        c, p = cp
        try:
            return c, p, casar_copia(c, p)
        except Exception as e:  # um arquivo que o ffmpeg/opencv não lê: fica de fora
            return c, p, {'erro': str(e)[:120]}

    with ThreadPoolExecutor(6) as ex:
        for c, p, r in ex.map(um, pares):
            if r and 'erro' not in r and c['id'] not in vistos:
                vistos.add(c['id'])
                arqs = [BANCO / c['id'] / n for n in {c.get('arquivo'), c.get('proxy'), 'exportacao.mp4', 'tira.jpg', 'analise.mp4'} if n]
                conferidas.append({'id': c['id'], 'codigo': codigo_de(c['id']), 'pai': p['id'], 'pai_codigo': codigo_de(p['id']), **r,
                                   'bytes': sum(_tamanho(a) for a in arqs if a.is_file()), 'arquivos': [a for a in arqs if a.is_file()]})
    out = {'candidatas': len({c['id'] for c, _ in pares}), 'copias': len(conferidas), 'bytes': sum(x['bytes'] for x in conferidas),
           'trechos_quebrados': len(quebrados), 'lista': conferidas, 'quebrados': [codigo_de(m['id']) or m['id'] for m in quebrados],
           'executado': False}
    if not executar:
        return out
    reg = dict(biblioteca.codigos())
    for x in conferidas:
        m, p = item(x['id']), item(x['pai'])
        for a in x['arquivos']:
            para_lixeira(a, 'midia', f'{x["codigo"]} · {a.name} (virou trecho de {x["pai_codigo"]})')
        for k in HERDADOS:
            m.pop(k, None)
        m['pai'] = x['pai']
        if x.get('inicio') is not None:
            m['inicio'], m['fim'] = x['inicio'], x['fim']
        _aplicar_recorte(m, p, x['recorte'], None)
        gravar_json(BANCO / x['id'] / 'item.json', m)
        if x['codigo'] in reg:
            reg[x['codigo']] = {**reg[x['codigo']], 'tipo': 'trecho', 'pai': x['pai']}
        religar_filhos(m, p, reg)
    for m in quebrados:
        for k in HERDADOS:
            m.pop(k, None)
        gravar_json(BANCO / m['id'] / 'item.json', m)
    gravar_json(BIBLIOTECA / 'codigos.json', reg)
    biblioteca.codigos.cache_clear()
    out['executado'] = True
    return out
