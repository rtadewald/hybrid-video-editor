# /// script
# requires-python = ">=3.11"
# dependencies = []
# ///
"""Cortes: o Claude escolhe quais palavras ficam (por ID); o código monta os clipes com as bordas nos silêncios reais e
na voz, e as pausas longas cortadas (algoritmos em `motor/cortes.py`). Grava `cortes.json` e uma linha no histórico.

    uv run ferramentas/cortes.py texto <slug>                    a transcrição, uma palavra por linha (ID<TAB>texto) + pausas
    uv run ferramentas/cortes.py aplicar <slug> <selecao.json>   {"manter": [["w00004","w00011"], …],
                                                                  "duvidas": [{"ini": …, "fim": …, "motivo": …}],
                                                                  "mover": [{"trecho": [ini, fim], "antes_de": id}]}
    uv run ferramentas/cortes.py ver <slug>                      o resumo dos cortes de agora
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from motor import cortes  # noqa: E402
from motor.base import Recusa, pasta  # noqa: E402
from motor.projeto import Projeto  # noqa: E402


def voz_de(p: Path) -> Path | None:
    """A voz limpa (é nela que as bordas colam); sem ela, o áudio do bruto; sem nenhum, só os silêncios."""
    return next((a for a in (p / 'midia' / 'voz' / 'f1_leve.wav', p / 'midia' / 'audio.wav') if a.exists()), None)


def duracao(projeto: dict) -> float:
    return next(f for f in projeto['fontes'] if f.get('papel') == 'bruto')['duracao']


def aplicar(slug: str, arquivo: str) -> None:
    try:
        sel = json.loads(Path(arquivo).read_text(encoding='utf-8'))
    except (OSError, ValueError) as e:
        raise Recusa(f'Não consegui ler a seleção {arquivo}: {e}')
    p = Projeto(pasta(slug))
    ws, ids = p['palavras']['palavras'], {w['id'] for w in p['palavras']['palavras']}
    duvidas = [{'ini': d['ini'], 'fim': d['fim'], 'motivo': str(d.get('motivo') or '').strip()}
               for d in sel.get('duvidas') or [] if d.get('ini') in ids and d.get('fim') in ids]
    # os parâmetros que o projeto já tem; senão, os padrões
    r = cortes.montar(ws, p['palavras'].get('silencios', []), sel.get('manter') or [], duracao(p['projeto']), voz_de(p.pasta),
                      p['cortes'].get('parametros'), sel.get('mover'), p['cortes'].get('bordas'), p['cortes'].get('pausas'))
    fica = r.pop('fica')
    p['cortes'] = {**r, 'duvidas': duvidas}
    if p['projeto']['estado'] == 'preparado':
        p['projeto']['estado'] = 'cortado'
    p.gravar(f'cortes aplicar {Path(arquivo).name}')
    print(cortes.resumo(r['clipes'], ws, fica, duracao(p['projeto']), p['projeto'].get('velocidade', 1.0)))
    for x in cortes.repeticoes(ws, fica):
        print(f'\nFala repetida? {x}: confira e fique só com a última tentativa (ou mantenha, se for ênfase).')
    for d in duvidas:
        print(f'\nDúvida {d["ini"]}..{d["fim"]}: {d["motivo"]}')
    for x in p.pendencias():
        if x.startswith('cena'):
            print(f'\nAtenção: {x}')


def main() -> None:
    a = sys.argv[1:]
    if len(a) == 2 and a[0] == 'texto':
        p = Projeto(pasta(a[1]))
        print(cortes.linhas(p['palavras']['palavras'], p['palavras'].get('silencios', [])))
    elif len(a) == 3 and a[0] == 'aplicar':
        aplicar(a[1], a[2])
    elif len(a) == 2 and a[0] == 'ver':
        p = Projeto(pasta(a[1]))
        ws = p['palavras']['palavras']
        if not p['cortes']['clipes']:
            raise Recusa('Sem cortes ainda.')
        fica = cortes.mantidas_por_indice(ws, p['cortes']['mantidas'])
        print(cortes.resumo(p['cortes']['clipes'], ws, fica, duracao(p['projeto']), p['projeto'].get('velocidade', 1.0)))
    else:
        raise SystemExit(__doc__)


if __name__ == '__main__':
    try:
        main()
    except Recusa as e:
        raise SystemExit(str(e)) from None
