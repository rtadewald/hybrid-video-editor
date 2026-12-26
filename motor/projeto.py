"""O projeto em disco (contrato em `motor/projeto.md`): lê, valida e grava os arquivos pequenos de `projetos/<slug>/`,
calcula os tempos a partir das palavras e guarda o histórico (para desfazer) e as versões.

Tudo depois dos cortes é preso a IDs de palavra; os segundos só existem em `palavras.json` e nos clipes de `cortes.json`.
Só biblioteca padrão: o `ed`, os scripts e (depois) o servidor usam este mesmo código para validar cada mudança.
"""
import copy
import json
from datetime import datetime
from functools import lru_cache
from pathlib import Path

from . import biblioteca, encaixe
from .base import Recusa, gravar_json, ler_json

VERSAO_FORMATO = 1
ARQUIVOS = ('projeto', 'palavras', 'cortes', 'cenas', 'legenda', 'comentarios')
# o que um arquivo que ainda não existe vale (o projeto e as palavras nascem no preparar e são obrigatórios)
VAZIO = {'cortes': {'mantidas': [], 'duvidas': [], 'parametros': {}, 'clipes': []}, 'cenas': {'cenas': []},
         'legenda': {'ajustes': {}}, 'comentarios': {'comentarios': []}}
# o que entra na foto de uma versão (as palavras nunca mudam: ficam de fora)
NA_VERSAO = ('projeto', 'cortes', 'cenas', 'legenda', 'comentarios')
CHAVES_DA_OPCAO = {'midias', 'motion', 'campos', 'tipo', 'aparece', 'disposicao', 'nota', 'recorte'}
# o recorte de um motion (por uso): a página desenhada noutro palco e a janela na proporção da área, centrada em (cx, cy)
PALCOS_DO_MOTION = ('vertical', 'dividida', 'alto')


@lru_cache(maxsize=1)
def catalogo() -> dict:
    return ler_json(Path(__file__).with_name('catalogo.json'))


def disposicoes(formato: str, cat: dict | None = None) -> dict[str, dict]:
    cat = cat or catalogo()
    return {d['id']: d for d in (cat['formatos'].get(formato) or {}).get('disposicoes', [])}


def _opcoes(validos) -> str:
    return ', '.join(validos) or '(nenhuma definida ainda)'


# ---------------------------------------------------------------- as cenas

def cena_nova(ini: str, fim: str, disposicao: str = 'full-ator', autor: str = 'claude') -> dict:
    return {'palavras': [ini, fim], 'disposicao': disposicao, 'aparece': '', 'opcoes': [], 'escolhida': 0,
            'encaixe': {'preset': None, 'ajustes': {}}, 'enriquecimento': {'entrada': None, 'sons': []}, 'autor': autor}


def efetiva(cena: dict) -> dict:
    """A cena como ela vai para a tela: a opção escolhida por cima da direção (uma alternativa pode ser outro conceito,
    com o que aparece e até a disposição)."""
    ops = cena.get('opcoes') or []
    o = ops[cena.get('escolhida', 0)] if 0 <= cena.get('escolhida', 0) < len(ops) else {}
    return {'disposicao': o.get('disposicao', cena['disposicao']),
            'aparece': o.get('aparece', cena.get('aparece', '')), 'midias': o.get('midias') or [], 'motion': o.get('motion'),
            'campos': o.get('campos') or {}, 'recorte': o.get('recorte')}


# ---------------------------------------------------------------- os validadores (devolvem a lista dos erros)

def validar_projeto(p: dict, cat: dict | None = None) -> list[str]:
    cat = cat or catalogo()
    e = []
    for k in ('id', 'nome', 'formato', 'saida', 'fontes', 'estado'):
        if k not in p:
            e.append(f'projeto.json: falta "{k}"')
    if e:
        return e
    if p['formato'] not in cat['formatos']:
        e.append(f'projeto.json: formato {p["formato"]!r} não existe: vale {_opcoes(cat["formatos"])}')
    if p['estado'] not in cat['estados']:
        e.append(f'projeto.json: estado {p["estado"]!r} não existe: vale {_opcoes(cat["estados"])}')
    s = p['saida']
    if not (isinstance(s, dict) and all(isinstance(s.get(k), int) and s[k] > 0 for k in ('largura', 'altura'))):
        e.append('projeto.json: "saida" é {"largura": px, "altura": px}')
    if not (isinstance(p['fontes'], list) and any(f.get('papel') == 'bruto' and f.get('arquivo') for f in p['fontes'])):
        e.append('projeto.json: "fontes" precisa de uma fonte com papel "bruto" e o arquivo dela')
    if not 1 <= p.get('velocidade', 1) <= 1.5:
        e.append('projeto.json: "velocidade" vai de 1 a 1,5')
    if p.get('trava') is not None and not (isinstance(p['trava'], dict) and p['trava'].get('de') in cat['autores']):
        e.append(f'projeto.json: "trava" é null ou {{"de": {_opcoes(cat["autores"])}, "desde": …}}')
    return e


