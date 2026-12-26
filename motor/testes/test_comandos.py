import json

import pytest

from motor.base import Recusa
from motor import comandos
from motor.comandos import executar
from motor.projeto import historico, versoes


@pytest.fixture
def ed(pasta, registro, tmp_path):
    """O `ed` num projeto com três cenas: full-ator · dividida com vídeo oficial (sem mídia ainda) · full-ator."""
    direcao = tmp_path / 'direcao.json'
    direcao.write_text(json.dumps({'cenas': [
        {'palavras': ['w00000', 'w00002']},
        {'palavras': ['w00003', 'w00005'], 'disposicao': 'dividida-70-30', 'aparece': 'o agente abre o Mail'},
        {'palavras': ['w00008', 'w00011']}]}))

    def rodar(*args, autor='claude', a_pedido=False):
        return executar(pasta, list(args), autor, a_pedido, registro)
    rodar('cenas', 'aplicar', str(direcao))
    return rodar


def cenas(pasta):
    return json.loads((pasta / 'cenas.json').read_text())['cenas']


def test_cenas_e_cena(ed):
    lista = ed('cenas').splitlines()
    assert len(lista) == 3 and lista[1].startswith('#2 0:01,5–0:03,0 [Dividida 70/30: o agente abre o Mail · sem mídia]')
    assert ed('cenas', '2-2').splitlines() == [lista[1]]
    assert 'fala: "p3 p4 p5"' in ed('cena', '2') and 'autor: claude' in ed('cena', '2')


def test_comandos_mudam_a_cena(ed, pasta, monkeypatch):
    assert 'BAN-001' in ed('cena', '2', 'midia', 'BAN-001')
    ed('cena', '2', 'opcao', '+BAN-002')
    ed('cena', '2', 'opcao', '+MOT-01', 'disposicao=insert-tela-cheia', 'texto=Skydive')
    c = cenas(pasta)[1]
    assert c['opcoes'] == [{'midias': ['BAN-001']}, {'midias': ['BAN-002']},
                           {'motion': 'MOT-01', 'disposicao': 'insert-tela-cheia', 'campos': {'texto': 'Skydive'}}]
    assert c['escolhida'] == 0
    assert '[Insert tela cheia: o agente abre o Mail · MOT-01' in ed('cena', '2', 'opcao', '3')
    ed('cena', '2', 'opcao', '-3')
    assert cenas(pasta)[1]['escolhida'] == 0 and len(cenas(pasta)[1]['opcoes']) == 2
    assert 'Dividida 50/50' in ed('cena', '2', 'disposicao', 'Dividida 50/50')  # pelo nome também
    with pytest.raises(Recusa, match='a revisar'):  # o Claude não usa preset a revisar (spec §2.3)
        ed('cena', '2', 'preset', 'PRE-01')
    monkeypatch.setattr(comandos.biblioteca, 'aprovado', lambda cod, reg=None: True)
    ed('cena', '2', 'preset', 'PRE-01')
    ed('cena', '2', 'entrada', 'TRA-01')
    with pytest.raises(Recusa):  # som solto na cena não existe mais: o som é do preset e da transição
        ed('cena', '2', 'som', '+SOM-01', 'w00004')
    c = cenas(pasta)[1]
    assert c['encaixe']['preset'] == 'PRE-01' and c['enriquecimento']['entrada'] == 'TRA-01' and not c['enriquecimento'].get('sons')


def test_valor_fora_do_catalogo_e_recusado_com_as_opcoes(ed, pasta):
    ed('cena', '2', 'midia', 'BAN-001')
    antes = cenas(pasta)
    n = len(historico(pasta))
    with pytest.raises(Recusa, match='dividida-50-50, dividida-70-30'):
        ed('cena', '2', 'disposicao', 'dividida-80-20')
    with pytest.raises(Recusa, match='tipo de insert saiu'):
        ed('cena', '2', 'tipo', 'gif')
    with pytest.raises(Recusa, match='BAN-…'):
        ed('cena', '2', 'midia', 'BAN-999')
    with pytest.raises(Recusa, match='não aceita mídia do banco'):
        ed('cena', '2', 'disposicao', 'comentario')
    with pytest.raises(Recusa, match='não tem insert'):
        ed('cena', '1', 'midia', 'BAN-001')
    with pytest.raises(Recusa, match='3 cena'):
        ed('cena', '9', 'midia', 'BAN-001')
    with pytest.raises(Recusa, match='preparado, cortado'):
        ed('estado', 'pronto')
    assert cenas(pasta) == antes and len(historico(pasta)) == n  # nada gravado, nada no histórico


