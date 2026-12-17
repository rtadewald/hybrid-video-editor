"""O ponto da tabela de encaixe (spec §2.3): disposição + formato da mídia + quantas mídias → os presets permitidos e o
padrão. A TABELA AINDA NÃO EXISTE (fase 4): `linha` devolve `None` e nada é recusado por formato. Quando ela existir,
é só aqui que muda: o validador das cenas (`projeto.validar_cenas`) já passa por `conferir` em toda opção com mídia.
"""
from . import biblioteca


def linha(disposicao: str, formatos: list[str], quantas: int) -> dict | None:
    """A linha da tabela: `{"padrao": "PRE-..", "permitidos": ["PRE-..", …]}`; `None` enquanto não há tabela.
    `formatos`: o formato de cada mídia ("16:9", "9:16"…), lido de `biblioteca/banco/<id>/item.json` por quem chama."""
    return None


def conferir(disposicao: str, midias: list[str], preset: str | None, registro: dict | None = None) -> list[str]:
    """Os erros de encaixe de uma opção. Hoje: só se o preset existe. Com a tabela: a mídia que não cabe é recusada e o
    preset tem de ser um dos permitidos da linha."""
    erros = []
    if preset is not None and (e := biblioteca.conferir(preset, 'preset', registro)):
        erros.append(e)
    tabela = linha(disposicao, [], len(midias))  # os formatos entram aqui quando a tabela existir
    if tabela and preset is not None and preset not in tabela['permitidos']:
        erros.append(f'O preset {preset} não é permitido em {disposicao} com {len(midias)} mídia(s): vale {", ".join(tabela["permitidos"])}')
    return erros