def validar_palavras(d: dict) -> list[str]:
    ws = d.get('palavras')
    if not isinstance(ws, list) or not ws:
        return ['palavras.json: sem palavras (rode ferramentas/preparar.py)']
    e, vistos = [], set()
    for w in ws:
        if not (isinstance(w.get('id'), str) and isinstance(w.get('texto'), str) and isinstance(w.get('inicio'), (int, float))
                and isinstance(w.get('fim'), (int, float)) and w['inicio'] <= w['fim']):
            e.append(f'palavras.json: palavra malformada: {w!r}')
        elif w['id'] in vistos:
            e.append(f'palavras.json: ID repetido: {w["id"]}')
        vistos.add(w.get('id'))
        if len(e) >= 5:
            break
    if not isinstance(d.get('silencios', []), list):
        e.append('palavras.json: "silencios" é uma lista')
    return e


def _faixas(faixas, pos: dict, onde: str) -> list[str]:
    """Faixas [ini, fim] de palavras: os IDs existem, cada uma em ordem, sem sobrepor a anterior."""
    e, ultimo = [], -1
    for f in faixas:
        if not (isinstance(f, (list, tuple)) and len(f) == 2 and all(isinstance(x, str) for x in f)):
            e.append(f'{onde}: cada faixa é [palavra inicial, palavra final]: {f!r}')
            continue
        ini, fim = f
        if ini not in pos or fim not in pos:
            e.append(f'{onde}: ID que não existe na transcrição: {ini}..{fim}')
            continue
        if pos[fim] < pos[ini] or pos[ini] <= ultimo:
            e.append(f'{onde}: faixa invertida, fora de ordem ou sobreposta: {ini}..{fim}')
        ultimo = max(ultimo, pos[fim])
    return e


def validar_cortes(c: dict, palavras: dict) -> list[str]:
    pos = {w['id']: i for i, w in enumerate(palavras['palavras'])}
    e = _faixas(c.get('mantidas') or [], pos, 'cortes.json mantidas')
    ids = set()
    for k in c.get('clipes') or []:
        ok = (isinstance(k.get('id'), str) and isinstance(k.get('fonte'), str) and isinstance(k.get('inicio'), (int, float))
              and isinstance(k.get('fim'), (int, float)) and k['inicio'] < k['fim']
              and k.get('palavra_ini') in pos and k.get('palavra_fim') in pos and pos[k['palavra_ini']] <= pos[k['palavra_fim']])
        if not ok:
            e.append(f'cortes.json: clipe malformado (id, fonte, inicio < fim, palavra_ini..palavra_fim da transcrição): {k!r}')
        elif k['id'] in ids:
            e.append(f'cortes.json: clipe repetido: {k["id"]}')
        ids.add(k.get('id'))
    return e


