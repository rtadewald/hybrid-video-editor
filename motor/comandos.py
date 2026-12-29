"""Os comandos que leem e mudam um projeto (o que o `ferramentas/ed.py` chama; o servidor vai chamar os mesmos).

`executar(pasta, args, autor)` devolve o texto da resposta: só o que foi pedido. Toda mudança passa pelo validador
(`projeto.Projeto.gravar`) e entra no histórico; um valor fora do catálogo levanta `Recusa` com as opções válidas.
"""
import copy
import json
import re
import unicodedata
from datetime import datetime
from pathlib import Path

from . import banco as banco_m, biblioteca, cortes as cortes_m, encaixe
from .base import BIBLIOTECA, Recusa, gravar_json, ler_json, trava
from .projeto import (Projeto, cena_nova, catalogo, desfazer, disposicoes, efetiva, historico, salvar_versao,
                      versoes, voltar_versao)

AJUDA = """ed <slug>                                  o resumo do projeto
ed <slug> cenas [a-b]                      a lista resumida das cenas (ou só de a até b)
ed <slug> cenas aplicar <arquivo.json>     a direção inteira de uma vez: {"cenas": [{"palavras": [ini, fim], "disposicao": …,
                                           "aparece": …, "opcoes": […]}, …]} (o que faltar recebe o padrão)
ed <slug> cena N                           uma cena inteira
ed <slug> cena N disposicao <id>           full-ator, dividida-50-50, dividida-70-30, caixa, canto, insert-tela-cheia…
ed <slug> cena N aparece "<texto>"         o que aparece no insert
ed <slug> cena N legenda <0,1–0,9>|-|nao|sim  a altura da legenda só nesta cena (0,79 = embaixo; - volta à da disposição); nao a tira desta cena, sim a devolve
ed <slug> cena N midia BAN-… [BAN-…]       a mídia da opção escolhida (cria a primeira opção se não houver)
ed <slug> cena N motion MOT-… [campo=valor …] [recorte=<palco>[@cx,cy]|-]   recorte: o motion desenhado noutro palco (vertical, dividida, alto) e a janela da área tirada dele
ed <slug> cena N opcao +BAN-…|+MOT-… [aparece="…" disposicao=… campo=valor]   uma alternativa
ed <slug> cena N opcao K | opcao -K        escolhe a opção K | tira a opção K
ed <slug> cena N preset PRE-…|padrao       um dos permitidos (e aprovados) da tabela de encaixe (biblioteca/encaixe.json)
ed <slug> cena N rapido <ajuste> <opção>|-  um ajuste rápido do preset, só nesta cena (entrada, saida, zoom, zona, camera,
                                           desfoque, tamanho, proximo, deslize: as opções em `ed <slug> cena N rapido`)
ed preset ver|propor|receita|vale …          propor um preset novo (a revisar; `ed preset ajuda`)
ed <slug> cena N entrada TRA-…|-|auto [motivo]  a transição de entrada (- e auto = corte seco, o padrão); uma especial leva
                                           o motivo (fecha-ponto, virada, revelacao, lista, cta: biblioteca/transicoes/motivos.json)
ed <slug> transicoes                       os cortes com a transição de cada um (a escolhida, de quem, ou a automática)
ed <slug> transicoes auto [refazer]        grava a automática onde ninguém escolheu (refazer: refaz também as do Claude;
                                           as do criador só com --a-pedido)
ed <slug> cena N som <momento> SOM-…|-|padrao  o som de um momento do preset (entrada, troca, saida, mergulho, zoom) ou da transição (transicao), entre as opções dele
ed <slug> cena N pedido "<texto>"|-         o Personalizado: o criador explica o que quer (um motion novo, um insert
                                           diferente) e o Claude cria por fora e traz como variação do Personalizado
ed <slug> pedidos [feito N]                os pedidos abertos (feito N: o da cena N foi atendido)
ed <slug> cena N palavras <ini> <fim>      estica ou encolhe a cena
ed <slug> cena N inicio <palavra>          move a troca com a cena anterior: a cena passa a começar nesta palavra
ed <slug> cena N dividir <palavra>         a cena acaba antes da palavra; nasce outra, na mesma disposição, a partir dela
ed <slug> cena N juntar                    junta com a cena seguinte
ed <slug> cena N ajuste <chave> <valor|->  ajuste fino do encaixe (só --autor criador)
ed <slug> legenda <palavra> "<texto>"|-    troca o texto de uma palavra na legenda
ed <slug> legenda ligada sim|nao | legenda modo palavra|frase
ed <slug> cortes tirar <ini> <fim> | cortes manter <ini> <fim>   tira ou devolve as palavras de ini a fim (os clipes se refazem)
ed <slug> cortes pausa <ini> <fim> | cortes pausa - <ini> <fim>   corta (ou devolve) um silêncio do bruto, em s, sem palavra dentro
ed <slug> cortes intercalar <palavra> BAN-… [motion=MOT-… campo=valor …] | cortes intercalar <palavra> -   um vídeo de fora, com o som dele, entre duas falas (depois da palavra)
ed <slug> cortes borda <palavra> inicio|fim <s|->   acerta à mão a ponta do clipe que começa (ou termina) nessa palavra, em s do bruto (- volta à automática)
ed <slug> velocidade <1–1,5>               a fala acelerada no vídeo todo (o tom não muda)
ed <slug> look lut <id|-> | look intensidade <0–1> | look vinheta nenhuma|leve|media|forte
ed <slug> enquadramento <0–1>              onde fica o recorte 9:16 num bruto deitado (0,5 = centro)
ed <slug> fundo verde_claro|papel|nevoa|chuva|gradiente   o fundo atrás dos inserts com moldura (o card), no vídeo todo
ed <slug> audio fundo <TRI-…|-> | audio troca <palavra> <TRI-…|-> (a trilha muda ali) | audio mudo sim|nao | audio nivel ator|presets|transicoes|fundo <dB −12 a +6>
ed <slug> comentarios | comentario <id>[,<id>…] pegar|soltar | comentario <id>[,<id>…] resolver ["o que mudou"]
                                           pegar: o app marca "Claude editando"; resolver: "Corrigido", com o que mudou
ed <slug> estado <valor>
ed <slug> estilo <id>                       o estilo de edição (facecam, rourke-heath…): a calibragem que a direção lê
ed <slug> trava ligar ["o que está fazendo"] | trava soltar   enquanto o Claude edita, o criador só assiste e comenta
ed <slug> desfazer                         desfaz o último comando (repetir volta mais um)
ed <slug> historico [n]
ed <slug> versao salvar ["nota"] | versao listar | versao voltar N
ed <slug> validar                          erros e pendências
ed catalogo                                as disposições
ed codigo <cód> [<cód> …]                  o que é um código citado (BAN, MOT, PRE, TRA, SOM, TRI, REF; cena de exemplo: REF-47·p3)
ed banco busca|trecho|recorte|aparar|caches|copias …   o banco: buscar com os trechos e recortes, criar um trecho/recorte (ed banco ajuda)
Em qualquer comando: --autor criador (padrão: claude) · --a-pedido (o Claude mexe numa cena do criador porque um comentário pediu)"""
CHAVES_DE_DIRECAO = ('aparece', 'disposicao', 'nota')


# ---------------------------------------------------------------- miudezas

def _chave(s: str) -> str:
    s = unicodedata.normalize('NFKD', str(s)).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', '-', s).strip('-')


def _achar(valor: str, itens: dict[str, dict], o_que: str) -> str:
    """O id de um item do catálogo pelo id ou pelo nome ("Dividida 70/30"); fora dele, recusa dizendo o que vale."""
    k = _chave(valor)
    for i, d in itens.items():
        if k in (i, _chave(d['nome'])):
            return i
    raise Recusa(f'{o_que} {valor!r} não existe. Vale: {", ".join(itens) or "(nenhuma definida ainda)"}')


def _codigo(valor: str, campo: str, registro) -> str:
    c = valor.strip().upper()
    if e := biblioteca.conferir(c, campo, registro):
        raise Recusa(e)
    return c


def _registro_de(codigo: str, pasta: str, registro) -> dict:
    """O JSON de um preset ou de uma transição pelo código (PRE-…, TRA-…) ou pelo id."""
    r = (registro or biblioteca.codigos()).get(str(codigo).upper())
    i = r['id'] if r else codigo
    return ler_json(BIBLIOTECA / pasta / f'{i}.json', {}) or {}


def _som_id(x: str, registro) -> str:
    r = (registro or biblioteca.codigos()).get(str(x).upper())
    return r['id'] if r else x


def _som_cod(i: str, registro) -> str:
    return next((k for k, v in (registro or biblioteca.codigos()).items() if v.get('tipo') == 'som' and v.get('id') == i), i)


