import array
import math
import wave

import pytest

from motor import cortes
from motor.base import Recusa


def P(i, texto, ini, fim):
    return {'id': f'w{i:05d}', 'texto': texto, 'inicio': ini, 'fim': fim}


def S(ini, fim):
    return {'inicio': ini, 'fim': fim, 'dur': round(fim - ini, 3)}


# "oi tudo bem [pausa 0,9 s] errei [pausa 0,6 s] agora vai"
PALAVRAS = [P(0, 'oi', 1.0, 1.2), P(1, 'tudo', 1.25, 1.5), P(2, 'bem', 1.55, 1.8), P(3, 'errei', 2.7, 3.0),
            P(4, 'agora', 3.6, 3.9), P(5, 'vai', 3.95, 4.2)]
SILENCIOS = [S(0.0, 0.95), S(1.82, 2.68), S(3.02, 3.58), S(4.25, 6.0)]


def test_bordas_colam_no_silencio():
    fica = [True, True, True, False, True, True]
    clipes = cortes.montar_clipes(PALAVRAS, fica, SILENCIOS, 6.0)
    assert [(c['palavra_ini'], c['palavra_fim']) for c in clipes] == [('w00000', 'w00002'), ('w00004', 'w00005')]
    c1, c2 = clipes
    # o começo fica uma folga antes do fim do silêncio; o fim, uma folga depois do começo do silêncio seguinte
    assert c1['inicio'] == pytest.approx(0.95 - 0.06) and c1['fim'] == pytest.approx(1.82 + 0.04)
    assert c2['inicio'] == pytest.approx(3.58 - 0.06) and c2['fim'] == pytest.approx(4.25 + 0.04)
    # nenhuma borda invade a palavra que saiu
    assert c1['fim'] <= PALAVRAS[3]['inicio'] and c2['inicio'] >= PALAVRAS[3]['fim']


def test_pausa_longa_entre_palavras_mantidas_parte_o_clipe():
    clipes = cortes.montar_clipes(PALAVRAS, [True] * 6, SILENCIOS, 6.0)
    assert [(c['palavra_ini'], c['palavra_fim']) for c in clipes] == [('w00000', 'w00002'), ('w00003', 'w00003'), ('w00004', 'w00005')]
    assert all(a['fim'] < b['inicio'] for a, b in zip(clipes, clipes[1:]))
    assert sum(c['fim'] - c['inicio'] for c in clipes) < 2.2  # 6 s de bruto, ~2 s de fala


def test_sem_silencio_detectado_usa_a_folga_sem_invadir_a_vizinha():
    ws = [P(0, 'a', 0.5, 0.8), P(1, 'b', 0.82, 1.1), P(2, 'c', 1.12, 1.4)]
    (c,) = cortes.montar_clipes(ws, [False, True, False], [], 2.0)
    assert 0.8 <= c['inicio'] <= 0.82 and 1.1 <= c['fim'] <= 1.12


def test_validar_a_selecao():
    assert cortes.validar([['w00000', 'w00002'], ['w00004', 'w00005']], PALAVRAS) == [['w00000', 'w00002'], ['w00004', 'w00005']]
    for ruim in ([], [['w00000', 'w99999']], [['w00002', 'w00000']], [['w00000', 'w00003'], ['w00003', 'w00005']], [['w00000']]):
        with pytest.raises(Recusa):
            cortes.validar(ruim, PALAVRAS)


def test_mover_um_trecho():
    clipes = cortes.montar_clipes(PALAVRAS, [True] * 6, SILENCIOS, 6.0)
    cortes.mover_clipes(clipes, [{'trecho': ['w00004', 'w00005'], 'antes_de': 'w00000'}], PALAVRAS)
    assert [c['id'] for c in sorted(clipes, key=cortes.ordem)] == ['c3', 'c1', 'c2']
    with pytest.raises(Recusa):
        cortes.mover_clipes(clipes, [{'trecho': ['w00001', 'w00002'], 'antes_de': 'w00004'}], PALAVRAS)  # meio clipe


