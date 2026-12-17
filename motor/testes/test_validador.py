import json

import pytest

from motor.base import Recusa
from motor.projeto import Projeto, Tempo, cena_nova, validar_cenas, validar_cortes, validar_projeto


def _cena(ini, fim, **k):
    return {**cena_nova(ini, fim), **k}


def _erros(pasta, registro, cenas):
    p = Projeto(pasta, registro)
    return validar_cenas({'cenas': cenas}, p['projeto'], p['palavras'], registro=registro)


def test_projeto_preparado_e_valido(pasta, registro):
    assert Projeto(pasta, registro).validar() == []


def test_cenas_validas(pasta, registro):
    cenas = [_cena('w00000', 'w00002'),
             _cena('w00003', 'w00005', disposicao='dividida-70-30', tipo='video-oficial', aparece='o agente abre o Mail',
                   opcoes=[{'midias': ['BAN-001']}, {'midias': ['BAN-002.1']}, {'motion': 'MOT-01', 'tipo': 'motion', 'disposicao': 'motion-tela-cheia'}]),
             _cena('w00008', 'w00011', disposicao='motion-tela-cheia', tipo='lettering', opcoes=[{'motion': 'MOT-01', 'campos': {'texto': 'Skydive'}}])]
    assert _erros(pasta, registro, cenas) == []


def test_disposicao_fora_do_catalogo_diz_as_validas(pasta, registro):
    e = _erros(pasta, registro, [_cena('w00000', 'w00002', disposicao='dividida-80-20')])
    assert len(e) == 1 and 'dividida-80-20' in e[0] and 'dividida-70-30' in e[0] and 'full-ator' in e[0]


def test_tipo_fora_do_catalogo(pasta, registro):
    e = _erros(pasta, registro, [_cena('w00000', 'w00002', disposicao='caixa', tipo='gif')])
    assert 'gif' in e[0] and 'video-oficial' in e[0]


def test_full_ator_nao_tem_insert(pasta, registro):
    e = _erros(pasta, registro, [_cena('w00000', 'w00002', tipo='video-oficial', opcoes=[{'midias': ['BAN-001']}])])
    assert 'não tem insert' in e[0]


def test_disposicao_que_nao_aceita_o_tipo(pasta, registro):
    e = _erros(pasta, registro, [_cena('w00000', 'w00002', disposicao='insert-tela-cheia', tipo='lettering', opcoes=[{'motion': 'MOT-01'}])])
    assert 'não aceita o tipo lettering' in e[0]
    e = _erros(pasta, registro, [_cena('w00000', 'w00002', disposicao='motion-tela-cheia', tipo='video-oficial', opcoes=[{'midias': ['BAN-001']}])])
    assert 'não aceita o tipo video-oficial' in e[0]


def test_midia_em_tipo_de_motion_e_o_contrario(pasta, registro):
    e = _erros(pasta, registro, [_cena('w00000', 'w00002', disposicao='caixa', tipo='lettering', opcoes=[{'midias': ['BAN-001']}])])
    assert 'pede um motion' in e[0]
    e = _erros(pasta, registro, [_cena('w00000', 'w00002', disposicao='caixa', tipo='video-oficial', opcoes=[{'motion': 'MOT-01'}])])
    assert 'pede mídia do banco' in e[0]


def test_codigo_que_nao_existe_ou_de_outro_tipo(pasta, registro):
    for codigo in ('BAN-999', 'MOT-01', 'banana'):
        e = _erros(pasta, registro, [_cena('w00000', 'w00002', disposicao='caixa', tipo='video-oficial', opcoes=[{'midias': [codigo]}])])
        assert codigo in e[0] and 'BAN-' in e[0]
    e = _erros(pasta, registro, [_cena('w00000', 'w00002', encaixe={'preset': 'PRE-99', 'ajustes': {}})])
    assert 'PRE-99' in e[0]
    e = _erros(pasta, registro, [_cena('w00000', 'w00002', enriquecimento={'entrada': 'TRA-09', 'sons': []})])
    assert 'TRA-09' in e[0]


def test_som_preso_a_palavra_da_cena(pasta, registro):
    ok = _cena('w00000', 'w00002', enriquecimento={'entrada': 'TRA-01', 'sons': [{'som': 'SOM-01', 'palavra': 'w00001'}]})
    assert _erros(pasta, registro, [ok]) == []
    fora = _cena('w00000', 'w00002', enriquecimento={'entrada': None, 'sons': [{'som': 'SOM-01', 'palavra': 'w00009'}]})
    assert 'não é uma palavra desta cena' in _erros(pasta, registro, [fora])[0]