def entradas(cenas: list[dict], registro=None) -> list[tuple[str | None, bool]]:
    """A transição de entrada de cada cena: a escolhida (`enriquecimento.entrada`) ou, sem escolha (null), a automática
    (`biblioteca.transicoes_automaticas`: as favoritas do par, alternando, sem três efeitos seguidos). Cada item é
    (código ou None = corte seco, se é a automática). A 1ª cena não tem entrada."""
    if not cenas:
        return []
    cortes = [(efetiva(cenas[i - 1])['disposicao'], efetiva(cenas[i])['disposicao'], (cenas[i].get('enriquecimento') or {}).get('entrada'))
              for i in range(1, len(cenas))]
    vale = biblioteca.transicoes_automaticas(cortes, registro)
    return [(None, False)] + [(v, c[2] is None) for v, c in zip(vale, cortes)]


def entrada_da(cenas: list[dict], i: int, registro=None) -> tuple[str | None, bool]:
    """A transição de entrada da cena `i` (0…), como em `entradas`."""
    return entradas(cenas, registro)[i]


def autor_da_entrada(cena: dict) -> str | None:
    """Quem escolheu a transição de entrada (None: ninguém, vale a automática). As de antes de `entrada_autor` são de
    quem mexeu na cena por último."""
    enr = cena.get('enriquecimento') or {}
    return None if enr.get('entrada') is None else enr.get('entrada_autor') or cena.get('autor')


def _seco(registro) -> str | None:
    """O código do corte seco (a escolha explícita de nenhuma transição)."""
    return next((k for k, v in (registro or biblioteca.codigos()).items() if v.get('tipo') == 'transicao' and v.get('id') == 'corte-seco'), None)


def _padrao_da_cena(cena: dict) -> str | None:
    """O preset que a tabela de encaixe põe na cena quando ela não escolheu um."""
    ef = efetiva(cena)
    fs = [encaixe.formato_da_midia(m) for m in ef.get('midias') or []]
    if not fs or None in fs:
        return None
    l = encaixe.linha(ef['disposicao'], fs, len(fs))
    return l['padrao'] if l else None


def _preset_que_vale(p: Projeto, cena: dict) -> str:
    """O preset escolhido à mão vale para a disposição, o formato e quantas mídias de antes: se a cena mudou e ele não
    vale mais na linha nova da tabela de encaixe, volta ao padrão dela (a nota diz)."""
    pre = cena['encaixe'].get('preset')
    ef = efetiva(cena)
    if not (pre and ef['midias']):
        return ''
    formatos = [encaixe.formato_da_midia(m, p.registro) for m in ef['midias']]
    x = encaixe.linha(ef['disposicao'], formatos, len(formatos)) if None not in formatos else None
    if x is None or pre not in x['permitidos']:
        cena['encaixe']['preset'] = None
        return f'\n(o preset {pre} não vale em {ef["disposicao"]} com {len(ef["midias"])} mídia(s): voltou ao padrão)'
    return ''


def _pares(args: list[str]) -> tuple[list[str], dict[str, str]]:
    """Separa os argumentos soltos dos `chave=valor`."""
    soltos, pares = [], {}
    for a in args:
        if re.match(r'^[\w-]+=', a) and not re.match(r'^(BAN|MOT|PRE|TRA|SOM)-', a, re.I):
            k, v = a.split('=', 1)
            pares[k] = v
        else:
            soltos.append(a)
    return soltos, pares


def _t(x: float | None) -> str:
    return '  —  ' if x is None else f'{int(x // 60)}:{x % 60:04.1f}'.replace('.', ',')


def _fala(p: Projeto, cena: dict, limite: int = 0) -> str:
    ws = p['palavras']['palavras']
    pos = {w['id']: i for i, w in enumerate(ws)}
    fica = _fica(p)
    a, b = pos[cena['palavras'][0]], pos[cena['palavras'][1]]
    aj = p['legenda']['ajustes']
    t = ' '.join((aj.get(w['id']) or w)['texto'] for i, w in enumerate(ws[a:b + 1], a) if fica is None or fica[i])
    return t if not limite or len(t) <= limite else t[:limite - 1] + '…'


def _fica(p: Projeto) -> list[bool] | None:
    ws = p['palavras']['palavras']
    mantidas = p['cortes'].get('mantidas')
    if not mantidas:
        return None
    pos = {w['id']: i for i, w in enumerate(ws)}
    fica = [False] * len(ws)
    for a, b in mantidas:
        for i in range(pos[a], pos[b] + 1):
            fica[i] = True
    return fica


def _conteudo(o: dict) -> str:
    return ' + '.join(o.get('midias') or []) or o.get('motion') or 'sem mídia'


def _colchete(p: Projeto, cena: dict) -> str:
    disps = disposicoes(p['projeto']['formato'], p.cat)
    ef = efetiva(cena)
    s = disps.get(ef['disposicao'], {}).get('nome', ef['disposicao'])
    if disps.get(ef['disposicao'], {}).get('aceita'):
        s += (f': {ef["aparece"]}' if ef['aparece'] else '') + f' · {_conteudo(ef)}'
    return f'[{s}]'


def linha_da_cena(p: Projeto, n: int, tempos: list | None = None) -> str:
    cena = p['cenas']['cenas'][n - 1]
    ini, fim = (tempos or p.tempo().das_cenas(p['cenas']['cenas']))[n - 1]
    extra = (f' (opção {cena["escolhida"] + 1} de {len(cena["opcoes"])})' if len(cena['opcoes']) > 1 else '') + (' ✎criador' if cena['autor'] == 'criador' else '')
    return f'#{n} {_t(ini)}–{_t(fim)} {_colchete(p, cena)}{extra} "{_fala(p, cena, 70)}"'


def cena_inteira(p: Projeto, n: int) -> str:
    cena = p['cenas']['cenas'][n - 1]
    tem_insert = bool(disposicoes(p['projeto']['formato'], p.cat).get(cena['disposicao'], {}).get('aceita'))
    out = [linha_da_cena(p, n).replace(f'"{_fala(p, cena, 70)}"', '').rstrip(),
           f'palavras: {cena["palavras"][0]}..{cena["palavras"][1]}', f'fala: "{_fala(p, cena)}"',
           f'direção: {cena["disposicao"]}' + (f' · {cena["aparece"]}' if cena['aparece'] else '')]
    if cena.get('pedido'):
        out.append(f'pedido ({cena["pedido"]["autor"]}, {"atendido" if cena["pedido"].get("feito") else "aberto"}): {cena["pedido"]["texto"]}')
    for k, o in enumerate(cena['opcoes']):
        marca = '→' if k == cena['escolhida'] else ' '
        papel = 'recomendada' if k == 0 else f'alternativa {k}'
        outro = ' · '.join(f'{c}: {o[c]}' for c in CHAVES_DE_DIRECAO if c in o)
        desc = [biblioteca.descrever(m) for m in o.get('midias') or []] or ([biblioteca.descrever(o['motion'])] if o.get('motion') else ['sem mídia'])
        campos = f' {json.dumps(o["campos"], ensure_ascii=False)}' if o.get('campos') else ''
        out.append(f' {marca} opção {k + 1} ({papel}): {" + ".join(desc)}{campos}' + (f' [{outro}]' if outro else ''))
    if not cena['opcoes'] and tem_insert:
        out.append('   sem opções ainda')
    enc, enr = cena['encaixe'], cena['enriquecimento']
    out.append(f'encaixe: preset {enc.get("preset") or "padrão"}' + (f' · ajustes {json.dumps(enc["ajustes"], ensure_ascii=False)}' if enc.get('ajustes') else '')
               + (' · rápidos ' + ', '.join(f'{k} {v}' for k, v in enc['rapidos'].items()) if enc.get('rapidos') else ''))
    sons = ', '.join(f'{s["som"]} em {s["palavra"]}' for s in enr.get('sons', [])) or '—'
    ent, auto = entrada_da(p['cenas']['cenas'], n - 1, p.registro)
    motivo = (cena.get('enriquecimento') or {}).get('entrada_motivo')
    out.append(f'enriquecimento: entrada {ent or "corte seco"}{f" · motivo {motivo}" if motivo else ""}{" (automática)" if auto else f" (escolhida: {autor_da_entrada(cena)})"} · sons: {sons}')
    out.append(f'autor: {cena["autor"]}')
    return '\n'.join(out)


# ---------------------------------------------------------------- os comandos de uma cena

def _escolhida(cena: dict) -> dict:
    """A opção escolhida (a primeira nasce aqui, vazia, se a cena ainda não tem nenhuma)."""
    if not cena['opcoes']:
        cena['opcoes'].append({})
        cena['escolhida'] = 0
    return cena['opcoes'][cena['escolhida']]