def _validar_opcao(o, cena: dict, disps: dict, registro) -> list[str]:
    """Uma opção é mídia do banco (`midias`, BAN-…) ou um motion (`motion` + `campos`); a disposição diz qual cabe.
    (O antigo `tipo` de insert saiu em 2026-12-18: o que aparece na tela fica na descrição, `aparece`; um `tipo` que
    ainda venha de um projeto antigo é ignorado.)"""
    if not isinstance(o, dict) or set(o) - CHAVES_DA_OPCAO:
        return [f'opção com chave desconhecida: vale {_opcoes(sorted(CHAVES_DA_OPCAO - {"tipo"}))}']
    e = []
    disp = o.get('disposicao', cena.get('disposicao'))
    if disp not in disps:
        return [f'disposição {disp!r} não existe: vale {_opcoes(disps)}']
    midias = o.get('midias') or []
    if midias and o.get('motion'):
        return ['uma opção leva mídia do banco (BAN-…) ou um motion (MOT-…), não os dois']
    fonte = 'motion' if o.get('motion') else 'midia'
    if (midias or o.get('motion')) and fonte not in disps[disp]['aceita']:
        cabe = ' ou '.join('mídia do banco (BAN-…)' if f == 'midia' else 'um motion (MOT-…)' for f in disps[disp]['aceita'])
        e.append(f'a disposição {disp} não aceita {"um motion" if fonte == "motion" else "mídia do banco"}: nela vale {cabe or "nenhum insert"}')
    if fonte == 'midia':
        if 'midias' in o and not (isinstance(o['midias'], list) and all(isinstance(m, str) for m in o['midias'])):
            e.append('"midias" é uma lista de códigos BAN-…')
        else:
            e += [x for x in (biblioteca.conferir(m, 'midia', registro) for m in midias) if x]
    else:
        if (x := biblioteca.conferir(o['motion'], 'motion', registro)):
            e.append(x)
        if not isinstance(o.get('campos', {}), dict):
            e.append('"campos" é um objeto {campo: valor}')
        r = o.get('recorte')
        if r is not None and not (isinstance(r, dict) and r.get('palco') in PALCOS_DO_MOTION
                                  and all(isinstance(r.get(k), (int, float)) and 0 <= r[k] <= 1 for k in ('cx', 'cy'))):
            e.append(f'"recorte" de motion é {{"palco": {"|".join(PALCOS_DO_MOTION)}, "cx": 0–1, "cy": 0–1}}')
    if fonte == 'midia' and o.get('recorte') is not None:
        e.append('"recorte" na opção é só de motion: o recorte de uma mídia é um trecho do banco (ed banco trecho BAN-N recorte=…)')
    if disps[disp].get('sem_preset'):  # a Peça pronta: a peça entra como é, em qualquer formato, sem preset por cima
        if (cena.get('encaixe') or {}).get('preset'):
            e.append(f'{disp} não leva preset: a peça entra como foi feita (tire com `cena N preset -`)')
    elif not e:
        e += encaixe.conferir(disp, midias, (cena.get('encaixe') or {}).get('preset'), registro)
    return e


def validar_cenas(c: dict, projeto: dict, palavras: dict, cat: dict | None = None, registro: dict | None = None) -> list[str]:
    cat = cat or catalogo()
    disps = disposicoes(projeto['formato'], cat)
    pos = {w['id']: i for i, w in enumerate(palavras['palavras'])}
    cenas = c.get('cenas')
    if not isinstance(cenas, list):
        return ['cenas.json: "cenas" é uma lista']
    e = [f'cenas.json: {x}' for x in _faixas([k.get('palavras') for k in cenas], pos, 'palavras das cenas')]
    for n, k in enumerate(cenas, 1):
        erros = []
        falta = [x for x in ('palavras', 'disposicao', 'aparece', 'opcoes', 'escolhida', 'encaixe', 'enriquecimento', 'autor') if x not in k]
        if falta:
            e.append(f'cena {n}: falta {", ".join(falta)}')
            continue
        if k['disposicao'] not in disps:
            e.append(f'cena {n}: disposição {k["disposicao"]!r} não existe no {projeto["formato"]}: vale {_opcoes(disps)}')
            continue
        d, ops = disps[k['disposicao']], k['opcoes']
        if not isinstance(ops, list):
            e.append(f'cena {n}: "opcoes" é uma lista')
            continue
        if not d['aceita'] and ops:
            erros.append(f'a disposição {d["id"]} não tem insert: a cena não tem opções')
        else:
            for j, o in enumerate(ops, 1):
                erros += [f'opção {j}: {x}' for x in _validar_opcao(o, k, disps, registro)]
        if not (isinstance(k['escolhida'], int) and 0 <= k['escolhida'] < max(len(ops), 1)):
            erros.append(f'"escolhida" é o número de uma das {len(ops)} opções')
        if k['autor'] not in cat['autores']:
            erros.append(f'autor {k["autor"]!r} não existe: vale {_opcoes(cat["autores"])}')
        enc, enr = k['encaixe'], k['enriquecimento']
        if not (isinstance(enc, dict) and isinstance(enc.get('ajustes', {}), dict)):
            erros.append('"encaixe" é {"preset": PRE-… ou null, "ajustes": {…}}')
        else:
            erros += encaixe.conferir_rapidos(enc.get('rapidos'))
        if isinstance(enc, dict) and not ops:
            erros += encaixe.conferir(k['disposicao'], [], enc.get('preset'), registro)
        if not (isinstance(enr, dict) and isinstance(enr.get('sons', []), list)):
            erros.append('"enriquecimento" é {"entrada": TRA-… ou null, "sons": […]}')
        else:
            if enr.get('entrada') is not None and (x := biblioteca.conferir(enr['entrada'], 'transicao', registro)):
                erros.append(x)
            faixa = range(pos.get(k['palavras'][0], 0), pos.get(k['palavras'][1], -1) + 1) if isinstance(k['palavras'], list) and len(k['palavras']) == 2 else range(0)
            for s in enr.get('sons', []):
                if not isinstance(s, dict):
                    erros.append('cada som é {"som": SOM-…, "palavra": ID}')
                elif x := biblioteca.conferir(s.get('som'), 'som', registro):
                    erros.append(x)
                elif pos.get(s.get('palavra')) not in faixa:
                    erros.append(f'o som {s["som"]} está preso a {s.get("palavra")!r}, que não é uma palavra desta cena')
        e += [f'cena {n}: {x}' for x in erros]
    return e