def test_full_ator_tira_o_insert_e_o_desfazer_devolve(ed, pasta):
    ed('cena', '2', 'midia', 'BAN-001')
    assert 'saíram o que aparece e 1 opção' in ed('cena', '2', 'disposicao', 'full-ator')
    assert cenas(pasta)[1]['opcoes'] == [] and cenas(pasta)[1]['aparece'] == ''
    ed('desfazer')
    assert cenas(pasta)[1]['opcoes'] == [{'midias': ['BAN-001']}] and cenas(pasta)[1]['aparece'] == 'o agente abre o Mail'


def test_desfazer_passo_a_passo(ed, pasta):
    zero = cenas(pasta)
    ed('cena', '2', 'midia', 'BAN-001')
    um = cenas(pasta)
    ed('cena', '2', 'opcao', '+BAN-002')
    ed('cena', '3', 'dividir', 'w00010')
    assert len(cenas(pasta)) == 4
    assert 'cena 3 dividir w00010' in ed('desfazer')
    assert 'cena 2 opcao +BAN-002' in ed('desfazer')
    assert cenas(pasta) == um
    ed('desfazer')
    assert cenas(pasta) == zero
    assert 'cenas aplicar' in ed('desfazer')
    assert cenas(pasta) == []
    with pytest.raises(Recusa, match='Nada para desfazer'):
        ed('desfazer')
    # um comando novo depois de desfazer segue a vida; o desfazer pega só ele
    ed('estado', 'inserts')
    assert 'estado inserts' in ed('desfazer')
    assert json.loads((pasta / 'projeto.json').read_text())['estado'] == 'cortado'


def test_desfazer_recusa_se_o_arquivo_mudou_por_fora(ed, pasta):
    ed('cena', '2', 'midia', 'BAN-001')
    d = json.loads((pasta / 'cenas.json').read_text())
    d['cenas'][1]['aparece'] = 'mexido à mão no arquivo'
    (pasta / 'cenas.json').write_text(json.dumps(d))
    with pytest.raises(Recusa, match='mudou por fora'):
        ed('desfazer')
    assert json.loads((pasta / 'cenas.json').read_text()) == d


def test_historico_guarda_so_o_pedaco_que_mudou(ed, pasta):
    ed('cena', '2', 'midia', 'BAN-001')
    ultima = historico(pasta)[-1]
    assert ultima['comando'] == 'cena 2 midia BAN-001' and ultima['autor'] == 'claude'
    (m,) = ultima['mudancas']
    assert m['arquivo'] == 'cenas' and m['em'] == 1 and len(m['antes']) == len(m['depois']) == 1


def test_o_que_o_criador_mudou_o_claude_nao_mexe(ed, pasta):
    ed('cena', '2', 'midia', 'BAN-001')
    ed('cena', '2', 'ajuste', 'zoom', '1.2', autor='criador')
    assert cenas(pasta)[1]['autor'] == 'criador' and cenas(pasta)[1]['encaixe']['ajustes'] == {'zoom': 1.2}
    with pytest.raises(Recusa, match='--a-pedido'):
        ed('cena', '2', 'midia', 'BAN-002')
    ed('cena', '1', 'disposicao', 'full-ator')  # as outras cenas seguem livres
    ed('cena', '2', 'midia', 'BAN-002', a_pedido=True)
    assert cenas(pasta)[1]['opcoes'][0]['midias'] == ['BAN-002'] and cenas(pasta)[1]['autor'] == 'claude'
    with pytest.raises(Recusa, match='só do criador'):
        ed('cena', '2', 'ajuste', 'zoom', '2')