def _direcao(p: Projeto, cena: dict, alvo: dict, pares: dict) -> None:
    """`aparece=`, `disposicao=` e `nota=` de um comando: vão para `alvo` (a cena ou uma opção), conferidos."""
    if 'tipo' in pares:
        raise Recusa('O tipo de insert saiu: descreva o que aparece na tela em aparece="…".')
    if 'disposicao' in pares:
        alvo['disposicao'] = _achar(pares.pop('disposicao'), disposicoes(p['projeto']['formato'], p.cat), 'A disposição')
    for k in ('aparece', 'nota'):
        if k in pares:
            alvo[k] = pares.pop(k)


def _por_conteudo(p: Projeto, cena: dict, o: dict, codigos: list[str], pares: dict) -> None:
    """Põe mídia(s) do banco ou um motion em `o`, pelo prefixo dos códigos; o que sobra de `pares` são os campos do motion."""
    if not codigos:
        raise Recusa('Diga o código: BAN-… (uma ou mais mídias do banco) ou MOT-… (um motion).')
    if codigos[0].upper().startswith('MOT'):
        if len(codigos) > 1:
            raise Recusa('Uma opção leva um motion só.')
        o.pop('midias', None)
        o['motion'] = _codigo(codigos[0], 'motion', p.registro)
        if 'recorte' in pares:  # recorte=<palco>[@cx,cy]: desenhado noutro palco, a janela na proporção da área
            v = pares.pop('recorte')
            if v in ('-', ''):
                o.pop('recorte', None)
            else:
                palco, _, centro = v.partition('@')
                xy = [float(x.replace(',', '.')) for x in centro.split(';' if ';' in centro else ',')[:2]] if centro else [0.5, 0.5]
                if len(xy) != 2:
                    raise Recusa('recorte=<palco>[@cx,cy]: ex. recorte=vertical@0.5,0.4 (palco: vertical, dividida, alto)')
                o['recorte'] = {'palco': palco, 'cx': xy[0], 'cy': xy[1]}
        if pares or 'campos' in o:
            o['campos'] = {**o.get('campos', {}), **pares}
    else:
        if 'recorte' in pares:
            raise Recusa('O recorte de uma mídia é um trecho do banco, sem arquivo: `ed banco trecho BAN-N [ini fim] recorte=1:1@cx,cy` e use o código novo.')
        if pares:
            raise Recusa(f'Mídia do banco não tem campos ({", ".join(pares)}): campo=valor é para motion.')
        o.pop('motion', None)
        o.pop('campos', None)
        o['midias'] = [_codigo(c, 'midia', p.registro) for c in codigos]


def _cmd_cena(p: Projeto, n: int, args: list[str], autor: str) -> str:
    cenas = p['cenas']['cenas']
    if not 1 <= n <= len(cenas):
        raise Recusa(f'Não há a cena {n}: o projeto tem {len(cenas)} cena(s).')
    if not args:
        return cena_inteira(p, n)
    if args == ['rapido']:  # só a lista: não muda nada
        return ('\n'.join(f'{i} ({encaixe.NOMES_RAPIDOS[i]}): {" | ".join(o)}' for i, o in encaixe.RAPIDOS.items()))
    cena, cmd, resto = cenas[n - 1], args[0], args[1:]
    disps = disposicoes(p['projeto']['formato'], p.cat)
    nota = ''
    antes = _contexto_do_ajuste(cena)
    nota = _cmd_cena_corpo(p, n, cena, cmd, resto, disps, autor)
    _guardar_ajuste(cena, antes)
    cena['autor'] = autor
    return nota  # a linha da cena sai depois de gravar (ver `executar`); a nota vai junto


# O enquadramento do insert (zoom, x, y; e a forma e a proporção da dividida) é de um encaixe: da disposição, do preset, da tela cheia e da opção escolhidos.
# Trocar qualquer um guarda o de antes em `encaixe.guardados` e traz o do novo (se ele já teve um); sem isso, o zoom dado
# num preset vazava para o seguinte (e para a Tela cheia).
_ENQUADRAMENTO = ('zoom', 'x', 'y', 'forma', 'proporcao')


def _contexto_do_ajuste(cena: dict) -> str:
    enc = cena.get('encaixe') or {}
    return f"{cena.get('disposicao')}|{enc.get('preset') or 'padrao'}|{bool((enc.get('ajustes') or {}).get('cheio'))}|{cena.get('escolhida', 0)}"


def _guardar_ajuste(cena: dict, antes: str) -> None:
    depois = _contexto_do_ajuste(cena)
    if depois == antes:
        return
    enc = cena['encaixe']
    aj = enc.setdefault('ajustes', {})
    guardados = enc.setdefault('guardados', {})
    velho = {k: aj.pop(k) for k in _ENQUADRAMENTO if k in aj}
    if velho:
        guardados[antes] = velho
    aj.update(guardados.pop(depois, {}))
    if not guardados:
        enc.pop('guardados')


