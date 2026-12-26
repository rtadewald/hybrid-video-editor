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


# um motion montado sem a página fica marcado `data-pendente`; quando a página chega (o iframe entra), o desenho não tira
# a marca e o `pronto()` esperava os 15 s do limite em todo quadro de motion. Pendente de verdade = sem iframe dentro.
SEM_PENDENTE_VELHO = """
new MutationObserver(() => {
  for (const e of document.querySelectorAll('[data-pendente]')) if (e.querySelector('iframe')) e.removeAttribute('data-pendente')
}).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-pendente'] })
"""
BLOCO = 900  # quadros por bloco (30 s a 30 fps): cada um numa aba nova, vira um trecho H.264 e as fotos saem do disco
X264 = ['-c:v', 'libx264', '-preset', 'medium', '-crf', '16', '-pix_fmt', 'yuv420p', '-profile:v', 'high']


async def fotografar(slug: str, n: int, fps: int, escala: int, saida: dict, cache: Path, abas: int, ao_avancar, ao_ler_sons=None) -> tuple[float, list, list | None, list[Path]]:
    """Fotografa em blocos de `BLOCO` quadros, `abas` blocos ao mesmo tempo, cada bloco numa aba nova (a memória e os
    contextos WebGL dos motions não se acumulam em horas de foto); cada bloco pronto vira `cache/trechos/t<ini>.mp4` e
    as fotos dele são apagadas (um vídeo longo em 4K não cabe em JPEG no disco). Um trecho já feito (`--retomar`) fica."""
    from playwright.async_api import async_playwright
    trechos = cache / 'trechos'
    trechos.mkdir(parents=True, exist_ok=True)
    codificando = asyncio.Semaphore(2)
    pendentes: list[asyncio.Task] = []
    async with async_playwright() as pw:
        nav = await pw.chromium.launch(channel='chrome', args=['--autoplay-policy=no-user-gesture-required'])
        feitos = 0

        async def abrir(**kw):
            pg = await nav.new_page(viewport={'width': saida['largura'], 'height': saida['altura']}, **kw)
            await pg.add_init_script(SEM_PENDENTE_VELHO)
            await pg.goto(f'{APP}/render.html?projeto={slug}')
            await pg.wait_for_function('window.__render || document.title.startsWith("erro")', timeout=60_000)
            if (await pg.title()).startswith('erro'):
                raise SystemExit(f'A página de render não abriu: {await pg.title()} (o app está de pé em {APP}?)')
            return pg

        async def codificar(pasta_fotos: Path, ini: int, destino: Path):
            async with codificando:
                parte = destino.with_suffix('.parte.mp4')
                await asyncio.to_thread(ffmpeg, '-framerate', str(fps), '-start_number', str(ini), '-i', str(pasta_fotos / 'q%06d.jpg'),
                                        *X264, '-r', str(fps), str(parte))
                parte.replace(destino)
                shutil.rmtree(pasta_fotos, ignore_errors=True)

        async def bloco(ini: int, fim: int):
            nonlocal feitos
            destino = trechos / f't{ini:06d}.mp4'
            if destino.exists():
                feitos += fim - ini
                return
            fotos = cache / f'fotos{ini:06d}'
            shutil.rmtree(fotos, ignore_errors=True)
            fotos.mkdir()
            for tentativa in range(3):
                pg = None
                try:
                    pg = await abrir(device_scale_factor=escala)
                    for i in range(ini, fim):
                        await pg.evaluate('t => window.__render.ir(t)', i / fps)
                        await pg.screenshot(path=str(fotos / f'q{i:06d}.jpg'), type='jpeg', quality=94)
                        if (i - ini) % 30 == 29:
                            ao_avancar(feitos + i - ini + 1)
                    break
                except SystemExit:
                    raise
                except Exception as e:  # a aba caiu: o bloco de novo, numa aba nova
                    if tentativa == 2:
                        raise
                    print(f'bloco {ini}: {str(e)[:200]} (de novo)', flush=True)
                finally:
                    if pg:
                        await pg.close()
            feitos += fim - ini
            ao_avancar(feitos)
            pendentes.append(asyncio.create_task(codificar(fotos, ini, destino)))

        # a primeira aba diz a duração e os sons
        pg = await abrir()
        duracao = await pg.evaluate('window.__render.duracao')
        sons = await pg.evaluate('window.__render.sons()')
        trilhas = await pg.evaluate('window.__render.trilhas || null')
        await pg.close()
        if ao_ler_sons:
            ao_ler_sons(duracao, sons, trilhas)
        total = n(duracao)
        fila = [(k, min(total, k + BLOCO)) for k in range(0, total, BLOCO)]

        async def trabalhador():
            while fila:
                await bloco(*fila.pop(0))

        await asyncio.gather(*(trabalhador() for _ in range(abas)))
        await asyncio.gather(*pendentes)
        await nav.close()
        return duracao, sons, trilhas, [trechos / f't{a:06d}.mp4' for a in range(0, total, BLOCO)]


