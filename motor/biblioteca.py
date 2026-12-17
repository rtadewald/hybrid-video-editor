"""A biblioteca vista pelo motor: o registro dos códigos (`biblioteca/codigos.json`: PRE, MOT, TRA, TRI, BAN, SOM) e o
que cada código é. O projeto guarda só o código; o arquivo se acha por aqui."""
from functools import lru_cache

from .base import BIBLIOTECA, ler_json

# o que cada campo do projeto aceita: o prefixo e os tipos do registro
CAMPOS = {'midia': ('BAN', {'midia', 'trecho'}), 'motion': ('MOT', {'motion'}), 'preset': ('PRE', {'preset'}),
          'transicao': ('TRA', {'transicao'}), 'som': ('SOM', {'som'}), 'trilha': ('TRI', {'trilha'})}
NOME = {'midia': 'mídia do banco', 'motion': 'motion', 'preset': 'preset', 'transicao': 'transição', 'som': 'som', 'trilha': 'trilha'}


@lru_cache(maxsize=1)
def codigos() -> dict:
    return ler_json(BIBLIOTECA / 'codigos.json', {}) or {}


def conferir(codigo, campo: str, registro: dict | None = None) -> str | None:
    """`None` se `codigo` existe e serve ao `campo`; senão, a frase que explica (com exemplos do que vale)."""
    registro = codigos() if registro is None else registro
    prefixo, tipos = CAMPOS[campo]
    r = registro.get(codigo) if isinstance(codigo, str) else None
    if r and r.get('tipo') in tipos:
        return None
    exemplos = [k for k, v in registro.items() if v.get('tipo') in tipos]
    return (f'{codigo!r} não é {NOME[campo]} da biblioteca: vale um código {prefixo}-… '
            f'({len(exemplos)} no registro' + (f', de {exemplos[0]} a {exemplos[-1]}' if exemplos else '') + ')')


def descrever(codigo: str) -> str:
    """Uma linha sobre o código (o nome, o formato e a duração de uma mídia; o nome de um preset ou som), para o `ed`."""
    r = codigos().get(codigo)
    if not r:
        return f'{codigo} (não está no registro)'
    t, i = r['tipo'], r['id']
    if t in ('midia', 'trecho'):
        m = ler_json(BIBLIOTECA / 'banco' / i / 'item.json', {}) or {}
        extra = ' · '.join(str(x) for x in (m.get('formato'), f"{m['duracao']:.1f} s".replace('.', ',') if m.get('duracao') else None) if x)
        return f'{codigo} · {m.get("nome") or i}' + (f' ({extra})' if extra else '')
    if t == 'preset':
        return f'{codigo} · {(ler_json(BIBLIOTECA / "presets" / f"{i}.json", {}) or {}).get("nome") or i}'
    return f'{codigo} · {i}'