def test_dividir_e_juntar(ed, pasta):
    assert ed('cena', '3', 'dividir', 'w00010').count('\n') == 1
    assert [c['palavras'] for c in cenas(pasta)] == [['w00000', 'w00002'], ['w00003', 'w00005'], ['w00008', 'w00009'], ['w00010', 'w00011']]
    ed('cena', '3', 'juntar')
    ed('cena', '2', 'dividir', 'w00004')  # a de depois nasce na mesma disposição, sem o que aparece
    assert [(c['disposicao'], c['aparece']) for c in cenas(pasta)][1:3] == [('dividida-70-30', 'o agente abre o Mail'), ('dividida-70-30', '')]
    ed('cena', '2', 'juntar')
    assert [c['palavras'] for c in cenas(pasta)][2:] == [['w00008', 'w00011']]
    with pytest.raises(Recusa, match='dentro da cena'):
        ed('cena', '3', 'dividir', 'w00002')
    with pytest.raises(Recusa, match='última'):
        ed('cena', '3', 'juntar')


def test_versoes(ed, pasta):
    ed('cena', '2', 'midia', 'BAN-001')
    assert ed('versao', 'salvar', 'primeira', 'entrega') == 'Versão v1 salva.'
    foto = cenas(pasta)
    ed('cena', '2', 'midia', 'BAN-002')
    ed('legenda', 'w00001', 'Skydive')
    assert ed('versao', 'salvar') == 'Versão v2 salva.' and versoes(pasta) == [1, 2]
    assert 'primeira entrega' in ed('versao', 'listar')
    assert ed('versao', 'voltar', '1') == 'O projeto voltou à v1.'
    assert cenas(pasta) == foto and json.loads((pasta / 'legenda.json').read_text()) == {'ajustes': {}}
    ed('desfazer')  # voltar a uma versão é um comando como os outros
    assert cenas(pasta)[1]['opcoes'][0]['midias'] == ['BAN-002']
    with pytest.raises(Recusa, match='v1, v2'):
        ed('versao', 'voltar', '7')


def test_legenda_e_resumo(ed, pasta):
    assert ed('legenda', 'w00001', 'Skydive') == 'w00001: "p1" → "Skydive"'
    assert '"p0 Skydive p2"' in ed('cenas', '1')
    with pytest.raises(Recusa):
        ed('legenda', 'w99999', 'x')
    r = ed()
    assert '3 cenas' in r and 'cena 2: falta a mídia ou o motion' in r
    assert ed('validar').startswith('0 erro(s)\n1 pendência(s)')


def test_ajustes_do_video_todo(ed, pasta):
    """Velocidade, look, enquadramento, áudio e o jeito da legenda: em projeto.json, validados e desfazíveis."""
    ed('velocidade', '1,2', autor='criador')
    ed('look', 'vinheta', 'forte', autor='criador')
    ed('look', 'intensidade', '0.5', autor='criador')
    ed('enquadramento', '0.3', autor='criador')
    ed('audio', 'nivel', 'fundo', '-4.5', autor='criador')
    ed('audio', 'mudo', 'sim', autor='criador')
    ed('legenda', 'modo', 'frase', autor='criador')
    ed('legenda', 'ligada', 'nao', autor='criador')
    pr = json.loads((pasta / 'projeto.json').read_text())
    assert pr['velocidade'] == 1.2 and pr['look']['vinheta'] == 'forte' and pr['look']['intensidade'] == 0.5
    assert pr['enquadramento'] == {'x': 0.3} and pr['audio']['niveis']['fundo'] == -4.5 and pr['audio']['fundo_mudo'] is True
    assert pr['legenda'] == {'ligada': False, 'modo': 'frase'}
    for args in (('velocidade', '2'), ('look', 'vinheta', 'roxa'), ('audio', 'nivel', 'fundo', '9'), ('audio', 'fundo', 'BAN-001'),
                 ('look', 'lut', 'nao-existe'), ('legenda', 'modo', 'linha')):
        with pytest.raises(Recusa):
            ed(*args)
    ed('desfazer')
    assert json.loads((pasta / 'projeto.json').read_text())['legenda']['ligada'] is True