def _cmd_cena_corpo(p: Projeto, n: int, cena: dict, cmd: str, resto: list[str], disps: dict, autor: str) -> str:
    cenas = p['cenas']['cenas']
    nota = ''

    def falta(o_que: str):
        if not resto:
            raise Recusa(f'Falta {o_que}. Uso:\n' + '\n'.join(x for x in AJUDA.splitlines() if f'cena N {cmd}' in x))

    if cmd == 'disposicao':
        falta('a disposição')
        cena['disposicao'] = _achar(' '.join(resto), disps, 'A disposição')
        if not disps[cena['disposicao']]['aceita']:
            if cena['aparece'] or cena['opcoes']:
                nota = f'\n(a disposição não tem insert: saíram o que aparece e {len(cena["opcoes"])} opção(ões); `desfazer` traz de volta)'
            # sem insert, nada do insert fica para trás: a mídia, o motion, o preset e os ajustes dele, os sons da cena
            # (os do preset e os que o Claude pôs) e o pedido do Personalizado; a entrada (a transição) é da cena e fica
            cena.update(aparece='', opcoes=[], escolhida=0, encaixe={'preset': None, 'ajustes': {}})
            cena.setdefault('enriquecimento', {})['sons'] = []
            for k in ('tipo', 'pedido'):
                cena.pop(k, None)
        # o preset escolhido à mão é da disposição anterior: se não vale na nova, volta ao padrão dela
        nota += _preset_que_vale(p, cena)
    elif cmd == 'tipo':
        raise Recusa('O tipo de insert saiu: descreva o que aparece na tela com `cena N aparece "…"`.')
    elif cmd == 'aparece':
        cena['aparece'] = ' '.join(resto)
    elif cmd == 'legenda':
        # a altura da legenda só nesta cena (o centro do texto, fração do quadro: 0,79 = embaixo); `-` volta à da disposição
        v = ' '.join(resto).strip().replace(',', '.')
        if v == '-':
            cena.pop('legenda_y', None)
        elif v.lower() in ('nao', 'não'):  # sem legenda só nesta cena
            cena['sem_legenda'] = True
        elif v.lower() == 'sim':
            cena.pop('sem_legenda', None)
        else:
            try:
                y = float(v)
            except ValueError:
                y = -1
            if not 0.1 <= y <= 0.9:
                raise Recusa('`cena N legenda <altura de 0,1 a 0,9>` (0,79 = embaixo), `-`, `nao` ou `sim`.')
            cena['legenda_y'] = round(y, 3)
    elif cmd == 'pedido':
        falta('o pedido')
        texto = ' '.join(resto).strip()
        if texto == '-':
            cena.pop('pedido', None)
        else:
            cena['pedido'] = {'texto': texto, 'autor': autor, 'quando': datetime.now().isoformat(timespec='seconds'), 'feito': False}
    elif cmd in ('midia', 'motion'):
        codigos, pares = _pares(resto)
        if codigos and codigos[0].upper().startswith('MOT') != (cmd == 'motion'):
            raise Recusa(f'`{cmd}` pede um código {"MOT-…" if cmd == "motion" else "BAN-…"}: {codigos[0]} não é.')
        o = _escolhida(cena)
        _direcao(p, cena, cena if cena['escolhida'] == 0 else o, pares)
        _por_conteudo(p, cena, o, codigos, pares)
        nota = _preset_que_vale(p, cena)  # somar ou tirar mídias muda a linha da tabela (quantas, formato)
    elif cmd == 'opcao':
        falta('a opção')
        if resto[0].startswith('+'):
            codigos, pares = _pares([resto[0][1:], *resto[1:]])
            o: dict = {}
            _direcao(p, cena, o, pares)
            _por_conteudo(p, cena, o, codigos, pares)
            cena['opcoes'].append(o)
            nota = f'\n(alternativa nova: opção {len(cena["opcoes"])}; a escolhida segue a {cena["escolhida"] + 1})'
        else:
            try:
                k = abs(int(resto[0]))
            except ValueError:
                raise Recusa(f'`opcao` pede +CÓDIGO (uma alternativa nova), K (escolher) ou -K (tirar): {resto[0]!r} não é.') from None
            if not 1 <= k <= len(cena['opcoes']):
                raise Recusa(f'Não há a opção {k}: a cena {n} tem {len(cena["opcoes"])} opção(ões).')
            if resto[0].startswith('-'):
                del cena['opcoes'][k - 1]
                e = cena['escolhida']
                cena['escolhida'] = 0 if e == k - 1 else e - (e > k - 1)
            else:
                cena['escolhida'] = k - 1
    elif cmd == 'preset':
        falta('o preset')
        pre = None if resto[0] in ('padrao', '-') else _codigo(resto[0], 'preset', p.registro)
        if pre and disposicoes(p['projeto']['formato'], p.cat).get(efetiva(cena)['disposicao'], {}).get('sem_preset'):
            raise Recusa(f'{efetiva(cena)["disposicao"]} não leva preset: a mídia entra como é (a posição, o tamanho e a entrada do sobreposto são ajustes).')
        if pre and autor != 'criador' and not biblioteca.aprovado(pre, p.registro):
            raise Recusa(f'{pre} está a revisar: o Claude só usa um preset depois que o criador o aprova na tela de Presets '
                         '(spec §2.3). Escolha um aprovado da linha ou proponha o preset no chat.')
        cena['encaixe']['preset'] = pre
        cena['encaixe'].pop('rapidos', None)  # os ajustes rápidos eram do preset anterior
        # escolher um preset é sair da Tela cheia (a mídia em pé ficava cheia por padrão): um comando só, sem o vai e volta
        # voltar ao padrão devolve a forma à regra (a mídia em pé cheia, a deitada em card)
        aj = cena['encaixe'].setdefault('ajustes', {})
        if pre is None:
            aj.pop('cheio', None)
        elif aj.get('cheio') is not False and efetiva(cena)['midias']:
            aj['cheio'] = False
    elif cmd == 'rapido':
        i = resto[0]
        if i not in encaixe.RAPIDOS:
            raise Recusa(f'Ajuste rápido {i!r} não existe: vale {", ".join(encaixe.RAPIDOS)}.')
        valor = ' '.join(resto[1:]).strip()
        rap = cena['encaixe'].setdefault('rapidos', {})
        if valor in ('', '-'):
            rap.pop(i, None)
        else:
            achada = next((o for o in encaixe.RAPIDOS[i] if o.lower() == valor.lower()), None)
            if not achada:
                raise Recusa(f'{i}: {valor!r} não é opção ({" | ".join(encaixe.RAPIDOS[i])}).')
            rap[i] = achada
        if not rap:
            cena['encaixe'].pop('rapidos')
    elif cmd == 'entrada':
        falta('a transição')
        # null = a automática (o corte seco; `biblioteca.transicoes_automaticas`); o corte seco escolhido é o código dele.
        # Uma especial leva o motivo (o contexto do texto que pede a transição), como os cortes marcados na Calibragem
        enr = cena['enriquecimento']
        antes = enr.get('entrada')
        enr['entrada'] = (None if resto[0] in ('padrao', 'auto') else _seco(p.registro) or None if resto[0] in ('-', 'corte-seco')
                          else _codigo(resto[0], 'transicao', p.registro))
        if len(resto) > 1 and enr['entrada'] not in (None, _seco(p.registro)):
            ids = [m['id'] for m in biblioteca.motivos()]
            if resto[1] not in ids:
                raise Recusa(f'O motivo é um de: {", ".join(ids)}.')
            enr['entrada_motivo'] = resto[1]
        elif enr['entrada'] != antes or enr['entrada'] in (None, _seco(p.registro)):
            enr.pop('entrada_motivo', None)
        if enr['entrada'] is None:
            enr.pop('entrada_autor', None)
        else:
            enr['entrada_autor'] = autor
        if enr['entrada'] != antes:
            enr.pop('entrada_som', None)  # o som escolhido era o da transição de antes
    elif cmd == 'som':
        # o som é do preset (um momento: entrada, troca, saida, mergulho, zoom) e da transição de entrada (`transicao`):
        # a cena escolhe entre as opções de cada momento, ou silencia (`-`), ou volta ao padrão (`padrao`)
        falta('o momento')
        sons = cena['enriquecimento'].setdefault('sons', [])
        if resto[0].startswith('-') and resto[0][1:].isdigit() and 1 <= int(resto[0][1:]) <= len(sons):
            del sons[int(resto[0][1:]) - 1]  # os sons soltos de antes só saem
        elif resto[0].startswith('+'):
            raise Recusa('Som solto na cena não existe mais: o som é do preset (`som <momento> SOM-…`, momento: entrada, '
                         'troca, saida, mergulho ou zoom) e da transição de entrada (`som transicao SOM-…`).')
        else:
            momento = resto[0]
            if len(resto) < 2:
                raise Recusa(f'`som {momento}` pede SOM-…, - (mudo) ou padrao.')
            escolha = resto[1]
            if momento == 'transicao':
                tra = entrada_da(cenas, n - 1, p.registro)[0]
                info = _registro_de(tra, 'transicoes', p.registro) if tra else {}
                ms = (info.get('som') or {}) if isinstance(info.get('som'), dict) else {}
                if not tra or not ms:
                    raise Recusa(f'A cena {n} não tem transição de entrada com som (entrada: {tra or "corte seco"}).')
                destino, chave = cena['enriquecimento'], 'entrada_som'
            else:
                pre = (cena.get('encaixe') or {}).get('preset') or _padrao_da_cena(cena)
                info = _registro_de(pre, 'presets', p.registro) if pre else {}
                ms = next((x for x in (info.get('receita') or {}).get('sons') or [] if x.get('momento') == momento), None)
                if not ms:
                    tem = ', '.join(x.get('momento') for x in (info.get('receita') or {}).get('sons') or []) or 'nenhum'
                    raise Recusa(f'O preset {pre or "(sem preset)"} da cena {n} não tem o momento `{momento}` (tem: {tem}).')
                destino, chave = cena['encaixe'].setdefault('ajustes', {}).setdefault('sons', {}), momento
            if escolha == 'padrao':
                destino.pop(chave, None)
                if chave != 'entrada_som' and not destino:
                    cena['encaixe']['ajustes'].pop('sons', None)
            else:
                som = None if escolha == '-' else _codigo(escolha, 'som', p.registro)
                if som:
                    ok = {_som_id(x, p.registro) for x in [ms.get('som'), *(ms.get('opcoes') or [])] if x}
                    if _som_id(som, p.registro) not in ok:
                        raise Recusa(f'{som} não é uma opção de `{momento}` aqui (opções: {", ".join(sorted(_som_cod(x, p.registro) for x in ok)) or "nenhuma"}).')
                destino[chave] = som
    elif cmd == 'palavras':
        if len(resto) != 2:
            raise Recusa('`palavras <ini> <fim>`: os IDs da primeira e da última palavra da cena.')
        cena['palavras'] = list(resto)
    elif cmd == 'inicio':
        falta('a palavra')
        ws = [w['id'] for w in p['palavras']['palavras']]
        if n == 1:
            raise Recusa('A cena 1 começa no começo do vídeo: mova a troca da cena 2.')
        ant = cenas[n - 2]
        a, b = ws.index(ant['palavras'][0]), ws.index(cena['palavras'][1])
        if resto[0] not in ws or not a < ws.index(resto[0]) <= b:
            raise Recusa(f'`inicio` pede uma palavra depois do começo da cena {n - 1} e até o fim da cena {n} ({ws[a + 1]}..{ws[b]}).')
        fica = _fica(p)
        k = ws.index(resto[0]) - 1
        while fica and not fica[k] and k > a:  # a cena anterior acaba numa palavra que ficou
            k -= 1
        ant['palavras'] = [ant['palavras'][0], ws[k]]
        ant['autor'] = autor
        cena['palavras'] = [resto[0], cena['palavras'][1]]
    elif cmd == 'dividir':
        falta('a palavra')
        ws = [w['id'] for w in p['palavras']['palavras']]
        ini, fim = cena['palavras']
        if resto[0] not in ws or not ws.index(ini) < ws.index(resto[0]) <= ws.index(fim):
            raise Recusa(f'`dividir` pede uma palavra de dentro da cena, depois da primeira ({ini}..{fim}).')
        fica = _fica(p)
        k = ws.index(resto[0]) - 1
        while fica and not fica[k] and k > ws.index(ini):  # a cena acaba numa palavra que ficou
            k -= 1
        cena['palavras'] = [ini, ws[k]]
        # a de depois nasce na disposição que está na tela (a da opção escolhida), sem a mídia: o resto da direção é dela
        cenas.insert(n, cena_nova(resto[0], fim, efetiva(cena)['disposicao'], autor=autor))
        nota = '\n' + linha_da_cena(p, n + 1)
    elif cmd == 'juntar':
        if n == len(cenas):
            raise Recusa(f'A cena {n} é a última: não há cena seguinte para juntar.')
        cena['palavras'] = [cena['palavras'][0], cenas[n]['palavras'][1]]
        del cenas[n]
    elif cmd == 'ajuste':
        if autor != 'criador':
            raise Recusa('O ajuste fino do encaixe (zoom, posição, recorte, tamanho) é só do criador: o Claude escolhe a mídia e a disposição.')
        if len(resto) != 2:
            raise Recusa('`ajuste <chave> <valor>` (ou `-` para tirar).')
        aj = cena['encaixe'].setdefault('ajustes', {})
        if resto[1] == '-':
            aj.pop(resto[0], None)
        else:
            try:
                aj[resto[0]] = json.loads(resto[1])
            except ValueError:
                aj[resto[0]] = resto[1]
    else:
        raise Recusa(f'Não conheço `cena N {cmd}`. Os comandos de uma cena:\n' + '\n'.join(x for x in AJUDA.splitlines() if 'cena N' in x))
    return nota


