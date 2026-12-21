"""O recorte do ator (do 18: backend/app/recorte_ator.py): só a pessoa, sem o cenário, quadro a quadro, para a cabeça e
os ombros passarem por cima do insert (a Caixa e a dividida 70/30 com a cabeça saindo da área do ator; o Canto vira o
ator recortado, sem fundo). O segmentador de selfie do MediaPipe (local) roda sobre o proxy, reduzido, duas vezes
por quadro (o quadro inteiro para o corpo e o quadrado de cima para a cabeça: `_rampa_topo`); a confiança é suavizada no tempo (sem tremer), vira uma borda definida e um desfoque leve (a borda
macia que mistura com o insert).
Saídas em `midia/recorte/`:
- `<fonte>_mascara.mp4`: a máscara em cinza (branco = pessoa), do tamanho do proxy;
- `<fonte>_pessoa.webm`: só a pessoa, com transparência (VP9 com alfa), 540 px de largura, para a prévia ao vivo;
- `<fonte>_pessoa_hd.webm`: o mesmo sobre o bruto 9:16, 1080 px, feito na exportação (`hd`).
Importado por ferramentas/preparar.py (o mediapipe vem das dependências dele)."""
import shutil
import subprocess
import tempfile
from contextlib import ExitStack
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


def _rampa_topo(w: int, h: int, np):
    """O peso do quadrado de cima (w × w) em cada linha dele: 1 até dois terços e cai a 0 no fim, onde o quadro inteiro
    assume. O modelo lê um quadrado: o 9:16 inteiro espremido nele perde a forma da cabeça, e o cenário claro logo acima
    dela (um vão entre as árvores, o céu) vira pessoa; no quadrado de cima a cabeça chega com a proporção certa. O corpo
    fica com o quadro inteiro: num quadrado só do tronco, sem o rosto, o modelo perde a pessoa. None num quadro deitado
    (só o quadro inteiro, como antes)."""
    if h <= w:
        return None
    return np.clip((w - np.arange(w)) / (0.35 * w), 0, 1).astype(np.float32)[:, None]


def _sem_ilhas(a, cv2, np):
    """Tira as manchas soltas (um pedaço de folha ou de céu longe da pessoa): fica a maior área (com a borda macia
    dela) e o que tiver ao menos 15% dela (uma mão que entra separada pela borda); o resto, com a borda macia em volta, vira fundo."""
    n, rotulos, stats, _ = cv2.connectedComponentsWithStats((a > 0.05).astype(np.uint8), connectivity=8)
    if n <= 2:
        return a
    areas = stats[1:, cv2.CC_STAT_AREA]
    soltas = np.flatnonzero(areas < 0.15 * areas.max()) + 1
    if not len(soltas):
        return a
    fora = cv2.dilate(np.isin(rotulos, soltas).astype(np.uint8), np.ones((7, 7), np.uint8)).astype(bool)
    return np.where(fora, 0, a)


def _mascara(proxy: Path, destino: Path, progresso=None) -> None:
    """A máscara quadro a quadro, no tamanho e no ritmo do proxy (um quadro de máscara para cada quadro dele)."""
    import cv2  # vem com o mediapipe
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
    rampa = _rampa_topo(w, h, np)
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
            with _calado(), ExitStack() as pilha:
                # um segmentador para cada leitura (no modo vídeo, cada um acompanha a sua no tempo)
                novo = lambda: pilha.enter_context(vision.ImageSegmenter.create_from_options(opcoes))
                todo, topo = novo(), (novo() if rampa is not None else None)

                def confianca(seg, rgb):
                    img = mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(rgb))
                    r = seg.segment_for_video(img, int(q * 1000 / n_fps))
                    return np.array(np.squeeze(r.confidence_masks[0].numpy_view()))
                while True:
                    buf = le.stdout.read(w * h * 3)
                    if len(buf) < w * h * 3:
                        break
                    quadro = np.frombuffer(buf, np.uint8).reshape(h, w, 3)
                    conf = confianca(todo, quadro)
                    if topo is not None:
                        conf[:w] = confianca(topo, quadro[:w]) * rampa + conf[:w] * (1 - rampa)
                    anterior = conf if anterior is None else 0.6 * conf + 0.4 * anterior
                    # o limiar firme (0,5 a 0,8) não deixa o que encosta na cabeça (um guarda-chuva, folhas) virar calombo
                    a = _sem_ilhas(np.clip((anterior - 0.5) / 0.3, 0, 1), cv2, np)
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
             # um quadro-chave a cada ~0,5 s, como o proxy: a cada corte a prévia busca outro ponto da pessoa, e com o padrão
             # (um a cada 128 quadros) o navegador decodificava segundos de VP9 com alfa antes de mostrar, e o vídeo travava
             '-map', '[v]', '-an', '-c:v', 'libvpx-vp9', '-g', '12', '-b:v', '1.5M' if largura <= 720 else '3M', '-deadline', 'realtime',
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
    (dest / f'{fid}_pessoa_hd.webm').unlink(missing_ok=True)  # o HD de antes é da máscara velha: a exportação refaz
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
