# /// script
# requires-python = ">=3.11"
# dependencies = []
# ///
"""Os exemplos da Calibragem (`biblioteca/exemplos/<id>.json`), no formato da direção do criador:

    [Canto: o que inserir — que tipo de insert cabe ali e por quê
    Mídia usada: Buraco negro no MacBook (BAN-733)
    Preset: PRE-11]
    0.0s: "Isso aí está horrível."

    uv run ferramentas/calibragem.py inserir <id>|todos [--forcar]   reescreve o "o que inserir" de cada cena (o modelo do .env)
    uv run ferramentas/calibragem.py roteiro <id>|todos              grava o `usado` (nome + código) e o roteiro.md

`inserir` lê a fala, a disposição, o que foi usado e a intenção antiga (guardada em `aparece_antigo` na 1ª vez) e
escreve em `aparece` o tipo de insert que caberia ali, com o porquê. Sem `--forcar`, só os exemplos que ainda não foram
reescritos. `roteiro` não chama modelo: resolve os códigos em nomes e escreve `exemplos/<id>/roteiro.md` (o modo
Completo, o que a skill lê). Um exemplo novo passa pelos dois, nessa ordem.
"""
import json
import sys
import urllib.error
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from motor.base import BIBLIOTECA, env, gravar_json, ler_json  # noqa: E402
from motor.biblioteca import codigos  # noqa: E402
from motor.projeto import catalogo  # noqa: E402

EXEMPLOS = BIBLIOTECA / 'exemplos'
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


def chamar(texto: str) -> dict:
    corpo = {'model': env('OPENROUTER_MODEL'), 'temperature': 0, 'max_tokens': 12000, 'reasoning': {'effort': 'low'},
             'messages': [{'role': 'system', 'content': SISTEMA}, {'role': 'user', 'content': texto}],
             'response_format': {'type': 'json_schema', 'json_schema': {'name': 'inserir', 'schema': ESQUEMA}}}
    pedido = urllib.request.Request(URL, data=json.dumps(corpo).encode(), method='POST', headers={
        'Authorization': f'Bearer {env("OPENROUTER_API_KEY")}', 'Content-Type': 'application/json'})
    for tentativa in (1, 2):
        try:
            with urllib.request.urlopen(pedido, timeout=300) as r:
                resp = json.load(r)
            return json.loads(resp['choices'][0]['message']['content'])
        except (urllib.error.URLError, TimeoutError, KeyError, json.JSONDecodeError) as e:
            if tentativa == 2:
                raise SystemExit(f'O modelo não respondeu: {e}')
    return {}


def inserir(id: str, forcar: bool = False) -> int:
    arq = EXEMPLOS / f'{id}.json'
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
                f"intenção anotada: {c.get('aparece_antigo', c.get('aparece')) or '—'}",
                f"o que foi usado: {u or '—'}" + (f" ({c['insert']})" if c.get('insert') and c['insert'] != u else ''),
                c.get('texto_na_tela') and f"texto na tela: {' · '.join(c['texto_na_tela'])}") if x))
        texto = f"Vídeo: {e['nome']} ({e.get('categoria')}). Os trechos em ordem (a fala do anterior e do seguinte dão o contexto):\n\n" + '\n\n'.join(linhas)
        resp = chamar(texto)
        novas |= {int(t['n']): t['inserir'].strip().strip('"“”') for t in resp.get('trechos') or [] if t.get('inserir')}
        print(f'  {id}: {min(k + LOTE, len(cenas))}/{len(cenas)}', flush=True)
    n = 0
    for c in cenas:
        if c['n'] in novas:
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
        linhas.append(f"Mídia usada: {c['insert']}")
    for rot, v in (('Preset', c.get('preset')), ('Transição de entrada', c.get('entrada')),
                   ('Som', ', '.join(c.get('sons') or []) if isinstance(c.get('sons'), list) else c.get('sons')),
                   ('Texto na tela', ' · '.join(c.get('texto_na_tela') or [])), ('Ref', ref)):
        if v:
            linhas.append(f'{rot}: {v}')
    return '[' + '\n'.join(linhas) + ']\n' + f"{(c.get('ini') or 0):.1f}s: “{c.get('fala', '')}”"


def roteiro(id: str) -> None:
    arq = EXEMPLOS / f'{id}.json'
    e = ler_json(arq)
    ref = next((k for k, v in codigos().items() if v.get('tipo') == 'exemplo' and v.get('id') == id), None)
    nomes = disposicoes()
    for c in e['cenas']:
        c['usado'] = usado(c)
    gravar_json(arq, e)
    texto = f"# {e['nome']}\n\n" + '\n\n'.join(bloco(c, ref and f"{ref}·p{c['n']}", nomes) for c in e['cenas']) + '\n'
    (EXEMPLOS / id).mkdir(exist_ok=True)
    (EXEMPLOS / id / 'roteiro.md').write_text(texto, encoding='utf-8')


def main() -> None:
    args = sys.argv[1:]
    forcar = '--forcar' in args
    args = [a for a in args if a != '--forcar']
    if len(args) != 2 or args[0] not in ('inserir', 'roteiro'):
        raise SystemExit(__doc__)
    ids = sorted(f.stem for f in EXEMPLOS.glob('*.json')) if args[1] == 'todos' else [args[1]]
    for i in ids:
        if not (EXEMPLOS / f'{i}.json').exists():
            raise SystemExit(f'O exemplo {i} não existe em biblioteca/exemplos/.')
        if args[0] == 'inserir':
            print(f'{i}: {inserir(i, forcar)} cena(s) reescrita(s)')
        else:
            roteiro(i)
            print(f'{i}: roteiro.md gravado')


if __name__ == '__main__':
    main()
