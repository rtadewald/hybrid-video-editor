"""A tabela de encaixe (spec §2.3), a trava: disposição + formato da mídia + quantas mídias → os presets permitidos e o
padrão. Mora em `biblioteca/encaixe.json` (`{"criterio", "linhas": [{disposicao, formato_midia, quantas, permitidos,
padrao}]}`; o criador revisa na tela de Presets, o servidor grava pelo `PUT /api/encaixe`).

- O formato da mídia é a proporção do `item.json` do banco (um trecho herda a do pai): `paisagem` (largura/altura acima
  de 1,2), `retrato` (abaixo de 0,85) ou `quadrado`. `quantas`: 1, 2 ou 3 (3 vale "3 ou mais").
- Mídias de formatos diferentes na mesma opção: valem os presets que estão em todas as linhas (a ordem e o padrão são os
  da primeira mídia).
- Sem linha para a combinação, a mídia não cabe e é recusada (troca-se a disposição ou recorta-se a mídia no Banco).
  Disposições sem insert de mídia (full-ator, comentário) e os motions não têm linha.
- Uma mídia sem formato conhecido (sem `item.json`, como nos registros de teste) não é conferida por formato.
O validador das cenas (`projeto.validar_cenas`) passa por `conferir` em toda opção.
"""
from pathlib import Path

from . import biblioteca
from .base import BIBLIOTECA, ler_json

ARQUIVO = BIBLIOTECA / 'encaixe.json'

# Os ajustes rápidos de um preset na cena (`encaixe.rapidos = {id: opção}`, do 18; a matemática está em
# `app/src/previa/ajustes.ts`, que é quem desenha): o id e as opções de cada um. Valem só para a cena; o preset fica igual.
RAPIDOS = {
    'entrada': ['Lenta', 'Normal', 'Rápida'], 'saida': ['Lenta', 'Normal', 'Rápida'],
    'deslize': ['Pouco', 'Como na referência', 'Até a borda'], 'zoom': ['Menos', 'Normal', 'Mais'],
    'zona': ['Topo à esquerda', 'Topo', 'Topo à direita', 'Esquerda', 'Centro', 'Direita', 'Base à esquerda', 'Base', 'Base à direita'],
    'camera': ['Parado', 'Leve', 'Mais'], 'desfoque': ['Sem', 'Normal', 'Mais'], 'tamanho': ['Menor', 'Normal', 'Maior'],
    'proximo': ['Antes', 'Normal', 'Depois'],
}
NOMES_RAPIDOS = {'entrada': 'Entrada', 'saida': 'Saída', 'deslize': 'Até onde desliza', 'zoom': 'Zoom', 'zona': 'Mergulha em',
                 'camera': 'Zoom lento', 'desfoque': 'Desfoque na entrada', 'tamanho': 'Tamanho do card',
                 'proximo': 'Quando o próximo entra'}


def conferir_rapidos(r) -> list[str]:
    if r is None:
        return []
    if not isinstance(r, dict):
        return ['"encaixe.rapidos" é {ajuste: opção}']
    return [f'ajuste rápido {i!r}: vale {", ".join(RAPIDOS)}' if i not in RAPIDOS
            else f'ajuste rápido {i}: {v!r} não é opção ({", ".join(RAPIDOS[i])})' for i, v in r.items()
            if i not in RAPIDOS or v not in RAPIDOS[i]]
_cache: dict = {}


def tabela(arquivo: Path | None = None) -> dict:
    """A tabela, relida quando o arquivo muda (o criador pode editá-la com o servidor no ar)."""
    arquivo = Path(arquivo or ARQUIVO)
    mtime = arquivo.stat().st_mtime if arquivo.exists() else None
    if _cache.get('chave') != (arquivo, mtime):
        _cache.update(chave=(arquivo, mtime), dados=ler_json(arquivo, {'linhas': []}) or {'linhas': []})
    return _cache['dados']


def classificar(largura: float, altura: float) -> str:
    r = largura / altura
    return 'paisagem' if r > 1.2 else 'retrato' if r < 0.85 else 'quadrado'


