"""Os cortes: das palavras que ficam (por ID) aos clipes, com as bordas coladas nos silêncios reais e na voz (do 19:
ferramentas/cortes.py; do 18: backend/app/cortes.py, sem a LLM). Só os algoritmos, sem ler nem gravar projeto: quem
chama é `ferramentas/cortes.py`. Só biblioteca padrão.

Ficaram no 19, para a fase das saídas e dos CTAs: os finais falados (`saidas`) e as gravações extras (`fontes` extras).
"""
from bisect import bisect_left, bisect_right
from pathlib import Path

from .base import Recusa

PAUSA_NO_TEXTO = 0.3  # todas as pausas detectadas aparecem: recomeços seguidos têm pausas de ~0,4 s
JANELA_ANTES, JANELA_DEPOIS = 0.5, 0.35  # quão longe da borda da palavra o silêncio pode estar (o ASR erra ~0,2 s)
# pausa dentro de um trecho mantido só fica se for menor que `pausa_max` (a articulação da fala; o criador: nada de espaço
# depois que ele termina algo); `folga_inicio`/`folga_fim`: o ar antes da primeira palavra e depois da última de cada trecho
PARAMETROS = {'pausa_max': 0.15, 'folga_inicio': 0.06, 'folga_fim': 0.04}
SILENCIO_NA_BORDA = 0.1  # s abaixo do limiar para a voz ter acabado (a oclusão de um "t" final dura menos)
# dentro da palavra (longe da borda que o transcritor deu), a pausa precisa ser maior: a oclusão de um "p" ou "t" no meio
# da palavra ("Chat-G-P-T", "com-ple-to") passa de 0,1 s e cortava o fim ou o começo dela (upsell-fia v10 c21, c31)
SILENCIO_DENTRO = 0.18
ALCANCE = 0.25  # s: o quanto a voz pode ir além da borda que o transcritor deu para a palavra
FIM_MAIS_JUSTO = 4  # dB: no fim, a cauda e o ar depois da palavra saem antes (o começo guarda o ataque da palavra)
ABAIXO_DO_PICO = 26  # dB abaixo do pico da palavra: daí para baixo não é mais voz
LONGA = 60.0  # s: nenhuma palavra nem silêncio é mais longo que isto (a busca por posição olha essa folga para trás)


class _Ordem:
    """A busca por posição numa lista em ordem de tempo (as palavras, os silêncios): os índices dos que podem cair entre
    `a` e `b`, na ordem da lista. Uma VSL de 33 min tem 13 mil palavras e 800 trechos: varrer tudo a cada trecho levava
    segundos. Fora de ordem (não acontece), devolve a lista toda, e o resultado é o mesmo de antes."""

    def __init__(self, itens: list[dict]):
        self.n = len(itens)
        self.ini = [x['inicio'] for x in itens]
        self.ok = all(self.ini[k] <= self.ini[k + 1] for k in range(self.n - 1))

    def entre(self, a: float, b: float) -> range:
        if not self.ok:
            return range(self.n)
        return range(bisect_left(self.ini, a - LONGA), bisect_right(self.ini, b))




def ordem(c: dict) -> float:
    """Onde o clipe toca: no seu tempo do bruto, ou em `ordem` (um trecho movido, só a pedido do criador)."""
    return c.get('ordem', c['inicio'])


def mmss(t: float) -> str:
    return f'{int(t // 60)}:{int(t % 60):02d}'


def seg(t: float) -> str:
    return f'{int(t // 60)}:{t % 60:04.1f}'.replace('.', ',')


def num(x: float, casas: int = 2) -> str:
    return f'{x:.{casas}f}'.replace('.', ',')


def linhas(palavras: list[dict], silencios: list[dict]) -> str:
    """Uma palavra por linha (ID<TAB>texto), com `[pausa N.Ns]` nas pausas reais (do 18: cortes._linhas)."""
    pausas = iter(s for s in silencios if s['dur'] >= PAUSA_NO_TEXTO)
    prox, out = next(pausas, None), []
    for p in palavras:
        while prox and p['inicio'] >= prox['inicio'] - 0.05:
            out.append(f'[pausa {prox["dur"]:.1f}s]')
            prox = next(pausas, None)
        out.append(f'{p["id"]}\t{p["texto"]}')
    return '\n'.join(out)