def arquivo_da_url(u: str) -> Path | None:
    u = u.split('#')[0]
    return RAIZ / u[len('/midia/'):] if u.startswith('/midia/') else None


def audio(p: Path, proj: dict, cortes: dict, sons: list, duracao: float, destino: Path, trilhas: list | None = None) -> None:
    fontes = {f['id']: f for f in proj.get('fontes') or []}
    entradas, filtros, rotulos = [], [], []

    def entrada(arq: Path) -> int:
        entradas.extend(['-i', str(arq)])
        return entradas.count('-i') - 1  # o `-stream_loop -1` da trilha também entra na lista: contar os -i

    # a voz: cada clipe do bruto na ordem da saída (a voz limpa, se houver)
    ganho_ator = (proj.get('audio', {}).get('niveis') or {}).get('ator', 0) or 0
    # os clipes na ordem da saída (motor/projeto.Tempo), com os intercalados: o vídeo de fora toca com o som dele, no nível
    # da voz (o loudness dela), entre as duas falas
    from motor.projeto import Tempo
    from motor import banco
    clipes = Tempo(ler_json(p / 'palavras.json'), cortes, proj.get('velocidade', 1.0)).clipes
    misto = any(c.get('intercalado') for c in clipes)
    formato = ',aformat=sample_rates=48000:channel_layouts=mono' if misto else ''
    lufs = next(iter((proj.get('audio', {}).get('voz_lufs') or {}).values()), -16)
    ids = {}
    vozes = []
    for k, c in enumerate(clipes):
        if c['fonte'] not in ids:
            if c.get('intercalado'):
                ids[c['fonte']] = entrada(banco.arquivo_de(c['fonte']))
            else:
                f = fontes[c['fonte']]
                limpa = p / 'midia' / 'voz' / f"{c['fonte']}_leve.wav"
                ids[c['fonte']] = entrada(limpa if limpa.exists() else p / f['arquivo'])
        if c.get('intercalado'):
            filtros.append(f"[{ids[c['fonte']]}:a]atrim={c['inicio']:.4f}:{c['fim']:.4f},asetpts=PTS-STARTPTS,"
                           f"loudnorm=I={lufs:.1f}:TP=-1.5:LRA=11,aresample=48000,apad,atrim=0:{c['dur']:.4f}{formato}[v{k}]")
        else:
            filtros.append(f"[{ids[c['fonte']]}:a]atrim={c['inicio']:.4f}:{c['fim']:.4f},asetpts=PTS-STARTPTS{formato}[v{k}]")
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
    # a trilha, em laço, baixa sob a voz; em trechos, se houver trocas (cada trilha do começo no seu trecho)
    au = proj.get('audio', {}) or {}
    trechos = trilhas or [{'ini': 0, 'codigo': au.get('fundo')}]
    if any(t.get('codigo') for t in trechos) and not au.get('fundo_mudo'):
        registro = ler_json(RAIZ / 'biblioteca' / 'codigos.json', {}) or {}
        db = -20 + ((au.get('niveis') or {}).get('fundo', 0) or 0)
        partes = []
        for k, t in enumerate(trechos):
            fim = trechos[k + 1]['ini'] if k + 1 < len(trechos) else duracao
            if not t.get('codigo') or fim <= t['ini']:
                continue
            reg = registro.get(t['codigo'], {})
            achados = sorted((RAIZ / 'biblioteca' / 'trilhas').glob(f"{reg.get('id', t['codigo'])}*"))
            arq = next((a for a in achados if a.suffix in ('.mp3', '.wav', '.m4a', '.aac')), None)
            if not arq:
                continue
            entradas.extend(['-stream_loop', '-1'])
            i = entrada(arq)
            ms = max(0, int(t['ini'] * 1000))
            # 0,4 s de entrada e de saída em cada troca, para não estalar
            filtros.append(f"[{i}:a]atrim=0:{fim - t['ini']:.3f},asetpts=PTS-STARTPTS,afade=t=in:d=0.4,"
                           f"afade=t=out:st={max(0, fim - t['ini'] - 0.4):.3f}:d=0.4,adelay={ms}|{ms},volume={db}dB[trp{k}]")
            partes.append(f'[trp{k}]')
        if partes:
            filtros.append(f"{''.join(partes)}amix=inputs={len(partes)}:normalize=0[tr0]" if len(partes) > 1 else f"{partes[0]}anull[tr0]")
            if vozes:
                filtros.append('[voz]asplit[voz][vozsc]')
                filtros.append('[tr0][vozsc]sidechaincompress=threshold=0.03:ratio=6:attack=20:release=400[tr]')
            else:
                filtros.append('[tr0]anull[tr]')
            rotulos.append('[tr]')
    if not rotulos:
        ffmpeg('-f', 'lavfi', '-i', f'anullsrc=r=48000:cl=stereo', '-t', f'{duracao:.3f}', str(destino))
        return
    filtros.append(f"{''.join(rotulos)}amix=inputs={len(rotulos)}:normalize=0:duration=first,"
                   f"atrim=0:{duracao:.3f},loudnorm=I=-14:TP=-1:LRA=11,aresample=48000[saida]")
    # a voz vem primeiro no amix (duration=first); sem voz, o primeiro som manda: completa com silêncio até a duração
    ffmpeg(*entradas, '-filter_complex', ';'.join(filtros), '-map', '[saida]', '-ac', '2', '-c:a', 'pcm_s16le', str(destino))


