"""O recorte do ator (do 18: backend/app/recorte_ator.py): só a pessoa, sem o cenário, quadro a quadro, para a cabeça e
os ombros passarem por cima do insert (a Caixa e a dividida 70/30 com a cabeça saindo da área do ator; o Canto vira o
ator recortado, sem fundo). O segmentador de selfie do MediaPipe (local) roda sobre o proxy, reduzido; a confiança é
suavizada no tempo (sem tremer), vira uma borda definida e um desfoque leve (a borda macia que mistura com o insert).
Saídas em `midia/recorte/`:
- `<fonte>_mascara.mp4`: a máscara em cinza (branco = pessoa), do tamanho do proxy;
- `<fonte>_pessoa.webm`: só a pessoa, com transparência (VP9 com alfa), 540 px de largura, para a prévia ao vivo;
- `<fonte>_pessoa_hd.webm`: o mesmo sobre o bruto 9:16, 1080 px, feito na exportação (`hd`).
Importado por ferramentas/preparar.py (o mediapipe vem das dependências dele)."""
import shutil
import subprocess
import tempfile
from pathlib import Path

from .base import BIBLIOTECA, inspecionar
from .rosto import _calado

MODELO = BIBLIOTECA / 'modelos' / 'selfie_segmenter.tflite'
URL_MODELO = ('https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/'
              'selfie_segmenter.tflite')
LADO = 640  # o segmentador lê o quadro reduzido a 640 px no lado maior (ele mesmo trabalha a 256)


def _baixar_modelo() -> None:
    """O modelo (~250 KB) fica na biblioteca (fora do git): copia do 18 se houver; senão baixa."""
    if MODELO.exists():
        return
    MODELO.parent.mkdir(parents=True, exist_ok=True)
    do18 = BIBLIOTECA.parents[1] / '18-harness-video-editor' / 'biblioteca' / 'modelos' / MODELO.name
    if do18.exists():
        shutil.copyfile(do18, MODELO)
        return
    import urllib.request
    tmp = MODELO.with_suffix('.parte')
    urllib.request.urlretrieve(URL_MODELO, tmp)
    tmp.replace(MODELO)


def _ffmpeg(args: list[str], etapa: str) -> None:
    r = subprocess.run(['ffmpeg', '-v', 'error', '-y', *args], capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError(f'ffmpeg ({etapa}) falhou: {r.stderr.strip()[-300:]}')


def _mascara(proxy: Path, destino: Path, progresso=None) -> None:
    """A máscara quadro a quadro, no tamanho e no ritmo do proxy (um quadro de máscara para cada quadro dele)."""
    import mediapipe as mp
    import numpy as np
    from mediapipe.tasks.python import BaseOptions, vision

    _baixar_modelo()
    info = inspecionar(proxy)
    W, H, fps = info['largura'], info['altura'], info.get('fps') or '30/1'
    k = min(1.0, LADO / max(W, H))
    w, h = max(int(W * k) // 2 * 2, 2), max(int(H * k) // 2 * 2, 2)
    num, _, den = fps.partition('/')
    n_fps = float(num) / float(den or 1) if float(den or 1) else 30.0
    total = max(int(info['duracao'] * n_fps), 1)
    opcoes = vision.ImageSegmenterOptions(base_options=BaseOptions(model_asset_path=str(MODELO)),
                                          running_mode=vision.RunningMode.VIDEO, output_confidence_masks=True)
    with tempfile.TemporaryFile() as erros:
        le = subprocess.Popen(['ffmpeg', '-v', 'error', '-i', str(proxy), '-vf', f'scale={w}:{h}', '-f', 'rawvideo',
                               '-pix_fmt', 'rgb24', '-'], stdout=subprocess.PIPE, stderr=erros)
        # a máscara volta ao tamanho do proxy e ganha a borda macia no próprio ffmpeg
        sai = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', f'{w}x{h}', '-r', fps,
                                '-i', '-', '-vf', f'scale={W}:{H}:flags=bicubic,gblur=sigma=2.5', '-c:v', 'libx264',
                                '-pix_fmt', 'yuv420p', '-crf', '18', '-preset', 'veryfast', str(destino)],
                               stdin=subprocess.PIPE, stderr=erros)
        anterior = None
        q = 0
        try:
            with _calado(), vision.ImageSegmenter.create_from_options(opcoes) as seg:
                while True:
                    buf = le.stdout.read(w * h * 3)
                    if len(buf) < w * h * 3:
                        break
                    img = mp.Image(image_format=mp.ImageFormat.SRGB, data=np.frombuffer(buf, np.uint8).reshape(h, w, 3))
                    conf = seg.segment_for_video(img, int(q * 1000 / n_fps)).confidence_masks[0].numpy_view()
                    anterior = conf if anterior is None else 0.6 * conf + 0.4 * anterior
                    a = np.clip((anterior - 0.35) / 0.3, 0, 1)
                    sai.stdin.write((a * 255).astype(np.uint8).tobytes())
                    q += 1
                    if progresso and q % 240 == 0:
                        progresso(min(q / total, 1))
        finally:
            le.stdout.close()
            sai.stdin.close()
            le.wait()
            codigo = sai.wait()
        if codigo or q == 0:
            erros.seek(0)
            raise RuntimeError(f'a máscara falhou: {erros.read().decode(errors="replace")[-300:]}')


