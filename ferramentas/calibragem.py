# /// script
# requires-python = ">=3.11"
# dependencies = ["scenedetect>=0.7.1", "opencv-python-headless", "httpx"]
# ///
"""Os exemplos da Calibragem (`biblioteca/exemplos/<id>.json`), no formato da direção do criador:

    [Canto: o que inserir — que tipo de insert cabe ali e por quê
    Mídia usada: Buraco negro no MacBook (BAN-733)
    Preset: PRE-11]
    0.0s: "Isso aí está horrível."

    uv run ferramentas/calibragem.py decupar <vídeo> [--nome N] [--categoria Reels|Ad|VSL] [--estilo E] [--referencia]   um vídeo vira exemplo (ou referência)
    uv run ferramentas/calibragem.py decupar --id <id>             retoma (o app dispara assim; o feito é reaproveitado)
    uv run ferramentas/calibragem.py inserir <id>|todos [--forcar]   reescreve o "o que inserir" de cada cena (o modelo do .env)
    uv run ferramentas/calibragem.py descrever <id>|todos            o insert em uma ou duas frases e o tipo (`mostra`), do que já está anotado
    uv run ferramentas/calibragem.py estilos                         os estilos de edição cadastrados e quantos vídeos ensinam cada um
    uv run ferramentas/calibragem.py estilo <id> [Reels|Ad|VSL]      um estilo: o que é, as cenas dele e as proporções medidas nos vídeos
    uv run ferramentas/calibragem.py favoritas [tipo] [Reels|Ad|VSL] [--estilo E]  as cenas favoritas e aprovadas, por tipo (o que a edição lê)
    uv run ferramentas/calibragem.py ver REF-65·p9 …                 a cena numa tira de quadros, para assistir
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
from motor.biblioteca import ESTILO_ADS, ESTILO_PADRAO, codigos, estilo_da, estilo_de, estilos, motivos  # noqa: E402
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
    """O nome de cada cena: as disposições do catálogo e as que os estilos criaram."""
    return {c['id']: c['nome'] for e in estilos() for c in e['cenas']} | {
        d['id']: d['nome'] for d in catalogo()['formatos']['9:16']['disposicoes']}


def do_estilo(id: str) -> dict:
    e = next((x for x in estilos() if x['id'] == id), None)
    if not e:
        raise SystemExit(f'O estilo {id} não existe. Cadastrados: {", ".join(x["id"] for x in estilos())}.')
    return e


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
    for rot, v in (('Mostra', TIPOS.get(c.get('mostra'))), ('Preset', c.get('preset')), ('Ref', ref)):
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
    texto = f"# {e['nome']}\n\n" + '\n\n'.join(bloco(c, ref and f"{ref}·p{c['n']}", nomes) for c in e['cenas']) + '\n'
    (colecao_de(id) / id).mkdir(exist_ok=True)
    (colecao_de(id) / id / 'roteiro.md').write_text(texto, encoding='utf-8')


# ---------------------------------------------------------------- as transições especiais marcadas (o que a direção lê)

CATEGORIAS = ('Reels', 'Ad', 'VSL')


def _palavras(texto: str, n: int, fim: bool = False) -> str:
    ws = (texto or '').split()
    if len(ws) <= n:
        return ' '.join(ws)
    return '… ' + ' '.join(ws[-n:]) if fim else ' '.join(ws[:n]) + ' …'


def transicoes_md(categoria: str | None = None, estilo: str = ESTILO_PADRAO) -> None:
    """`exemplos/transicoes-<categoria>.md`: os cortes especiais marcados na aba Transições da Calibragem (o campo
    `transicao: {codigo, motivo}` de uma cena = a entrada dela), nos exemplos (REF) e nas referências (VID, marcadas pelo
    criador: o gosto dele), agrupados por motivo. Cada caso: a frase que sai ‖ a frase que entra, a transição e a cena.
    No topo, a densidade (quantos cortes, quantos especiais). Sem categoria, as três. Um estilo que não é o da
    categoria (Ad: ads; o resto: facecam) tem o seu arquivo: `transicoes-<categoria>-<estilo>.md`."""
    for cat in [categoria] if categoria else CATEGORIAS:
        regs = codigos()
        cod_de = {(v['tipo'], v['id']): k for k, v in regs.items()}
        nomes_mot = {m['id']: m['nome'] for m in motivos()}
        grupos: dict[str | None, list[str]] = {}
        cortes = especiais = videos = 0
        for pasta, (_, tipo) in COLECOES.items():
            for f in sorted((BIBLIOTECA / pasta).glob('*.json')):
                e = ler_json(f, {}) or {}
                if (e.get('categoria') or 'Reels') != cat or estilo_de(e) != estilo or not e.get('cenas') or e.get('arquivado'):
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
        (EXEMPLOS / f'transicoes-{cat}{"" if estilo == estilo_da(cat) else "-" + estilo}.md').write_text('\n'.join(linhas), encoding='utf-8')


# ---------------------------------------------------------------- decupar um vídeo (do 19: calibragem.py analisar)

PASSOS = ['proxy', 'transcricao', 'cortes', 'trechos', 'inserts', 'inserir', 'quadros']
ROTULOS = {'proxy': 'proxy', 'transcricao': 'transcrição', 'cortes': 'cortes de cena', 'trechos': 'análise dos trechos',
           'inserts': 'os inserts inteiros', 'inserir': 'o que inserir', 'quadros': 'quadros e roteiro'}
VERSAO = 1  # muda quando o prompt muda: os trechos guardados com outra são refeitos
PARALELO = 2
MIN_VIDEO = 1.0  # abaixo disso o modelo recusa o vídeo: vai o quadro do meio
ALTURA_QUADRO = 384
FIM_DE_FRASE = ('.', '?', '!', '…')

# como o modelo reconhece cada disposição do catálogo (uma cena criada num estilo vale pelo `o_que_e` escrito no cadastro)
COMO_RECONHECER = {
    'full-ator': 'o apresentador ocupa a tela, com ou sem texto por cima. Zoom ou reenquadramento nele continua full-ator.',
    'dividida-50-50': 'o material em cima e o apresentador embaixo, meio a meio.',
    'dividida-70-30': 'o material nos ~70% de cima e o apresentador numa faixa embaixo.',
    'caixa': 'o material na tela toda e o apresentador numa caixa/janela por cima.',
    'canto': 'o material na tela toda e o apresentador recortado (sem o fundo) num canto.',
    'insert-tela-cheia': 'o material na tela toda, sem o apresentador: material REAL (gravação de tela, site, app, print, foto, filmagem) ou uma peça gráfica ANIMADA produzida para o vídeo (logo animado, mockup estilizado, texto e formas animadas, infográfico, um nome escrito sozinho); o "aparece" diz qual.',
    'comentario': 'o card de comentário de um seguidor (foto, nome, curtidas) sobre o material, com o apresentador respondendo.',
}

PROMPT_TRECHO = """Você analisa um vídeo JÁ EDITADO de um criador de conteúdo (Reels vertical, anúncio ou VSL) para descobrir
como ele foi dirigido visualmente: o que aparece na tela em cada momento da fala.

