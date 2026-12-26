# /// script
# requires-python = ">=3.11"
# dependencies = []
# ///
"""A linha de comando do Claude: comandos curtos que leem e mudam um projeto. Cada mudança é validada contra o catálogo
(`motor/catalogo.json`), entra em `historico.jsonl` (para desfazer) e a resposta traz só o que foi pedido.

    uv run ferramentas/ed.py <slug> cenas
    uv run ferramentas/ed.py <slug> cena 4
    uv run ferramentas/ed.py <slug> cena 4 disposicao dividida-70-30
    uv run ferramentas/ed.py <slug> cena 4 midia BAN-110
    uv run ferramentas/ed.py <slug> desfazer
    uv run ferramentas/ed.py codigo BAN-080 REF-47·p3   o que é cada código citado
    uv run ferramentas/ed.py ajuda            todos os comandos

Um valor fora do catálogo é recusado (código de saída 1) com as opções válidas. Os comandos moram em `motor/comandos.py`.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from motor import comandos  # noqa: E402
from motor.base import Recusa, pasta  # noqa: E402


AJUDA_BANCO = """ed banco busca <termo> [<termo> …]            o banco agrupado pelo original: cada vídeo com os trechos e recortes que já tem
ed banco trecho BAN-N [<ini> <fim>] [recorte=<r>] [nome="…"]   uma saída nova do vídeo/imagem, sem arquivo (sem ini/fim: o vídeo inteiro)
ed banco recorte BAN-N.k <r>|-                 muda (ou tira) o recorte de um trecho
    <r>: 1:1 | 9:16 | 4:5 | 16:9 | a:b, com o centro e o tamanho opcionais (1:1@0.5,0.3 ou 1:1@0.5,0.3,0.8), ou x,y,w,h
ed banco aparar BAN-N <ini> <fim> [--executar]  regrava o original só com o intervalo (sem --executar, só diz o que faria)
ed banco caches [dias] [--apagar]              quanto liberam os caches de exportação sem uso há N dias (30) e os exportacao.mp4 do 19
ed banco copias [--converter]                  as cópias recortadas que viram trechos (precisa: uv run --with opencv-python-headless)"""


def banco_cli(args: list[str]) -> str:
    from motor import banco
    if not args or args[0] in ('ajuda', '-h'):
        return AJUDA_BANCO
    cmd, resto = args[0], args[1:]
    pares = {k: v for a in resto if '=' in a for k, v in [a.split('=', 1)]}
    soltos = [a for a in resto if '=' not in a and not a.startswith('--')]
    if cmd == 'busca':
        return banco.buscar(soltos)
    if cmd == 'trecho':
        if not soltos:
            raise Recusa('ed banco trecho BAN-N [<ini> <fim>] [recorte=1:1@x,y] [nome="…"]')
        corpo = {k: pares[k] for k in ('recorte', 'nome') if k in pares}
        if len(soltos) >= 3:
            corpo |= {'inicio': float(soltos[1].replace(',', '.')), 'fim': float(soltos[2].replace(',', '.'))}
        r = banco.criar_trecho(soltos[0], corpo)
        return f"{r['codigo']} · {r['nome']}" + (f" · {r['inicio']}–{r['fim']} s" if r.get('inicio') is not None else '') + \
            (f" · recorte {r['largura']}×{r['altura']}" if r.get('recorte') else '')
    if cmd == 'recorte':
        if len(soltos) < 2:
            raise Recusa('ed banco recorte BAN-N.k <r>|-')
        r = banco.editar(soltos[0], {'recorte': soltos[1]})
        return f"{r['codigo']}: " + (f"recorte {r['largura']}×{r['altura']} {r['recorte']}" if r.get('recorte') else 'sem recorte')
    if cmd == 'aparar':
        if len(soltos) < 3:
            raise Recusa('ed banco aparar BAN-N <ini> <fim> [--executar]')
        r = banco.aparar(soltos[0], float(soltos[1].replace(',', '.')), float(soltos[2].replace(',', '.')), executar='--executar' in resto)
        txt = f"{r['codigo']}: {r['de'][0]:g}–{r['de'][1]:g} s → {r['para'][0]:g}–{r['para'][1]:g} s; {r['trechos_rebaseados']} trecho(s) rebaseado(s)"
        return txt + (f"; {banco.gb(r['antes'])} → {banco.gb(r['depois'])}" if 'depois' in r else ' (dry-run: --executar para aparar)')
    if cmd == 'caches':
        r = banco.limpar_caches(float(soltos[0]) if soltos else 30, executar='--apagar' in resto)
        return (f"{'Apagados' if r['apagado'] else 'Liberaria'}: {r['legado_19']} exportacao.mp4 do 19 ({banco.gb(r['legado_bytes'])}) + "
                f"{r['caches_velhos']} cache(s) sem uso há {r['dias']:g} dias ({banco.gb(r['caches_bytes'])}) = "
                f"{banco.gb(r['legado_bytes'] + r['caches_bytes'])}" + ('' if r['apagado'] else ' (dry-run: --apagar para apagar)'))
    if cmd == 'copias':
        r = banco.converter_copias(executar='--converter' in resto)
        linhas = [f"{x['codigo']} → trecho de {x['pai_codigo']}" + (f" {x['inicio']}–{x['fim']} s" if x.get('inicio') is not None else '') +
                  (f" recorte {x['recorte']}" if x.get('recorte') else '') + f" · {x['nota']} · {x['bytes'] / 1e6:.1f} MB" for x in r['lista']]
        return '\n'.join(linhas + [f"{r['copias']} cópia(s) de {r['candidatas']} candidata(s): {banco.gb(r['bytes'])}; "
                                    f"{r['trechos_quebrados']} trecho(s) quebrado(s) (campos de arquivo copiados do pai, sem arquivo)"
                                    + (' — convertidos' if r['executado'] else ' (dry-run: --converter para converter)')])
    raise Recusa(f'ed banco {cmd}: não existe.\n{AJUDA_BANCO}')


AJUDA_PRESET = """ed preset ver PRE-…                              a receita do preset (JSON), para partir dela
ed preset propor "<nome>" <arquivo.json|PRE-…> descricao="…" [vale=disp:formato:quantas,…]
                                                um preset novo, a revisar (rota 3, spec §2.3): a receita de um arquivo
                                                ou copiada de outro preset; `vale` põe nas linhas do encaixe (* = qualquer)