def _transicoes(p: Projeto, resto: list[str], a_pedido: bool) -> str:
    """`transicoes`: a lista dos cortes. `transicoes auto [refazer]`: grava a automática nas cenas sem escolha (com
    `refazer`, também nas que o Claude escolheu). A escolha do criador fica, a não ser com --a-pedido; a cena ajustada
    à mão pelo criador também (o validador recusaria)."""
    cenas = p['cenas']['cenas']
    disps = disposicoes(p['projeto']['formato'], p.cat)
    nome = lambda c: disps.get(efetiva(c)['disposicao'], {}).get('nome', efetiva(c)['disposicao'])  # noqa: E731
    if resto not in ([], ['auto'], ['auto', 'refazer']):
        raise Recusa('`transicoes` · `transicoes auto [refazer]`')
    nota = ''
    if resto:
        refazer = resto[1:] == ['refazer']
        alvo, pulas = [], []
        for i, c in enumerate(cenas[1:], 1):
            quem = autor_da_entrada(c)
            pode = quem is None or (refazer and (quem == 'claude' or a_pedido))
            if pode and c.get('autor') == 'criador' and not a_pedido:
                pulas.append(i + 1)
            elif pode:
                alvo.append(i)
        # a automática com as escolhidas que ficam: as que vão ser refeitas entram como sem escolha
        provisorio = copy.deepcopy(cenas)
        for i in alvo:
            provisorio[i]['enriquecimento']['entrada'] = None
        vale = entradas(provisorio, p.registro)
        for i in alvo:
            enr = cenas[i]['enriquecimento']
            if enr.get('entrada') != (vale[i][0] or _seco(p.registro)):
                enr.pop('entrada_som', None)
            enr['entrada'] = vale[i][0] or _seco(p.registro)
            enr['entrada_autor'] = 'claude'
        nota = f'{len(alvo)} corte(s) com a automática gravada' + (f'; ficaram as cenas do criador {", ".join(map(str, pulas))} (--a-pedido para mexer)' if pulas else '') + '.\n'
    tempos = p.tempo().das_cenas(cenas)
    linhas = []
    for n, ((ent, auto), c) in enumerate(zip(entradas(cenas, p.registro), cenas), 1):
        if n == 1:
            continue
        info = _registro_de(ent, 'transicoes', p.registro) if ent else {}
        quem = 'automática' if auto else f'escolhida: {autor_da_entrada(c)}'
        linhas.append(f'#{n} {_t(tempos[n - 1][0])} {nome(cenas[n - 2])} → {nome(c)}: {ent or "corte seco"}'
                      + (f' · {info.get("nome")}' if info.get('nome') else '') + (f' · motivo {c["enriquecimento"]["entrada_motivo"]}' if c['enriquecimento'].get('entrada_motivo') else '') + f' ({quem})' + (f' · som {c["enriquecimento"]["entrada_som"] or "mudo"}' if 'entrada_som' in c['enriquecimento'] else ''))
    return nota + ('\n'.join(linhas) or 'Sem cortes: o projeto tem uma cena só.')


def _aplicar_cenas(p: Projeto, arquivo: str, autor: str) -> None:
    try:
        d = json.loads(Path(arquivo).read_text(encoding='utf-8'))
    except (OSError, ValueError) as e:
        raise Recusa(f'Não consegui ler {arquivo}: {e}')
    lista = d.get('cenas') if isinstance(d, dict) else d
    if not isinstance(lista, list) or not all(isinstance(c, dict) and isinstance(c.get('palavras'), list) and len(c['palavras']) == 2 for c in lista):
        raise Recusa('O arquivo é {"cenas": [{"palavras": [ini, fim], "disposicao": …, …}, …]}: toda cena tem as suas palavras.')
    novas = []
    for c in lista:
        base = cena_nova(*c['palavras'], autor=autor)
        sobra = set(c) - set(base)
        if sobra:
            raise Recusa(f'Chave desconhecida numa cena: {", ".join(sorted(sobra))}. Vale: {", ".join(base)}')
        novas.append({**base, **copy.deepcopy(c), 'autor': autor})
    p['cenas']['cenas'] = novas


# ---------------------------------------------------------------- a entrada

def texto_do_catalogo(cat: dict | None = None) -> str:
    cat = cat or catalogo()
    out = []
    for f, d in cat['formatos'].items():
        out.append(f'Disposições {f}:' + ('' if d['disposicoes'] else ' (ainda não definidas)'))
        out += [f'  {x["id"]:<20}{x["o_que_e"]}' + (f' · aceita {", ".join(x["aceita"])}' if x['aceita'] else '') for x in d['disposicoes']]
    return '\n'.join(out)


def _resumo(p: Projeto) -> str:
    pr, t = p['projeto'], p.tempo()
    bruto = next(f for f in pr['fontes'] if f.get('papel') == 'bruto')
    vs = versoes(p.pasta)
    pend = p.pendencias()
    abertos = sum(1 for c in p['comentarios']['comentarios'] if not c.get('resolvido'))
    return '\n'.join([
        f'{pr["id"]} · "{pr["nome"]}" · {pr["formato"]} · {pr["estado"]}' + (f' · travado por {pr["trava"]["de"]}' if pr.get('trava') else ''),
        f'bruto {_t(bruto["duracao"])} → editado {_t(t.total)} · {len(p["palavras"]["palavras"])} palavras · {len(t.clipes)} clipes · '
        f'{len(p["cenas"]["cenas"])} cenas · versão {"v" + str(vs[-1]) if vs else "nenhuma"} · {abertos} comentário(s) aberto(s)' + (f' · {ped} pedido(s) de Personalizado (ed {p["projeto"]["id"]} pedidos)' if (ped := sum(1 for c in p['cenas']['cenas'] if (c.get('pedido') or {}).get('feito') is False)) else ''),
        *(f'pendências ({len(pend)}):' + ''.join(f'\n  {x}' for x in pend[:8]) + (f'\n  … e mais {len(pend) - 8}' if len(pend) > 8 else '') for _ in [0] if pend)])


VINHETAS = ('nenhuma', 'leve', 'media', 'forte')
NIVEIS = ('ator', 'presets', 'transicoes', 'fundo')
FUNDOS = ('verde_claro', 'papel', 'nevoa', 'chuva', 'gradiente')  # os de app/src/previa/desenho.ts


def _numero(v: str, o_que: str, a: float, b: float) -> float:
    try:
        x = float(str(v).replace(',', '.'))
    except ValueError:
        raise Recusa(f'{o_que}: {v!r} não é um número (vai de {a:g} a {b:g}).')
    if not a <= x <= b:
        raise Recusa(f'{o_que} vai de {a:g} a {b:g}: {v!r} está fora.')
    return round(x, 3)


def _sim(v: str, o_que: str) -> bool:
    if v not in ('sim', 'nao', 'não'):
        raise Recusa(f'`{o_que} sim|nao`')
    return v == 'sim'