def test_palavras_das_cenas(pasta, registro):
    assert 'não existe' in _erros(pasta, registro, [_cena('w00000', 'w99999')])[0]
    assert 'invertida' in _erros(pasta, registro, [_cena('w00003', 'w00001')])[0]
    assert 'sobreposta' in _erros(pasta, registro, [_cena('w00000', 'w00004'), _cena('w00004', 'w00006')])[0]


def test_escolhida_e_autor(pasta, registro):
    e = _erros(pasta, registro, [_cena('w00000', 'w00002', disposicao='caixa', tipo='video-oficial', opcoes=[{'midias': ['BAN-001']}], escolhida=3)])
    assert 'escolhida' in e[0]
    assert 'autor' in _erros(pasta, registro, [_cena('w00000', 'w00002', autor='gemini')])[0]


def test_16x9_ainda_nao_tem_disposicoes(pasta, registro):
    p = Projeto(pasta, registro)
    p['projeto']['formato'] = '16:9'
    assert validar_projeto(p['projeto']) == []  # o formato do projeto já aceita o 16:9
    e = validar_cenas({'cenas': [_cena('w00000', 'w00002')]}, p['projeto'], p['palavras'], registro=registro)
    assert 'não existe no 16:9' in e[0] and 'nenhuma definida' in e[0]


def test_projeto_e_cortes_malformados(pasta, registro):
    p = Projeto(pasta, registro)
    assert 'formato' in validar_projeto({**p['projeto'], 'formato': '4:5'})[0]
    assert 'estado' in validar_projeto({**p['projeto'], 'estado': 'pronto'})[0]
    assert 'clipe malformado' in validar_cortes({'mantidas': [], 'clipes': [{'id': 'c1', 'fonte': 'f1', 'inicio': 2, 'fim': 1,
                                                                             'palavra_ini': 'w00000', 'palavra_fim': 'w00001'}]}, p['palavras'])[0]


def test_gravar_recusa_e_nao_toca_no_disco(pasta, registro):
    p = Projeto(pasta, registro)
    p['cenas']['cenas'].append(_cena('w00000', 'w00002', disposicao='inventada'))
    antes = (pasta / 'cenas.json').read_text()
    with pytest.raises(Recusa, match='full-ator'):
        p.gravar('teste')
    assert (pasta / 'cenas.json').read_text() == antes and not (pasta / 'historico.jsonl').exists()


def test_palavras_nao_mudam(pasta, registro):
    p = Projeto(pasta, registro)
    p['palavras']['palavras'][0]['texto'] = 'outra'
    with pytest.raises(Recusa, match='não muda'):
        p.gravar('teste')


def test_tempos_calculados_das_palavras(pasta, registro):
    p = Projeto(pasta, registro)
    t = p.tempo()
    assert t.total == 5.0
    assert t.da_palavra('w00000') == 0.0 and t.da_palavra('w00002') == 1.0
    assert t.da_palavra('w00006') is None  # cortada
    assert t.da_palavra('w00008') == 3.0  # a 1ª do 2º clipe começa no corte
    assert t.da_palavra('w00009') == 3.5
    cenas = [_cena('w00000', 'w00002'), _cena('w00003', 'w00005'), _cena('w00008', 'w00011')]
    assert t.das_cenas(cenas) == [(0.0, 1.5), (1.5, 3.0), (3.0, 5.0)]
    # a velocidade encolhe tudo; nada no projeto guarda segundos de saída
    assert Tempo(p['palavras'], p['cortes'], 1.25).total == 4.0
    assert all('inicio' not in c and 'fim' not in c for c in cenas)


def test_centenas_de_cenas(tmp_path, registro):
    """Vídeo longo: 3 000 palavras, 600 cenas; validar e calcular os tempos segue instantâneo."""
    ws = [{'id': f'w{i:05d}', 'texto': 'p', 'inicio': i * 0.5, 'fim': i * 0.5 + 0.4} for i in range(3000)]
    proj = {'id': 'l', 'nome': 'l', 'formato': '9:16', 'saida': {'largura': 1080, 'altura': 1920}, 'estado': 'cortado',
            'fontes': [{'id': 'f1', 'papel': 'bruto', 'arquivo': 'x', 'duracao': 1500}]}
    cenas = [_cena(ws[i]['id'], ws[i + 4]['id'], disposicao='caixa', tipo='video-oficial', opcoes=[{'midias': ['BAN-001']}, {'midias': ['BAN-002']}])
             for i in range(0, 3000, 5)]
    assert validar_cenas({'cenas': cenas}, proj, {'palavras': ws}, registro=registro) == []
    cortes = {'clipes': [{'id': 'c1', 'fonte': 'f1', 'inicio': 0, 'fim': 1500, 'palavra_ini': ws[0]['id'], 'palavra_fim': ws[-1]['id']}]}
    assert len(Tempo({'palavras': ws}, cortes).das_cenas(cenas)) == 600
