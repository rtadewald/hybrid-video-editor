"""Um projeto de mentira, pequeno, sem rede nem chaves: 12 palavras, um registro de códigos de bolso."""
import json

import pytest

REGISTRO = {'BAN-001': {'tipo': 'midia', 'id': 'a'}, 'BAN-002': {'tipo': 'midia', 'id': 'b'}, 'BAN-002.1': {'tipo': 'trecho', 'id': 'c', 'pai': 'b'},
            'MOT-01': {'tipo': 'motion', 'id': 'lettering'}, 'PRE-01': {'tipo': 'preset', 'id': 'p'},
            'TRA-01': {'tipo': 'transicao', 'id': 't'}, 'SOM-01': {'tipo': 'som', 'id': 's'},
            'TRI-01': {'tipo': 'trilha', 'id': 'tr1'}, 'TRI-02': {'tipo': 'trilha', 'id': 'tr2'}}


def palavras(n=12, passo=0.5, dur=0.4):
    return [{'id': f'w{i:05d}', 'texto': f'p{i}', 'inicio': round(i * passo, 3), 'fim': round(i * passo + dur, 3)} for i in range(n)]


@pytest.fixture
def registro():
    return REGISTRO


@pytest.fixture
def pasta(tmp_path):
    """projetos/<slug>/ já preparado e cortado: dois clipes (w0..w5 e w8..w11; w6 e w7 saíram)."""
    p = tmp_path / 'teste'
    p.mkdir()
    arquivos = {
        'projeto': {'versao_formato': 1, 'id': 'teste', 'nome': 'Teste', 'formato': '9:16', 'saida': {'largura': 1080, 'altura': 1920},
                    'fontes': [{'id': 'f1', 'papel': 'bruto', 'arquivo': 'midia/bruto.mp4', 'duracao': 6.0}], 'velocidade': 1.0,
                    'estado': 'cortado', 'trava': None},
        'palavras': {'motor': 'teste', 'palavras': palavras(), 'silencios': []},
        'cortes': {'mantidas': [['w00000', 'w00005'], ['w00008', 'w00011']], 'duvidas': [], 'parametros': {},
                   'clipes': [{'id': 'c1', 'fonte': 'f1', 'inicio': 0.0, 'fim': 3.0, 'palavra_ini': 'w00000', 'palavra_fim': 'w00005'},
                              {'id': 'c2', 'fonte': 'f1', 'inicio': 4.0, 'fim': 6.0, 'palavra_ini': 'w00008', 'palavra_fim': 'w00011'}]},
        'cenas': {'cenas': []}, 'legenda': {'ajustes': {}}, 'comentarios': {'comentarios': []},
    }
    for nome, d in arquivos.items():
        (p / f'{nome}.json').write_text(json.dumps(d, ensure_ascii=False), encoding='utf-8')
    return p