def validar_legenda(d: dict, palavras: dict) -> list[str]:
    pos = {w['id'] for w in palavras['palavras']}
    aj = d.get('ajustes')
    if not isinstance(aj, dict):
        return ['legenda.json: "ajustes" é {ID da palavra: {"texto": …}}']
    return [f'legenda.json: {k}: ID que não existe ou ajuste sem "texto"' for k, v in aj.items()
            if k not in pos or not isinstance(v, dict) or not isinstance(v.get('texto'), str)]


def validar_comentarios(d: dict, palavras: dict, cat: dict | None = None) -> list[str]:
    cat = cat or catalogo()
    pos = {w['id'] for w in palavras['palavras']}
    lista = d.get('comentarios')
    if not isinstance(lista, list):
        return ['comentarios.json: "comentarios" é uma lista']
    e = []
    for c in lista:
        if not (isinstance(c, dict) and isinstance(c.get('id'), str) and c.get('palavra') in pos and isinstance(c.get('texto'), str)
                and c.get('autor') in cat['autores'] and isinstance(c.get('resolvido', False), bool) and isinstance(c.get('andamento', False), bool)
                and (c.get('ate') is None or c['ate'] in pos) and isinstance(c.get('geral', False), bool)):
            e.append(f'comentarios.json: comentário malformado (id, palavra da transcrição, texto, autor): {str(c)[:120]}')
    return e


# ---------------------------------------------------------------- os tempos (sempre calculados)

