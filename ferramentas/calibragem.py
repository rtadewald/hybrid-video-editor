# /// script
# requires-python = ">=3.11"
# dependencies = ["scenedetect>=0.7.1", "opencv-python-headless", "httpx"]
# ///
"""Os exemplos da Calibragem (`biblioteca/exemplos/<id>.json`), no formato da direção do criador:

    [Canto: o que inserir — que tipo de insert cabe ali e por quê
    Mídia usada: Buraco negro no MacBook (BAN-733)
    Preset: PRE-11]
    0.0s: "Isso aí está horrível."

    uv run ferramentas/calibragem.py decupar <vídeo> [--nome N] [--categoria Reels|Ad|VSL] [--referencia]   um vídeo vira exemplo (ou referência)
    uv run ferramentas/calibragem.py decupar --id <id>             retoma (o app dispara assim; o feito é reaproveitado)
    uv run ferramentas/calibragem.py inserir <id>|todos [--forcar]   reescreve o "o que inserir" de cada cena (o modelo do .env)
    uv run ferramentas/calibragem.py edicao <id> [N …]              o insert de cada cena explicado para refazer
    uv run ferramentas/calibragem.py fotos <id>|todos                as fotos de cada cena (a aba Quadros)
    uv run ferramentas/calibragem.py modelos <slug> [N …]           as cenas parecidas em que cada cena de um projeto se baseia, com as fotos
    uv run ferramentas/calibragem.py roteiro <id>|todos              grava o `usado` (nome + código) e o roteiro.md
    uv run ferramentas/calibragem.py transicoes                      grava exemplos/transicoes-<categoria>.md (Reels, Ad, VSL)

`decupar` (do 19: calibragem.py analisar, já no formato do 24): o proxy → a transcrição (ElevenLabs) → os cortes de cena
(PySceneDetect) → uma chamada ao modelo por trecho, com o vídeo e o áudio (a disposição do catálogo do 24, o que aparece,
a entrada, o destaque, os sons, o texto na tela) → as cenas (os jump cuts do ator se juntam) → cada insert assistido
inteiro → o "o que inserir" → os quadros e o roteiro.md. O andamento fica em `analise` no JSON do exemplo (o app mostra).

`inserir` lê a fala, a disposição, o que foi usado e a intenção antiga (guardada em `aparece_antigo` na 1ª vez) e
escreve em `aparece` o tipo de insert que caberia ali, com o porquê. Sem `--forcar`, só os exemplos que ainda não foram
reescritos. `roteiro` não chama modelo: resolve os códigos em nomes e escreve `exemplos/<id>/roteiro.md` (o modo
Completo, o que a skill lê). Um exemplo novo passa pelos dois, nessa ordem.
"""
import base64
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import traceback
import unicodedata
import urllib.error
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from motor.base import BIBLIOTECA, env, ffmpeg, gravar_json, inspecionar, ler_json  # noqa: E402
from motor.biblioteca import codigos, motivos  # noqa: E402
from motor.projeto import catalogo  # noqa: E402
from motor.transcricao import extrair_audio, transcrever  # noqa: E402

EXEMPLOS = BIBLIOTECA / 'exemplos'
# duas coleções no mesmo formato: os exemplos (os vídeos editados no app e aprovados: treinam a direção, código REF) e
# as referências (vídeos de fora, para marcar e usar de base nos comentários, código VID; não treinam)
COLECOES = {'exemplos': ('REF', 'exemplo'), 'referencias': ('VID', 'referencia')}


def colecao_de(id: str) -> Path:
    """A pasta da coleção onde mora o id (o JSON `<id>.json` e a pasta `<id>/`)."""
    return next((BIBLIOTECA / c for c in COLECOES if (BIBLIOTECA / c / f'{id}.json').exists()), EXEMPLOS)
URL = 'https://openrouter.ai/api/v1/chat/completions'
LOTE = 40  # trechos por chamada: um vídeo longo (VSL) estoura a resposta de uma vez só

SISTEMA = """Você explica a um editor de vídeo (outro modelo) a direção de cada trecho de um vídeo já aprovado, para ele
saber o que pôr na tela em frases parecidas de vídeos novos.

Para cada trecho, escreva o "o que inserir": QUE TIPO DE INSERT caberia ali e POR QUÊ, como um diretor falaria.
- Diga o material e o momento que importa: o produto funcionando na tela, o filme oficial no ponto em que a ação
  acontece, a página do lançamento, o resultado pronto antes de explicar, o passo acontecendo, um print do comentário,
  um número grande, o nome escrito sozinho na tela, ele na câmera…
- Diga o efeito em quem assiste e por que esta fala pede isso: provar o que ele diz, causar desejo, ensinar o passo,
  prender pela curiosidade, dar impacto, gerar confiança (a opinião dele pede o rosto), urgência…
- Sempre as duas partes, nesta ordem: o insert (o tipo, o material, o momento que importa) e, depois de "para" ou
  "porque", o efeito e por que esta fala pede isso. Ex.: "o produto fazendo a tarefa sozinho na tela, do comando ao
  resultado, porque a fala promete velocidade e só ver acontecer prova"; "ele na câmera, sem insert, porque é a opinião
  dele e a provocação pede o olho no olho".
- 1 ou 2 frases, de 20 a 45 palavras, em português, começando em minúscula, sem aspas.
- Descreva o TIPO de insert, que sirva a um vídeo novo: o insert que foi usado é o exemplo, não a regra (cite o que
  ele mostra só como ilustração, sem códigos). Nomes próprios só quando são o assunto da fala.
- Sem jargão de edição (preset, corte seco, tela dividida, disposição): a disposição já vem escrita antes.
- Quando é só ele na câmera (Full ator), diga por que a fala pede o rosto e não um insert.
"""

ESQUEMA = {'title': 'inserir', 'type': 'object', 'additionalProperties': False, 'required': ['trechos'],
           'properties': {'trechos': {'type': 'array', 'items': {
               'type': 'object', 'additionalProperties': False, 'required': ['n', 'inserir'],
               'properties': {'n': {'type': 'integer'}, 'inserir': {'type': 'string'}}}}}}


def disposicoes() -> dict[str, str]:
    return {d['id']: d['nome'] for d in catalogo()['formatos']['9:16']['disposicoes']}


def nome_curto(codigo: str) -> str:
    """O nome de uma mídia ou motion pelo código (o nome inteiro: o começo, como "VSL FID 10", repete-se em centenas de
    trechos e o resto é o que distingue); vazio se não há."""
    r = codigos().get(codigo)
    if not r:
        return ''
    if r['tipo'] in ('midia', 'trecho'):
        nome = (ler_json(BIBLIOTECA / 'banco' / r['id'] / 'item.json', {}) or {}).get('nome') or ''
    else:
        nome = r['id']
    nome = nome.strip()
    return '' if nome == r['id'] and r['tipo'] in ('midia', 'trecho') else nome


def usado(c: dict) -> list[dict]:
    """O que de fato entrou na cena: [{codigo, nome}] das mídias ou do motion."""
    cods = list(c.get('midias') or []) + ([c['motion']] if c.get('motion') else [])
    return [{'codigo': k, 'nome': nome_curto(k)} for k in cods]


