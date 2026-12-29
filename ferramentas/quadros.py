# /// script
# requires-python = ">=3.11"
# dependencies = ["playwright>=1.48"]
# ///
"""Os quadros de cada cena como o criador vai ver (a página de render do app, a mesma da exportação): o que o subagente
dos inserts olha para se corrigir e o que o agente principal olha para revisar.

    uv run ferramentas/quadros.py <slug> [N|a-b …] [--largura 540]

Por cena, uma tira `projetos/<slug>/quadros/c<N>.jpg` com 4 quadros: o 1º quadro da cena (pega a entrada vazia, o
preto, o branco), um terço, dois terços e o último quadro (pega o quadro perdido de outro plano antes do corte).
Imprime o caminho de cada tira com a fala da cena. Sem cenas, todas. Precisa do app (:5240) e do servidor (:8724) de pé.
"""
import asyncio
import json
import re
import sys
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from motor.base import ffmpeg, pasta  # noqa: E402

APP, API = 'http://localhost:5240', 'http://localhost:8724'
QUADRO = 1 / 30


def cenas_pedidas(args: list[str], total: int) -> list[int]:
    if not args:
        return list(range(1, total + 1))
    out = []
    for a in args:
        m = re.fullmatch(r'(\d+)(?:-(\d+))?', a)
        if not m:
            raise SystemExit(f'Cena inválida: {a} (vale N ou a-b).')
        out += range(int(m.group(1)), min(int(m.group(2) or m.group(1)), total) + 1)
    return out


async def fotografar(slug: str, cenas: list[dict], largura: int, destino: Path) -> list[Path]:
    from playwright.async_api import async_playwright
    altura = round(largura * 16 / 9)
    tiras = []
    async with async_playwright() as pw:
        nav = await pw.chromium.launch(channel='chrome', args=['--autoplay-policy=no-user-gesture-required'])
        pg = await nav.new_page(viewport={'width': largura, 'height': altura})
        await pg.goto(f'{APP}/render.html?projeto={slug}')
        await pg.wait_for_function('window.__render || document.title.startsWith("erro")', timeout=60_000)
        if (await pg.title()).startswith('erro'):
            raise SystemExit(f'A página de render não abriu: {await pg.title()}')
        for c in cenas:
            a, b = c['ini'], c['fim']
            tempos = [a + QUADRO, a + (b - a) / 3, a + 2 * (b - a) / 3, max(a + QUADRO, b - QUADRO)]
            fotos = []
            for k, t in enumerate(tempos):
                f = destino / f'.c{c["n"]}-{k}.jpg'
                await pg.evaluate('t => window.__render.ir(t)', t)
                await pg.screenshot(path=str(f), type='jpeg', quality=88)
                fotos.append(f)
            tira = destino / f'c{c["n"]}.jpg'
            ffmpeg(*[x for f in fotos for x in ('-i', str(f))], '-filter_complex',
                   ''.join(f'[{k}]pad=iw+8:ih:0:0:white[p{k}];' for k in range(4)) + ''.join(f'[p{k}]' for k in range(4)) + 'hstack=4',
                   '-q:v', '3', str(tira))
            for f in fotos:
                f.unlink()
            tiras.append(tira)
        await nav.close()
    return tiras


def main() -> None:
    args = sys.argv[1:]
    largura = 540
    if '--largura' in args:
        k = args.index('--largura')
        largura = int(args[k + 1])
        del args[k:k + 2]
    if not args:
        raise SystemExit(__doc__)
    slug, resto = args[0], args[1:]
    destino = pasta(slug) / 'quadros'
    destino.mkdir(exist_ok=True)
    with urllib.request.urlopen(f'{API}/api/projetos/{slug}') as r:
        todas = json.load(r)['cenas']
    pedidas = set(cenas_pedidas(resto, len(todas)))
    cenas = [c for c in todas if c['n'] in pedidas]
    for c, tira in zip(cenas, asyncio.run(fotografar(slug, cenas, largura, destino))):
        print(f'{tira}  · cena {c["n"]} ({c["ini"]:.1f}–{c["fim"]:.1f} s) {c.get("disposicao")}: “{c.get("fala", "")[:70]}”')


if __name__ == '__main__':
    main()