class Tempo:
    """O tempo de saída (o do vídeo editado) de cada palavra e de cada cena, calculado dos clipes e da velocidade."""

    def __init__(self, palavras: dict, cortes: dict, velocidade: float = 1.0):
        self.ws = palavras['palavras']
        self.pos = {w['id']: i for i, w in enumerate(self.ws)}
        self.vel = velocidade or 1.0
        self.clipes, self._de, t = [], {}, 0.0
        # os intercalados (`cortes.intercalados`): um vídeo de fora, com o som dele, tocando entre duas falas, logo depois
        # do clipe que termina na palavra `depois`; não tem palavra e não acelera com o ator
        depois = {x['depois']: x for x in cortes.get('intercalados') or []}
        for c in sorted(cortes.get('clipes') or [], key=lambda c: c.get('ordem', c['inicio'])):
            c = {**c, 't': round(t, 3), 'dur': round((c['fim'] - c['inicio']) / self.vel, 3)}
            self.clipes.append(c)
            for i in range(self.pos[c['palavra_ini']], self.pos[c['palavra_fim']] + 1):
                self._de[i] = c
            t += (c['fim'] - c['inicio']) / self.vel
            if x := depois.get(c['palavra_fim']):
                d = round(x['fim'] - x['inicio'], 3)
                self.clipes.append({'id': f"i-{x['depois']}", 'fonte': x['midia'], 'inicio': x['inicio'], 'fim': x['fim'],
                                    'intercalado': True, 't': round(t, 3), 'dur': d})
                t += d
        self.total = round(t, 3)

    @property
    def intercalados(self) -> list[dict]:
        """Os intercalados no tempo da saída: o vídeo de fora (`fonte`, o código do banco), onde começa (`t`) e quanto dura."""
        return [c for c in self.clipes if c.get('intercalado')]

    def da_palavra(self, wid: str, borda: str = 'inicio') -> float | None:
        """Quando a palavra começa (ou acaba) no vídeo editado; `None` se ela foi cortada. A primeira palavra de um clipe
        começa no corte (o ar antes dela é dela)."""
        i = self.pos.get(wid)
        c = self._de.get(i)
        if c is None:
            return None
        if borda == 'inicio' and wid == c['palavra_ini']:
            return c['t']
        x = min(max(self.ws[i][borda], c['inicio']), c['fim'])
        return round(c['t'] + (x - c['inicio']) / self.vel, 3)

    def das_cenas(self, cenas: list[dict]) -> list[tuple[float | None, float | None]]:
        """(início, fim) de cada cena: começa na sua primeira palavra e vai até a cena seguinte começar (a primeira começa
        no zero, a última acaba no fim). Uma cena cuja primeira palavra foi cortada fica sem tempo."""
        ini = [self.da_palavra(c['palavras'][0]) for c in cenas]
        validos = sorted(x for x in ini if x is not None)
        if validos:
            ini = [0.0 if x == validos[0] else x for x in ini]
        out = []
        for x in ini:
            depois = [y for y in validos if x is not None and y > x]
            out.append((x, min(depois) if depois else self.total) if x is not None else (None, None))
        return out


# ---------------------------------------------------------------- o projeto

