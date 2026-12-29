# /// script
# requires-python = ">=3.11"
# dependencies = ["playwright"]
# ///
"""Um motion novo, do pedido à página Motions (portado do 19: inserts.py motion-brief e render.py previas-motions).

    uv run ferramentas/motion.py brief <slug> <cena> <id-novo> [--pedido "…"] [--duracao <s>]
        escreve projetos/<slug>/briefs/motion-<id>.md (o modelo é .claude/skills/editor/etapas/06-brief-motion.md, com a
        cena, a fala no tempo, os motions aprovados mais parecidos e o gosto do criador dentro) e diz o caminho; o
        subagente recebe só "Leia <caminho> e siga."
    uv run ferramentas/motion.py teste <id> [--formato vertical|dividida|alto] [--valores '<json>']
        fotografa 4 instantes da página do motion (app/public/render/motion.html) e diz onde estão os PNG
    uv run ferramentas/motion.py previa <id> [<id> …]
        grava biblioteca/motions/previas/<id>.mp4 (30 fps, quadro a quadro), o vídeo que a página Motions toca
    uv run ferramentas/motion.py registrar <id> <tag> [<tag>]
        dá ao motion o próximo código MOT (biblioteca/codigos.json) e as tags (biblioteca/motions/_tags.json)

O app (:5240) e o servidor (:8724) precisam estar no ar para teste e prévia.
"""
import json
import re
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from motor.base import BIBLIOTECA, RAIZ, TRAVA_CODIGOS, Recusa, gravar_json, ler_json, pasta, trava  # noqa: E402

APP = 'http://localhost:5240'
PRESETS = BIBLIOTECA / 'motions' / 'presets'
ETAPAS = RAIZ / '.claude' / 'skills' / 'editor' / 'etapas'
PALCO = {'vertical': '1080×1920', 'dividida': '1080×960', 'alto': '1080×1344'}
# o palco do motion em cada disposição (app/src/previa/adaptar.ts, DISPOSICOES)
PALCO_DA_DISPOSICAO = {'dividida-50-50': 'dividida', 'comentario': 'dividida', 'dividida-70-30': 'alto'}


def _cabecalho(arq: Path) -> dict:
    m = re.search(r'<script[^>]*id=["\']preset["\'][^>]*>(.*?)</script>', arq.read_text(encoding='utf-8'), re.S)
    try:
        return json.loads(m.group(1)) if m else {}
    except ValueError:
        return {}


def _secao(md: Path, titulo: str) -> str:
    """Uma seção `## <titulo>` de um .md, até a próxima `## `."""
    t = md.read_text(encoding='utf-8')
    m = re.search(rf'^## {re.escape(titulo)}\n(.*?)(?=^## |\Z)', t, re.S | re.M)
    return m.group(1).strip() if m else ''


def _modelos(texto: str, n: int = 6) -> str:
    """Os motions aprovados em 3D mais usados, com as palavras do pedido pesando (o modelo de estilo do subagente)."""
    try:
        todos = json.load(urllib.request.urlopen('http://localhost:8724/api/motions', timeout=20))
    except OSError:
        todos = []
    palavras = {w for w in re.findall(r'\w{4,}', texto.lower())}
    def nota(m):
        alvo = f"{m.get('nome', '')} {m.get('descricao') or ''} {' '.join(m.get('tags') or [])}".lower()
        return (sum(w in alvo for w in palavras), len(m.get('usado_em') or []))
    aprovados = [m for m in todos if m.get('estado') == 'aprovado' and m.get('codigo') and 'motion/3d' in (m.get('tags') or [])]
    escolha = sorted(aprovados, key=nota, reverse=True)[:n]
    return '; '.join(f"{m['codigo']} `{m['id']}` ({m['nome']})" for m in escolha) or '`entrada-saida-3d`'


