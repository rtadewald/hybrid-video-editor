# /// script
# requires-python = ">=3.11"
# dependencies = ["playwright>=1.48"]
# ///
"""A exportação (spec §2.6): o MP4 com o mesmo desenho da prévia. A página de render do app
(`app/render.html?projeto=<slug>`, `window.__render`) é fotografada quadro a quadro em 4K (o dobro da saída), em
algumas abas ao mesmo tempo; o áudio é montado à parte (a voz dos clipes, os sons de apoio e a trilha, a −14 LUFS) e o
ffmpeg junta tudo em `projetos/<slug>/final/<slug>.mp4`. O progresso vai para `exportacao.json` (o app lê pelo servidor).

    uv run servidor/exportar.py <slug> [--fps 30] [--escala 2] [--abas 4]

Precisa do app (`npm --prefix app run servir`, :5240) e do servidor (:8724) de pé. Usa o Google Chrome instalado.
"""
import argparse
import asyncio
import json
import shutil
import subprocess
import sys
import time
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ))
from motor.base import ffmpeg, gravar_json, ler_json, pasta  # noqa: E402

APP = 'http://localhost:5240'


def progresso(p: Path, **kw) -> None:
    gravar_json(p / 'exportacao.json', {**(ler_json(p / 'exportacao.json', {}) or {}), **kw, 'quando': time.strftime('%Y-%m-%dT%H:%M:%S')})