def test_cortes_tirar_e_manter(ed, pasta):
    """Tirar e devolver palavras refaz as mantidas e os clipes; as cenas seguem presas às palavras."""
    ed('cortes', 'tirar', 'w00003', 'w00004', autor='criador')
    c = json.loads((pasta / 'cortes.json').read_text())
    assert c['mantidas'] == [['w00000', 'w00002'], ['w00005', 'w00005'], ['w00008', 'w00011']]
    ed('cortes', 'manter', 'w00003', 'w00007', autor='criador')
    c = json.loads((pasta / 'cortes.json').read_text())
    assert c['mantidas'] == [['w00000', 'w00011']] and len(c['clipes']) >= 1
    with pytest.raises(Recusa):
        ed('cortes', 'tirar', 'w00000', 'w00011')
    with pytest.raises(Recusa):
        ed('cortes', 'tirar', 'w00003')


def test_cortes_borda_a_mao(ed, pasta):
    """A ponta acertada à mão vale por cima da automática, sobrevive a outro corte enquanto a palavra for ponta, fica
    dentro do clipe e `-` a devolve ao automático."""
    ed('cortes', 'tirar', 'w00003', 'w00004', autor='criador')
    cl = lambda: {c['palavra_ini']: c for c in json.loads((pasta / 'cortes.json').read_text())['clipes']}
    auto = cl()['w00005']['inicio']
    ed('cortes', 'borda', 'w00005', 'inicio', f'{auto - 0.03:.3f}', autor='criador')
    c = json.loads((pasta / 'cortes.json').read_text())
    assert abs(cl()['w00005']['inicio'] - (auto - 0.03)) < 1e-6 and c['bordas']['w00005:inicio']['auto'] == round(auto, 3)
    ed('cortes', 'tirar', 'w00009', 'w00009', autor='criador')  # outro corte: a borda fica
    assert abs(cl()['w00005']['inicio'] - (auto - 0.03)) < 1e-6
    ed('cortes', 'borda', 'w00005', 'inicio', '99', autor='criador')  # além do fim do clipe: fica dentro dele
    k = cl()['w00005']
    assert k['inicio'] < k['fim']
    ed('cortes', 'borda', 'w00005', 'inicio', '-', autor='criador')
    assert abs(cl()['w00005']['inicio'] - auto) < 1e-6 and 'bordas' not in json.loads((pasta / 'cortes.json').read_text())
    with pytest.raises(Recusa):
        ed('cortes', 'borda', 'w00006', 'inicio', '1.0')  # w00006 não é ponta de trecho


def test_mover_a_troca_entre_cenas(ed, pasta):
    """`cena N inicio <palavra>` move a troca: a cena N começa na palavra e a anterior acaba na que ficou antes dela."""
    ed('cena', '2', 'inicio', 'w00002', autor='criador')
    c = cenas(pasta)
    assert c[0]['palavras'] == ['w00000', 'w00001'] and c[1]['palavras'] == ['w00002', 'w00005']
    ed('cena', '3', 'inicio', 'w00009', autor='criador')  # w6 e w7 saíram: a cena 2 acaba na w8
    c = cenas(pasta)
    assert c[1]['palavras'] == ['w00002', 'w00008'] and c[2]['palavras'] == ['w00009', 'w00011']
    for args in (('cena', '1', 'inicio', 'w00001'), ('cena', '2', 'inicio', 'w00000'), ('cena', '2', 'inicio', 'w00010')):
        with pytest.raises(Recusa):
            ed(*args)


# ---------------------------------------------------------------- as transições automáticas

REG_TRA = {'TRA-01': {'tipo': 'transicao', 'id': 'seco'}, 'TRA-02': {'tipo': 'transicao', 'id': 'clique'},
           'TRA-03': {'tipo': 'transicao', 'id': 'luz'}, 'TRA-04': {'tipo': 'transicao', 'id': 'zoom'},
           'TRA-05': {'tipo': 'transicao', 'id': 'corte-seco'}}


def _auto(cortes):
    from motor.biblioteca import transicoes_automaticas
    return transicoes_automaticas(cortes, REG_TRA)


def test_automatica_e_o_corte_seco_e_a_escolha_fica():
    cortes = [('full-ator', 'dividida-50-50', None), ('dividida-50-50', 'full-ator', 'TRA-03'),
              ('full-ator', 'canto', 'TRA-05'), ('caixa', 'full-ator', None)]
    # o par não decide mais (21/12): sem escolha, o corte seco; a especial escolhida fica; o corte seco escolhido é None
    assert _auto(cortes) == [None, 'TRA-03', None, None]