Você recebe UM trecho entre dois cortes de cena: a transcrição do começo do vídeo até o fim deste trecho (o que é dito
durante o trecho vem entre <momento_analisado>, com o tempo de cada palavra), um quadro logo antes como contexto e o
trecho em VÍDEO com áudio (o tempo 0 dele é o início do trecho).

DISPOSIÇÕES (uma por plano; os planos cobrem o trecho inteiro, sem buracos):
@@CENAS@@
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


def _prompt_trecho(estilo: dict) -> str:
    padrao = {d['id']: d['o_que_e'] for d in catalogo()['formatos']['9:16']['disposicoes']}
    linhas = []
    for c in estilo['cenas']:
        como = COMO_RECONHECER.get(c['id'])
        if not como:
            como = f"{c['nome']}. {c['o_que_e']}"
        elif c['o_que_e'] and c['o_que_e'] != padrao.get(c['id']):  # o criador descreveu a cena deste estilo
            como += f" Neste estilo: {c['o_que_e']}"
        linhas.append(f"- {c['id']}: {como}")
    sobre = f"O ESTILO deste vídeo é {estilo['nome']}. {estilo['descricao']}\n\n" if estilo['id'] not in (ESTILO_PADRAO, ESTILO_ADS) else ''
    p = PROMPT_TRECHO.replace('DISPOSIÇÕES (', sobre + 'DISPOSIÇÕES (', 1).replace('@@CENAS@@', '\n'.join(linhas))
    if estilo['id'] in (ESTILO_PADRAO, ESTILO_ADS):
        return p
    # num estilo de cena fixa a disposição não muda: o que separa um plano do outro é o que aparece
    return p.replace('devolva mais quando a disposição muda dentro dele.', 'devolva um plano novo cada vez que a disposição muda OU que o material '
                     'na tela é trocado por outro (outra tela, outro vídeo, outro título), mesmo sem corte e com o apresentador no mesmo lugar.')


