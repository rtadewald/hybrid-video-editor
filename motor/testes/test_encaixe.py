"""A tabela de encaixe: o formato da mídia, a linha, a mídia que não cabe e o preset fora da linha."""
import pytest

from motor import encaixe
from motor.projeto import cena_nova, validar_cenas, Projeto

TAB = {'linhas': [
    {'disposicao': 'dividida-70-30', 'formato_midia': 'paisagem', 'quantas': 1, 'permitidos': ['PRE-11', 'PRE-05'], 'padrao': 'PRE-11'},
    {'disposicao': 'dividida-70-30', 'formato_midia': 'quadrado', 'quantas': 1, 'permitidos': ['PRE-05', 'PRE-16'], 'padrao': 'PRE-05'},
    {'disposicao': 'caixa', 'formato_midia': 'retrato', 'quantas': 1, 'permitidos': ['PRE-04'], 'padrao': 'PRE-04'},
    {'disposicao': 'caixa', 'formato_midia': 'paisagem', 'quantas': 3, 'permitidos': ['PRE-10'], 'padrao': 'PRE-10'}]}
REG = {'BAN-L': {'tipo': 'midia', 'id': 'l'}, 'BAN-Q': {'tipo': 'midia', 'id': 'q'}, 'BAN-R': {'tipo': 'midia', 'id': 'r'},
       'PRE-04': {'tipo': 'preset', 'id': 'p4'}, 'PRE-05': {'tipo': 'preset', 'id': 'p5'}, 'PRE-10': {'tipo': 'preset', 'id': 'p10'},
       'PRE-11': {'tipo': 'preset', 'id': 'p11'}, 'PRE-16': {'tipo': 'preset', 'id': 'p16'}}


@pytest.fixture(autouse=True)
def formatos(monkeypatch):
    monkeypatch.setattr(encaixe, 'formato_da_midia', lambda c, r=None: {'BAN-L': 'paisagem', 'BAN-Q': 'quadrado', 'BAN-R': 'retrato'}.get(c))
    monkeypatch.setattr(encaixe, 'tabela', lambda arquivo=None: TAB)


def test_classificar():
    assert encaixe.classificar(1920, 1080) == 'paisagem' and encaixe.classificar(1080, 1920) == 'retrato'
    assert encaixe.classificar(1080, 1080) == 'quadrado' and encaixe.classificar(1080, 1350) == 'retrato'
    assert encaixe.classificar(1440, 1080) == 'paisagem' and encaixe.classificar(1200, 1080) == 'quadrado'


def test_linha():
    assert encaixe.linha('dividida-70-30', ['paisagem'], 1)['padrao'] == 'PRE-11'
    assert encaixe.linha('caixa', ['paisagem'] * 5, 5)['padrao'] == 'PRE-10'  # 3 vale "3 ou mais"
    assert encaixe.linha('dividida-70-30', ['retrato'], 1) is None
    assert encaixe.linha('full-ator', [], 0) is None


def test_formatos_misturados_ficam_com_o_que_vale_para_todos():
    x = encaixe.linha('dividida-70-30', ['paisagem', 'quadrado'], 1)
    assert x['permitidos'] == ['PRE-05'] and x['padrao'] == 'PRE-05'


def test_conferir():
    assert encaixe.conferir('dividida-70-30', ['BAN-L'], None, REG) == []
    assert encaixe.conferir('dividida-70-30', ['BAN-L'], 'PRE-05', REG) == []
    e = encaixe.conferir('dividida-70-30', ['BAN-L'], 'PRE-04', REG)
    assert len(e) == 1 and 'PRE-04' in e[0] and 'PRE-11, PRE-05' in e[0]
    e = encaixe.conferir('dividida-70-30', ['BAN-R'], None, REG)
    assert len(e) == 1 and 'não cabe' in e[0] and 'retrato' in e[0] and 'caixa' in e[0]


def test_midia_sem_formato_nao_e_conferida():
    assert encaixe.conferir('dividida-70-30', ['BAN-X'], None, {**REG, 'BAN-X': {'tipo': 'midia', 'id': 'x'}}) == []


def test_o_validador_recusa_a_midia_que_nao_cabe(pasta):
    p = Projeto(pasta, REG)
    cena = {**cena_nova('w00000', 'w00002', 'dividida-70-30'), 'tipo': 'video-oficial', 'opcoes': [{'midias': ['BAN-R']}]}
    e = validar_cenas({'cenas': [cena]}, p['projeto'], p['palavras'], registro=REG)
    assert len(e) == 1 and 'não cabe' in e[0]
    cena['disposicao'] = 'caixa'
    assert validar_cenas({'cenas': [cena]}, p['projeto'], p['palavras'], registro=REG) == []


def test_a_tabela_da_biblioteca_e_coerente(monkeypatch):
    monkeypatch.undo()
    if not encaixe.ARQUIVO.exists():
        pytest.skip('sem biblioteca/encaixe.json nesta máquina')
    linhas = encaixe.tabela()['linhas']
    vistos = set()
    for l in linhas:
        chave = (l['disposicao'], l['formato_midia'], l['quantas'])
        assert chave not in vistos and l['padrao'] in l['permitidos'] and l['quantas'] in (1, 2, 3)
        assert l['formato_midia'] in ('paisagem', 'retrato', 'quadrado') and all(p.startswith('PRE-') for p in l['permitidos'])
        vistos.add(chave)
    assert not any(l['disposicao'] in ('full-ator', 'motion-tela-cheia', 'comentario') for l in linhas)
