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
    else:
        print(comandos.executar(pasta(args[0]), args[1:], autor, a_pedido))


if __name__ == '__main__':
    try:
        main()
    except Recusa as e:
        print(f'Recusado: {e}', file=sys.stderr)
        raise SystemExit(1) from None
