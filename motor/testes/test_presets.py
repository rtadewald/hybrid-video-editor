"""A forma da receita que o Claude propõe (rota 3, spec §2.3): as dos presets da biblioteca passam; uma quebrada não."""
import json
from pathlib import Path

from motor import presets


def test_receitas_da_biblioteca_passam():
    arqs = [a for a in sorted(Path(presets.PASTA).glob('*.json')) if 'receita' in (json.loads(a.read_text()) or {})]
    for a in arqs:
        assert presets.conferir_receita(json.loads(a.read_text())['receita']) == [], a.name


def test_receita_quebrada_e_recusada():
    assert presets.conferir_receita({'formato': 'x', 'cards': []})
    erros = presets.conferir_receita({'formato': 'vertical', 'fundo': 'proprio', 'duracao_ref': 1,
                                      'cards': [{'repouso': {'cx': 50}, 'inicio_frac': 0, 'sai_antes_do_fim': 0, 'ajuste': 'cover',
                                                 'entrada': {'duracao': 0.3, 'de': {'dx': 0}}}]})
    assert any('repouso sem' in e for e in erros) and any('entrada' in e for e in erros)