def validar(manter: list, palavras: list[dict]) -> list[list[str]]:
    """IDs existem, intervalos em ordem e sem sobreposição, seleção não vazia."""
    pos = {p['id']: i for i, p in enumerate(palavras)}
    ultimo, out = -1, []
    for t in manter:
        if not (isinstance(t, (list, tuple)) and len(t) == 2):
            raise Recusa(f'Cada trecho de "manter" é [ini, fim]: {t!r}')
        ini, fim = t
        if ini not in pos or fim not in pos:
            raise Recusa(f'ID que não existe na transcrição: {ini}..{fim}')
        a, b = pos[ini], pos[fim]
        if b < a or a <= ultimo:
            raise Recusa(f'Intervalo invertido, fora de ordem ou sobreposto: {ini}..{fim}')
        out.append([ini, fim])
        ultimo = b
    if not out:
        raise Recusa('A seleção não mantém nenhuma palavra.')
    return out


def mantidas_por_indice(palavras: list[dict], mantidas: list[list[str]]) -> list[bool]:
    pos = {p['id']: i for i, p in enumerate(palavras)}
    fica = [False] * len(palavras)
    for ini, fim in mantidas:
        for i in range(pos[ini], pos[fim] + 1):
            fica[i] = True
    return fica


def montar_clipes(palavras: list[dict], fica: list[bool], silencios: list[dict], duracao: float,
                  pausa_max: float = PARAMETROS['pausa_max'],
                  folga_inicio: float = PARAMETROS['folga_inicio'], folga_fim: float = PARAMETROS['folga_fim']) -> list[dict]:
    """Transforma as palavras mantidas em clipes da V1 (tempo do bruto). Do 18: cortes.montar_clipes, sem mudanças."""

    sil = _Ordem(silencios)
    perto = lambda a, b: [silencios[k] for k in sil.entre(a, b)]  # noqa: E731  os silêncios que podem tocar [a, b], na ordem

    # `lim` é a palavra removida vizinha: a borda nunca invade o áudio dela
    def inicio(t: float, lim: float) -> float:
        c = [s for s in perto(t - JANELA_ANTES, t + JANELA_DEPOIS) if t - JANELA_ANTES <= s['fim'] <= t + JANELA_DEPOIS and s['inicio'] >= lim - 0.02]
        if not c:
            return max(t - folga_inicio, min(lim, t))
        s = min(c, key=lambda s: abs(s['fim'] - t))
        return max(s['fim'] - min(folga_inicio, s['dur']), s['inicio'], min(lim, t))

    def fim(t: float, lim: float) -> float:
        c = [s for s in perto(t - JANELA_DEPOIS, t + JANELA_ANTES) if t - JANELA_DEPOIS <= s['inicio'] <= t + JANELA_ANTES and s['inicio'] <= lim + 0.02]
        if not c:
            return min(t + folga_fim, max(lim, t), duracao)
        s = min(c, key=lambda s: abs(s['inicio'] - t))
        return min(s['inicio'] + min(folga_fim, s['dur']), s['fim'], max(lim, t))

    # uma pausa longa entre duas palavras mantidas parte o trecho em dois (o vão entre elas ou um silêncio longo detectado)
    def pausa_longa(k: int) -> bool:
        p, q = palavras[k], palavras[k + 1]
        return q['inicio'] - p['fim'] >= pausa_max or any(
            s['dur'] >= pausa_max and s['inicio'] >= p['inicio'] and s['fim'] <= q['fim'] for s in perto(p['inicio'], q['fim']))

    intervalos: list[list[float]] = []
    i = 0
    while i < len(palavras):
        if not fica[i]:
            i += 1
            continue
        j = i
        while j + 1 < len(palavras) and fica[j + 1] and not pausa_longa(j):
            j += 1
        lim_a = palavras[i - 1]['fim'] if i > 0 else 0.0
        lim_b = palavras[j + 1]['inicio'] if j + 1 < len(palavras) else duracao
        a = inicio(palavras[i]['inicio'], lim_a)
        b = fim(palavras[j]['fim'], lim_b)
        # uma palavra fraca na borda (o "e" quase sem voz) cai dentro de um silêncio detectado e a borda no silêncio a
        # deixava de fora, sem aviso (vsl-isca-fid v15 c4): a borda recua até incluí-la
        pi, pj = palavras[i], palavras[j]
        if (pi['inicio'] + pi['fim']) / 2 < a:
            a = max(pi['inicio'] - 0.04, min(lim_a, pi['inicio']))
        if (pj['inicio'] + pj['fim']) / 2 > b:
            b = min(pj['fim'] + 0.04, max(lim_b, pj['fim']))
        # o contrário: o transcritor esticou a palavra da borda por cima do silêncio que vem depois dela ("chat." de 73,8 a
        # 76,6 s com a voz acabando em 74,1; PRJ-34 v2 c3, v3 c2) e o clipe levava o silêncio junto. Um silêncio de pelo
        # menos `pausa_max` dentro da palavra é sobra, não voz fraca (o "s" final ocupa bem menos): a borda vai até a voz
        for s in perto(a, max(a, b, pi['fim'])):
            if pj['inicio'] + 0.08 <= s['inicio'] < b and min(s['fim'], pj['fim']) - s['inicio'] >= pausa_max:
                b = min(b, s['inicio'] + folga_fim)
            if a < s['fim'] <= pi['fim'] - 0.08 and s['fim'] - max(s['inicio'], pi['inicio']) >= pausa_max:
                a = max(a, s['fim'] - folga_inicio)
        if intervalos and a <= intervalos[-1][1] + 0.02:  # nada relevante entre os dois: junta
            intervalos[-1][1] = b
        else:
            intervalos.append([a, b])
        i = j + 1

    clipes = []
    pal = _Ordem(palavras)
    for a, b in intervalos:
        # a palavra conta se o meio dela está no clipe ou, numa palavra esticada que a borda aparou, se ela entra nele
        dentro = [palavras[k] for k in pal.entre(a, b) if fica[k] and (a <= (palavras[k]['inicio'] + palavras[k]['fim']) / 2 <= b
                                                                       or min(palavras[k]['fim'], b) - max(palavras[k]['inicio'], a) >= 0.05)]
        if not dentro:
            continue
        clipes.append({'id': f'c{len(clipes) + 1}', 'fonte': 'f1', 'inicio': round(a, 3), 'fim': round(b, 3),
                       'palavra_ini': dentro[0]['id'], 'palavra_fim': dentro[-1]['id']})
    return clipes