async def fotografar(slug: str, n: int, fps: int, escala: int, saida: dict, cache: Path, abas: int, ao_avancar) -> tuple[float, list]:
    from playwright.async_api import async_playwright
    async with async_playwright() as pw:
        nav = await pw.chromium.launch(channel='chrome', args=['--autoplay-policy=no-user-gesture-required'])
        feitos = 0

        async def aba(ini: int, fim: int):
            nonlocal feitos
            pg = await nav.new_page(viewport={'width': saida['largura'], 'height': saida['altura']}, device_scale_factor=escala)
            await pg.goto(f'{APP}/render.html?projeto={slug}')
            await pg.wait_for_function('window.__render || document.title.startsWith("erro")', timeout=60_000)
            if (await pg.title()).startswith('erro'):
                raise SystemExit(f'A página de render não abriu: {await pg.title()}')
            for i in range(ini, fim):
                await pg.evaluate('t => window.__render.ir(t)', i / fps)
                await pg.screenshot(path=str(cache / f'q{i:06d}.jpg'), type='jpeg', quality=94)
                feitos += 1
                if feitos % 15 == 0:
                    ao_avancar(feitos)
            return pg

        # a primeira aba diz a duração e os sons
        pg = await nav.new_page(viewport={'width': saida['largura'], 'height': saida['altura']})
        await pg.goto(f'{APP}/render.html?projeto={slug}')
        await pg.wait_for_function('window.__render || document.title.startsWith("erro")', timeout=60_000)
        if (await pg.title()).startswith('erro'):
            raise SystemExit(f'A página de render não abriu: {await pg.title()} (o app está de pé em {APP}?)')
        duracao = await pg.evaluate('window.__render.duracao')
        sons = await pg.evaluate('window.__render.sons()')
        await pg.close()
        total = n(duracao)
        passo = -(-total // abas)
        await asyncio.gather(*(aba(k, min(total, k + passo)) for k in range(0, total, passo)))
        await nav.close()
        return duracao, sons


def arquivo_da_url(u: str) -> Path | None:
    u = u.split('#')[0]
    return RAIZ / u[len('/midia/'):] if u.startswith('/midia/') else None


def audio(p: Path, proj: dict, cortes: dict, sons: list, duracao: float, destino: Path) -> None:
    fontes = {f['id']: f for f in proj.get('fontes') or []}
    entradas, filtros, rotulos = [], [], []

    def entrada(arq: Path) -> int:
        entradas.extend(['-i', str(arq)])
        return len(entradas) // 2 - 1

    # a voz: cada clipe do bruto na ordem da saída (a voz limpa, se houver)
    ganho_ator = (proj.get('audio', {}).get('niveis') or {}).get('ator', 0) or 0
    clipes = sorted(cortes.get('clipes') or [], key=lambda c: c.get('ordem', 0))
    ids = {}
    vozes = []
    for k, c in enumerate(clipes):
        f = fontes[c['fonte']]
        if c['fonte'] not in ids:
            limpa = p / 'midia' / 'voz' / f"{c['fonte']}_leve.wav"
            ids[c['fonte']] = entrada(limpa if limpa.exists() else p / f['arquivo'])
        filtros.append(f"[{ids[c['fonte']]}:a]atrim={c['inicio']:.4f}:{c['fim']:.4f},asetpts=PTS-STARTPTS[v{k}]")
        vozes.append(f'[v{k}]')
    if vozes:
        filtros.append(f"{''.join(vozes)}concat=n={len(vozes)}:v=0:a=1,volume={ganho_ator}dB[voz]")
        rotulos.append('[voz]')
    # os sons de apoio, cada um no seu instante
    for k, s in enumerate(sons):
        arq = arquivo_da_url(s.get('url', ''))
        if not arq or not arq.exists():
            continue
        i = entrada(arq)
        corte = f"atrim=start={s.get('desde', 0):.3f}" + (f":duration={s['dur']:.3f}" if s.get('dur') else '')
        vel = s.get('vel') or 1
        tempo = f',atempo={min(2, max(0.5, vel)):.3f}' if abs(vel - 1) > 0.01 else ''
        ms = max(0, int(s['t'] * 1000))
        filtros.append(f"[{i}:a]{corte},asetpts=PTS-STARTPTS{tempo},volume={s.get('ganho', 1):.3f},adelay={ms}|{ms}[s{k}]")
        rotulos.append(f'[s{k}]')
    # a trilha, em laço, baixa sob a voz
    fundo = proj.get('audio', {}).get('fundo')
    if fundo and not proj['audio'].get('fundo_mudo'):
        reg = (ler_json(RAIZ / 'biblioteca' / 'codigos.json', {}) or {}).get(fundo, {})
        achados = sorted((RAIZ / 'biblioteca' / 'trilhas').glob(f"{reg.get('id', fundo)}*"))
        arq = next((a for a in achados if a.suffix in ('.mp3', '.wav', '.m4a', '.aac')), None)
        if arq:
            entradas.extend(['-stream_loop', '-1'])
            i = entrada(arq)
            db = -20 + ((proj['audio'].get('niveis') or {}).get('fundo', 0) or 0)
            if vozes:
                filtros.append(f'[voz]asplit[voz][vozsc]')
                filtros.append(f'[{i}:a]volume={db}dB[tr0]')
                filtros.append('[tr0][vozsc]sidechaincompress=threshold=0.03:ratio=6:attack=20:release=400[tr]')
            else:
                filtros.append(f'[{i}:a]volume={db}dB[tr]')
            rotulos.append('[tr]')
    if not rotulos:
        ffmpeg('-f', 'lavfi', '-i', f'anullsrc=r=48000:cl=stereo', '-t', f'{duracao:.3f}', str(destino))
        return
    filtros.append(f"{''.join(rotulos)}amix=inputs={len(rotulos)}:normalize=0:duration=first,"
                   f"atrim=0:{duracao:.3f},loudnorm=I=-14:TP=-1:LRA=11,aresample=48000[saida]")
    # a voz vem primeiro no amix (duration=first); sem voz, o primeiro som manda: completa com silêncio até a duração
    ffmpeg(*entradas, '-filter_complex', ';'.join(filtros), '-map', '[saida]', '-ac', '2', '-c:a', 'pcm_s16le', str(destino))


def main() -> None:
    a = argparse.ArgumentParser()
    a.add_argument('slug')
    a.add_argument('--fps', type=int, default=30)
    a.add_argument('--escala', type=int, default=2)
    a.add_argument('--abas', type=int, default=4)
    args = a.parse_args()
    p = pasta(args.slug)
    proj = ler_json(p / 'projeto.json')
    cortes = ler_json(p / 'cortes.json', {}) or {}
    saida = proj.get('saida') or {'largura': 1080, 'altura': 1920}
    cache = p / '.cache' / 'exportacao'
    shutil.rmtree(cache, ignore_errors=True)
    cache.mkdir(parents=True)
    comeco = time.time()
    gravar_json(p / 'exportacao.json', {'estado': 'rodando', 'progresso': 0, 'arquivo': None, 'erro': None})
    total = {'n': 1}

    def n(d: float) -> int:
        total['n'] = max(1, round(d * args.fps))
        return total['n']

    def avancou(feitos: int) -> None:
        progresso(p, estado='rodando', progresso=round(0.9 * feitos / total['n'], 3))

    try:
        # a pessoa recortada de 1080 px (motor/recorte.py), se alguma cena põe o ator recortado (Caixa ou Canto)
        cenas = (ler_json(p / 'cenas.json', {}) or {}).get('cenas') or []
        if any(c.get('disposicao') in ('caixa', 'canto') for c in cenas):
            from motor import recorte
            for f in proj.get('fontes') or []:
                if recorte.hd(p, f):
                    print(f'recorte do ator em 1080 px: {f["id"]}', flush=True)
        # as mídias de vídeo do banco: o cache de exportação só do intervalo que cada uma toca (motor/banco.py), feito
        # agora se faltar; o render toca ele (quadro-chave a cada 6 quadros, em resolução cheia) no lugar do proxy
        from motor import banco
        for linha in banco.preparar_exportacao(p):
            print(f'cache de exportação: {linha}', flush=True)
        duracao, sons = asyncio.run(fotografar(args.slug, n, args.fps, args.escala, saida, cache, args.abas, avancou))
        progresso(p, estado='rodando', progresso=0.9)
        wav = cache / 'audio.wav'
        audio(p, proj, cortes, sons, duracao, wav)
        progresso(p, estado='rodando', progresso=0.94)
        final = p / 'final'
        final.mkdir(exist_ok=True)
        mp4 = final / f'{args.slug}.mp4'
        ffmpeg('-framerate', str(args.fps), '-i', str(cache / 'q%06d.jpg'), '-i', str(wav),
               '-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-pix_fmt', 'yuv420p', '-profile:v', 'high',
               '-c:a', 'aac', '-b:a', '256k', '-shortest', '-movflags', '+faststart', str(mp4))
        shutil.rmtree(cache, ignore_errors=True)
        gravar_json(p / 'exportacao.json', {'estado': 'pronta', 'progresso': 1, 'arquivo': f'final/{mp4.name}', 'erro': None,
                                            'segundos': round(time.time() - comeco), 'quando': time.strftime('%Y-%m-%dT%H:%M:%S')})
        print(f'{mp4} ({duracao:.1f} s de vídeo em {time.time() - comeco:.0f} s)')
    except BaseException as e:
        gravar_json(p / 'exportacao.json', {'estado': 'erro', 'progresso': 0, 'arquivo': None, 'erro': str(e)[:300]})
        raise


if __name__ == '__main__':
    main()
