"""Os presets de enriquecimento (PRE) do lado do Claude: propor um preset novo (a rota 3 das três rotas, spec §2.3).

Um preset é `biblioteca/presets/<id>.json`: `{id, nome, descricao, formato, receita, fontes, aprovado, criado_em}` (a
receita espelha `app/src/previa/presets.ts`: cards com tempo, repouso, entrada e saída com curvas, movimento contínuo,
zoom na mídia; e os sons por momento). O que nasce aqui nasce **a revisar** (`aprovado: false`): aparece na tela de
Presets com a simulação, o criador aprova ou recusa, e o Claude só o usa numa cena depois de aprovado
(`comandos` recusa). A receita de um preset aprovado só muda pelo app (o "Salvar como padrão do preset" da cena).
"""
import json
import re
import uuid
from datetime import datetime
from pathlib import Path

from . import biblioteca, encaixe
from .base import BIBLIOTECA, TRAVA_CODIGOS, Recusa, gravar_json, ler_json, trava

PASTA = BIBLIOTECA / 'presets'
_ESTADO = {'dx', 'dy', 'escala', 'rot', 'rx', 'ry', 'opacidade', 'desfoque'}
_REPOUSO = {'cx', 'cy', 'w', 'h', 'rot', 'rx', 'ry', 'raio', 'z', 'sombra'}


def _arquivo(codigo: str) -> tuple[str, Path, dict]:
    codigo = codigo.strip().upper()
    r = biblioteca.codigos().get(codigo) or {}
    if r.get('tipo') != 'preset':
        raise Recusa(f'{codigo} não é um preset (PRE-…).')
    arq = PASTA / f"{r['id']}.json"
    d = ler_json(arq, {}) or {}
    if 'receita' not in d:
        raise Recusa(f'{codigo}: o arquivo do preset não existe ({arq.name}).')
    return codigo, arq, d


def conferir_receita(rc) -> list[str]:
    """Os erros de forma de uma receita (o app desenha o que passar; isto pega o que quebraria a prévia)."""
    if not isinstance(rc, dict):
        return ['a receita é um objeto {formato, fundo, duracao_ref, cards, …}']
    erros = []
    if rc.get('formato') not in ('vertical', 'dividida'):
        erros.append('formato: vertical ou dividida (o palco para onde a receita foi medida)')
    if rc.get('fundo') not in ('proprio', 'nenhum'):
        erros.append('fundo: proprio ou nenhum')
    if not isinstance(rc.get('duracao_ref'), (int, float)) or rc['duracao_ref'] <= 0:
        erros.append('duracao_ref: a duração da referência, em s (> 0)')
    cards = rc.get('cards')
    if not isinstance(cards, list) or not cards:
        return erros + ['cards: pelo menos um card']
    for k, c in enumerate(cards, 1):
        if not isinstance(c, dict):
            erros.append(f'card {k}: um objeto')
            continue
        falta = _REPOUSO - set(c.get('repouso') or {})
        if falta:
            erros.append(f'card {k}: repouso sem {", ".join(sorted(falta))}')
        for campo in ('inicio_frac', 'sai_antes_do_fim'):
            if not isinstance(c.get(campo), (int, float)):
                erros.append(f'card {k}: {campo} (número)')
        if c.get('ajuste') not in ('cover', 'contain', 'topo'):
            erros.append(f'card {k}: ajuste cover, contain ou topo')
        for mov, chave in (('entrada', 'de'), ('saida', 'para')):
            m = c.get(mov)
            if m is None:
                continue
            if not isinstance(m, dict) or not isinstance(m.get('duracao'), (int, float)) or _ESTADO - set(m.get(chave) or {}):
                erros.append(f'card {k}: {mov} é {{duracao, {chave}: {{{", ".join(sorted(_ESTADO))}}}, curvas, atraso, dur}} ou null')
    return erros


