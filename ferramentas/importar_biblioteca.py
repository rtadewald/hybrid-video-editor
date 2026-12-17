# /// script
# requires-python = ">=3.11"
# dependencies = []
# ///
"""Importa a biblioteca do 19 para o 24, em clones do APFS (`cp -c`: não ocupa disco até um lado mudar). O 19 só é lido.

    uv run ferramentas/importar_biblioteca.py [--de <pasta biblioteca do 19>]

Traz `banco/`, `motions/`, `presets/`, `transicoes/`, `sons/`, `trilhas/`, `luts/`, o modelo do detector de rosto
(`modelos/blaze_face_short_range.tflite`, que o preparar usa) e o registro dos códigos (`codigos.json`), só com os tipos
importados (PRE, MOT, TRA, TRI, BAN, SOM), com os mesmos números. Não traz referências, exemplos, lixeira nem os
códigos PRJ e REF. O que já existe no 24 não é tocado (rodar de novo só completa o que falta no primeiro nível).
"""
import json
import shutil
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from motor.base import BIBLIOTECA, RAIZ, gravar_json  # noqa: E402

PASTAS = ('banco', 'motions', 'presets', 'transicoes', 'sons', 'trilhas', 'luts')
ARQUIVOS = ('modelos/blaze_face_short_range.tflite',)
TIPOS = {'preset', 'motion', 'transicao', 'trilha', 'midia', 'trecho', 'som'}
MINIMO_LIVRE_GB = 5


def livre_gb() -> float:
    return shutil.disk_usage(RAIZ).free / 1e9


def main() -> None:
    de = Path(sys.argv[sys.argv.index('--de') + 1]) if '--de' in sys.argv else RAIZ.parent / '19-agent-video-editor' / 'biblioteca'
    if not (de / 'codigos.json').is_file():
        raise SystemExit(f'Não achei a biblioteca do 19 em {de}')
    antes = livre_gb()
    if antes < MINIMO_LIVRE_GB:
        raise SystemExit(f'Só {antes:.1f} GB livres: não importo com menos de {MINIMO_LIVRE_GB} GB.')
    if BIBLIOTECA.stat().st_dev != de.stat().st_dev if BIBLIOTECA.exists() else RAIZ.stat().st_dev != de.stat().st_dev:
        raise SystemExit('O 19 e o 24 estão em volumes diferentes: o clone viraria uma cópia inteira (27 GB). Parei.')
    BIBLIOTECA.mkdir(exist_ok=True)
    for nome in (*PASTAS, *ARQUIVOS):
        origem, alvo = de / nome, BIBLIOTECA / nome
        if alvo.exists():
            print(f'  · {nome}: já existe, não toquei')
            continue
        if not origem.exists():
            print(f'  · {nome}: não existe no 19')
            continue
        alvo.parent.mkdir(parents=True, exist_ok=True)
        r = subprocess.run(['cp', '-c', '-R', str(origem), str(alvo)], capture_output=True, text=True)
        if r.returncode:
            raise SystemExit(f'cp -c falhou em {nome}: {r.stderr.strip()[-300:]}')
        n = sum(1 for _ in alvo.rglob('*')) if alvo.is_dir() else 1
        print(f'  ✓ {nome}: {n} itens')
    if (BIBLIOTECA / 'codigos.json').exists():
        print('  · codigos.json: já existe, não toquei')
    else:
        todos = json.loads((de / 'codigos.json').read_text(encoding='utf-8'))
        meus = {k: v for k, v in todos.items() if v.get('tipo') in TIPOS}
        gravar_json(BIBLIOTECA / 'codigos.json', meus)
        print(f'  ✓ codigos.json: {len(meus)} códigos (de {len(todos)}; ficaram de fora PRJ e REF)')
    depois = livre_gb()
    print(f'Disco livre: {antes:.1f} GB antes, {depois:.1f} GB depois ({antes - depois:+.2f} GB usados).')


if __name__ == '__main__':
    main()