def perguntar(sistema: str, conteudo, esquema: dict, max_tokens: int = 12000, timeout: float = 300, esforco: str = 'low') -> dict:
    """Uma chamada ao modelo do .env (OpenRouter) com saída estruturada; `conteudo` é texto ou a lista de blocos."""
    corpo = {'model': env('OPENROUTER_MODEL'), 'temperature': 0, 'max_tokens': max_tokens, 'reasoning': {'effort': esforco},
             'messages': [{'role': 'system', 'content': sistema}, {'role': 'user', 'content': conteudo}],
             'response_format': {'type': 'json_schema', 'json_schema': {'name': esquema['title'], 'schema': esquema}}}
    pedido = urllib.request.Request(URL, data=json.dumps(corpo).encode(), method='POST', headers={
        'Authorization': f'Bearer {env("OPENROUTER_API_KEY")}', 'Content-Type': 'application/json'})
    for tentativa in (1, 2):
        try:
            with urllib.request.urlopen(pedido, timeout=timeout) as r:
                resp = json.load(r)
            return json.loads(resp['choices'][0]['message']['content'])
        except urllib.error.HTTPError as e:
            if e.code == 402:
                raise RuntimeError('sem crédito no OpenRouter') from None
            if tentativa == 2:
                raise RuntimeError(f'o modelo respondeu {e.code}') from None
        except (urllib.error.URLError, TimeoutError, KeyError, TypeError, json.JSONDecodeError) as e:
            if tentativa == 2:
                raise RuntimeError(f'o modelo não respondeu: {e.__class__.__name__}') from None
    return {}


def inserir(id: str, forcar: bool = False) -> int:
    arq = colecao_de(id) / f'{id}.json'
    e = ler_json(arq)
    cenas = e['cenas']
    if not forcar and all('aparece_antigo' in c for c in cenas):
        return 0
    nomes = disposicoes()
    novas: dict[int, str] = {}
    for k in range(0, len(cenas), LOTE):
        linhas = []
        for c in cenas[k:k + LOTE]:
            u = ', '.join(x['nome'] or x['codigo'] for x in usado(c)) or c.get('insert') or ''
            linhas.append('\n'.join(x for x in (
                f"[{c['n']}] {nomes.get(c.get('disposicao'), c.get('disposicao'))}",
                f"fala: {c.get('fala', '')}",
                (c.get('aparece_antigo') or c.get('aparece')) and f"intenção anotada: {c.get('aparece_antigo') or c.get('aparece')}",
                f"o que foi usado: {u or '—'}" + (f" ({c['insert']})" if c.get('insert') and c['insert'] != u else ''),
                c.get('texto_na_tela') and f"texto na tela: {' · '.join(c['texto_na_tela'])}") if x))
        texto = f"Vídeo: {e['nome']} ({e.get('categoria')}). Os trechos em ordem (a fala do anterior e do seguinte dão o contexto):\n\n" + '\n\n'.join(linhas)
        resp = perguntar(SISTEMA, texto, ESQUEMA)
        novas |= {int(t['n']): t['inserir'].strip().strip('"“”') for t in resp.get('trechos') or [] if t.get('inserir')}
        print(f'  {id}: {min(k + LOTE, len(cenas))}/{len(cenas)}', flush=True)
    n = 0
    for c in cenas:
        if c['n'] in novas and not c.get('editado'):  # o que o criador corrigiu na Calibragem fica
            c.setdefault('aparece_antigo', c.get('aparece', ''))
            c['aparece'] = novas[c['n']]
            n += 1
    gravar_json(arq, e)
    return n


def bloco(c: dict, ref: str | None, nomes: dict[str, str]) -> str:
    """Uma cena no formato do criador (o modo Completo)."""
    disp = nomes.get(c.get('disposicao'), c.get('disposicao') or '?')
    linhas = [f"{disp}: {c['aparece']}" if c.get('aparece') else disp]
    if c.get('usado'):
        rot = 'Motion usado' if c.get('motion') and not c.get('midias') else 'Mídia usada'
        linhas.append(f"{rot}: " + ', '.join(f"{x['nome']} ({x['codigo']})" if x['nome'] else x['codigo'] for x in c['usado']))
    elif c.get('insert') and c.get('disposicao') != 'full-ator':
        linhas.append(f"O que aparece: {c['insert']}")
    for rot, v in (('Preset', c.get('preset')), ('Transição de entrada', c.get('entrada')), ('Destaque', c.get('destaque')),
                   ('Som', ', '.join(c.get('sons') or []) if isinstance(c.get('sons'), list) else c.get('sons')),
                   ('Texto na tela', ' · '.join(c.get('texto_na_tela') or [])), ('Ref', ref)):
        if v:
            linhas.append(f'{rot}: {v}')
    return '[' + '\n'.join(linhas) + ']\n' + f"{(c.get('ini') or 0):.1f}s: “{c.get('fala', '')}”"


def roteiro(id: str) -> None:
    arq = colecao_de(id) / f'{id}.json'
    e = ler_json(arq)
    ref = next((k for k, v in codigos().items() if v.get('tipo') in ('exemplo', 'referencia') and v.get('id') == id), None)
    nomes = disposicoes()
    for c in e['cenas']:
        c['usado'] = usado(c)
    gravar_json(arq, e)
    texto = f"# {e['nome']}\n\n" + (f"Ritmo: {e['ritmo']}\n\n" if e.get('ritmo') else '') + '\n\n'.join(bloco(c, ref and f"{ref}·p{c['n']}", nomes) for c in e['cenas']) + '\n'
    (colecao_de(id) / id).mkdir(exist_ok=True)
    (colecao_de(id) / id / 'roteiro.md').write_text(texto, encoding='utf-8')


# ---------------------------------------------------------------- as transições especiais marcadas (o que a direção lê)

CATEGORIAS = ('Reels', 'Ad', 'VSL')


def _palavras(texto: str, n: int, fim: bool = False) -> str:
    ws = (texto or '').split()
    if len(ws) <= n:
        return ' '.join(ws)
    return '… ' + ' '.join(ws[-n:]) if fim else ' '.join(ws[:n]) + ' …'


def transicoes_md(categoria: str | None = None) -> None:
    """`exemplos/transicoes-<categoria>.md`: os cortes especiais marcados na aba Transições da Calibragem (o campo
    `transicao: {codigo, motivo}` de uma cena = a entrada dela), nos exemplos (REF) e nas referências (VID, marcadas pelo
    criador: o gosto dele), agrupados por motivo. Cada caso: a frase que sai ‖ a frase que entra, a transição e a cena.
    No topo, a densidade (quantos cortes, quantos especiais). Sem categoria, as três."""
    for cat in [categoria] if categoria else CATEGORIAS:
        regs = codigos()
        cod_de = {(v['tipo'], v['id']): k for k, v in regs.items()}
        nomes_mot = {m['id']: m['nome'] for m in motivos()}
        grupos: dict[str | None, list[str]] = {}
        cortes = especiais = videos = 0
        for pasta, (_, tipo) in COLECOES.items():
            for f in sorted((BIBLIOTECA / pasta).glob('*.json')):
                e = ler_json(f, {}) or {}
                if (e.get('categoria') or 'Reels') != cat or not e.get('cenas'):
                    continue
                videos += 1
                ref = cod_de.get((tipo, f.stem))
                cenas = e['cenas']
                cortes += len(cenas) - 1
                for antes, c in zip(cenas, cenas[1:]):
                    t = c.get('transicao')
                    if not t or not t.get('codigo'):
                        continue
                    especiais += 1
                    r = regs.get(t['codigo']) or {}
                    nome = (ler_json(BIBLIOTECA / 'transicoes' / f"{r.get('id')}.json", {}) or {}).get('nome') or r.get('id') or ''
                    cena = f"{ref}·p{c['n']}" if ref else f"{f.stem} cena {c['n']}"
                    grupos.setdefault(t.get('motivo'), []).append(
                        f"- “{_palavras(antes.get('fala'), 12, fim=True)}” ‖ “{_palavras(c.get('fala'), 15)}” — "
                        f"{t['codigo']} {nome} · {cena}")
        linhas = [f'# Transições especiais · {cat}', '',
                  f'{videos} vídeos, {cortes} cortes, {especiais} especiais'
                  + (f' (1 a cada {cortes / especiais:.0f} cortes)' if especiais else '') + '; o resto é corte seco.',
                  'Os casos marcados na aba Transições da Calibragem (REF: os exemplos; VID: as referências, marcadas '
                  'pelo criador). Cada um: o fim da cena que sai ‖ o começo da que entra.', '']
        ordem = [m for m in nomes_mot if m in grupos] + [m for m in grupos if m not in nomes_mot and m] + ([None] if None in grupos else [])
        for m in ordem:
            linhas += [f'## {nomes_mot.get(m, m) if m else "Sem motivo"}' + (f' ({m})' if m else ''), '', *grupos[m], '']
        if not grupos:
            linhas += ['Nenhum corte especial marcado ainda.', '']
        (EXEMPLOS / f'transicoes-{cat}.md').write_text('\n'.join(linhas), encoding='utf-8')