def _esquema_trecho(estilo: dict) -> dict:
    cenas = [c['id'] for c in estilo['cenas']]
    return {'title': 'trecho', 'type': 'object', 'additionalProperties': False, 'required': ['planos'], 'properties': {
    'planos': {'type': 'array', 'minItems': 1, 'items': {
        'type': 'object', 'additionalProperties': False,
        'required': ['disposicao', 'inicio', 'fim', 'aparece', 'texto_na_tela', 'entrada', 'destaque', 'sons'],
        'properties': {'disposicao': {'type': 'string', 'enum': cenas},
                       'inicio': {'type': 'number'}, 'fim': {'type': 'number'}, 'aparece': {'type': 'string'},
                       'texto_na_tela': {'type': 'string'}, 'entrada': {'type': 'string'}, 'destaque': {'type': 'string'},
                       'sons': {'type': 'string'}}}}}}


# o que uma cena mostra: os grupos da página Referências ("as melhores formas de mostrar o Claude, um app, um site…")
TIPOS = {'claude': 'Claude', 'ia': 'Outras IAs', 'app': 'Apps', 'site': 'Sites', 'github': 'GitHub', 'codigo': 'Código e terminal',
         'posts': 'Posts e notícias', 'pessoas': 'Pessoas e filmagens', 'texto': 'Textos e números', 'motion': 'Motions', 'curso': 'Curso e aulas', 'outro': 'Outros'}

COMO_DESCREVER = """insert: uma ou duas frases curtas (até umas 35 palavras), em português simples: que tipo de insert é (gravação de tela, print,
filmagem, motion, lettering), de que site, app ou programa, e o que se vê nele. Comece pelo material: "Gravação de tela do
app do Claude, com o cursor abrindo a aba Code." Só o insert: nada do apresentador, da legenda, de sons, de como ele entra
ou sai, nem de como refazer. Não cite códigos nem nomes de arquivo, e não invente o que não está dito.

mostra: o que o insert mostra, um só:
- claude: o Claude ou o Claude Code (o app, o site, o terminal com ele, o logo, uma conversa)
- ia: outra IA ou ferramenta de IA (ChatGPT, Codex, Gemini, Lovable, Cursor, Midjourney…) em uso ou o logo dela
- github: um repositório ou página do GitHub
- codigo: código, arquivos, editor ou terminal que não seja o Claude
- app: a interface de um aplicativo, programa ou dashboard, pronto ou feito com IA
- site: um site ou página da web, pronto ou feito com IA
- posts: um post, comentário, vídeo de rede social, notícia ou artigo
- pessoas: uma filmagem ou foto de gente, lugar ou objeto real
- texto: só palavras ou números na tela (lettering, título, preço, lista)
- curso: a plataforma, as aulas, a oferta ou os alunos do curso
- motion: uma animação que explica uma ideia (ícones, diagrama, 3D), quando nada acima serve
- outro: nada disso"""