def brief(slug: str, n: int, preset: str, pedido: str, duracao: float | None) -> Path:
    from motor.comandos import _fala, _fica, cena_inteira
    from motor.projeto import Projeto
    if not re.fullmatch(r'[a-z0-9-]{1,40}', preset):
        raise Recusa('O id do motion novo: letras minúsculas, números e hífen (até 40).')
    if (PRESETS / f'{preset}.html').exists():
        raise Recusa(f'Já existe um motion {preset}: escolha outro id.')
    p = Projeto(pasta(slug))
    cenas = p['cenas']['cenas']
    if not 1 <= n <= len(cenas):
        raise Recusa(f'A cena {n} não existe (o projeto tem {len(cenas)}).')
    cena = cenas[n - 1]
    ws = p['palavras']['palavras']
    pos = {w['id']: i for i, w in enumerate(ws)}
    fica = _fica(p)
    a, b = pos[cena['palavras'][0]], pos[cena['palavras'][1]]
    ditas = [w for i, w in enumerate(ws[a:b + 1], a) if fica is None or fica[i]]
    t0 = ditas[0]['inicio'] if ditas else 0
    fala = json.dumps([{'texto': w['texto'], 'ini': round(w['inicio'] - t0, 2), 'fim': round(w['fim'] - t0, 2)} for w in ditas], ensure_ascii=False)
    dur = duracao or (round(ditas[-1]['fim'] - t0, 1) if ditas else 3)
    formato = PALCO_DA_DISPOSICAO.get(cena['disposicao'], 'vertical')
    refs = cena.get('refs') or []
    texto = (ETAPAS / '06-brief-motion.md').read_text(encoding='utf-8').format(
        raiz=RAIZ, preset=preset, projeto=slug, formato=formato, palco=PALCO[formato], duracao=dur, fala=fala,
        pedido=pedido or cena.get('aparece') or _fala(p, cena),
        contexto=f'Project `{slug}`, scene {n}:\n```\n{cena_inteira(p, n)}\n```',
        modelos=_modelos(f"{pedido} {cena.get('aparece') or ''}"),
        refs=(f'5. The references of this scene ({", ".join(refs)}): resolve each with `uv run ferramentas/ed.py codigo <REF…>`, '
              'pull its frames from the video at ini–fim and copy the rhythm, the switches, the size, the curve and the '
              'material; never from memory.\n') if refs else '',
        gosto=_secao(ETAPAS / '06-motions.md', 'Taste for new motions') + _aprendizados(slug))
    destino = pasta(slug) / 'briefs' / f'motion-{preset}.md'
    destino.parent.mkdir(exist_ok=True)
    destino.write_text(texto, encoding='utf-8')
    return destino


def _aprendizados(slug: str) -> str:
    """As linhas de motion do aprendizados.md do projeto (os erros já cometidos neste vídeo)."""
    arq = pasta(slug) / 'aprendizados.md'
    linhas = [l for l in arq.read_text(encoding='utf-8').splitlines() if '· motion ·' in l] if arq.is_file() else []
    return ('\n\nWhat the creator already corrected in motions of this video:\n' + '\n'.join(linhas)) if linhas else ''


def _pagina(pg, preset: str, formato: str, valores: str | None, tocar: bool):
    from urllib.parse import quote
    url = f'{APP}/render/motion.html?preset={preset}&formato={formato}' + (f'&valores={quote(valores)}' if valores else '') + ('&tocar=1' if tocar else '')
    pg.goto(url, wait_until='load', timeout=60_000)
    pg.wait_for_function('() => !!window.__ir', timeout=30_000)
    # o tempo passa a ser daqui: o loop da galeria para e o vídeo do fundo também
    pg.evaluate("""() => { window.__irDeVerdade = window.__ir; window.__ir = () => Promise.resolve()
                           for (const v of document.querySelectorAll('#fundo video')) v.pause() }""")
    pg.wait_for_timeout(400)  # as fontes


IR = """async (t) => {
    await window.__irDeVerdade(t)
    for (const v of document.querySelectorAll('#fundo video'))
        if (v.duration) { v.currentTime = t % v.duration; await new Promise((r) => v.addEventListener('seeked', r, { once: true })) }
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
}"""


def _duracao(preset: str) -> float:
    arq = PRESETS / f'{preset}.html'
    if not arq.is_file():
        raise Recusa(f'Não achei {arq.relative_to(RAIZ)}.')
    try:
        return min(max(float(_cabecalho(arq).get('duracao') or 4), 1.0), 15.0)
    except (TypeError, ValueError):
        return 4.0


def teste(preset: str, formato: str, valores: str | None) -> list[Path]:
    from playwright.sync_api import sync_playwright
    dur = _duracao(preset)
    pasta_t = Path(tempfile.mkdtemp(prefix=f'motion-{preset}-'))
    saidas = []
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel='chrome')
        try:
            w, h = (360, 640) if formato == 'vertical' else (540, 480 if formato == 'dividida' else 672)
            pg = b.new_page(viewport={'width': w, 'height': h}, device_scale_factor=2)
            erros = []
            pg.on('pageerror', lambda e: erros.append(str(e)))
            _pagina(pg, preset, formato, valores, tocar=True)
            for t in (0.05, dur * 0.33, dur * 0.66, dur - 0.05):
                pg.evaluate(IR, t)
                arq = pasta_t / f'{t:05.2f}s.png'
                pg.screenshot(path=str(arq))
                saidas.append(arq)
            for e in erros:
                print(f'erro na página: {e}')
        finally:
            b.close()
    return saidas