# ---------------------------------------------------------------- decupar um vídeo (do 19: calibragem.py analisar)

PASSOS = ['proxy', 'transcricao', 'cortes', 'trechos', 'inserts', 'inserir', 'quadros']
ROTULOS = {'proxy': 'proxy', 'transcricao': 'transcrição', 'cortes': 'cortes de cena', 'trechos': 'análise dos trechos',
           'inserts': 'os inserts inteiros', 'inserir': 'o que inserir', 'quadros': 'quadros e roteiro'}
VERSAO = 1  # muda quando o prompt muda: os trechos guardados com outra são refeitos
PARALELO = 2
MIN_VIDEO = 1.0  # abaixo disso o modelo recusa o vídeo: vai o quadro do meio
ALTURA_QUADRO = 384
FIM_DE_FRASE = ('.', '?', '!', '…')

PROMPT_TRECHO = """Você analisa um vídeo JÁ EDITADO de um criador de conteúdo (Reels vertical, anúncio ou VSL) para descobrir
como ele foi dirigido visualmente: o que aparece na tela em cada momento da fala.

Você recebe UM trecho entre dois cortes de cena: a transcrição do começo do vídeo até o fim deste trecho (o que é dito
durante o trecho vem entre <momento_analisado>, com o tempo de cada palavra), um quadro logo antes como contexto e o
trecho em VÍDEO com áudio (o tempo 0 dele é o início do trecho).

DISPOSIÇÕES (uma por plano; os planos cobrem o trecho inteiro, sem buracos):
- full-ator: o apresentador ocupa a tela, com ou sem texto por cima. Zoom ou reenquadramento nele continua full-ator.
- dividida-50-50: o material em cima e o apresentador embaixo, meio a meio.
- dividida-70-30: o material nos ~70% de cima e o apresentador numa faixa embaixo.
- caixa: o material na tela toda e o apresentador numa caixa/janela por cima.
- canto: o material na tela toda e o apresentador recortado (sem o fundo) num canto.
- insert-tela-cheia: o material na tela toda, sem o apresentador: material REAL (gravação de tela, site, app, print,
  foto, filmagem) ou uma peça gráfica ANIMADA produzida para o vídeo (logo animado, mockup estilizado, texto e formas
  animadas, infográfico, um nome escrito sozinho); o "aparece" diz qual.
- comentario: o card de comentário de um seguidor (foto, nome, curtidas) sobre o material, com o apresentador respondendo.
Material real × motion: real é a captura de algo que existe (tela, site, print, filmagem), mesmo com zoom; motion é peça
gráfica animada produzida.

Para cada plano:
- aparece: o que aparece e o que acontece na tela, ligado à fala, em 2 a 3 frases concretas (qual site, app,
  ferramenta, gráfico, texto; o que entra, abre, digita, rola, dá zoom, destaca, troca), e como foi editado (entra
  subindo, crescendo, desfocado; fica parado ou tem zoom lento; mergulha num detalhe). NÃO descreva o layout (a
  disposição já diz). Num full-ator sem nada de especial, vazio.
- texto_na_tela: o texto de destaque que aparece (lettering, palavra para comentar, caixinha de perguntas, print
  sobreposto, o texto do comentário), exato e entre «», com o que é; vazio se não há. IGNORE a legenda palavra a
  palavra queimada no vídeo.
- entrada: como o plano entra vindo do anterior (corte seco é o mais comum; diga o efeito quando há um).
- destaque: zoom, mergulho, caixa, seta, sublinhado ou blur dentro do plano, em quê e em que palavra; vazio se não há.
- sons: os efeitos sonoros que se ouvem (clique, pop, whoosh, riser, digitação) e quando; vazio se não há (a voz e a
  trilha não contam).

Regras: normalmente o trecho tem UM plano; devolva mais quando a disposição muda dentro dele. Tempos SEMPRE em
segundos do vídeo inteiro (some o início do trecho). Em português."""

ESQUEMA_TRECHO = {'title': 'trecho', 'type': 'object', 'additionalProperties': False, 'required': ['planos'], 'properties': {
    'planos': {'type': 'array', 'minItems': 1, 'items': {
        'type': 'object', 'additionalProperties': False,
        'required': ['disposicao', 'inicio', 'fim', 'aparece', 'texto_na_tela', 'entrada', 'destaque', 'sons'],
        'properties': {'disposicao': {'type': 'string', 'enum': ['full-ator', 'dividida-50-50', 'dividida-70-30', 'caixa', 'canto',
                                                                 'insert-tela-cheia', 'comentario']},
                       'inicio': {'type': 'number'}, 'fim': {'type': 'number'}, 'aparece': {'type': 'string'},
                       'texto_na_tela': {'type': 'string'}, 'entrada': {'type': 'string'}, 'destaque': {'type': 'string'},
                       'sons': {'type': 'string'}}}}}}

PROMPT_INSERT = """Você vê um bloco de INSERT de um vídeo já editado: o material que aparece enquanto o criador fala.
Conte o que acontece nele, em ordem, como um editor contaria a outro: qual material (o site, a página, a ferramenta, o
filme, concretos), como entra (no corte, subindo, crescendo, desfocado, num card ou na tela toda), se fica parado ou tem
zoom lento, zooms e mergulhos (em quê, em que palavra), destaques, rolagens, trocas e como sai. 2 a 4 frases concretas.
NÃO descreva o layout (onde está o apresentador). O bloco tem {duracao:.1f} s."""

ESQUEMA_INSERT = {'title': 'insert', 'type': 'object', 'additionalProperties': False, 'required': ['aparece'],
                  'properties': {'aparece': {'type': 'string'}}}


def _slug(nome: str) -> str:
    s = unicodedata.normalize('NFKD', nome).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', '-', s).strip('-')[:60] or 'video'


def novo_exemplo(video: Path, nome: str, categoria: str, colecao: str = 'exemplos') -> str:
    """Cria o exemplo ou a referência (o JSON com `analise`, a pasta com o original e o código) e devolve o id."""
    base, (prefixo, tipo) = BIBLIOTECA / colecao, COLECOES[colecao]
    base_id = _slug(nome)
    id, k = base_id, 2
    while any((BIBLIOTECA / c / f'{id}.json').exists() or (BIBLIOTECA / c / id).exists() for c in COLECOES):
        id, k = f'{base_id}-{k}', k + 1
    pasta = base / id
    pasta.mkdir(parents=True)
    destino = pasta / f'original{video.suffix.lower()}'
    if video.parent.name == '_envios':  # o que o app mandou: muda de lugar, sem cópia
        video.rename(destino)
    elif video.resolve() != destino.resolve():
        subprocess.run(['cp', '-c', str(video), str(destino)], capture_output=True)
        if not destino.exists():
            destino.write_bytes(video.read_bytes())
    info = inspecionar(destino)
    gravar_json(base / f'{id}.json', {
        'nome': nome, 'categoria': categoria, 'formato': '9:16' if info['altura'] >= info['largura'] else '16:9',
        'origem': f'decupado · {video.name}', 'aprovado': None, 'duracao': round(info['duracao'], 3),
        'analise': {'estado': 'na_fila', 'passo': None, 'feitos': 0, 'total': 0, 'erro': None, 'pid': os.getpid()}, 'elementos': [], 'cenas': []})
    from motor.base import TRAVA_CODIGOS, trava  # aqui dentro: o servidor importa este arquivo com o `motor` que já tinha na memória
    with trava(TRAVA_CODIGOS):
        cods = ler_json(BIBLIOTECA / 'codigos.json', {}) or {}
        n = max([int(c.split('-')[1]) for c in cods if re.fullmatch(prefixo + r'-\d+', c)] or [0]) + 1
        cods[f'{prefixo}-{n:02d}'] = {'tipo': tipo, 'id': id}
        gravar_json(BIBLIOTECA / 'codigos.json', cods)
    codigos.cache_clear()
    return id