PROMPT_INSERT = """Você vê o INSERT de um vídeo já editado: o material que aparece enquanto o criador fala. Descreva-o para um banco de referências.

""" + COMO_DESCREVER

_INSERT = {'insert': {'type': 'string'}, 'mostra': {'type': 'string', 'enum': list(TIPOS)}}
ESQUEMA_INSERT = {'title': 'insert', 'type': 'object', 'additionalProperties': False, 'required': list(_INSERT), 'properties': _INSERT}

PROMPT_DESCREVER = """Você organiza um banco de referências de edição de vídeo. Cada linha é uma cena: a fala, o que foi anotado sobre o insert
que aparece nela, o nome da mídia e a ideia por trás. Reescreva cada uma no formato abaixo, a partir do que está anotado.

""" + COMO_DESCREVER

ESQUEMA_DESCREVER = {'title': 'cenas', 'type': 'object', 'additionalProperties': False, 'required': ['cenas'], 'properties': {'cenas': {
    'type': 'array', 'items': {'type': 'object', 'additionalProperties': False, 'required': ['n', *_INSERT], 'properties': {'n': {'type': 'integer'}, **_INSERT}}}}}


def _slug(nome: str) -> str:
    s = unicodedata.normalize('NFKD', nome).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', '-', s).strip('-')[:60] or 'video'


def novo_exemplo(video: Path, nome: str, categoria: str | None, colecao: str = 'exemplos', estilo: str = ESTILO_PADRAO) -> str:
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
        'nome': nome, 'categoria': categoria or ('VSL' if info['largura'] > info['altura'] else 'Reels'), 'estilo': estilo, 'formato': '9:16' if info['altura'] >= info['largura'] else '16:9',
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


def _quadro(video: Path, t: float, destino: Path, altura: int = ALTURA_QUADRO) -> Path:
    ffmpeg('-ss', f'{max(t, 0):.3f}', '-i', str(video), '-frames:v', '1', '-vf', f'scale=-2:{altura}', '-q:v', '4', str(destino))
    return destino


def _tira(video: Path, tempos: list[float], base: Path) -> Path:
    """Os quadros lado a lado, numa imagem só: é assim que se vê um movimento rápido."""
    qs = [_quadro(video, t, base.with_name(f'{base.name}-{k}.jpg'), 560) for k, t in enumerate(tempos)]
    destino = base.with_name(f'{base.name}.jpg')
    if len(qs) == 1:
        return qs[0]
    ffmpeg(*(x for q in qs for x in ('-i', str(q))), '-filter_complex',
           ''.join(f'[{k}]pad=iw+8:ih:0:0:white[p{k}];' for k in range(len(qs))) + ''.join(f'[p{k}]' for k in range(len(qs)))
           + f'hstack=inputs={len(qs)}', '-frames:v', '1', '-q:v', '3', str(destino))
    return destino