def test_ed_transicoes_auto_so_preenche_o_que_ninguem_escolheu(ed, pasta):
    reg = {**REG_TRA}

    def rodar(*args, autor='claude', a_pedido=False):
        return executar(pasta, list(args), autor, a_pedido, reg)
    lista = rodar('transicoes')
    assert '#2' in lista and 'corte seco (automática)' in lista
    assert all(c['enriquecimento']['entrada'] is None for c in cenas(pasta))
    # o criador escolhe a da cena 3: o auto grava só a da 2, e não mexe na do criador nem com refazer
    rodar('cena', '3', 'entrada', 'TRA-04', autor='criador')
    assert cenas(pasta)[2]['enriquecimento']['entrada_autor'] == 'criador'
    assert rodar('transicoes', 'auto').startswith('1 corte(s)')
    c = cenas(pasta)
    assert c[1]['enriquecimento']['entrada'] == 'TRA-05' and c[1]['enriquecimento']['entrada_autor'] == 'claude'  # o seco gravado
    assert c[2]['enriquecimento']['entrada'] == 'TRA-04'
    rodar('transicoes', 'auto', 'refazer')
    assert cenas(pasta)[2]['enriquecimento']['entrada'] == 'TRA-04'
    assert '(escolhida: criador)' in rodar('transicoes')
    # uma especial com o motivo; o motivo errado é recusado; o seco tira o motivo
    rodar('cena', '2', 'entrada', 'TRA-03', 'virada')
    assert cenas(pasta)[1]['enriquecimento']['entrada_motivo'] == 'virada' and 'motivo virada' in rodar('transicoes')
    with pytest.raises(Recusa):
        rodar('cena', '2', 'entrada', 'TRA-03', 'qualquer')
    rodar('cena', '2', 'entrada', '-')
    assert 'entrada_motivo' not in cenas(pasta)[1]['enriquecimento']
    # auto volta à automática
    rodar('cena', '2', 'entrada', 'auto')
    assert cenas(pasta)[1]['enriquecimento']['entrada'] is None and 'entrada_autor' not in cenas(pasta)[1]['enriquecimento']


def test_o_zoom_e_do_encaixe_e_nao_vaza_para_o_seguinte(ed, pasta):
    ed('cena', '2', 'midia', 'BAN-001')
    ed('cena', '2', 'ajuste', 'zoom', '1.8', autor='criador')
    ed('cena', '2', 'ajuste', 'y', '-14', autor='criador')
    ed('cena', '2', 'ajuste', 'cheio', 'true', autor='criador')  # a Tela cheia começa sem o zoom do preset
    assert cenas(pasta)[1]['encaixe']['ajustes'] == {'cheio': True}
    ed('cena', '2', 'ajuste', 'zoom', '1.1', autor='criador')
    ed('cena', '2', 'ajuste', 'cheio', 'false', autor='criador')  # de volta: o zoom de antes volta junto
    assert cenas(pasta)[1]['encaixe']['ajustes'] == {'cheio': False, 'zoom': 1.8, 'y': -14}
    ed('cena', '2', 'ajuste', 'cheio', 'true', autor='criador')
    assert cenas(pasta)[1]['encaixe']['ajustes'] == {'cheio': True, 'zoom': 1.1}


def test_a_trilha_troca_numa_palavra(ed, pasta):
    """`audio troca <palavra> <TRI>`: as trocas ficam na ordem da fala; `-` tira; palavra ou trilha inexistente é recusada."""
    au = lambda: json.loads((pasta / 'projeto.json').read_text())['audio']
    ed('audio', 'fundo', 'TRI-01')
    ed('audio', 'troca', 'w00009', 'TRI-02')
    ed('audio', 'troca', 'w00003', 'TRI-01')
    assert au()['trocas'] == [{'palavra': 'w00003', 'trilha': 'TRI-01'}, {'palavra': 'w00009', 'trilha': 'TRI-02'}]
    ed('audio', 'troca', 'w00003', '-')
    assert au()['trocas'] == [{'palavra': 'w00009', 'trilha': 'TRI-02'}]
    for args in (('audio', 'troca', 'w99999', 'TRI-01'), ('audio', 'troca', 'w00004', 'BAN-001')):
        with pytest.raises(Recusa):
            ed(*args)