def _cortes(p: Projeto, pasta: Path, resto: list[str]) -> str:
    """Tira ou devolve uma faixa de palavras e refaz os clipes (bordas no silêncio e na voz), como o `cortes.py aplicar`;
    ou acerta à mão uma ponta de clipe (`borda`), que vale por cima da automática enquanto a palavra for ponta."""
    ws = p['palavras']['palavras']
    pos = {w['id']: i for i, w in enumerate(ws)}
    if resto[:1] == ['borda']:
        return _borda(p, pasta, resto[1:])
    if resto[:1] == ['pausa']:
        return _pausa(p, pasta, resto[1:])
    if resto[:1] == ['intercalar']:
        return _intercalar(p, resto[1:])
    if len(resto) != 3 or resto[0] not in ('tirar', 'manter') or resto[1] not in pos or resto[2] not in pos:
        raise Recusa('`cortes tirar <palavra inicial> <palavra final>` ou `cortes manter <ini> <fim>` (IDs da transcrição).')
    a, b = sorted((pos[resto[1]], pos[resto[2]]))
    fica = _fica(p) or [True] * len(ws)
    for i in range(a, b + 1):
        fica[i] = resto[0] == 'manter'
    if not any(fica):
        raise Recusa('Assim não sobra nenhuma palavra no vídeo.')
    mantidas, ini = [], None
    for i, ok in enumerate(fica + [False]):
        if ok and ini is None:
            ini = i
        elif not ok and ini is not None:
            mantidas.append([ws[ini]['id'], ws[i - 1]['id']])
            ini = None
    _remontar(p, pasta, mantidas, p['cortes'].get('bordas'))
    n = b - a + 1
    return (f'{"Tiradas" if resto[0] == "tirar" else "Devolvidas"} {n} palavra(s): {" ".join(w["texto"] for w in ws[a:b + 1])[:80]}'
            + _cenas_seguem(p))


def _cenas_seguem(p: Projeto) -> str:
    """Depois de tirar ou devolver palavras, as cenas seguem o que fica: cada uma começa e acaba numa palavra mantida
    (a primeira e a última dela que ficaram); a que perdeu todas sai (com o insert dela); e as palavras devolvidas fora de
    toda cena entram na cena de antes (antes da primeira, na primeira). A direção e os inserts das outras ficam."""
    cenas = p['cenas'].get('cenas') or []
    fica = _fica(p)
    if not cenas or not fica:
        return ''
    ws = p['palavras']['palavras']
    pos = {w['id']: i for i, w in enumerate(ws)}
    ficam, saem = [], []
    for n, k in enumerate(cenas, 1):
        a, b = pos[k['palavras'][0]], pos[k['palavras'][1]]
        idx = [i for i in range(a, b + 1) if fica[i]]
        if idx:
            ficam.append((k, idx[0], idx[-1]))
        else:
            saem.append(n)
    if not ficam:
        return ''
    mantidas = [i for i, ok in enumerate(fica) if ok]
    for j, (k, a, b) in enumerate(ficam):
        # sem buraco: a cena vai até a última palavra mantida antes da seguinte (a primeira começa na primeira mantida)
        if j == 0:
            a = min(a, mantidas[0])
        prox = ficam[j + 1][1] if j + 1 < len(ficam) else len(ws)
        b = max(i for i in mantidas if i < prox)
        k['palavras'] = [ws[a]['id'], ws[b]['id']]
    p['cenas']['cenas'] = [k for k, _, _ in ficam]
    return f'\n(a{"s" if len(saem) > 1 else ""} cena{"s" if len(saem) > 1 else ""} {", ".join(map(str, saem))} ficou sem palavras e saiu; `desfazer` traz de volta)' if saem else ''


def _intercalar(p: Projeto, resto: list[str]) -> str:
    """`cortes intercalar <palavra> BAN-… [motion=MOT-… campo=valor …]`: um vídeo de fora toca inteiro, com o som dele,
    logo depois da palavra (o fim de um clipe), e o ator volta em seguida; a tela dele é o motion (a tradução por cima da
    legenda, por exemplo), ou a mídia na tela toda. `cortes intercalar <palavra> -` tira."""
    if len(resto) < 2:
        raise Recusa('`cortes intercalar <palavra> BAN-… [motion=MOT-… campo=valor …]` · `cortes intercalar <palavra> -`')
    palavra, cod, pares = resto[0], resto[1], resto[2:]
    lista = [x for x in p['cortes'].get('intercalados') or [] if x['depois'] != palavra]
    if cod == '-':
        p['cortes']['intercalados'] = lista
        return f'intercalado depois de {palavra}: tirado'
    if not any(c['palavra_fim'] == palavra for c in p['cortes'].get('clipes') or []):
        raise Recusa(f'{palavra} não é o fim de um clipe: o intercalado entra entre dois clipes (depois da última palavra de um).')
    i, m = banco_m.do_codigo(cod)
    pai = banco_m.item(m['pai']) if m.get('pai') else m
    if (pai.get('tipo') or m.get('tipo')) != 'video' or not banco_m.arquivo_de(cod):
        raise Recusa(f'{cod} não é um vídeo do banco com arquivo.')
    ini = float(m['inicio']) if m.get('pai') and m.get('inicio') is not None else 0.0
    fim = float(m['fim']) if m.get('pai') and m.get('fim') is not None else float(m.get('duracao') or 0)
    if fim - ini < 0.3:
        raise Recusa(f'{cod}: duração estranha ({ini}–{fim} s).')
    x = {'depois': palavra, 'midia': cod.upper(), 'inicio': round(ini, 3), 'fim': round(fim, 3)}
    campos = {}
    for par in pares:
        k, _, v = par.partition('=')
        if not _ or not k:
            raise Recusa(f'campo=valor: {par!r}')
        if k == 'motion':
            if e := biblioteca.conferir(v, 'motion'):
                raise Recusa(e)
            x['motion'] = v.upper()
        else:
            campos[k] = v
    if campos:
        x['campos'] = campos
    lista.append(x)
    p['cortes']['intercalados'] = sorted(lista, key=lambda y: y['depois'])
    return f'intercalado depois de {palavra}: {cod} ({fim - ini:.1f} s, com o som dele){" · " + x["motion"] if x.get("motion") else ""}'


def _remontar(p: Projeto, pasta: Path, mantidas: list, bordas: dict | None) -> None:
    """Refaz os clipes das faixas mantidas (no silêncio e colados na voz), com as pontas acertadas à mão por cima."""
    ws = p['palavras']['palavras']
    bruto = next(f for f in p['projeto']['fontes'] if f.get('papel') == 'bruto')
    voz = next((x for x in (pasta / 'midia' / 'voz' / 'f1_leve.wav', pasta / 'midia' / 'audio.wav') if x.exists()), None)
    antes = p['cortes']
    r = cortes_m.montar(ws, p['palavras'].get('silencios', []), mantidas, bruto['duracao'], voz, antes.get('parametros'),
                        antes.get('mover'), bordas, antes.get('pausas'))
    r.pop('fica')
    p['cortes'] = {**r, 'duvidas': antes.get('duvidas') or [], **({'intercalados': antes['intercalados']} if antes.get('intercalados') else {})}


def _pausa(p: Projeto, pasta: Path, resto: list[str]) -> str:
    """`cortes pausa <ini> <fim>`: corta um silêncio do bruto (s) que fica dentro de um clipe, sem palavra mantida no
    meio (o Cortar trecho sobre uma pausa); `cortes pausa - <ini> <fim>` devolve os que tocam esse trecho."""
    tirar = resto[:1] == ['-']
    try:
        a, b = sorted(float(x.replace(',', '.')) for x in resto[1 if tirar else 0:])
    except ValueError:
        a = b = None
    if a is None or len(resto) != (3 if tirar else 2):
        raise Recusa('`cortes pausa <ini> <fim>` ou `cortes pausa - <ini> <fim>` (em s do bruto).')
    pausas = [list(x) for x in p['cortes'].get('pausas') or []]
    if tirar:
        ficam = [x for x in pausas if x[1] < a - 0.005 or x[0] > b + 0.005]
        if len(ficam) == len(pausas):
            raise Recusa(f'Não há silêncio cortado à mão entre {a:.2f} e {b:.2f} s.')
        pausas = ficam
    else:
        ws, fica = p['palavras']['palavras'], _fica(p) or [True] * len(p['palavras']['palavras'])
        dentro = [w['texto'] for w, ok in zip(ws, fica) if ok and a < (w['inicio'] + w['fim']) / 2 < b]
        if dentro:
            raise Recusa(f'O trecho tem palavra ({" ".join(dentro)[:40]}): palavras se tiram com `cortes tirar`.')
        if not any(c['inicio'] < b and c['fim'] > a for c in p['cortes'].get('clipes') or []):
            raise Recusa('Esse trecho já está fora do vídeo.')
        pausas = sorted(pausas + [[round(a, 3), round(b, 3)]])
    p['cortes']['pausas'] = pausas
    _remontar(p, pasta, p['cortes'].get('mantidas') or [], p['cortes'].get('bordas'))
    return f'{"Devolvido" if tirar else "Cortado"} o silêncio de {a:.2f} a {b:.2f} s ({b - a:.2f} s).'