def _clipe(video: Path, a: float, b: float, destino: Path) -> Path:
    ffmpeg('-ss', f'{a:.3f}', '-i', str(video), '-t', f'{b - a:.3f}', '-vf', 'scale=-2:640',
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


def _analisar_trecho(pasta: Path, palavras: list[dict], n: int, a: float, b: float, dur: float, estilo: dict) -> list[dict]:
    cache = pasta / 'trechos' / f'{n:03d}.json'
    chave = {'inicio': a, 'fim': b, 'modelo': env('OPENROUTER_MODEL'), 'versao': VERSAO}
    if estilo['id'] not in (ESTILO_PADRAO, ESTILO_ADS):  # mudou o estilo ou as cenas dele: o trecho é outro
        chave['estilo'] = estilo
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
        r = perguntar(_prompt_trecho(estilo), conteudo, _esquema_trecho(estilo), 4096, 120)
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
    original = next(pasta.glob('original.*'), pasta / 'proxy.mp4')
    dur, estilo = e['duracao'], do_estilo(estilo_de(e))
    if e['cenas'] and (e.get('analise') or {}).get('estado') != 'erro':  # refazer um pronto: as cenas de antes ficam guardadas
        gravar_json(pasta / 'antes-de-redecupar.json', e)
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
                            r = _analisar_trecho(pasta, palavras, n, a, b, dur, estilo)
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
                            r = perguntar(PROMPT_INSERT,
                                          [{'type': 'text', 'text': f"Visto antes, em pedaços: {c.get('insert') or '—'}"}, visto],
                                          ESQUEMA_INSERT, 2000, 120)
                        novo = {'insert': r['insert'].strip(), 'mostra': r['mostra']} if r.get('insert') else None
                    except RuntimeError as x:
                        if 'crédito' in str(x):
                            raise
                        traceback.print_exc()
                        novo = None
                    feitos[0] += 1
                    _estado(id, feitos=feitos[0], total=len(blocos))
                    return c['n'], novo
                _estado(id, total=len(blocos))
                vistos = dict(_paralelo(ver, blocos, 3))
                e = ler_json(arq)
                for c in e['cenas']:
                    if vistos.get(c['n']):
                        c |= vistos[c['n']]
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
                roteiro(id)
            print(f'  ✓ {ROTULOS[passo]:<22}{time.time() - t:6.1f} s', flush=True)
        _estado(id, estado='pronto', passo=None, feitos=0, total=0)
    except BaseException as x:  # noqa: BLE001 — vira a mensagem do exemplo, que o app mostra
        traceback.print_exc()
        _estado(id, estado='erro', erro=f'{ROTULOS.get(passo, passo or "início")}: {str(x).strip()[:300] or x.__class__.__name__}')
        raise SystemExit(1)


# ---------------------------------------------------------------- as cenas como referência (a página Referências)

def descrever(id: str) -> int:
    """O insert de cada cena em uma ou duas frases (`insert`) e o que ele mostra (`mostra`, um dos TIPOS), escritos do que
    já estava anotado, sem ver o vídeo. O texto que o criador corrigiu (`editado`) fica; o de antes vai para
    `<id>/antes-referencias.json`. Só as cenas ainda sem `mostra`."""
    arq = colecao_de(id) / f'{id}.json'
    e = ler_json(arq)
    antes = colecao_de(id) / id / 'antes-referencias.json'
    if not antes.exists():
        gravar_json(antes, e)
    cenas = [c for c in e['cenas'] if c['disposicao'] != 'full-ator' and not c.get('mostra')]

    def lote(grupo: list[dict]) -> list[dict]:
        linhas = [f"[{c['n']}] fala: \"{c.get('fala', '')}\" | anotado: {(c.get('insert') or '')[:700]} | mídia: "
                  f"{', '.join(x['nome'] or x['codigo'] for x in usado(c)) or '—'} | ideia: {c.get('aparece_antigo') or c.get('aparece') or '—'}" for c in grupo]
        return perguntar(PROMPT_DESCREVER, '\n'.join(linhas), ESQUEMA_DESCREVER, 1000 + 130 * len(grupo), 120).get('cenas') or []
    novas = {r['n']: r for l in _paralelo(lote, [cenas[k:k + 25] for k in range(0, len(cenas), 25)], 3) for r in l}
    e = ler_json(arq)
    for c in e['cenas']:
        if r := novas.get(c['n']):
            c['mostra'] = r['mostra']
            if r['insert'].strip() and not c.get('editado'):
                c['insert'] = r['insert'].strip()
    gravar_json(arq, e)
    roteiro(id)
    return len(novas)


def _videos(estilo: str) -> list[tuple[str, dict]]:
    return [(f.stem, e) for col in COLECOES for f in sorted((BIBLIOTECA / col).glob('*.json'))
            if estilo_de(e := ler_json(f, {}) or {}) == estilo and e.get('cenas') and not e.get('arquivado')]  # um arquivado não ensina mais


def ficha(id: str, categoria: str | None = None) -> str:
    """Um estilo para o agente ler antes da direção: o que é, as cenas que se decidem nele e quanto cada uma ocupa nos vídeos."""
    x, vs = do_estilo(id), _videos(id)
    vs = [v for v in vs if v[1].get('categoria') == categoria] or vs  # as proporções de um Reels não são as de uma VSL
    cods = {v['id']: k for k, v in codigos().items() if v.get('tipo') in ('exemplo', 'referencia')}
    todas = [c for _, e in vs for c in e['cenas']]
    total = sum(c.get('duracao') or 0 for c in todas) or 1
    out = [f'# {x["nome"]} ({id})', x.get('descricao') or '(sem descrição)', '', 'Cenas:']
    nomes = {c['id']: c for c in x['cenas']}
    for i in [*nomes, *sorted({c['disposicao'] for c in todas} - set(nomes))]:
        t = [c.get('duracao') or 0 for c in todas if c['disposicao'] == i]
        c = nomes.get(i) or {'nome': i, 'o_que_e': 'aparece nos vídeos, mas não está no estilo', 'no_editor': True}
        out.append(f'- {i} · {c["nome"]}: {c["o_que_e"] or "—"}' + (f' [{sum(t) / total:.0%} do tempo, {len(t)} cenas, média {sum(t) / len(t):.1f} s]' if t else ' [nenhum exemplo]')
                   + ('' if c['no_editor'] else ' (ainda não existe no editor)'))
    out += ['', f'Vídeos que ensinam: {len(vs)}' + (f' · uma cena a cada {total / len(todas):.1f} s' if todas else '')]
    vs.sort(key=lambda v: not v[1].get('favorito'))
    if any(e.get('favorito') for _, e in vs):
        out.append('(★: os favoritos do criador; comece por eles)')
    out += [f'- {"★ " if e.get("favorito") else ""}{cods.get(i)} {e["nome"]} ({e.get("categoria")}, {e.get("duracao") or 0:.0f} s, {len(e["cenas"])} cenas)' for i, e in vs]
    if not vs:
        out.append('NENHUM: este estilo ainda não está calibrado. Peça ao criador vídeos de referência; não use os de outro estilo no lugar.')
    return '\n'.join(out)


def favoritas(tipo: str | None = None, categoria: str | None = None, estilo: str = ESTILO_PADRAO) -> str:
    """O que o agente lê antes dos inserts: por tipo, as cenas que o criador favoritou e, depois, as que aprovou."""
    por_id = {v['id']: k for k, v in codigos().items() if v.get('tipo') in ('exemplo', 'referencia')}
    grupos: dict[str, list] = {t: [] for t in TIPOS if tipo in (None, t)}
    for col in COLECOES:
        for f in sorted((BIBLIOTECA / col).glob('*.json')):
            e = ler_json(f)
            if estilo_de(e) != estilo or e.get('arquivado'):
                continue
            for c in e.get('cenas') or []:
                if c.get('mostra') in grupos and (c.get('favorito') or c.get('estado') == 'aprovado') and categoria in (None, e.get('categoria')):
                    grupos[c['mostra']].append((not c.get('favorito'), f"{'✓' if not c.get('favorito') else '★'} {por_id.get(f.stem)}·p{c['n']} "
                        f"[{e.get('categoria')} · {c['disposicao']} · {c.get('duracao') or 0:.1f} s{' · ' + c['preset'] if c.get('preset') else ''}] {c.get('insert') or ''} — \"{c.get('fala', '')}\""))
    return '\n\n'.join(f'## {TIPOS[t]} ({t})\n' + ('\n'.join(x for _, x in sorted(l)) or 'nenhuma favorita nem aprovada ainda') for t, l in grupos.items())


def ver(cods: list[str], destino: Path) -> list[Path]:
    """Cada cena citada (REF-65·p9) numa tira de quadros, para o agente assistir: a entrada de perto e depois o resto."""
    feitas = []
    for cod in cods:
        ref, _, n = cod.replace('.p', '·p').partition('·p')
        id = (codigos().get(ref) or {}).get('id')
        c = next((c for c in (ler_json(colecao_de(id) / f'{id}.json') or {}).get('cenas', []) if str(c['n']) == n), None) if id else None
        if not c:
            raise SystemExit(f'{cod} não existe (ex.: REF-65·p9).')
        a, d = c['ini'] + 0.04, c['fim'] - c['ini'] - 0.12
        tempos = [a + min(x, d * k / 3) for k, x in enumerate((0, 0.2, 0.45))] + [a + d * k / 4 for k in range(2, 5)]
        feitas.append(_tira(colecao_de(id) / id / 'proxy.mp4', tempos, destino / f'{ref}-p{n}'))
    return feitas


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
    categoria = opcao('--categoria')  # sem ela: deitado é VSL, em pé é Reels
    estilo = do_estilo(opcao('--estilo', estilo_da(categoria)))['id']
    colecao = 'referencias' if '--referencia' in args else 'exemplos'
    args = [a for a in args if a != '--referencia']
    if not id:
        if len(args) != 1 or not Path(args[0]).is_file():
            raise SystemExit('Uso: calibragem.py decupar <vídeo> [--nome N] [--categoria Reels|Ad|VSL] [--estilo E] [--referencia]')
        video = Path(args[0])
        id = novo_exemplo(video, nome or video.stem, categoria, colecao, estilo)
        print(f'{id}: criado', flush=True)
    decupar(id)
    print(f'{id}: pronto', flush=True)


def main() -> None:
    args = sys.argv[1:]
    if args[:1] == ['decupar']:
        return main_decupar(args[1:])
    if args == ['estilos']:
        return print('\n'.join(f'{e["id"]} · {e["nome"]} · {len(_videos(e["id"]))} vídeo(s)' + (' · padrão' if e['id'] == ESTILO_PADRAO else '')
                               + (f' · {e["descricao"]}' if e.get('descricao') else '') for e in estilos()))
    if args[:1] == ['estilo'] and len(args) in (2, 3):
        return print(ficha(*args[1:]))
    if args[:1] == ['favoritas']:
        estilo = ESTILO_PADRAO
        if '--estilo' in args[:-1]:
            k = args.index('--estilo')
            estilo = do_estilo(args[k + 1])['id']
            del args[k:k + 2]
        cat = next((a for a in args[1:] if a in CATEGORIAS), None)
        tipo = next((a for a in args[1:] if a not in CATEGORIAS), None)
        if tipo and tipo not in TIPOS:
            raise SystemExit(f'Tipos: {", ".join(TIPOS)}')
        return print(favoritas(tipo, cat, estilo))
    if args[:1] == ['ver'] and len(args) > 1:
        return print('\n'.join(map(str, ver(args[1:], Path(tempfile.mkdtemp(prefix='ref-'))))))
    if args[:1] == ['transicoes']:
        for e in estilos():
            transicoes_md(args[1] if len(args) > 1 else None, e['id'])
        return print('transicoes-<categoria>.md gravados em biblioteca/exemplos/')
    forcar = '--forcar' in args
    args = [a for a in args if a != '--forcar']
    if len(args) != 2 or args[0] not in ('inserir', 'descrever', 'roteiro'):
        raise SystemExit(__doc__)
    ids = sorted(f.stem for c in COLECOES for f in (BIBLIOTECA / c).glob('*.json')) if args[1] == 'todos' else [args[1]]
    for i in ids:
        if not (colecao_de(i) / f'{i}.json').exists():
            raise SystemExit(f'{i} não existe em biblioteca/exemplos/ nem em biblioteca/referencias/.')
        if args[0] == 'inserir':
            print(f'{i}: {inserir(i, forcar)} cena(s) reescrita(s)')
        elif args[0] == 'descrever':
            print(f'{i}: {descrever(i)} cena(s) descrita(s)', flush=True)
        else:
            roteiro(i)
            print(f'{i}: roteiro.md gravado')


if __name__ == '__main__':
    main()