_MEDIDAS: dict = {}


def _medidas(i: str) -> tuple[float, float] | None:
    """A largura e a altura do item.json, guardadas até ele mudar (o detalhe de uma VSL pergunta centenas de vezes)."""
    arq = BIBLIOTECA / 'banco' / i / 'item.json'
    try:
        data = arq.stat().st_mtime_ns
    except OSError:
        return None
    if (g := _MEDIDAS.get(i)) and g[0] == data:
        return g[1]
    m = ler_json(arq, {}) or {}
    v = (m['largura'], m['altura']) if m.get('largura') and m.get('altura') else None
    _MEDIDAS[i] = (data, v)
    return v


def formato_da_midia(codigo: str, registro: dict | None = None) -> str | None:
    """`paisagem`, `retrato`, `quadrado` ou `None` (sem item.json com as medidas). Um trecho usa as medidas do pai."""
    r = (biblioteca.codigos() if registro is None else registro).get(codigo) or {}
    for i in (r.get('id'), r.get('pai')):
        if i and (v := _medidas(i)):
            return classificar(*v)
    return None


def linha(disposicao: str, formatos: list[str], quantas: int, tab: dict | None = None) -> dict | None:
    """A linha da tabela, `{"padrao", "permitidos", …}`, ou `None` se a combinação não tem linha (a mídia não cabe) ou
    não há mídia. `formatos`: o de cada mídia (paisagem, retrato, quadrado)."""
    if quantas < 1 or not formatos:
        return None
    linhas = (tab or tabela())['linhas']
    q = min(quantas, 3)
    achadas = []
    for f in dict.fromkeys(formatos):
        x = next((l for l in linhas if l['disposicao'] == disposicao and l['formato_midia'] == f and l['quantas'] == q), None)
        if x is None:
            return None
        achadas.append(x)
    if len(achadas) == 1:
        return achadas[0]
    comuns = [p for p in achadas[0]['permitidos'] if all(p in x['permitidos'] for x in achadas[1:])]
    if not comuns:
        return None
    return {'disposicao': disposicao, 'formato_midia': list(dict.fromkeys(formatos)), 'quantas': q, 'permitidos': comuns,
            'padrao': achadas[0]['padrao'] if achadas[0]['padrao'] in comuns else comuns[0]}


def _onde_cabe(formatos: list[str], quantas: int, tab: dict) -> list[str]:
    disps = dict.fromkeys(l['disposicao'] for l in tab['linhas'])
    return [d for d in disps if linha(d, formatos, quantas, tab)]


def conferir(disposicao: str, midias: list[str], preset: str | None, registro: dict | None = None,
             tab: dict | None = None) -> list[str]:
    """Os erros de encaixe de uma opção: o preset existe; a mídia cabe (há linha para disposição + formato + quantas);
    o preset escolhido é um dos permitidos da linha."""
    erros = []
    if preset is not None and (e := biblioteca.conferir(preset, 'preset', registro)):
        erros.append(e)
    if not midias:
        return erros
    formatos = [formato_da_midia(m, registro) for m in midias]
    if None in formatos:  # sem as medidas no banco, não dá para conferir o formato
        return erros
    tab = tab or tabela()
    x = linha(disposicao, formatos, len(midias), tab)
    if x is None:
        quais = ', '.join(f'{m} ({f})' for m, f in zip(midias, formatos))
        cabe = _onde_cabe(formatos, len(midias), tab)
        erros.append(f'A mídia não cabe em {disposicao}: {quais} com {len(midias)} mídia(s) não tem linha na tabela de encaixe. '
                     + (f'Cabe em {", ".join(cabe)}; ' if cabe else '')
                     + 'troque a disposição ou recorte a mídia no Banco.')
    elif preset is not None and preset not in x['permitidos'] and preset not in tab.get('sempre', []):
        erros.append(f'O preset {preset} não é permitido em {disposicao} com {len(midias)} mídia(s) {"/".join(dict.fromkeys(formatos))}: '
                     f'vale {", ".join(x["permitidos"])} (padrão {x["padrao"]})')
    return erros