class Projeto:
    """Os arquivos de um projeto, lidos só quando pedidos (`p['cenas']`). `gravar` valida o que mudou, grava e põe uma
    linha no histórico; uma mudança inválida levanta `Recusa` e nada é gravado."""

    def __init__(self, pasta: Path, registro: dict | None = None, cat: dict | None = None):
        self.pasta = Path(pasta)
        self.registro, self.cat = registro, cat or catalogo()
        self._d: dict[str, dict] = {}
        self._orig: dict[str, str] = {}

    def __getitem__(self, nome: str) -> dict:
        if nome not in self._d:
            d = ler_json(self.pasta / f'{nome}.json')
            if d is None:
                if nome not in VAZIO:
                    raise Recusa(f'O projeto {self.pasta.name} não tem {nome}.json (rode ferramentas/preparar.py).')
                d = copy.deepcopy(VAZIO[nome])
            self._d[nome] = d
            self._orig[nome] = json.dumps(d, sort_keys=True)
        return self._d[nome]

    def __setitem__(self, nome: str, dados: dict) -> None:
        self[nome]  # guarda o estado de antes
        self._d[nome] = dados

    def tempo(self) -> Tempo:
        return Tempo(self['palavras'], self['cortes'], self['projeto'].get('velocidade', 1.0))

    def validar(self, nomes=ARQUIVOS) -> list[str]:
        e = []
        if 'projeto' in nomes:
            e += validar_projeto(self['projeto'], self.cat)
        if 'palavras' in nomes:
            e += validar_palavras(self['palavras'])
        if e:
            return e
        if 'cortes' in nomes:
            e += validar_cortes(self['cortes'], self['palavras'])
        if 'cenas' in nomes:
            e += validar_cenas(self['cenas'], self['projeto'], self['palavras'], self.cat, self.registro)
        if 'legenda' in nomes:
            e += validar_legenda(self['legenda'], self['palavras'])
        if 'comentarios' in nomes:
            e += validar_comentarios(self['comentarios'], self['palavras'], self.cat)
        return e

    def pendencias(self) -> list[str]:
        """O que ainda falta (não é erro: a edição passa por estados incompletos)."""
        out = []
        ws, cenas = self['palavras']['palavras'], self['cenas']['cenas']
        pos = {w['id']: i for i, w in enumerate(ws)}
        fica = [False] * len(ws)
        for a, b in self['cortes'].get('mantidas') or []:
            for i in range(pos[a], pos[b] + 1):
                fica[i] = True
        if not any(fica):
            return ['sem cortes ainda (ferramentas/cortes.py aplicar)']
        disps = disposicoes(self['projeto']['formato'], self.cat)
        coberta = [False] * len(ws)
        for n, k in enumerate(cenas, 1):
            a, b = pos[k['palavras'][0]], pos[k['palavras'][1]]
            for i in range(a, b + 1):
                coberta[i] = True
            if not fica[a] or not fica[b]:
                out.append(f'cena {n}: começa ou acaba numa palavra cortada ({k["palavras"][0]}..{k["palavras"][1]})')
            if disps.get(k['disposicao'], {}).get('aceita'):
                ef = efetiva(k)
                if not ef['midias'] and not ef['motion']:
                    out.append(f'cena {n}: falta a mídia ou o motion ({ef["aparece"] or "sem descrição"})')
        soltas = [ws[i]['id'] for i in range(len(ws)) if fica[i] and not coberta[i]]
        if soltas:
            out.append(f'{len(soltas)} palavras mantidas sem cena (de {soltas[0]} a {soltas[-1]})')
        return out

    def mudou(self) -> list[str]:
        return [n for n in self._d if json.dumps(self._d[n], sort_keys=True) != self._orig[n]]

    def gravar(self, comando: str, autor: str = 'claude', a_pedido: bool = False) -> dict | None:
        """Valida, grava o que mudou e registra no histórico. Devolve a linha do histórico (`None` se nada mudou)."""
        nomes = self.mudou()
        if not nomes:
            return None
        if autor not in self.cat['autores']:
            raise Recusa(f'Autor {autor!r} não existe: vale {_opcoes(self.cat["autores"])}')
        if 'palavras' in nomes:
            raise Recusa('palavras.json não muda depois de preparar.')
        # as cenas dependem do formato do projeto: mudou um, confere as outras
        erros = self.validar([*nomes, *(['cenas'] if 'projeto' in nomes and 'cenas' not in nomes else [])])
        if erros:
            raise Recusa('\n'.join(erros[:12]) + (f'\n… e mais {len(erros) - 12}' if len(erros) > 12 else ''))
        mudancas = []
        for n in nomes:
            antes, depois = json.loads(self._orig[n]), self._d[n]
            if n == 'cenas':
                a, d = antes['cenas'], depois['cenas']
                i = 0
                while i < min(len(a), len(d)) and a[i] == d[i]:
                    i += 1
                j = 0
                while j < min(len(a), len(d)) - i and a[len(a) - 1 - j] == d[len(d) - 1 - j]:
                    j += 1
                tocadas = a[i:len(a) - j]
                if autor == 'claude' and not a_pedido and any(k.get('autor') == 'criador' for k in tocadas):
                    quais = ', '.join(str(i + x + 1) for x, k in enumerate(tocadas) if k.get('autor') == 'criador')
                    raise Recusa(f'A cena {quais} foi ajustada à mão pelo criador: o Claude só mexe nela se um comentário pedir '
                                 '(repita o comando com --a-pedido).')
                mudancas.append({'arquivo': n, 'em': i, 'antes': tocadas, 'depois': copy.deepcopy(d[i:len(d) - j])})
            else:
                mudancas.append({'arquivo': n, 'antes': antes, 'depois': copy.deepcopy(depois)})
        for n in nomes:
            gravar_json(self.pasta / f'{n}.json', self._d[n])
            self._orig[n] = json.dumps(self._d[n], sort_keys=True)
        return _registrar(self.pasta, {'autor': autor, 'comando': comando, 'mudancas': mudancas})


# ---------------------------------------------------------------- o histórico e o desfazer

def historico(pasta: Path) -> list[dict]:
    arq = Path(pasta) / 'historico.jsonl'
    if not arq.exists():
        return []
    return [json.loads(x) for x in arq.read_text(encoding='utf-8').splitlines() if x.strip()]


def ultimo_do_historico(pasta: Path) -> int:
    """O número do último comando, lido só do fim do arquivo (o app só precisa dele; ler o histórico inteiro de uma VSL a
    cada recarga custava). Uma linha pode ser grande (as mudanças de um comando): lê de trás até achar a linha inteira."""
    arq = Path(pasta) / 'historico.jsonl'
    try:
        with arq.open('rb') as f:
            fim = f.seek(0, 2)
            pedaco, pos = b'', fim
            while pos > 0:
                pos = max(0, pos - 65536)
                f.seek(pos)
                pedaco = f.read(fim - pos)
                corpo = pedaco.rstrip()
                if pos == 0 or b'\n' in corpo:
                    return json.loads(corpo.rsplit(b'\n', 1)[-1])['n'] if corpo else 0
    except OSError:
        return 0
    return 0