ed preset receita PRE-… <arquivo.json>          troca a receita de um preset ainda a revisar
ed preset vale PRE-… disp:formato:quantas …     põe o preset nas linhas da tabela de encaixe (no fim, nunca padrão)
    Só se usa numa cena depois que o criador aprova na tela de Presets; antes de construir, proponha no chat."""


def preset_cli(args: list[str]) -> str:
    import json
    from motor import presets
    if not args or args[0] in ('ajuda', '-h'):
        return AJUDA_PRESET
    cmd, resto = args[0], args[1:]
    pares = {k: v for a in resto if '=' in a for k, v in [a.split('=', 1)]}
    soltos = [a for a in resto if '=' not in a]
    if cmd == 'ver' and soltos:
        return json.dumps(presets.ler_receita(soltos[0]), ensure_ascii=False, indent=1)
    if cmd == 'propor' and len(soltos) >= 2:
        cod = presets.propor(soltos[0], presets.ler_receita(soltos[1]), pares.get('descricao', ''))
        out = [f'{cod} · {soltos[0]} · a revisar']
        if pares.get('vale'):
            out.append(presets.onde_vale(cod, pares['vale'].split(',')))
        return '\n'.join(out)
    if cmd == 'receita' and len(soltos) >= 2:
        return presets.trocar_receita(soltos[0], presets.ler_receita(soltos[1]))
    if cmd == 'vale' and len(soltos) >= 2:
        return presets.onde_vale(soltos[0], soltos[1:])
    raise Recusa(f'ed preset {cmd}: uso errado.\n{AJUDA_PRESET}')


def main() -> None:
    args = sys.argv[1:]
    a_pedido = '--a-pedido' in args
    autor = 'claude'
    if '--autor' in args:
        i = args.index('--autor')
        if i + 1 >= len(args):
            raise Recusa('--autor pede claude ou criador.')
        autor = args[i + 1]
        del args[i:i + 2]
    args = [a for a in args if a != '--a-pedido']
    if not args or args[0] in ('ajuda', '-h', '--help'):
        print(comandos.AJUDA)
    elif args[0] == 'codigo':
        from motor import biblioteca
        print('\n\n'.join(biblioteca.resolver(c) for c in args[1:]) or 'ed codigo <BAN-…|MOT-…|PRE-…|TRA-…|SOM-…|TRI-…|REF-…[·pN]> …')
    elif args[0] == 'catalogo':
        print(comandos.texto_do_catalogo())
    elif args[0] == 'banco':
        print(banco_cli(args[1:]))
    elif args[0] == 'preset':
        print(preset_cli(args[1:]))
    else:
        print(comandos.executar(pasta(args[0]), args[1:], autor, a_pedido))


if __name__ == '__main__':
    try:
        main()
    except Recusa as e:
        print(f'Recusado: {e}', file=sys.stderr)
        raise SystemExit(1) from None
