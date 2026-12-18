"""A biblioteca vista pelo motor: o registro dos códigos (`biblioteca/codigos.json`: PRE, MOT, TRA, TRI, BAN, SOM e REF, os exemplos da Calibragem) e o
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


def _catalogo(pasta: str, i: str) -> dict:
    """O registro de um som ou de uma trilha no `catalogo.json` da pasta (lista ou mapa por id)."""
    c = ler_json(BIBLIOTECA / pasta / 'catalogo.json', {}) or {}
    if isinstance(c, dict):
        c = c.get(i) and [{'id': i, **c[i]}] or c.get('itens') or c.get(pasta) or []
    return next((x for x in c if isinstance(x, dict) and x.get('id') == i), {})


def resolver(codigo: str) -> str:
    """Tudo sobre um código que o criador citou (BAN-080, BAN-3265.4, MOT-12, PRE-07, TRA-03, SOM-10, TRI-04, REF-47 ou
    a cena de um exemplo, REF-47·p3): o que é, onde mora e o que diz. Para o `ed.py codigo`."""
    cod = codigo.strip().upper().replace('·P', '·p').replace('.P', '·p')
    base, _, cena = cod.partition('·p')
    r = codigos().get(base)
    if not r:
        return f'{codigo}: não está no registro (biblioteca/codigos.json).'
    t, i = r['tipo'], r['id']
    linhas = [f'{base} · {t} · id {i}']
    if t in ('midia', 'trecho'):
        m = ler_json(BIBLIOTECA / 'banco' / i / 'item.json', {}) or {}
        pai = m.get('pai')
        linhas += [m.get('nome') or '', m.get('descricao') or '',
                   ' · '.join(str(x) for x in (m.get('formato'), m.get('duracao') and f"{m['duracao']:.1f} s",
                                                 pai and f"trecho de {pai} ({m.get('inicio')}–{m.get('fim')} s)") if x),
                   f'pasta: biblioteca/banco/{i}/']
    elif t == 'motion':
        linhas += [f'biblioteca/motions/presets/{i}.html', f'prévia: biblioteca/motions/previas/{i}.mp4']
    elif t in ('preset', 'transicao'):
        p = ler_json(BIBLIOTECA / ('presets' if t == 'preset' else 'transicoes') / f'{i}.json', {}) or {}
        linhas += [p.get('nome') or '', p.get('descricao') or '']
    elif t in ('som', 'trilha'):
        p = _catalogo('sons' if t == 'som' else 'trilhas', i)
        linhas += [p.get('nome') or '', p.get('descricao') or '']
    elif t in ('exemplo', 'referencia'):
        pasta = 'exemplos' if t == 'exemplo' else 'referencias'
        e = ler_json(BIBLIOTECA / pasta / f'{i}.json', {}) or {}
        cenas = e.get('cenas') or []
        if cena:
            c = next((x for x in cenas if str(x.get('n')) == cena), None)
            if not c:
                return f'{codigo}: o exemplo {base} tem {len(cenas)} cenas.'
            linhas = [f'{base}·p{cena} · cena {cena} de {e.get("nome")}'] + [f'{k}: {v}' for k, v in c.items() if k not in ('n', 'quadro')]
        else:
            linhas += [f'{e.get("nome")} · {e.get("categoria")} · {len(cenas)} cenas', f'biblioteca/{pasta}/{i}.json (roteiro: biblioteca/{pasta}/{i}/roteiro.md)']
    return '\n'.join(x for x in linhas if x)