def _registrar(pasta: Path, linha: dict) -> dict:
    arq = Path(pasta) / 'historico.jsonl'
    n = 0
    if arq.exists():
        ultimas = arq.read_text(encoding='utf-8').splitlines()
        n = json.loads(ultimas[-1])['n'] if ultimas else 0
    linha = {'n': n + 1, 'quando': datetime.now().isoformat(timespec='seconds'), **linha}
    with arq.open('a', encoding='utf-8') as f:
        f.write(json.dumps(linha, ensure_ascii=False) + '\n')
    return linha


def desfazer(pasta: Path, autor: str = 'claude') -> dict:
    """Desfaz o último comando ainda não desfeito (repetir volta mais um). Confere antes se os arquivos estão como o
    comando deixou; se mudaram por fora, recusa e não toca em nada. Devolve a linha desfeita."""
    pasta = Path(pasta)
    linhas = historico(pasta)
    desfeitos = {x['desfaz'] for x in linhas if 'desfaz' in x}
    alvo = next((x for x in reversed(linhas) if 'mudancas' in x and x['n'] not in desfeitos), None)
    if alvo is None:
        raise Recusa('Nada para desfazer.')
    novos = {}
    for m in reversed(alvo['mudancas']):
        nome = m['arquivo']
        atual = novos.get(nome) or ler_json(pasta / f'{nome}.json') or copy.deepcopy(VAZIO.get(nome, {}))
        if 'em' in m:
            i, lista = m['em'], atual['cenas']
            if lista[i:i + len(m['depois'])] != m['depois']:
                raise Recusa(f'Não dá para desfazer "{alvo["comando"]}": {nome}.json mudou por fora depois dele.')
            atual['cenas'] = lista[:i] + m['antes'] + lista[i + len(m['depois']):]
        else:
            sem = lambda x: {k: v for k, v in x.items() if k != 'trava'} if nome == 'projeto' else x  # noqa: E731
            if sem(atual) != sem(m['depois']):
                raise Recusa(f'Não dá para desfazer "{alvo["comando"]}": {nome}.json mudou por fora depois dele.')
            atual = {**m['antes'], 'trava': atual.get('trava')} if nome == 'projeto' else m['antes']
        novos[nome] = atual
    for nome, dados in novos.items():
        gravar_json(pasta / f'{nome}.json', dados)
    _registrar(pasta, {'autor': autor, 'comando': f'desfazer: {alvo["comando"]}', 'desfaz': alvo['n']})
    return alvo


# ---------------------------------------------------------------- as versões

def versoes(pasta: Path) -> list[int]:
    return sorted(int(v.stem[1:]) for v in (Path(pasta) / 'versoes').glob('v*.json') if v.stem[1:].isdigit())


def salvar_versao(p: Projeto, nota: str = '', autor: str = 'claude') -> int:
    """A foto do projeto numa entrega: `versoes/vN.json` com os arquivos que mudam (e os comentários presos a ela)."""
    erros = p.validar()
    if erros:
        raise Recusa('O projeto tem erros; a versão não foi salva:\n' + '\n'.join(erros[:12]))
    n = (versoes(p.pasta) or [0])[-1] + 1
    gravar_json(p.pasta / 'versoes' / f'v{n}.json',
                {'n': n, 'quando': datetime.now().isoformat(timespec='seconds'), 'autor': autor, 'nota': nota,
                 'formato': VERSAO_FORMATO, 'arquivos': {a: p[a] for a in NA_VERSAO}})
    return n


def voltar_versao(p: Projeto, n: int, autor: str = 'claude', a_pedido: bool = False) -> dict | None:
    """Os arquivos voltam a ser os da versão `n` (um comando como os outros: entra no histórico e dá para desfazer)."""
    foto = ler_json(p.pasta / 'versoes' / f'v{n}.json')
    if not foto:
        raise Recusa(f'Não há a versão {n}: vale {_opcoes(f"v{x}" for x in versoes(p.pasta))}')
    for a in NA_VERSAO:
        p[a] = copy.deepcopy(foto['arquivos'][a])
    return p.gravar(f'versao voltar {n}', autor, a_pedido)