def propor(nome: str, receita: dict, descricao: str, fontes: list | None = None) -> str:
    """Um preset novo, a revisar, com o próximo PRE. Devolve o código."""
    if not nome.strip() or not descricao.strip():
        raise Recusa('Um preset novo pede nome e descrição (o que ele faz, em palavras: a tela de Presets mostra).')
    if erros := conferir_receita(receita):
        raise Recusa('Receita inválida:\n- ' + '\n- '.join(erros))
    pid = uuid.uuid4().hex[:10]
    d = {'id': pid, 'nome': nome.strip()[:120], 'descricao': descricao.strip(), 'formato': receita['formato'],
         'receita': {'sons': [], **receita}, 'fontes': fontes or [], 'aprovado': False, 'proposto_por': 'claude',
         'criado_em': datetime.now().isoformat(timespec='seconds'), 'recortes': []}
    gravar_json(PASTA / f'{pid}.json', d)
    with trava(TRAVA_CODIGOS):
        biblioteca.codigos.cache_clear()
        reg = dict(biblioteca.codigos())
        n = max([int(k[4:]) for k in reg if re.fullmatch(r'PRE-\d+', k)] or [0]) + 1
        codigo = f'PRE-{n:02d}'
        reg[codigo] = {'tipo': 'preset', 'id': pid}
        gravar_json(BIBLIOTECA / 'codigos.json', reg)
        biblioteca.codigos.cache_clear()
    return codigo


def trocar_receita(codigo: str, receita: dict) -> str:
    """A receita de um preset a revisar (o Claude ajusta a proposta antes da aprovação)."""
    codigo, arq, d = _arquivo(codigo)
    if d.get('aprovado'):
        raise Recusa(f'{codigo} já foi aprovado: a receita dele só muda pelo app (o "Salvar como padrão do preset" de uma '
                     'cena), ou proponha um preset novo.')
    if erros := conferir_receita(receita):
        raise Recusa('Receita inválida:\n- ' + '\n- '.join(erros))
    d['receita'] = {'sons': d['receita'].get('sons', []), **receita}
    d['formato'] = receita['formato']
    gravar_json(arq, d)
    return f'{codigo}: receita trocada (continua a revisar)'


def onde_vale(codigo: str, situacoes: list[str]) -> str:
    """Põe o preset nas linhas da tabela de encaixe (`disposicao:formato:quantas`, ex. `insert-tela-cheia:paisagem:1`;
    `*` vale qualquer um), no fim dos permitidos, nunca como padrão. O criador revê no "Vale em" da tela de Presets."""
    codigo = _arquivo(codigo)[0]
    tab = encaixe.tabela()
    pos = 0
    for s in situacoes:
        partes = s.split(':')
        if len(partes) != 3:
            raise Recusa(f'{s!r}: use disposicao:formato:quantas (ex. insert-tela-cheia:paisagem:1; * para qualquer)')
        d, f, q = partes
        achou = [l for l in tab['linhas'] if (d == '*' or l['disposicao'] == d) and (f == '*' or l['formato_midia'] == f)
                 and (q == '*' or str(l['quantas']) == q)]
        if not achou:
            raise Recusa(f'{s!r} não casa com nenhuma linha da tabela de encaixe.')
        for l in achou:
            if codigo not in l['permitidos']:
                l['permitidos'].append(codigo)
                pos += 1
    gravar_json(encaixe.ARQUIVO, tab)
    return f'{codigo}: entrou em {pos} linha(s) da tabela de encaixe (no fim, a revisar)'


def ler_receita(arg: str) -> dict:
    """`arquivo.json` (a receita, ou o preset inteiro com `receita`) ou `PRE-…` (a de outro preset, para partir dela)."""
    if re.fullmatch(r'PRE-\d+', arg.strip().upper()):
        return json.loads(json.dumps(_arquivo(arg)[2]['receita']))
    p = Path(arg)
    if not p.exists():
        raise Recusa(f'{arg}: nem um arquivo JSON nem um PRE-….')
    d = json.loads(p.read_text(encoding='utf-8'))
    return d.get('receita', d)