def cortar_pausas(clipes: list[dict], pausas: list, palavras: list[dict]) -> list[dict]:
    """Os silêncios cortados à mão (o Cortar trecho sobre uma pausa, no Pré-processamento): cada [a, b], em s do bruto,
    sai do clipe que o contém. No meio, o clipe parte em dois; numa ponta, ela recua; a parte que fica sem palavra sai.
    Um trecho com palavra dentro (o meio dela) não corta: palavra se tira com `cortes tirar`."""
    if not pausas:
        return clipes
    pos = {w['id']: i for i, w in enumerate(palavras)}
    meio = lambda w: (w['inicio'] + w['fim']) / 2  # noqa: E731
    partes = sorted(clipes, key=lambda c: c['inicio'])
    for a, b in sorted(pausas):
        novas = []
        for c in partes:
            x, y = max(a, c['inicio']), min(b, c['fim'])
            ws = palavras[pos[c['palavra_ini']]:pos[c['palavra_fim']] + 1]
            if y - x < 0.01 or any(x < meio(w) < y for w in ws):
                novas.append(c)
                continue
            antes = [w for w in ws if meio(w) <= x]
            depois = [w for w in ws if meio(w) >= y]
            if antes:
                novas.append({**c, 'fim': round(x, 3), 'palavra_fim': antes[-1]['id']})
            if depois:
                novas.append({**c, 'inicio': round(y, 3), 'palavra_ini': depois[0]['id']})
        partes = novas
    for k, c in enumerate(partes, 1):
        c['id'] = f'c{k}'
    return partes


def lacunas(clipes: list[dict], duracao: float) -> list[tuple[dict | None, dict | None]]:
    """Os cortes entre os clipes (e antes do 1º e depois do último), como a tela do 18 conta (preprocessamento/cortes.ts)."""
    cs = sorted(clipes, key=lambda c: c['inicio'])
    if not cs:
        return []
    out = [(None, cs[0])] if cs[0]['inicio'] > 0.05 else []
    out += [(a, b) for a, b in zip(cs, cs[1:]) if b['inicio'] - a['fim'] > 0.001]
    if duracao - cs[-1]['fim'] > 0.05:
        out.append((cs[-1], None))
    return out