def _estado(id: str, **campos) -> None:
    arq = colecao_de(id) / f'{id}.json'
    e = ler_json(arq)
    e.setdefault('analise', {}).update(campos)
    gravar_json(arq, e)


def _bloco_video(arq: Path) -> dict:
    return {'type': 'video_url', 'video_url': {'url': 'data:video/mp4;base64,' + base64.b64encode(arq.read_bytes()).decode()}}


def _bloco_imagem(arq: Path) -> dict:
    return {'type': 'image_url', 'image_url': {'url': 'data:image/jpeg;base64,' + base64.b64encode(arq.read_bytes()).decode()}}


def _quadro(video: Path, t: float, destino: Path, altura: int = ALTURA_QUADRO, corte: str = '') -> Path:
    ffmpeg('-ss', f'{max(t, 0):.3f}', '-i', str(video), '-frames:v', '1', '-vf', f'{corte}scale=-2:{altura}', '-q:v', '4', str(destino))
    return destino


def fotos(id: str) -> int:
    """As fotos de cada cena (`<id>/fotos/c<N>-<segundo>.jpg`, na lista `fotos` da cena): 4 por segundo no 1º segundo, que é
    a entrada, e 2 no resto. São a referência visual de encaixe: a aba Quadros do app e o `modelos` da edição."""
    arq, pasta = colecao_de(id) / f'{id}.json', colecao_de(id) / id
    video, cenas = pasta / 'proxy.mp4', ler_json(arq)['cenas']
    tempos = {}
    for c in cenas:
        a, b = c['ini'] + 0.05, max(c['fim'] - 0.08, c['ini'] + 0.06)
        ts = [a + k * 0.25 for k in range(5)] + [a + 1.5 + k * 0.5 for k in range(int(max(0, b - a) * 2))]
        tempos[c['n']] = [round(t, 2) for t in ts if t <= b]
    destino = pasta / 'fotos'
    shutil.rmtree(destino, ignore_errors=True)
    destino.mkdir()
    escala = "scale='if(gt(iw,ih),640,-2)':'if(gt(iw,ih),-2,640)'"

    def lote(k: int):  # 30 s do vídeo por vez, numa leitura só: o 1º quadro a partir de cada instante
        ts = sorted((t, n) for n, l in tempos.items() for t in l if k * 30 <= t < (k + 1) * 30)
        if not ts:
            return
        ini = max(0, ts[0][0] - 1)
        with tempfile.TemporaryDirectory() as tmp:
            pega = '+'.join(f'(gte(t,{t - ini:.3f})*lt(prev_t,{t - ini:.3f}))' for t, _ in ts)
            ffmpeg('-ss', f'{ini:.3f}', '-t', f'{ts[-1][0] - ini + 1:.3f}', '-i', str(video), '-an', '-vf', f"select='{pega}',{escala}",
                   '-fps_mode', 'vfr', '-q:v', '5', f'{tmp}/%05d.jpg')
            for (t, n), f in zip(ts, sorted(Path(tmp).glob('*.jpg')), strict=True):
                shutil.move(f, destino / f'c{n}-{t:.2f}.jpg')
    _paralelo(lote, range(int((cenas[-1]['fim'] if cenas else 0) // 30) + 1), 4)
    e = ler_json(arq)
    for c in e['cenas']:
        c['fotos'] = [f"fotos/c{c['n']}-{t:.2f}.jpg" for t in tempos.get(c['n'], [])]
    gravar_json(arq, e)
    return sum(map(len, tempos.values()))


def _tira(video: Path, tempos: list[float], base: Path, corte: str = '') -> Path:
    """Os quadros lado a lado, numa imagem só: é assim que se vê um movimento rápido."""
    qs = [_quadro(video, t, base.with_name(f'{base.name}-{k}.jpg'), 560, corte) for k, t in enumerate(tempos)]
    destino = base.with_name(f'{base.name}.jpg')
    if len(qs) == 1:
        return qs[0]
    ffmpeg(*(x for q in qs for x in ('-i', str(q))), '-filter_complex',
           ''.join(f'[{k}]pad=iw+8:ih:0:0:white[p{k}];' for k in range(len(qs))) + ''.join(f'[p{k}]' for k in range(len(qs)))
           + f'hstack=inputs={len(qs)}', '-frames:v', '1', '-q:v', '3', str(destino))
    return destino


def _clipe(video: Path, a: float, b: float, destino: Path, corte: str = '') -> Path:
    ffmpeg('-ss', f'{a:.3f}', '-i', str(video), '-t', f'{b - a:.3f}', '-vf', f'{corte}scale=-2:640',
           '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-c:a', 'aac', '-b:a', '64k', str(destino))
    return destino


def _visto(video: Path, a: float, b: float, tmp: Path) -> dict:
    """O trecho [a, b) como vídeo; curto demais, o quadro do meio."""
    if b - a < MIN_VIDEO:
        return _bloco_imagem(_quadro(video, (a + b) / 2, tmp / 'meio.jpg', 640))
    return _bloco_video(_clipe(video, a, b, tmp / 'trecho.mp4'))


def _transcricao_ate(palavras: list[dict], a: float, b: float) -> str:
    antes = [w for w in palavras if w['fim'] <= a + 0.01]
    durante = [w for w in palavras if w['fim'] > a + 0.01 and w['inicio'] < b]
    linhas: list[list[dict]] = []
    for k, w in enumerate(antes):
        if not linhas or w['inicio'] - antes[k - 1]['fim'] >= 0.6 or antes[k - 1]['texto'].rstrip().endswith(FIM_DE_FRASE):
            linhas.append([])
        linhas[-1].append(w)
    texto = '\n'.join(f"[{l[0]['inicio']:.1f} s] " + ' '.join(w['texto'] for w in l) for l in linhas)
    momento = ' '.join(f"{w['texto']}[{w['inicio']:.2f}]" for w in durante) or '(sem fala neste trecho)'
    return (texto + '\n' if texto else '(começo do vídeo)\n') + f'<momento_analisado de="{a:.2f} s" ate="{b:.2f} s">\n{momento}\n</momento_analisado>'


def _paralelo(fazer, lista: list, n: int) -> list:
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(max_workers=n) as ex:
        return list(ex.map(fazer, lista))


def _analisar_trecho(pasta: Path, palavras: list[dict], n: int, a: float, b: float, dur: float) -> list[dict]:
    cache = pasta / 'trechos' / f'{n:03d}.json'
    chave = {'inicio': a, 'fim': b, 'modelo': env('OPENROUTER_MODEL'), 'versao': VERSAO}
    salvo = ler_json(cache)
    if salvo and salvo.get('chave') == chave:
        return salvo['planos']
    video = pasta / 'proxy.mp4'
    with tempfile.TemporaryDirectory() as tmp:
        tmp = Path(tmp)
        conteudo = [{'type': 'text', 'text': f'TRECHO {n + 1}: de {a:.2f} s a {b:.2f} s (o vídeo tem {dur:.1f} s).\n\n'
                                             f'TRANSCRIÇÃO ATÉ O FIM DESTE TRECHO:\n{_transcricao_ate(palavras, a, b)}'}]
        if a > 0.05:
            conteudo += [{'type': 'text', 'text': f'QUADRO DE CONTEXTO ANTERIOR (t={max(a - 0.15, 0):.2f}):'},
                         _bloco_imagem(_quadro(video, a - 0.15, tmp / 'antes.jpg'))]
        conteudo += [{'type': 'text', 'text': f'O TRECHO (o tempo 0 dele é {a:.2f} s do vídeo inteiro; responda em segundos do vídeo inteiro):'},
                     _visto(video, a, b, tmp)]
        r = perguntar(PROMPT_TRECHO, conteudo, ESQUEMA_TRECHO, 4096, 120)
    planos = [p for p in r.get('planos') or [] if isinstance(p, dict)]
    if not planos:
        raise RuntimeError(f'o trecho {n + 1} voltou sem planos')
    tempos = [x[k] for x in planos for k in ('inicio', 'fim')]
    if a > 0.5 and max(tempos) <= (b - a) + 0.3 and min(tempos) < a - 0.3:  # respondeu no tempo do clipe
        for p in planos:
            p['inicio'], p['fim'] = p['inicio'] + a, p['fim'] + a
    gravar_json(cache, {'chave': chave, 'planos': planos})
    return planos


def _cenas(trechos: list[tuple[float, float]], resultados: list[list[dict]], palavras: list[dict], dur: float) -> list[dict]:
    """Os planos de cada trecho em sequência, contíguos; só os jump cuts do ator se juntam (cada corte é uma cena)."""
    cenas: list[dict] = []
    for (a, b), planos in zip(trechos, resultados):
        planos = sorted(planos, key=lambda p: p['inicio'])
        for k, p in enumerate(planos):
            ini = a if k == 0 else max(min(p['inicio'], b), a)
            fim = b if k == len(planos) - 1 else max(min(p['fim'], b), ini)
            if fim - ini < 0.1 and cenas:
                cenas[-1]['fim'] = fim
                continue
            nova = {'disposicao': p['disposicao'], 'ini': ini, 'fim': fim, 'insert': (p.get('aparece') or '').strip()}
            for campo in ('texto_na_tela', 'entrada', 'destaque', 'sons'):
                v = (p.get(campo) or '').strip()
                if v and not (campo == 'entrada' and v.lower().startswith('corte seco')):
                    nova[campo] = [v] if campo == 'texto_na_tela' else v
            ant = cenas[-1] if cenas else None
            if ant and ant['disposicao'] == nova['disposicao'] == 'full-ator' and not nova.get('texto_na_tela') and not ant.get('texto_na_tela'):
                ant['fim'] = fim
            else:
                cenas.append(nova)
    if cenas:
        cenas[0]['ini'], cenas[-1]['fim'] = 0.0, dur
    for n, c in enumerate(cenas, 1):
        c['n'] = n
        c['ini'], c['fim'] = round(c['ini'], 3), round(c['fim'], 3)
        c['duracao'] = round(c['fim'] - c['ini'], 3)
        c['fala'] = ' '.join(w['texto'] for w in palavras if c['ini'] - 0.01 <= w['inicio'] < c['fim'] - 0.01)
        if c['disposicao'] == 'full-ator' and not c.get('texto_na_tela'):
            c.pop('insert', None)
    return [{'n': c.pop('n'), 'fala': c.pop('fala'), **c} for c in cenas]


def decupar(id: str) -> None:
    arq = colecao_de(id) / f'{id}.json'
    pasta = colecao_de(id) / id
    e = ler_json(arq)
    original = next(pasta.glob('original.*'))
    dur = e['duracao']
    passo = None
    try:
        _estado(id, estado='analisando', erro=None, pid=os.getpid())
        for passo in PASSOS:
            _estado(id, passo=passo, feitos=0, total=0)
            t = time.time()
            if passo == 'proxy' and not (pasta / 'proxy.mp4').exists():
                tmp = pasta / 'proxy.tmp.mp4'
                ffmpeg('-i', str(original), '-vf', "scale='if(gt(iw,ih),-2,720)':'if(gt(iw,ih),720,-2)'", '-c:v', 'libx264',
                       '-preset', 'veryfast', '-crf', '23', '-force_key_frames', 'expr:gte(t,n_forced*0.5)',
                       '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', str(tmp))
                tmp.replace(pasta / 'proxy.mp4')
                _quadro(pasta / 'proxy.mp4', min(1.0, dur / 2), pasta / 'miniatura.jpg', 640)
            elif passo == 'transcricao' and not (pasta / 'palavras.json').exists():
                audio = pasta / 'audio.wav'
                try:
                    extrair_audio(original, audio)
                    gravar_json(pasta / 'palavras.json', {'motor': 'elevenlabs', 'palavras': transcrever(audio)})
                finally:
                    audio.unlink(missing_ok=True)
            elif passo == 'cortes' and not (pasta / 'cortes.json').exists():
                from scenedetect import AdaptiveDetector, detect
                cortes = [round(x.seconds, 3) for x, _ in detect(str(pasta / 'proxy.mp4'), AdaptiveDetector())][1:]
                gravar_json(pasta / 'cortes.json', {'cortes': [c for c in cortes if 0.05 < c < dur - 0.05]})
            elif passo == 'trechos':
                palavras = ler_json(pasta / 'palavras.json')['palavras']
                bordas = [0.0, *ler_json(pasta / 'cortes.json')['cortes'], dur]
                trechos = [(x, y) for x, y in zip(bordas, bordas[1:]) if y - x > 0.02]
                feitos = [0]

                def um(n_ab):
                    n, (a, b) = n_ab
                    for tentativa in (1, 2):
                        try:
                            r = _analisar_trecho(pasta, palavras, n, a, b, dur)
                            break
                        except RuntimeError as x:
                            if tentativa == 2 or 'crédito' in str(x):
                                raise
                    feitos[0] += 1
                    _estado(id, feitos=feitos[0], total=len(trechos))
                    return r
                _estado(id, total=len(trechos))
                resultados = _paralelo(um, list(enumerate(trechos)), PARALELO)
                e = ler_json(arq)
                e['cenas'] = _cenas(trechos, resultados, palavras, dur)
                gravar_json(arq, e)
            elif passo == 'inserts':
                e = ler_json(arq)
                blocos = [c for c in e['cenas'] if c['disposicao'] != 'full-ator']
                feitos = [0]

                def ver(c):
                    try:
                        with tempfile.TemporaryDirectory() as tmp:
                            visto = _visto(pasta / 'proxy.mp4', c['ini'], c['fim'], Path(tmp))
                            r = perguntar(PROMPT_INSERT.format(duracao=c['fim'] - c['ini']),
                                          [{'type': 'text', 'text': f"Visto antes, em pedaços: {c.get('insert') or '—'}"}, visto],
                                          ESQUEMA_INSERT, 2000, 120)
                        novo = (r.get('aparece') or '').strip()
                    except RuntimeError as x:
                        if 'crédito' in str(x):
                            raise
                        traceback.print_exc()
                        novo = ''
                    feitos[0] += 1
                    _estado(id, feitos=feitos[0], total=len(blocos))
                    return c['n'], novo
                _estado(id, total=len(blocos))
                vistos = dict(_paralelo(ver, blocos, 3))
                e = ler_json(arq)
                for c in e['cenas']:
                    if vistos.get(c['n']):
                        c['insert'] = vistos[c['n']]
                gravar_json(arq, e)
            elif passo == 'inserir':
                inserir(id, forcar=True)
            elif passo == 'quadros':
                e = ler_json(arq)
                (pasta / 'quadros').mkdir(exist_ok=True)
                for c in e['cenas']:
                    _quadro(pasta / 'proxy.mp4', (c['ini'] + c['fim']) / 2, pasta / 'quadros' / f"p{c['n']}.jpg")
                    c['quadro'] = f"quadros/p{c['n']}.jpg"
                gravar_json(arq, e)
                fotos(id)
                roteiro(id)
            print(f'  ✓ {ROTULOS[passo]:<22}{time.time() - t:6.1f} s', flush=True)
        _estado(id, estado='pronto', passo=None, feitos=0, total=0)
    except BaseException as x:  # noqa: BLE001 — vira a mensagem do exemplo, que o app mostra
        traceback.print_exc()
        _estado(id, estado='erro', erro=f'{ROTULOS.get(passo, passo or "início")}: {str(x).strip()[:300] or x.__class__.__name__}')
        raise SystemExit(1)


# ---------------------------------------------------------------- a edição de cada cena (como foi montada)

PROMPT_EDICAO = """Você é editor de vídeo e explica a outro editor, que não viu o vídeo, o INSERT de uma cena: o material que aparece
enquanto o apresentador fala. Com a sua explicação ele precisa conseguir encontrar ou recriar aquele material e montá-lo igual.

Você recebe a transcrição do vídeo, a fala desta cena, a cena em vídeo com áudio e duas tiras de quadros, lidas da esquerda
para a direita: a ENTRADA (o primeiro quadro é o fim da cena anterior; os outros são o primeiro meio segundo, bem de perto) e a
CENA INTEIRA. O vídeo é visto devagar e perde os movimentos rápidos: para a entrada e a saída, confie nas tiras.

Fale SÓ do insert. Não descreva o apresentador, os gestos dele, o cenário, a legenda, nem diga que a tela é dividida: isso já se
sabe. Não diga "a cena" nem "corte seco"; comece pelo próprio material ("O terminal do Claude Code…").

paragrafo: a explicação, corrida e calma, como quem conta em voz alta. Passe por estes pontos, só pelos que existirem:
- O que é, exatamente, e de onde veio: que site, app ou programa, que página ou tela dele, o que está aberto ali (nomes,
  títulos e comandos que dá para ler). Se você está deduzindo a origem, diga "parece".
- O que acontece nele, passo a passo, e em que palavra da fala: o que é digitado, clicado, selecionado, rolado, o que surge.
- Como ele se liga à fala: o que ele prova, mostra ou ilustra do que está sendo dito.
- Como foi feito, para refazer: gravação de tela (de quem fazendo o quê), print, filmagem ou motion; como está montado (card
  flutuando ou tela cheia, sobre que fundo); se há zoom, em quê; se são duas ou mais mídias, como uma troca pela outra.
- Se for um motion: os elementos dele, a ordem em que aparecem, como cada um se move e como termina.
O tamanho é o que o insert pede: um print parado cabe em duas ou três frases; uma sequência com várias coisas pode ter um
parágrafo grande. Não encha: não diga o que NÃO acontece, não elogie, não repita a fala inteira.

entrada: uma frase curta sobre como a mídia entra na tela (e como sai, se não for um simples corte). Ex.: "Sobe de trás da linha
da divisão e assenta." Vazio se ela só aparece, sem movimento.

sons: os efeitos que você OUVE com clareza no áudio, além da voz e da trilha, cada um com a palavra em que toca. Ex.:
"teclado enquanto o comando é digitado". Lista vazia se não ouve nenhum: movimento na tela não quer dizer que há som.

Escreva simples e concreto, no presente, sem porcentagens, sem segundos e sem termos técnicos de animação.

Compare os quadros das tiras um a um antes de escrever. Os enganos mais comuns:
- Dizer que o card já entra parado. Veja a borda de cima dele em cada quadro da ENTRADA: se muda, ele sobe, desce ou cresce.
- Dizer que ele vem de um lado. Só se ele aparece cortado na borda; se surge no lugar, ganhando nitidez, ele surge.
- Inventar ou perder um zoom. Siga a MEDIDA que vem junto, feita no computador: ela diz se o conteúdo cresceu. Olhe a tira para
  ver qual zoom é: o card inteiro cresce, ou só o conteúdo cresce dentro da moldura parada. Se a medida diz que não cresceu,
  não existe zoom: o que se move está rolando ou subindo.
- Tomar a legenda por título. A legenda é a palavra branca que troca a cada instante acompanhando a fala: ignore-a.
- Dizer que uma mídia corta para a outra quando uma empurra a outra. Procure um quadro com as duas na tela.

Exemplo de paragrafo (de outro vídeo): "A caixa de entrada do Gmail, no navegador, com um e-mail de cliente aberto pedindo um
orçamento. Em «responde sozinho», o cursor clica em Responder e o texto da resposta vai se escrevendo linha por linha, sem
ninguém digitar: é a prova de que o agente faz o trabalho dele. Para refazer, basta gravar a tela do Gmail com o agente
respondendo a um e-mail de teste, fechada na conversa, sem a barra do navegador, e pôr a gravação num card de cantos
arredondados sobre um degradê escuro de verde para preto."
"""

ESQUEMA_EDICAO = {'title': 'edicao', 'type': 'object', 'additionalProperties': False, 'required': ['paragrafo', 'entrada', 'sons'],
                  'properties': {'paragrafo': {'type': 'string'}, 'entrada': {'type': 'string'},
                                 'sons': {'type': 'array', 'items': {'type': 'string'}}}}
def _medida(video: Path, a: float, b: float, parte: float) -> str:
    """O zoom, medido: quanto o conteúdo cresceu entre os quadros (pontos iguais achados nos dois). Ao olho, e ao modelo, um
    zoom dentro do card se confunde com o texto rolando."""
    import cv2
    import numpy as np
    cap, sift = cv2.VideoCapture(str(video)), cv2.SIFT_create(3000)

    def pontos(t: float):
        cap.set(cv2.CAP_PROP_POS_MSEC, t * 1000)
        ok, img = cap.read()
        return sift.detectAndCompute(cv2.cvtColor(img[:int(img.shape[0] * parte)], cv2.COLOR_BGR2GRAY), None) if ok else ((), None)

    def passo(x, y):
        if x[1] is None or y[1] is None or min(len(x[0]), len(y[0])) < 20:
            return None
        pares = [m[0] for m in cv2.BFMatcher().knnMatch(x[1], y[1], k=2) if len(m) == 2 and m[0].distance < 0.7 * m[1].distance]
        if len(pares) < 20:
            return None
        m, bons = cv2.estimateAffinePartial2D(np.float32([x[0][p.queryIdx].pt for p in pares]),
                                              np.float32([y[0][p.trainIdx].pt for p in pares]), ransacReprojThreshold=3)
        return float(np.hypot(m[0, 0], m[1, 0])) if m is not None and bons.sum() >= 20 else None

    ini = a + min(0.6, (b - a) * 0.4)
    vistos = [pontos(ini + (b - 0.12 - ini) * k / 4) for k in range(5)]
    cap.release()
    passos = [p for p in map(passo, vistos, vistos[1:]) if p]
    if not passos:
        return 'MEDIDA: não deu para medir o zoom (a mídia muda demais).'
    total = float(np.prod(passos))
    if total >= 1.06:
        return f'MEDIDA: depois da entrada, o conteúdo cresce {total:.2f}× ({"mais no começo" if passos[0] - 1 > (total - 1) / 2 else "aos poucos"}): há zoom.'
    if total >= 1.012:
        return 'MEDIDA: depois da entrada, o conteúdo cresce só um pouquinho, devagar: um zoom quase imperceptível.'
    if total <= 0.95:
        return f'MEDIDA: depois da entrada, o conteúdo encolhe ({total:.2f}×): a imagem se afasta.'
    return 'MEDIDA: depois da entrada, o conteúdo não cresce: não há zoom.'


SO_O_INSERT = {'dividida-50-50': 0.54, 'dividida-70-30': 0.74}  # nas divididas, o modelo só vê a parte de cima


def ritmo(e: dict) -> str:
    """O ritmo do vídeo, contado (sem modelo): quantas cenas, quanto duram e quanto do tempo é de cada disposição."""
    cenas = [c for c in e['cenas'] if c.get('duracao')]
    total = sum(c['duracao'] for c in cenas) or 1
    durs = sorted(c['duracao'] for c in cenas)
    nomes, soma = disposicoes(), {}
    for c in cenas:
        n, d = soma.get(c['disposicao'], (0, 0))
        soma[c['disposicao']] = (n + 1, d + c['duracao'])
    v = lambda x: f'{x:.1f}'.replace('.', ',')  # noqa: E731
    return (f'{len(cenas)} cenas em {total:.0f} s: uma troca a cada {v(total / len(cenas))} s (mediana {v(durs[len(durs) // 2])} s, '
            f'da mais curta, {v(durs[0])} s, à mais longa, {v(durs[-1])} s). '
            + ' · '.join(f'{nomes.get(k, k)} {100 * d / total:.0f}% do tempo ({n})' for k, (n, d) in sorted(soma.items(), key=lambda x: -x[1][1])))


def edicao(id: str, so: list[int] | None = None) -> None:
    """O insert de cada cena explicado para refazer: `insert` (o parágrafo), `entrada` e `sons`. Full ator fica sem nada. O
    que havia antes vai para `<id>/antes-edicao.json`; cena corrigida pelo criador só é refeita se pedida pelo número."""
    arq, pasta = colecao_de(id) / f'{id}.json', colecao_de(id) / id
    e = ler_json(arq)
    if not (pasta / 'antes-edicao.json').exists():
        gravar_json(pasta / 'antes-edicao.json', e)
    palavras = ler_json(pasta / 'palavras.json')['palavras']
    video = pasta / 'proxy.mp4'
    tudo = ' '.join(w['texto'] for w in palavras)

    def uma(c: dict):
        a, b = c['ini'], c['fim']
        parte = SO_O_INSERT.get(c['disposicao'], 1)
        corte = f'crop=iw:ih*{parte}:0:0,'
        dita = ' '.join(w['texto'] for w in palavras if a - 0.05 <= w['inicio'] < b)
        with tempfile.TemporaryDirectory() as tmp:
            blocos = [{'type': 'text', 'text': f'Transcrição do vídeo: {tudo}\n\nA fala desta cena: {dita or "—"}\n\n{_medida(video, a, b, parte)}'}]
            if b - a >= MIN_VIDEO:
                blocos += [{'type': 'text', 'text': 'A cena em vídeo, com o áudio:'}, _bloco_video(_clipe(video, a, b, Path(tmp) / 'cena.mp4', corte))]
            n = max(4, min(16, round((b - a) * 4)))
            for rotulo, tempos in (('ENTRADA', [max(a - 0.06, 0), *(a + 0.03 + k * 0.07 for k in range(8))]),
                                   ('CENA INTEIRA', [a + 0.03 + (b - a - 0.08) * k / (n - 1) for k in range(n)])):
                for k in range(0, len(tempos), 6):
                    blocos += [{'type': 'text', 'text': rotulo + (' (continua)' if k else '')},
                               _bloco_imagem(_tira(video, [t for t in tempos[k:k + 6] if t < b], Path(tmp) / f'{rotulo[:4]}{k}', corte))]
            return c['n'], perguntar(PROMPT_EDICAO, blocos, ESQUEMA_EDICAO, 6000, 180, 'medium')

    def fazer(c: dict) -> bool:
        return c['n'] in so if so else not c.get('editado')

    feitas = dict(_paralelo(uma, [c for c in e['cenas'] if c['disposicao'] != 'full-ator' and fazer(c)], 8))
    e = ler_json(arq)
    for c in e['cenas']:
        r = feitas.get(c['n']) or {}
        if r.get('paragrafo') or (c['disposicao'] == 'full-ator' and fazer(c)):
            for k in ('insert', 'entrada', 'sons', 'destaque', 'texto_na_tela'):
                c.pop(k, None)
            c |= {k: v for k, v in (('insert', (r.get('paragrafo') or '').strip()), ('entrada', (r.get('entrada') or '').strip()),
                                    ('sons', r.get('sons'))) if v}
    e['ritmo'] = ritmo(e)
    gravar_json(arq, e)
    roteiro(id)


# ---------------------------------------------------------------- as cenas da Calibragem em que um vídeo novo se baseia

PROMPT_MODELOS = """Você ajuda um editor a montar um vídeo novo no estilo de vídeos já aprovados. Ele tem as cenas do vídeo novo (o que é
dito e o que deve aparecer) e uma biblioteca de cenas prontas. Para cada cena nova, escolha até 3 cenas da biblioteca que servem
de MODELO VISUAL: o que se copia é como mostrar, encaixar e animar, não o assunto.

Escolha pela mesma situação, nesta ordem: o mesmo papel da frase (abrir com uma promessa, dizer o nome de uma ferramenta, provar,
listar, comparar, dar um preço, dar uma opinião, chamar para a ação) com o mesmo tipo de material (gravação de tela, print de
página, b-roll filmado, motion, lettering); depois a mesma disposição da tela; depois uma duração parecida. Prefira modelos de
vídeos diferentes, e não repita o mesmo modelo em cenas vizinhas. Menos é melhor: um modelo certo vale mais que três mais ou menos.
Se nada se parece de verdade, devolva a lista vazia para aquela cena.

Em cada modelo, `copiar` diz em uma ou duas frases, em português simples, o que o editor deve repetir dele na cena nova: o tipo de
material, o que nele acontece, como encaixa e entra, e se tem zoom. Só o que está escrito na biblioteca; não invente."""

ESQUEMA_MODELOS = {'title': 'modelos', 'type': 'object', 'additionalProperties': False, 'required': ['cenas'], 'properties': {
    'cenas': {'type': 'array', 'items': {'type': 'object', 'additionalProperties': False, 'required': ['n', 'modelos'], 'properties': {
        'n': {'type': 'integer'}, 'modelos': {'type': 'array', 'items': {
            'type': 'object', 'additionalProperties': False, 'required': ['codigo', 'copiar'],
            'properties': {'codigo': {'type': 'string'}, 'copiar': {'type': 'string'}}}}}}}}}


def _folha(modelos: list[dict], destino: Path) -> None:
    """As fotos dos modelos de uma cena numa imagem só: uma linha por modelo, o código em cima, a entrada e o resto da cena."""
    import cv2
    import numpy as np
    linhas = []
    for m in modelos:
        fs = m['fotos'] if len(m['fotos']) <= 7 else m['fotos'][:3] + [m['fotos'][3 + round(k * (len(m['fotos']) - 4) / 3)] for k in range(4)]
        imgs = [cv2.imread(str(f)) for f in fs]
        alt = 420 if imgs[0].shape[0] > imgs[0].shape[1] else 200
        imgs = [cv2.copyMakeBorder(cv2.resize(i, (round(i.shape[1] * alt / i.shape[0]), alt)), 0, 0, 0, 6, cv2.BORDER_CONSTANT, value=(255, 255, 255)) for i in imgs]
        titulo = np.full((34, sum(i.shape[1] for i in imgs), 3), 255, np.uint8)
        cv2.putText(titulo, m['codigo'].replace('·', ' '), (4, 25), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 0, 0), 2)
        linhas.append(np.vstack([titulo, np.hstack(imgs)]))
    larg = max(x.shape[1] for x in linhas)
    cv2.imwrite(str(destino), np.vstack([cv2.copyMakeBorder(x, 0, 0, 0, larg - x.shape[1], cv2.BORDER_CONSTANT, value=(255, 255, 255)) for x in linhas]))


def modelos(slug: str, so: list[int] | None = None) -> str:
    """Para cada cena de um projeto com insert, até 3 cenas da Calibragem para se basear: o que copiar de cada uma (no texto
    devolvido e em `modelos/modelos.md`) e as fotos delas (`modelos/c<N>.jpg`). Uma chamada ao modelo por lote de cenas, em paralelo."""
    from motor.projeto import Projeto, efetiva
    p = Projeto(BIBLIOTECA.parent / 'projetos' / slug)
    ws, cenas = p['palavras']['palavras'], p['cenas']['cenas']
    pos, tempo = {w['id']: i for i, w in enumerate(ws)}, p.tempo()
    novas = []
    for n, (c, (ini, fim)) in enumerate(zip(cenas, tempo.das_cenas(cenas)), 1):
        ef = efetiva(c)
        if ini is None or ef['disposicao'] == 'full-ator' or (so and n not in so):
            continue
        a, b = (pos[x] for x in c['palavras'])
        fala = ' '.join(w['texto'] for w in ws[a:b + 1] if tempo.da_palavra(w['id']) is not None)
        novas.append((n, f"cena {n} | {ef['disposicao']} | {fim - ini:.1f} s | \"{fala}\" | deve aparecer: {ef.get('aparece') or '—'}", fala, ef.get('aparece') or ''))
    vsl = (p['projeto'].get('categoria') or '').lower() == 'vsl'
    por_id = {v['id']: k for k, v in codigos().items() if v.get('tipo') in ('exemplo', 'referencia')}
    acervo, linhas = {}, []
    for col in COLECOES:
        for f in sorted((BIBLIOTECA / col).glob('*.json')):
            e = ler_json(f)
            if ((e.get('categoria') == 'VSL') != vsl) or (e.get('analise') or {}).get('estado', 'pronto') != 'pronto' or f.stem not in por_id:
                continue
            for c in e['cenas']:
                fs = [f.with_suffix('') / x for x in c.get('fotos') or []]
                if c['disposicao'] == 'full-ator' or not fs:
                    continue
                cod = f"{por_id[f.stem]}·p{c['n']}"
                extra = ' | '.join(f'{r}: {c[k]}' for r, k in (('entrada', 'entrada'), ('destaque', 'destaque'), ('preset', 'preset')) if c.get(k))
                acervo[cod] = {'codigo': cod, 'fotos': [x for x in fs if x.exists()], 'disposicao': c['disposicao'], 'preset': c.get('preset')}
                linhas.append(f"{cod} | {c['disposicao']} | {c.get('duracao') or 0:.1f} s | \"{c['fala']}\" | {c.get('aparece') or ''} | {(c.get('insert') or '')[:200 if vsl else 420]} | {extra}")
    if not novas or not linhas:
        return 'Nenhuma cena com insert no projeto, ou nenhuma cena na Calibragem desta categoria.'

    def lote(grupo: list) -> list[dict]:
        return perguntar(PROMPT_MODELOS, 'BIBLIOTECA\n' + '\n'.join(linhas) + '\n\nCENAS NOVAS\n' + '\n'.join(x[1] for x in grupo),
                         ESQUEMA_MODELOS, 2500 + 400 * len(grupo), 180).get('cenas') or []
    # a biblioteca vai inteira em cada chamada (numa VSL, é quase todo o custo): o 1º lote sozinho, para os outros a lerem do
    # cache do modelo, que custa um décimo
    tam = 30 if vsl else 10
    lotes = [novas[k:k + tam] for k in range(0, len(novas), tam)]
    achados = {r['n']: r['modelos'] for l in [lote(lotes[0]), *_paralelo(lote, lotes[1:], 6)] for r in l}
    pasta = p.pasta / 'modelos'
    pasta.mkdir(exist_ok=True)
    blocos = {int(m[1]): m[0].strip() for m in re.finditer(r'^## Cena (\d+)\n.*?(?=^## Cena |\Z)', (pasta / 'modelos.md').read_text(), re.S | re.M)} if so and (pasta / 'modelos.md').exists() else {}
    for n, _, fala, aparece in novas:
        ms = [{**acervo[m['codigo']], 'copiar': m['copiar']} for m in achados.get(n, []) if acervo.get(m['codigo'], {}).get('fotos')][:3]
        (pasta / f'c{n}.jpg').unlink(missing_ok=True)
        if ms:
            _folha(ms, pasta / f'c{n}.jpg')
        blocos[n] = '\n'.join([f'## Cena {n}', f'"{fala}" → {aparece or "—"}',
                               *(f"- {m['codigo']} ({m['disposicao']}{', ' + m['preset'] if m['preset'] else ''}): {m['copiar']}" for m in ms),
                               f'Fotos: projetos/{slug}/modelos/c{n}.jpg' if ms else '- nada parecido na Calibragem'])
    texto = '\n\n'.join(blocos[n] for n in sorted(blocos)) + '\n'
    (pasta / 'modelos.md').write_text(texto, encoding='utf-8')
    return '\n\n'.join(blocos[x[0]] for x in novas)


def main_decupar(args: list[str]) -> None:
    def opcao(nome: str, padrao=None):
        if nome in args:
            k = args.index(nome)
            v = args[k + 1]
            del args[k:k + 2]
            return v
        return padrao
    id = opcao('--id')
    nome = opcao('--nome')
    categoria = opcao('--categoria', 'Reels')
    colecao = 'referencias' if '--referencia' in args else 'exemplos'
    args = [a for a in args if a != '--referencia']
    if not id:
        if len(args) != 1 or not Path(args[0]).is_file():
            raise SystemExit('Uso: calibragem.py decupar <vídeo> [--nome N] [--categoria Reels|Ad|VSL] [--referencia]')
        video = Path(args[0])
        id = novo_exemplo(video, nome or video.stem, categoria, colecao)
        print(f'{id}: criado', flush=True)
    decupar(id)
    print(f'{id}: pronto', flush=True)


def main() -> None:
    args = sys.argv[1:]
    if args[:1] == ['decupar']:
        return main_decupar(args[1:])
    if args[:1] == ['edicao'] and len(args) > 1:
        edicao(args[1], [int(n) for n in args[2:]])
        return print(f'{args[1]}: a edição das cenas gravada')
    if args[:1] == ['fotos'] and len(args) == 2:
        for i in sorted(f.stem for c in COLECOES for f in (BIBLIOTECA / c).glob('*.json')) if args[1] == 'todos' else [args[1]]:
            print(f'{i}: {fotos(i)} fotos', flush=True)
        return None
    if args[:1] == ['modelos'] and len(args) > 1:
        return print(modelos(args[1], [int(n) for n in args[2:]]))
    if args[:1] == ['transicoes']:
        transicoes_md(args[1] if len(args) > 1 else None)
        return print('transicoes-<categoria>.md gravados em biblioteca/exemplos/')
    forcar = '--forcar' in args
    args = [a for a in args if a != '--forcar']
    if len(args) != 2 or args[0] not in ('inserir', 'roteiro'):
        raise SystemExit(__doc__)
    ids = sorted(f.stem for c in COLECOES for f in (BIBLIOTECA / c).glob('*.json')) if args[1] == 'todos' else [args[1]]
    for i in ids:
        if not (colecao_de(i) / f'{i}.json').exists():
            raise SystemExit(f'{i} não existe em biblioteca/exemplos/ nem em biblioteca/referencias/.')
        if args[0] == 'inserir':
            print(f'{i}: {inserir(i, forcar)} cena(s) reescrita(s)')
        else:
            roteiro(i)
            print(f'{i}: roteiro.md gravado')


if __name__ == '__main__':
    main()