def test_ajustes_rapidos(ed, pasta, monkeypatch):
    """Os ajustes rápidos do preset valem só na cena, têm opções fechadas e saem quando o preset muda."""
    monkeypatch.setattr(comandos.biblioteca, 'aprovado', lambda cod, reg=None: True)
    assert 'zona (Mergulha em)' in ed('cena', '2', 'rapido')
    ed('cena', '2', 'rapido', 'entrada', 'rápida')
    ed('cena', '2', 'rapido', 'zoom', 'Mais')
    assert cenas(pasta)[1]['encaixe']['rapidos'] == {'entrada': 'Rápida', 'zoom': 'Mais'}
    with pytest.raises(Recusa):
        ed('cena', '2', 'rapido', 'entrada', 'voando')
    with pytest.raises(Recusa):
        ed('cena', '2', 'rapido', 'forma', 'Card')
    ed('cena', '2', 'rapido', 'zoom', '-')
    assert cenas(pasta)[1]['encaixe']['rapidos'] == {'entrada': 'Rápida'}
    ed('cena', '2', 'preset', 'PRE-01')
    assert 'rapidos' not in cenas(pasta)[1]['encaixe']


def test_sobreposto_o_ator_inteiro_e_a_midia_por_cima_sem_preset(ed, pasta):
    ed('cena', '2', 'disposicao', 'sobreposto')
    ed('cena', '2', 'midia', 'BAN-001')
    with pytest.raises(Recusa, match='não leva preset'):
        ed('cena', '2', 'preset', 'PRE-01')
    ed('cena', '2', 'ajuste', 'sobreposto', '{"x": 0.5, "y": 0.2, "tam": 0.6, "entrada": "sobe"}', autor='criador')
    c = cenas(pasta)[1]
    assert c['disposicao'] == 'sobreposto' and c['encaixe']['ajustes']['sobreposto']['entrada'] == 'sobe'


def test_tirar_palavras_as_cenas_seguem_o_que_fica(ed, pasta):
    # as cenas: w0..w2 · w3..w5 · w8..w11 (w6 e w7 já saíram nos cortes)
    ed('cortes', 'tirar', 'w00002', 'w00003')  # a 1ª perde o fim, a 2ª o começo
    assert [c['palavras'] for c in cenas(pasta)] == [['w00000', 'w00001'], ['w00004', 'w00005'], ['w00008', 'w00011']]
    ed('cortes', 'manter', 'w00002', 'w00007')  # devolvidas fora de toda cena: entram na cena de antes
    assert [c['palavras'] for c in cenas(pasta)] == [['w00000', 'w00003'], ['w00004', 'w00007'], ['w00008', 'w00011']]
    assert 'saiu' in ed('cortes', 'tirar', 'w00004', 'w00007')  # a 2ª fica sem palavras e sai; a dividida vai junto
    assert [c['palavras'] for c in cenas(pasta)] == [['w00000', 'w00003'], ['w00008', 'w00011']]


def test_comentario_resolvido_vai_para_revisao_e_recusado_volta(ed, pasta):
    # resolver leva à revisão (o criador aprova ou recusa); um recusado (`refazer`) aparece aberto com a resposta anterior,
    # e resolvê-lo de novo tira a marca
    arq = pasta / 'comentarios.json'
    arq.write_text(json.dumps({'comentarios': [{'id': f'k{i}', 'palavra': f'w0000{i}', 'texto': f'c{i}', 'autor': 'criador'} for i in (1, 2)]}))
    ed('comentario', 'k1', 'resolver', 'trocou a mídia')
    lidos = {c['id']: c for c in json.loads(arq.read_text())['comentarios']}
    assert lidos['k1']['resolvido'] and lidos['k1']['resposta'] == 'trocou a mídia' and not lidos['k2'].get('resolvido')
    lidos['k1'].update(resolvido=False, refazer=True)  # o ♻️ do app
    arq.write_text(json.dumps({'comentarios': list(lidos.values())}))
    assert '[refazer · antes: trocou a mídia]' in ed('comentarios')
    ed('comentario', 'k1', 'resolver', 'outra mídia')
    k1 = {c['id']: c for c in json.loads(arq.read_text())['comentarios']}['k1']
    assert k1['resolvido'] and 'refazer' not in k1 and k1['resposta'] == 'outra mídia'