def _borda(p: Projeto, pasta: Path, resto: list[str]) -> str:
    """`cortes borda <palavra> inicio|fim <s|->`: a ponta do clipe que começa (inicio) ou termina (fim) nessa palavra."""
    pontas = {(c['palavra_ini'], 'inicio') for c in p['cortes'].get('clipes') or []} | {(c['palavra_fim'], 'fim') for c in p['cortes'].get('clipes') or []}
    if len(resto) != 3 or resto[1] not in ('inicio', 'fim'):
        raise Recusa('`cortes borda <palavra> inicio|fim <segundos do bruto | ->`.')
    if (resto[0], resto[1]) not in pontas:
        raise Recusa(f'{resto[0]} não é o {"começo" if resto[1] == "inicio" else "fim"} de um trecho que fica: a borda de um corte é a ponta do trecho vizinho.')
    chave = f'{resto[0]}:{resto[1]}'
    bordas = {k: v for k, v in (p['cortes'].get('bordas') or {}).items() if k != chave}
    if resto[2] != '-':
        try:
            bordas[chave] = {'t': float(resto[2].replace(',', '.'))}
        except ValueError:
            raise Recusa(f'tempo inválido: {resto[2]!r}') from None
    _remontar(p, pasta, p['cortes'].get('mantidas') or [], bordas)
    feita = (p['cortes'].get('bordas') or {}).get(chave)
    if not feita:
        return f'{"Começo" if resto[1] == "inicio" else "Fim"} em {resto[0]}: de volta ao automático.'
    return f'{"Começo" if resto[1] == "inicio" else "Fim"} em {resto[0]}: {feita["t"]:.3f} s (o automático era {feita["auto"]:.3f} s).'


def _do_projeto(p: Projeto, cmd: str, resto: list[str]) -> str:
    """Os ajustes do vídeo todo, em projeto.json: velocidade, look, enquadramento, áudio e o jeito da legenda."""
    pr = p['projeto']
    if cmd == 'velocidade':
        if len(resto) != 1:
            raise Recusa('`velocidade <1–1,5>`')
        pr['velocidade'] = _numero(resto[0], 'A velocidade', 1, 1.5)
        return f'velocidade: {pr["velocidade"]:g}×'
    if cmd == 'enquadramento':
        if len(resto) != 1:
            raise Recusa('`enquadramento <0–1>` (0,5 = centro)')
        pr.setdefault('enquadramento', {})['x'] = _numero(resto[0], 'O enquadramento', 0, 1)
        return f'enquadramento: {pr["enquadramento"]["x"]:g}'
    if cmd == 'fundo':
        if len(resto) != 1 or resto[0] not in FUNDOS:
            raise Recusa(f'`fundo <{"|".join(FUNDOS)}>`')
        pr['fundo'] = resto[0]
        return f'fundo: {resto[0]}'
    if cmd == 'look':
        look = pr.setdefault('look', {'lut': None, 'intensidade': 1, 'vinheta': 'leve', 'nitidez': 'leve'})
        if len(resto) != 2 or resto[0] not in ('lut', 'intensidade', 'vinheta'):
            raise Recusa('`look lut <id|->` · `look intensidade <0–1>` · `look vinheta nenhuma|leve|media|forte`')
        k, v = resto
        if k == 'lut':
            luts = sorted(x.stem for x in (BIBLIOTECA / 'luts').glob('*.cube'))
            if v != '-' and v not in luts:
                raise Recusa(f'LUT {v!r} não existe. Vale: {", ".join(luts) or "(nenhuma)"} ou -')
            look['lut'] = None if v == '-' else v
        elif k == 'intensidade':
            look['intensidade'] = _numero(v, 'A intensidade', 0, 1)
        else:
            if v not in VINHETAS:
                raise Recusa(f'Vinheta {v!r} não existe. Vale: {", ".join(VINHETAS)}')
            look['vinheta'] = v
        return f'look {k}: {look[k]}'
    if cmd == 'audio':
        au = pr.setdefault('audio', {})
        if resto[:1] == ['fundo'] and len(resto) == 2:
            au['fundo'] = None if resto[1] == '-' else _codigo(resto[1], 'trilha', p.registro)
            return f'trilha: {au["fundo"] or "nenhuma"}'
        if resto[:1] == ['troca'] and len(resto) == 3:
            # a trilha troca numa palavra (a virada de capítulo): dali em diante toca esta, do começo; `-` tira a troca
            if not any(w['id'] == resto[1] for w in p['palavras']['palavras']):
                raise Recusa(f'A palavra {resto[1]!r} não existe.')
            trocas = [t for t in au.get('trocas') or [] if t['palavra'] != resto[1]]
            if resto[2] != '-':
                trocas.append({'palavra': resto[1], 'trilha': _codigo(resto[2], 'trilha', p.registro)})
            ordem = {w['id']: i for i, w in enumerate(p['palavras']['palavras'])}
            au['trocas'] = sorted(trocas, key=lambda t: ordem[t['palavra']])
            lista = ', '.join(f"{t['palavra']} → {t['trilha']}" for t in au['trocas'])
            return f'trocas de trilha: {lista or "nenhuma"}'
        if resto[:1] == ['mudo'] and len(resto) == 2:
            au['fundo_mudo'] = _sim(resto[1], 'audio mudo')
            return f'trilha {"muda" if au["fundo_mudo"] else "com som"}'
        if resto[:1] == ['nivel'] and len(resto) == 3 and resto[1] in NIVEIS:
            au.setdefault('niveis', {k: 0.0 for k in NIVEIS})[resto[1]] = _numero(resto[2], 'O nível', -12, 6)
            return f'nível {resto[1]}: {au["niveis"][resto[1]]:+g} dB'
        raise Recusa('`audio fundo <TRI-…|->` · `audio troca <palavra> <TRI-…|->` · `audio mudo sim|nao` · `audio nivel ator|presets|transicoes|fundo <dB>`')
    raise Recusa(f'Não conheço o comando `{cmd}`.')


def executar(pasta: Path, args: list[str], autor: str = 'claude', a_pedido: bool = False, registro: dict | None = None) -> str:
    """Roda um comando do `ed` no projeto de `pasta` e devolve a resposta. Um comando por vez em cada projeto (os
    subagentes dos inserts trabalham em paralelo): sem a trava, dois que leem antes de gravar perdem a mudança um do outro."""
    with trava(pasta / '.ed.trava'):
        return _executar(pasta, args, autor, a_pedido, registro)