def previa(preset: str) -> str:
    from playwright.sync_api import sync_playwright
    dur, fps = _duracao(preset), 30
    destino = BIBLIOTECA / 'motions' / 'previas' / f'{preset}.mp4'
    destino.parent.mkdir(exist_ok=True)
    tmp = destino.with_suffix('.parte.mp4')
    with sync_playwright() as pw:
        b = pw.chromium.launch(channel='chrome')
        try:
            pg = b.new_page(viewport={'width': 360, 'height': 640}, device_scale_factor=2)
            _pagina(pg, preset, 'vertical', None, tocar=True)
            proc = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'image2pipe', '-framerate', str(fps), '-c:v', 'mjpeg', '-i', '-',
                                     '-an', '-c:v', 'libx264', '-crf', '24', '-preset', 'veryfast', '-pix_fmt', 'yuv420p',
                                     '-movflags', '+faststart', str(tmp)], stdin=subprocess.PIPE)
            try:
                for k in range(int(round((dur + 0.6) * fps))):  # a duração e mais 0,6 s parado no fim (o loop da galeria)
                    pg.evaluate(IR, min(k / fps, dur))
                    proc.stdin.write(pg.screenshot(type='jpeg', quality=90))
            finally:
                proc.stdin.close()
                proc.wait()
        finally:
            b.close()
    if proc.returncode:
        tmp.unlink(missing_ok=True)
        raise Recusa(f'{preset}: o ffmpeg falhou.')
    tmp.replace(destino)
    return f'{destino.relative_to(RAIZ)} ({dur:.1f} s)'


def registrar(preset: str, tags: list[str]) -> str:
    if not (PRESETS / f'{preset}.html').is_file():
        raise Recusa(f'Não achei biblioteca/motions/presets/{preset}.html.')
    if not 1 <= len(tags) <= 2 or not all(re.fullmatch(r'[a-z0-9-]+/[a-z0-9-]+', t) for t in tags):
        raise Recusa('Dê 1 ou 2 tags grupo/subgrupo (ex.: motion/3d ferramentas/claude), das que já estão em biblioteca/motions/_tags.json.')
    arq = BIBLIOTECA / 'codigos.json'
    with trava(TRAVA_CODIGOS):
        cod = ler_json(arq, {}) or {}
        ja = next((k for k, v in cod.items() if v.get('tipo') == 'motion' and v.get('id') == preset), None)
        if not ja:
            ja = f"MOT-{max([int(k[4:]) for k in cod if re.fullmatch(r'MOT-\d+', k)] or [0]) + 1:02d}"
            cod[ja] = {'tipo': 'motion', 'id': preset}
            gravar_json(arq, cod)
    tarq = BIBLIOTECA / 'motions' / '_tags.json'
    todas = ler_json(tarq, {}) or {}
    todas[preset] = tags
    gravar_json(tarq, todas)
    return f'{ja} = {preset} · tags {", ".join(tags)}'


def _opcao(args: list[str], nome: str) -> str | None:
    if nome in args:
        i = args.index(nome)
        if i + 1 >= len(args):
            raise Recusa(f'{nome} pede um valor.')
        v = args[i + 1]
        del args[i:i + 2]
        return v
    return None


def main() -> None:
    args = sys.argv[1:]
    cmd = args.pop(0) if args else 'ajuda'
    if cmd == 'brief' and len(args) >= 3:
        pedido, dur = _opcao(args, '--pedido'), _opcao(args, '--duracao')
        print(brief(args[0], int(args[1]), args[2], pedido or '', float(dur) if dur else None))
    elif cmd == 'teste' and args:
        formato, valores = _opcao(args, '--formato') or 'vertical', _opcao(args, '--valores')
        if formato not in PALCO:
            raise Recusa(f'--formato: {", ".join(PALCO)}.')
        for arq in teste(args[0], formato, valores):
            print(arq)
    elif cmd == 'previa' and args:
        for i in args:
            print(previa(i))
    elif cmd == 'registrar' and len(args) >= 2:
        print(registrar(args[0], args[1:]))
    else:
        print(__doc__)


if __name__ == '__main__':
    try:
        main()
    except Recusa as e:
        print(f'Recusado: {e}', file=sys.stderr)
        raise SystemExit(1) from None