def mover_clipes(clipes: list[dict], mover: list, palavras: list[dict]) -> None:
    """Os trechos que o criador pediu para tocar noutro lugar: os clipes de dentro de `trecho` ganham `ordem` logo antes
    do clipe que começa em `antes_de`."""
    pos = {p['id']: i for i, p in enumerate(palavras)}
    for m in mover:
        (ini, fim), alvo = m['trecho'], m['antes_de']
        if ini not in pos or fim not in pos or alvo not in pos:
            raise Recusa(f'mover: ID que não existe na transcrição: {m}')
        dentro = [c for c in clipes if pos[ini] <= pos[c['palavra_ini']] and pos[c['palavra_fim']] <= pos[fim]]
        partidos = [c for c in clipes if c not in dentro and pos[c['palavra_ini']] <= pos[fim] and pos[c['palavra_fim']] >= pos[ini]]
        destino = next((c for c in clipes if c['palavra_ini'] == alvo), None)
        if not dentro or partidos or not destino:
            raise Recusa(f'mover: o trecho precisa ser clipes inteiros e `antes_de` o começo de um clipe: {m}')
        for k, c in enumerate(dentro):
            c['ordem'] = round(ordem(destino) - 0.001 * (len(dentro) - k), 4)


def colar_na_voz(clipes: list[dict], palavras: list[dict], fica: list[bool], audio: Path, pausa_max: float, folga_inicio: float = 0.06, folga_fim: float = 0.04,
                 extras: list[tuple[float, Path]] | None = None) -> list[dict]:
    """Os cortes colados na fala (eu-errei v6: "sem deixar qualquer espaçamento após eu terminar algo"). Mede a energia em
    janelas de 10 ms na voz limpa, com o limiar relativo ao pico de cada palavra (o transcritor erra as bordas em ~0,2 s):
    parte o clipe em toda pausa de pelo menos `pausa_max` entre duas palavras e põe cada borda a uma folga mínima de onde a voz
    começa e acaba, mesmo que seja além da borda dos silêncios (numa fala baixa, o −35 dB deles comia o fim das palavras:
    eu-errei v7). Nunca invade a palavra vizinha, e uma palavra fraca na borda (o "e" a −52 dB) continua dentro."""
    import array
    import math
    import wave
    from operator import mul
    if not audio.exists() or pausa_max >= 99:  # 99: um vídeo que já veio editado passa como está
        return clipes
    w = wave.open(str(audio))
    if w.getsampwidth() != 2:
        w.close()
        return clipes
    sr, canais, total = w.getframerate(), w.getnchannels(), w.getnframes()
    jan = sr // 100
    # o nível de cada janela de 10 ms, medido uma vez por arquivo e guardado (na memória e ao lado dele): a voz de uma VSL
    # tem 600 MB e medir tudo de novo a cada corte levava ~10 s; agora só se lê o que nunca foi medido
    cache = _niveis(audio, (total + jan - 1) // jan)
    medidos = 0
    # as outras gravações (`extras`: o `desloca` e a voz de cada uma): cada uma no seu trecho do eixo do projeto
    outras = []
    for desloca, arq in extras or []:
        with wave.open(str(arq)) as w:
            if w.getsampwidth() == 2 and w.getframerate() == sr:
                outras.append((round(desloca * 100), array.array('h', w.readframes(w.getnframes()))[::w.getnchannels()]))
    fim_da_voz = max([total / sr, *(n0 / 100 + len(x) / sr for n0, x in outras)])
    extra: dict[int, float] = {}

    def db(bloco) -> float:
        return 20 * math.log10(math.sqrt(sum(map(mul, bloco, bloco)) / max(len(bloco), 1)) / 32768 + 1e-9)

    def nivel(n: int) -> float:  # n: a janela de 10 ms
        nonlocal medidos
        de_outra = outras and next(((x, n - n0) for n0, x in outras if n >= n0), None)
        if de_outra:  # as outras gravações não se guardam (são raras)
            if n not in extra:
                x, m = de_outra
                extra[n] = db(x[m * jan:(m + 1) * jan])
            return extra[n]
        if n < 0 or n >= len(cache):
            return db(())
        v = cache[n]
        if v != v:  # NaN: nunca medida
            w.setpos(n * jan)
            v = cache[n] = db(array.array('h', w.readframes(min(jan, total - n * jan)))[::canais])
            medidos += 1
        return v

    # o chão da gravação: numa palavra fraca, o limiar nunca desce até o ruído (senão o "fim da voz" não chega nunca)
    amostra = sorted(nivel(n) for n in range(0, total // jan, 50))
    chao = (amostra[len(amostra) // 10] if amostra else -70) + 8

    def limiar(p: dict) -> float:
        pico = max((nivel(n) for n in range(int(p['inicio'] * 100), max(int(p['fim'] * 100), int(p['inicio'] * 100) + 1))), default=-40)
        return max(pico - ABAIXO_DO_PICO, chao)

    meio = lambda p: (p['inicio'] + p['fim']) / 2  # noqa: E731
    indice = {p['id']: k for k, p in enumerate(palavras)}
    pal = _Ordem(palavras)
    saida = []
    for c in clipes:
        dentro = [palavras[k] for k in pal.entre(c['inicio'], c['fim']) if fica[k] and (c['inicio'] <= meio(palavras[k]) <= c['fim'] or min(palavras[k]['fim'], c['fim']) - max(palavras[k]['inicio'], c['inicio']) >= 0.05)]
        if not dentro:
            continue
        pedacos = [[c['inicio'], None, dentro[0]]]
        for p, q in zip(dentro, dentro[1:]):
            lim = min(limiar(p), limiar(q))
            run, melhor = None, (0, 0)  # a maior sequência de janelas sem voz entre os dois meios
            for n in range(int(meio(p) * 100), int(meio(q) * 100) + 1):
                if nivel(n) < lim:
                    run = n if run is None else run
                    if n + 1 - run > melhor[1] - melhor[0]:
                        melhor = (run, n + 1)
                else:
                    run = None
            if (melhor[1] - melhor[0]) / 100 >= pausa_max:
                pedacos[-1][1] = (min(melhor[0] / 100 + folga_fim, q['inicio']), p)
                pedacos.append([max(melhor[1] / 100 - folga_inicio, p['fim'] if p['fim'] < q['inicio'] else 0), None, q])
        pedacos[-1][1] = (c['fim'], dentro[-1])
        for _, (_, ult), pri in pedacos:
            lim_a, lim_b = limiar(pri), limiar(ult) + FIM_MAIS_JUSTO
            # o começo: volta do meio da primeira palavra até achar SILENCIO_NA_BORDA sem voz
            k = indice[pri['id']]
            limite = max(palavras[k - 1]['fim'] if k else 0.0, pri['inicio'] - ALCANCE)
            run, a = 0, limite  # sem silêncio até a palavra vizinha: a borda fica nela
            for n in range(int(meio(pri) * 100), int(limite * 100) - 1, -1):
                run = run + 1 if nivel(n) < lim_a else 0
                dentro_da_palavra = (n + run) / 100 > pri['inicio'] + 0.06
                if run / 100 >= (SILENCIO_DENTRO if dentro_da_palavra else SILENCIO_NA_BORDA):
                    a = max(limite, (n + run) / 100 - folga_inicio)
                    break
            # o fim: anda do meio da última palavra até achar SILENCIO_NA_BORDA sem voz
            k = indice[ult['id']]
            limite = min(palavras[k + 1]['inicio'] if k + 1 < len(palavras) else fim_da_voz, ult['fim'] + ALCANCE)
            run, b = 0, limite
            for n in range(int(meio(ult) * 100), int(limite * 100) + 1):
                run = run + 1 if nivel(n) < lim_b else 0
                dentro_da_palavra = (n - run + 1) / 100 < ult['fim'] - 0.06
                if run / 100 >= (SILENCIO_DENTRO if dentro_da_palavra else SILENCIO_NA_BORDA):
                    b = min(limite, (n - run + 1) / 100 + folga_fim)
                    break
            if saida and a <= saida[-1]['fim'] + 0.02 and saida[-1]['inicio'] < a:  # encostados: a mesma voz tocaria duas vezes
                saida[-1].update(fim=round(max(b, saida[-1]['fim']), 3), palavra_fim=ult['id'])
            elif b - a >= 0.05:
                saida.append({'id': f'c{len(saida) + 1}', 'fonte': c.get('fonte', 'f1'), 'inicio': round(a, 3), 'fim': round(b, 3),
                              'palavra_ini': pri['id'], 'palavra_fim': ult['id']})
    w.close()
    if medidos:
        _guardar_niveis(audio, cache)
    return saida


_NIVEIS: dict = {}


def _arquivo_niveis(audio: Path) -> Path:
    return audio.with_name(audio.name + '.niveis')


def _niveis(audio: Path, n: int):
    """Os níveis (dB) das janelas de 10 ms da voz, NaN onde nunca medidos: da memória, do arquivo `<voz>.niveis` ao lado
    (float32; vale enquanto a voz não muda: o tamanho e a data dela vão no começo) ou novos."""
    import array
    import struct
    st = audio.stat()
    chave = (str(audio), st.st_size, st.st_mtime_ns)
    g = _NIVEIS.get(str(audio))
    if g and g[0] == chave and len(g[1]) == n:
        return g[1]
    v = None
    arq = _arquivo_niveis(audio)
    try:
        dados = arq.read_bytes()
        if dados[:16] == struct.pack('<qq', st.st_size, st.st_mtime_ns):
            v = array.array('f')
            v.frombytes(dados[16:])
            if len(v) != n:
                v = None
    except OSError:
        pass
    if v is None:
        v = array.array('f', [float('nan')]) * n
    _NIVEIS[str(audio)] = (chave, v)
    return v


def _guardar_niveis(audio: Path, v) -> None:
    import os
    import struct
    import tempfile
    st = audio.stat()
    try:
        with tempfile.NamedTemporaryFile('wb', dir=audio.parent, suffix='.tmp', delete=False) as f:
            f.write(struct.pack('<qq', st.st_size, st.st_mtime_ns))
            f.write(v.tobytes())
        os.replace(f.name, _arquivo_niveis(audio))
    except OSError:
        pass


def repeticoes(palavras: list[dict], fica: list[bool], n: int = 5, janela: int = 30) -> list[str]:
    """Falas que ficaram duas vezes (a retomada de uma frase e a tentativa anterior): uma sequência de `n` palavras que
    volta dentro de `janela` palavras mantidas. Cada aviso pede para conferir e ficar só com a última tentativa."""
    ws = [p for p, ok in zip(palavras, fica) if ok]
    norm = [''.join(c for c in p['texto'].lower() if c.isalnum()) for p in ws]
    vistos, avisos, ultimo = {}, [], -1
    for k in range(len(ws) - n + 1):
        chave = tuple(norm[k:k + n])
        if not all(chave):
            continue
        j = vistos.get(chave)
        if j is not None and k - j <= janela and j + n <= k and k > ultimo:
            avisos.append(f'{ws[j]["id"]}..{ws[k + n - 1]["id"]}: "{" ".join(p["texto"] for p in ws[j:j + n])}" aparece duas vezes')
            ultimo = k + n
        vistos[chave] = k
    return avisos


def aplicar_bordas(clipes: list[dict], bordas: dict) -> dict:
    """As pontas acertadas à mão (o arrasto e as setas nas alças de um corte, no Pré-processamento), por cima das
    automáticas: `bordas` é {"<palavra>:inicio": t} para o começo do clipe que começa nessa palavra e {"<palavra>:fim": t}
    para o fim do que termina nela. Valem enquanto essa palavra for a ponta de um clipe (depois de tirar ou devolver
    palavras, as que não são mais ponta saem); cada uma guarda a automática (`auto`), para mostrar e restaurar. O tempo
    fica dentro do clipe (20 ms no mínimo) e sem passar pelo vizinho."""
    cs = sorted(clipes, key=lambda c: c['inicio'])
    out = {}
    for i, c in enumerate(cs):
        for lado, palavra in (('inicio', c['palavra_ini']), ('fim', c['palavra_fim'])):
            b = bordas.get(f'{palavra}:{lado}')
            if b is None:
                continue
            t = float(b['t'] if isinstance(b, dict) else b)
            auto = c[lado]
            if lado == 'inicio':
                t = max(cs[i - 1]['fim'] + 0.001 if i else 0.0, min(t, c['fim'] - 0.02))
            else:
                t = min(cs[i + 1]['inicio'] - 0.001 if i + 1 < len(cs) else t, max(t, c['inicio'] + 0.02))
            c[lado] = round(t, 3)
            out[f'{palavra}:{lado}'] = {'t': c[lado], 'auto': round(auto, 3)}
    return out


def montar(palavras: list[dict], silencios: list[dict], mantidas: list, duracao: float, voz: Path | None = None,
           parametros: dict | None = None, mover: list | None = None, bordas: dict | None = None, pausas: list | None = None) -> dict:
    """Das faixas mantidas ao `cortes.json` inteiro: valida, monta os clipes no silêncio, cola na voz (se há o arquivo)
    e aplica os trechos movidos. `fica` (uma marca por palavra) vai junto, para o resumo e os avisos."""
    mantidas = validar(mantidas, palavras)
    parametros = {k: float((parametros or {}).get(k, v)) for k, v in PARAMETROS.items()}
    fica = mantidas_por_indice(palavras, mantidas)
    clipes = montar_clipes(palavras, fica, silencios, duracao, **parametros)
    if voz:
        clipes = colar_na_voz(clipes, palavras, fica, voz, parametros['pausa_max'], parametros['folga_inicio'], parametros['folga_fim'])
    clipes = cortar_pausas(clipes, pausas or [], palavras)
    bordas = aplicar_bordas(clipes, bordas or {})
    mover_clipes(clipes, mover or [], palavras)
    return {'mantidas': mantidas, 'parametros': parametros, 'clipes': clipes, **({'mover': mover} if mover else {}),
            **({'bordas': bordas} if bordas else {}), **({'pausas': pausas} if pausas else {}), 'fica': fica}


def resumo(clipes: list[dict], palavras: list[dict], fica: list[bool], duracao: float, vel: float = 1.0) -> str:
    """Bruto → final, nº de cortes e o texto de cada clipe, com o que saiu antes dele ~riscado~."""
    clipes = sorted(clipes, key=ordem)
    total = sum((c['fim'] - c['inicio']) / vel for c in clipes)
    pos = {p['id']: i for i, p in enumerate(palavras)}
    saem = fica.count(False)
    out = [f'Bruto {mmss(duracao)} → {mmss(total)} ({num(total, 1)} s{f", velocidade {num(vel)}×" if vel != 1 else ""}) · '
           f'{len(lacunas(clipes, duracao))} cortes · {len(palavras) - saem} palavras ficam, {saem} saem', '']
    t, ultimo = 0.0, -1
    for n, c in enumerate(clipes):
        a, b = pos[c['palavra_ini']], pos[c['palavra_fim']]
        fora = [p['texto'] for p, ok in zip(palavras[ultimo + 1:a], fica[ultimo + 1:a]) if not ok]
        if 'ordem' in c:
            out.append('      ↷ movido para cá (gravado depois)')
        elif n and 'ordem' in clipes[n - 1]:
            out.append('      ↩ volta à ordem da fala')
        elif n or c['inicio'] > 0.05:
            out.append(f'      ✂ −{num(c["inicio"] - (clipes[n - 1]["fim"] if n else 0.0))} s' + (f'  ~{" ".join(fora)}~' if fora else ' (pausa)'))
        texto = [p['texto'] if ok else f'~{p["texto"]}~' for p, ok in zip(palavras[a:b + 1], fica[a:b + 1])]
        out.append(f'{c["id"]:>4}  {seg(t)}  {" ".join(texto)}')
        t += (c['fim'] - c['inicio']) / vel
        ultimo = max(ultimo, b)
    resto = [p['texto'] for p, ok in zip(palavras[ultimo + 1:], fica[ultimo + 1:]) if not ok]
    if clipes and (resto or duracao - max(c['fim'] for c in clipes) > 0.05):
        out.append(f'      ✂ −{num(duracao - max(c["fim"] for c in clipes))} s' + (f'  ~{" ".join(resto)}~' if resto else ' (pausa)'))
    return '\n'.join(out)