def _executar(pasta: Path, args: list[str], autor: str, a_pedido: bool, registro: dict | None) -> str:
    p = Projeto(pasta, registro)
    comando = ' '.join(args)
    if not args:
        return _resumo(p)
    cmd, resto = args[0], args[1:]
    if cmd == 'cenas' and resto[:1] == ['aplicar']:
        if len(resto) != 2:
            raise Recusa('`cenas aplicar <arquivo.json>`')
        _aplicar_cenas(p, resto[1], autor)
        p.gravar(f'cenas aplicar {Path(resto[1]).name}', autor, a_pedido)
        pend = p.pendencias()
        return f'{len(p["cenas"]["cenas"])} cenas aplicadas.' + (f' Pendências ({len(pend)}):\n  ' + '\n  '.join(pend[:12]) if pend else '')
    if cmd == 'cenas':
        cenas = p['cenas']['cenas']
        a, b = 1, len(cenas)
        if resto:
            m = re.fullmatch(r'(\d+)(?:-(\d+))?', resto[0])
            if not m:
                raise Recusa('`cenas [a-b]`: por exemplo `cenas 10-20`.')
            a, b = int(m.group(1)), min(int(m.group(2) or m.group(1)), len(cenas))
        tempos = p.tempo().das_cenas(cenas)
        return '\n'.join(linha_da_cena(p, n, tempos) for n in range(max(a, 1), b + 1)) or 'Sem cenas ainda (`ed <slug> cenas aplicar <arquivo.json>`).'
    if cmd == 'cena':
        if not resto or not resto[0].lstrip('#').isdigit():
            raise Recusa('`cena N …`: diga o número da cena.')
        n = int(resto[0].lstrip('#'))
        r = _cmd_cena(p, n, resto[1:], autor)
        if len(resto) == 1:
            return r
        p.gravar(comando, autor, a_pedido)
        return linha_da_cena(p, n) + r
    if cmd == 'transicoes':
        r = _transicoes(p, resto, a_pedido)
        if resto:
            p.gravar(comando, autor, a_pedido)
        return r
    if cmd in ('velocidade', 'enquadramento', 'fundo', 'look', 'audio'):
        r = _do_projeto(p, cmd, resto)
        p.gravar(comando, autor, a_pedido)
        return r
    if cmd == 'cortes':
        r = _cortes(p, pasta, resto)
        p.gravar(comando, autor, a_pedido)
        return r
    if cmd == 'legenda' and resto[:1] in (['ligada'], ['modo']):
        lg = p['projeto'].setdefault('legenda', {'ligada': True, 'modo': 'palavra'})
        if resto[0] == 'ligada' and len(resto) == 2:
            lg['ligada'] = _sim(resto[1], 'legenda ligada')
        elif resto[0] == 'modo' and len(resto) == 2 and resto[1] in ('palavra', 'frase'):
            lg['modo'] = resto[1]
        else:
            raise Recusa('`legenda ligada sim|nao` · `legenda modo palavra|frase`')
        p.gravar(comando, autor)
        return f'legenda: {"ligada" if lg["ligada"] else "desligada"} · {lg.get("modo", "palavra")}'
    if cmd == 'legenda':
        if len(resto) != 2:
            raise Recusa('`legenda <palavra> "<texto>"` (ou `-` para voltar ao texto da transcrição).')
        aj = p['legenda']['ajustes']
        if resto[1] == '-':
            aj.pop(resto[0], None)
        else:
            aj[resto[0]] = {'texto': resto[1]}
        p.gravar(comando, autor)
        w = next((w for w in p['palavras']['palavras'] if w['id'] == resto[0]), None)
        return f'{resto[0]}: "{w["texto"]}" → "{(aj.get(resto[0]) or w)["texto"]}"'
    if cmd == 'pedidos':
        cenas = p['cenas']['cenas']
        if resto[:1] == ['feito']:
            if len(resto) < 2 or not resto[1].isdigit() or not 1 <= int(resto[1]) <= len(cenas) or not cenas[int(resto[1]) - 1].get('pedido'):
                raise Recusa('Uso: pedidos feito N (N: uma cena com pedido).')
            cenas[int(resto[1]) - 1]['pedido']['feito'] = True
            p.gravar(comando, autor, True)  # atender o pedido é o próprio pedido do criador
            return f'Pedido da cena {resto[1]} atendido.'
        abertos = [(n, c['pedido']) for n, c in enumerate(cenas, 1) if c.get('pedido') and not c['pedido'].get('feito')]
        return '\n'.join(f'cena {n} ({x["autor"]}): {x["texto"]}' for n, x in abertos) or 'Sem pedidos abertos.'
    if cmd == 'comentarios':
        t = p.tempo()
        abertos = [c for c in p['comentarios']['comentarios'] if not c.get('resolvido')]
        quando = lambda c: ('geral (o vídeo todo)' if c.get('geral') else  # noqa: E731
                            f'{_t(t.da_palavra(c["palavra"]))}–{_t(t.da_palavra(c["ate"]))} ({c["palavra"]}–{c["ate"]})' if c.get('ate')
                            else f'{_t(t.da_palavra(c["palavra"]))} ({c["palavra"]})')
        # recusado (♻️ no app): a correção anterior não ficou boa; a resposta dela vai junto, para refazer sabendo o que foi feito
        marca = lambda c: (f' [refazer · antes: {c.get("resposta") or "?"}]' if c.get('refazer')  # noqa: E731
                           else ' [editando]' if c.get('andamento') else '')
        return '\n'.join(f'{c["id"]}{marca(c)} {quando(c)} {c["autor"]}: {c["texto"]}'
                         + (f' [anexos: {", ".join(c["anexos"])}]' if c.get('anexos') else '') + (f' [@{", @".join(c["midias"])}]' if c.get('midias') else '')
                         for c in abertos) or 'Sem comentários abertos.'
    if cmd == 'comentario':
        todos = {c['id']: c for c in p['comentarios']['comentarios']}
        ids = resto[0].split(',') if resto else []
        if not ids or any(i not in todos for i in ids) or len(resto) < 2 or resto[1] not in ('pegar', 'resolver', 'soltar') or len(resto) > (3 if resto[1] == 'resolver' else 2):
            raise Recusa('`comentario <id>[,<id>…] pegar|resolver|soltar` (os IDs estão em `comentarios`).')
        for i in ids:
            c = todos[i]
            c.pop('andamento', None)
            if resto[1] == 'pegar':
                c['andamento'] = True
            elif resto[1] == 'resolver':
                # vai para "revisão" no app: o criador aprova (✓) ou recusa (♻️, volta aberto com `refazer`)
                c.pop('refazer', None)
                c.pop('aprovado', None)
                c['resolvido'] = True
                c['resolvido_em'] = datetime.now().isoformat(timespec='seconds')
                c['resolvido_por'] = autor
                if len(resto) == 3 and resto[2].strip():
                    c['resposta'] = resto[2].strip()
        p.gravar(comando, autor)
        return f'{", ".join(ids)}: ' + {'pegar': 'em edição.', 'resolver': 'resolvido.', 'soltar': 'solto.'}[resto[1]]
    if cmd == 'estado':
        estados = p.cat['estados']
        if len(resto) != 1 or resto[0] not in estados:
            raise Recusa(f'Estado {" ".join(resto)!r} não existe. Vale: {", ".join(estados)}')
        p['projeto']['estado'] = resto[0]
        p.gravar(comando, autor)
        return f'estado: {resto[0]}'
    if cmd == 'estilo':
        # fora do histórico, como a variação: diz qual calibragem a direção lê
        ids = [e['id'] for e in biblioteca.estilos()]
        if len(resto) != 1 or resto[0] not in ids:
            raise Recusa(f'`estilo <id>`: um dos cadastrados na Calibragem ({", ".join(ids)}).')
        arq = pasta / 'projeto.json'
        gravar_json(arq, {**ler_json(arq), 'estilo': resto[0]})
        return f'estilo: {resto[0]}'
    if cmd == 'trava':
        # fora do histórico: não é uma edição (o desfazer ignora a trava em projeto.json)
        arq = pasta / 'projeto.json'
        pr = ler_json(arq)
        if resto[:1] == ['ligar']:
            pr['trava'] = {'de': autor, 'desde': datetime.now().isoformat(timespec='seconds'), 'detalhe': ' '.join(resto[1:])}
        elif resto[:1] == ['soltar']:
            pr['trava'] = None
        else:
            raise Recusa('`trava ligar ["o que está fazendo"]` ou `trava soltar`.')
        gravar_json(arq, pr)
        return f'trava: {"ligada" if pr["trava"] else "solta"}'
    if cmd == 'desfazer':
        alvo = desfazer(pasta, autor)
        return f'Desfeito: {alvo["comando"]} (nº {alvo["n"]}, de {alvo["autor"]})'
    if cmd == 'historico':
        n = int(resto[0]) if resto and resto[0].isdigit() else 10
        return '\n'.join(f'{x["n"]:>4} {x["quando"][5:16].replace("T", " ")} {x["autor"]:<8}{x["comando"]}' for x in historico(pasta)[-n:]) or 'Histórico vazio.'
    if cmd == 'versao':
        if resto[:1] == ['salvar']:
            n = salvar_versao(p, ' '.join(resto[1:]), autor)
            return f'Versão v{n} salva.'
        if resto[:1] == ['listar'] or not resto:
            fotos = [ler_json(Path(pasta) / 'versoes' / f'v{n}.json') for n in versoes(pasta)]
            return '\n'.join(f'v{f["n"]} {f["quando"][:16].replace("T", " ")} {f["autor"]} · {len(f["arquivos"]["cenas"]["cenas"])} cenas'
                             + (f' · {f["nota"]}' if f.get('nota') else '') for f in fotos) or 'Nenhuma versão salva.'
        if resto[:1] == ['voltar'] and len(resto) == 2 and resto[1].lstrip('v').isdigit():
            n = int(resto[1].lstrip('v'))
            r = voltar_versao(p, n, autor, a_pedido)
            return f'O projeto voltou à v{n}.' if r else f'O projeto já está igual à v{n}.'
        raise Recusa('`versao salvar ["nota"]` · `versao listar` · `versao voltar N`')
    if cmd == 'validar':
        erros, pend = p.validar(), []
        if not erros:
            pend = p.pendencias()
        return '\n'.join([f'{len(erros)} erro(s)' + ''.join(f'\n  {x}' for x in erros), f'{len(pend)} pendência(s)' + ''.join(f'\n  {x}' for x in pend)])
    raise Recusa(f'Não conheço o comando `{cmd}`.\n{AJUDA}')