def ganho_para_lufs(wav: Path, alvo: float = -14, teto: float = -1) -> float:
    """O ganho (dB) que leva o áudio ao alvo: o loudnorm de uma passada num vídeo longo erra (−16,4 num de 33 min);
    mede (EBU R128) e corrige com ganho linear, sem passar do pico verdadeiro `teto`."""
    import re
    r = subprocess.run(['ffmpeg', '-nostats', '-i', str(wav), '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True)
    resumo = r.stderr[r.stderr.rfind('Summary:'):]
    i = float(re.search(r'I:\s+(-?[\d.]+) LUFS', resumo).group(1))
    pico = float(re.search(r'Peak:\s+(-?[\d.inf]+) dBFS', resumo).group(1))
    return round(min(alvo - i, teto - pico), 2)


def main() -> None:
    a = argparse.ArgumentParser()
    a.add_argument('slug')
    a.add_argument('--fps', type=int, default=30)
    a.add_argument('--escala', type=int, default=2)
    a.add_argument('--abas', type=int, default=4)
    a.add_argument('--retomar', action='store_true', help='reaproveita os trechos já feitos de uma exportação que parou')
    args = a.parse_args()
    p = pasta(args.slug)
    proj = ler_json(p / 'projeto.json')
    cortes = ler_json(p / 'cortes.json', {}) or {}
    saida = proj.get('saida') or {'largura': 1080, 'altura': 1920}
    cache = p / '.cache' / 'exportacao'
    if not args.retomar:
        shutil.rmtree(cache, ignore_errors=True)
    cache.mkdir(parents=True, exist_ok=True)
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
        # o áudio é montado ao mesmo tempo que as fotos (num vídeo longo, a mixagem leva horas); `--retomar` reaproveita o pronto
        wav = cache / 'audio.wav'
        from concurrent.futures import ThreadPoolExecutor
        fundo = ThreadPoolExecutor(1)
        mixagem = []

        def mixar(duracao, sons, trilhas):
            if not (args.retomar and wav.exists()):
                parte = cache / 'audio.parte.wav'
                mixagem.append(fundo.submit(lambda: (audio(p, proj, cortes, sons, duracao, parte, trilhas), parte.replace(wav))))
        duracao, sons, trilhas, trechos = asyncio.run(fotografar(args.slug, n, args.fps, args.escala, saida, cache, args.abas, avancou, mixar))
        progresso(p, estado='rodando', progresso=0.9)
        for m in mixagem:
            m.result()
        ganho = ganho_para_lufs(wav)
        print(f'áudio: {ganho:+.2f} dB até −14 LUFS', flush=True)
        progresso(p, estado='rodando', progresso=0.94)
        final = p / 'final'
        final.mkdir(exist_ok=True)
        mp4 = final / f'{args.slug}.mp4'
        # os trechos (mesmos parâmetros do x264) emendados sem recodificar, com o áudio
        lista = cache / 'trechos.txt'
        lista.write_text(''.join(f"file '{t}'\n" for t in trechos))
        ffmpeg('-f', 'concat', '-safe', '0', '-i', str(lista), '-i', str(wav), '-map', '0:v', '-map', '1:a', '-c:v', 'copy',
               '-af', f'volume={ganho}dB', '-c:a', 'aac', '-b:a', '256k', '-shortest', '-movflags', '+faststart', str(mp4))
        shutil.rmtree(cache, ignore_errors=True)
        gravar_json(p / 'exportacao.json', {'estado': 'pronta', 'progresso': 1, 'arquivo': f'final/{mp4.name}', 'erro': None,
                                            'segundos': round(time.time() - comeco), 'quando': time.strftime('%Y-%m-%dT%H:%M:%S')})
        print(f'{mp4} ({duracao:.1f} s de vídeo em {time.time() - comeco:.0f} s)')
    except BaseException as e:
        gravar_json(p / 'exportacao.json', {'estado': 'erro', 'progresso': 0, 'arquivo': None, 'erro': str(e)[:300]})
        raise


if __name__ == '__main__':
    main()
