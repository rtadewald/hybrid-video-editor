"""A biblioteca vista pelo motor: o registro dos códigos (`biblioteca/codigos.json`: PRE, MOT, TRA, TRI, BAN, SOM e REF, os exemplos da Calibragem) e o
que cada código é. O projeto guarda só o código; o arquivo se acha por aqui."""
from .base import BIBLIOTECA, ler_json

# o que cada campo do projeto aceita: o prefixo e os tipos do registro
CAMPOS = {'midia': ('BAN', {'midia', 'trecho'}), 'motion': ('MOT', {'motion'}), 'preset': ('PRE', {'preset'}),
          'transicao': ('TRA', {'transicao'}), 'som': ('SOM', {'som'}), 'trilha': ('TRI', {'trilha'})}
NOME = {'midia': 'mídia do banco', 'motion': 'motion', 'preset': 'preset', 'transicao': 'transição', 'som': 'som', 'trilha': 'trilha'}


_REGISTRO: dict = {'data': None, 'codigos': {}}


def codigos() -> dict:
    """O registro, relido quando o arquivo muda (o `ed banco trecho` grava por fora do servidor, que segue de pé)."""
    try:
        data = (BIBLIOTECA / 'codigos.json').stat().st_mtime_ns
    except OSError:
        data = None
    if _REGISTRO['data'] != data or data is None:
        _REGISTRO.update(data=data, codigos=ler_json(BIBLIOTECA / 'codigos.json', {}) or {})
    return _REGISTRO['codigos']


codigos.cache_clear = lambda: _REGISTRO.update(data=None)  # type: ignore[attr-defined]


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


def aprovado(codigo: str, registro: dict | None = None) -> bool:
    """Se o preset `PRE-…` foi aprovado pelo criador (o `aprovado` do JSON dele). Um preset a revisar aparece no app, mas
    o Claude só o usa depois da aprovação (spec §2.3, as três rotas)."""
    r = (codigos() if registro is None else registro).get(codigo) or {}
    return bool(r.get('id') and (ler_json(BIBLIOTECA / 'presets' / f"{r['id']}.json", {}) or {}).get('aprovado'))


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


# ---------------------------------------------------------------- os grupos das disposições (do 18: transicoes.py)

# o grupo de cada disposição, a unidade das favoritas de `transicoes/ordem.json` (o 18: ator = Full ator; dividida = tela
# dividida, comentário e o "ator embaixo", que lá era uma divisão da tela dividida — aqui a Caixa e o Canto; cheia = o
# insert sem o ator)
FAMILIA = {'full-ator': 'ator', 'dividida-50-50': 'dividida', 'dividida-70-30': 'dividida', 'comentario': 'dividida',
           'caixa': 'dividida', 'canto': 'dividida', 'insert-tela-cheia': 'cheia', 'peca': 'cheia',
           'sobreposto': 'ator'}  # o sobreposto é o ator na tela toda com a mídia por cima


# ---------------------------------------------------------------- os motivos das transições especiais

# o porquê de uma transição especial, numa lista curta (a aba Transições da Calibragem e o `ed cena N entrada TRA-… <motivo>`)
MOTIVOS_PADRAO = [{'id': 'fecha-ponto', 'nome': 'Fecha um ponto e abre outro'}, {'id': 'virada', 'nome': 'Virada ou “mas”'},
                  {'id': 'revelacao', 'nome': 'Revelação ou resultado'}, {'id': 'lista', 'nome': 'Item de lista'},
                  {'id': 'cta', 'nome': 'Entrada do CTA'}]


# os estilos de edição: cada um é uma calibragem (as cenas que se decidem nele, os vídeos que o ensinam e as referências)
ESTILO_PADRAO = 'facecam'
ESTILO_ADS = 'ads'  # os anúncios; as cenas são as do facecam
_CENAS_FACECAM = ('full-ator', 'dividida-50-50', 'dividida-70-30', 'caixa', 'canto', 'insert-tela-cheia', 'comentario')


def estilos() -> list[dict]:
    """Os estilos cadastrados na Calibragem (`biblioteca/estilos.json`; sem o arquivo, facecam e ads): `{id, nome, descricao,
    cenas: [{id, nome, o_que_e}]}`. Cada cena sai com `no_editor`: se é uma disposição do catálogo, que o app já monta."""
    from motor.projeto import catalogo
    disps = {d['id']: d for d in catalogo()['formatos']['9:16']['disposicoes']}
    lista = ler_json(BIBLIOTECA / 'estilos.json', None) or [
        {'id': i, 'nome': n, 'descricao': '', 'cenas': [{'id': c} for c in _CENAS_FACECAM]} for i, n in ((ESTILO_PADRAO, 'Facecam'), (ESTILO_ADS, 'Ads'))]
    return [{**e, 'cenas': [{'id': c['id'], 'nome': c.get('nome') or disps.get(c['id'], {}).get('nome', c['id']),
                             'o_que_e': c.get('o_que_e') or disps.get(c['id'], {}).get('o_que_e', ''),
                             'no_editor': c['id'] in disps} for c in e.get('cenas') or []]} for e in lista]


def estilo_de(e: dict) -> str:
    """O estilo de um vídeo da Calibragem ou de um projeto (sem a chave: um anúncio é ads; o resto, VSL
    incluída, facecam)."""
    return e.get('estilo') or estilo_da(e.get('categoria'))


def estilo_da(categoria: str | None) -> str:
    return ESTILO_ADS if (categoria or '').lower() in ('ad', 'cta') else ESTILO_PADRAO


def motivos() -> list[dict]:
    """Os motivos (`transicoes/motivos.json`; sem o arquivo, os de partida)."""
    return ler_json(BIBLIOTECA / 'transicoes' / 'motivos.json', None) or MOTIVOS_PADRAO


# ---------------------------------------------------------------- as transições automáticas

def familia_do_par(de: str, para: str) -> str:
    """A chave do grupo de um corte em `transicoes/ordem.json`: `familia:<grupo de onde sai>><grupo para onde vai>`."""
    return f'familia:{FAMILIA.get(de, "ator")}>{FAMILIA.get(para, "ator")}'


def transicoes_automaticas(cortes: list[tuple[str, str, str | None]], registro: dict | None = None) -> list[str | None]:
    """A transição de cada corte do vídeo, em ordem: a escolhida (o 3º item do corte, um código TRA-…) ou, sem escolha
    (None), o corte seco (None). Cada corte é (disposição de onde sai, disposição para onde vai, escolha).

    Desde 21/12 (Rodrigo) o par não decide mais: o seco é o padrão de todo corte, e as transições especiais (com efeito
    ou som) são escolhidas pelo contexto do texto (fecha um ponto, virada, revelação, lista, CTA), aprendido nos cortes
    marcados na Calibragem (`transicoes_md`, ferramentas/calibragem.py)."""
    registro = codigos() if registro is None else registro
    id_de = {k: v['id'] for k, v in registro.items() if v.get('tipo') == 'transicao'}
    return [None if not escolha or id_de.get(escolha) == 'corte-seco' else escolha for _, _, escolha in cortes]