def _pessoa(video: Path, mascara: Path, destino: Path, largura: int) -> None:
    """Só a pessoa, com transparência, em VP9 com alfa (o navegador toca por cima do insert)."""
    _ffmpeg(['-i', str(video), '-i', str(mascara), '-filter_complex',
             f'[0:v]scale={largura}:-2[v0];[1:v]format=gray,scale={largura}:-2[m];[v0][m]alphamerge,format=yuva420p[v]',
             '-map', '[v]', '-an', '-c:v', 'libvpx-vp9', '-b:v', '1.5M' if largura <= 720 else '3M', '-deadline', 'realtime',
             '-cpu-used', '8', '-row-mt', '1', '-auto-alt-ref', '0', str(destino)], f'pessoa {largura}px')


def fazer(pasta: Path, fonte: dict, progresso=None) -> dict:
    """O recorte de uma fonte do projeto (precisa do proxy): a máscara e a pessoa de 540 px (a prévia). O de 1080 px só sai
    na exportação (`hd`): num bruto longo ele é pesado, e só vale se alguma cena usa a Caixa ou o Canto."""
    if not fonte.get('proxy'):
        raise RuntimeError('o proxy do vídeo ainda não existe')
    fid = fonte['id']
    dest = pasta / 'midia' / 'recorte'
    dest.mkdir(parents=True, exist_ok=True)
    mascara, pessoa = dest / f'{fid}_mascara.mp4', dest / f'{fid}_pessoa.webm'
    _mascara(pasta / fonte['proxy'], mascara, (lambda f: progresso(f * 0.85)) if progresso else None)
    tmp = pessoa.with_name(pessoa.stem + '.parte.webm')
    _pessoa(pasta / fonte['proxy'], mascara, tmp, 540)
    tmp.replace(pessoa)  # o arquivo final só aparece pronto (a prévia passa a usá-lo quando ele existe)
    return {'mascara': str(mascara.relative_to(pasta)), 'recorte': str(pessoa.relative_to(pasta))}


def hd(pasta: Path, fonte: dict) -> bool:
    """A pessoa de 1080 px sobre o bruto 9:16, para a exportação, se já há a máscara e ainda não há o HD."""
    dest = pasta / 'midia' / 'recorte'
    mascara, saida = dest / f'{fonte["id"]}_mascara.mp4', dest / f'{fonte["id"]}_pessoa_hd.webm'
    if not mascara.is_file() or saida.is_file():
        return False
    tmp = saida.with_name(saida.stem + '.parte.webm')
    _pessoa(pasta / fonte['arquivo'], mascara, tmp, min(1080, fonte.get('largura') or 1080))
    tmp.replace(saida)
    return True
