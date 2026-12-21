# /// script
# requires-python = ">=3.11,<3.13"
# dependencies = ["mediapipe>=1.1.0", "numpy"]
# ///
"""O recorte do ator de um projeto (motor/recorte.py): a máscara e só a pessoa, com transparência, de cada fonte com
proxy (o de 1080 px sai na exportação). Com ele, a prévia e a exportação põem o Canto sem o cenário e, na Caixa, a cabeça saindo por cima. O preparo
roda isto sozinho em segundo plano ao terminar; para um projeto de antes, rode à mão (~0,5 s por segundo de vídeo).

    uv run ferramentas/recorte.py <slug> [--refazer]
"""
import argparse
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from motor import recorte  # noqa: E402
from motor.base import PROJETOS  # noqa: E402


def main() -> None:
    ap = argparse.ArgumentParser(description='Recorta o ator (só a pessoa) de um projeto.')
    ap.add_argument('slug')
    ap.add_argument('--refazer', action='store_true', help='refaz mesmo se já existe')
    a = ap.parse_args()
    pasta = PROJETOS / '.id' / a.slug if (PROJETOS / '.id' / a.slug).exists() else PROJETOS / a.slug
    if not (pasta / 'projeto.json').is_file():
        raise SystemExit(f'Não achei o projeto {a.slug}.')
    fontes = [f for f in json.loads((pasta / 'projeto.json').read_text(encoding='utf-8'))['fontes'] if f.get('proxy')]
    for f in fontes:
        if not a.refazer and (pasta / 'midia' / 'recorte' / f'{f["id"]}_pessoa.webm').is_file():
            print(f'{f["id"]}: já recortado')
            continue
        t0 = time.perf_counter()
        recorte.fazer(pasta.resolve(), f, lambda x: print(f'  {f["id"]}: {x:.0%}', flush=True))
        print(f'{f["id"]}: recortado em {time.perf_counter() - t0:.0f} s', flush=True)


if __name__ == '__main__':
    main()