def _voz(caminho, trechos, dur, sr=16000):
    """Um WAV 16 bits mono: um tom de 220 Hz nos `trechos` de fala, quase silêncio no resto."""
    n = int(dur * sr)
    amostras = array.array('h', [0] * n)
    for a, b in trechos:
        for k in range(int(a * sr), int(b * sr)):
            amostras[k] = int(12000 * math.sin(2 * math.pi * 220 * k / sr))
    with wave.open(str(caminho), 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(amostras.tobytes())
    return caminho


def test_colar_na_voz_acha_a_pausa_que_o_silencio_nao_viu(tmp_path):
    """Sem silêncio detectado (o caso do bruto real de teste), a voz limpa mostra a pausa de 0,5 s e parte o clipe nela;
    o transcritor errou as bordas das palavras em ~0,15 s e as bordas dos clipes vão para onde a voz está."""
    voz = _voz(tmp_path / 'voz.wav', [(0.5, 1.5), (2.0, 3.0)], 3.5)
    ws = [P(0, 'um', 0.4, 0.95), P(1, 'dois', 0.95, 1.65), P(2, 'tres', 1.9, 2.5), P(3, 'quatro', 2.5, 3.15)]
    fica = [True] * 4
    um = [{'id': 'c1', 'fonte': 'f1', 'inicio': 0.3, 'fim': 3.3, 'palavra_ini': 'w00000', 'palavra_fim': 'w00003'}]
    c1, c2 = cortes.colar_na_voz(um, ws, fica, voz, pausa_max=0.15)
    assert (c1['palavra_ini'], c1['palavra_fim'], c2['palavra_ini'], c2['palavra_fim']) == ('w00000', 'w00001', 'w00002', 'w00003')
    assert c1['inicio'] == pytest.approx(0.5 - 0.06, abs=0.02) and c1['fim'] == pytest.approx(1.5 + 0.04, abs=0.02)
    assert c2['inicio'] == pytest.approx(2.0 - 0.06, abs=0.02) and c2['fim'] == pytest.approx(3.0 + 0.04, abs=0.02)


def test_montar_do_comeco_ao_fim(tmp_path):
    voz = _voz(tmp_path / 'voz.wav', [(1.0, 1.8), (2.7, 3.0), (3.6, 4.2)], 6.0)
    r = cortes.montar(PALAVRAS, SILENCIOS, [['w00000', 'w00002'], ['w00004', 'w00005']], 6.0, voz)
    assert r['fica'] == [True, True, True, False, True, True]
    assert [(c['id'], c['palavra_ini'], c['palavra_fim']) for c in r['clipes']] == [('c1', 'w00000', 'w00002'), ('c2', 'w00004', 'w00005')]
    assert r['parametros'] == cortes.PARAMETROS
    texto = cortes.resumo(r['clipes'], PALAVRAS, r['fica'], 6.0)
    assert '~errei~' in texto and 'oi tudo bem' in texto and '4 palavras' not in texto and '5 palavras ficam, 1 saem' in texto


def test_o_texto_para_decidir_mostra_as_pausas():
    assert cortes.linhas(PALAVRAS, SILENCIOS).splitlines()[:5] == ['[pausa 0.9s]', 'w00000\toi', 'w00001\ttudo', 'w00002\tbem', '[pausa 0.9s]']


def test_pausa_cortada_a_mao():
    """Um silêncio no meio de um clipe parte o clipe; numa ponta, ela recua; com palavra dentro, não corta."""
    ws = [{'id': f'w{i}', 'texto': t, 'inicio': a, 'fim': b} for i, (t, a, b) in enumerate([('um', 0.0, 0.4), ('dois', 1.0, 1.4), ('tres', 1.5, 1.9)])]
    c = [{'id': 'c1', 'fonte': 'f1', 'inicio': 0.0, 'fim': 2.0, 'palavra_ini': 'w0', 'palavra_fim': 'w2'}]
    meio = cortes.cortar_pausas([dict(x) for x in c], [[0.5, 0.9]], ws)
    assert [(x['inicio'], x['fim'], x['palavra_ini'], x['palavra_fim'], x['id']) for x in meio] == [(0.0, 0.5, 'w0', 'w0', 'c1'), (0.9, 2.0, 'w1', 'w2', 'c2')]
    assert [(x['inicio'], x['fim']) for x in cortes.cortar_pausas([dict(x) for x in c], [[1.92, 2.5]], ws)] == [(0.0, 1.92)]
    assert cortes.cortar_pausas([dict(x) for x in c], [[0.9, 1.3]], ws) == c  # "dois" tem o meio dentro: não corta
