"""O comum do motor: caminhos, JSON gravado de uma vez, ffmpeg/ffprobe e as chaves do .env (do 19: ferramentas/base.py).

Só biblioteca padrão. Os scripts de `ferramentas/` põem a raiz no `sys.path` e importam `motor.*`.
"""
import fcntl
import json
import os
import subprocess
import tempfile
from contextlib import contextmanager
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
# fora do git: a biblioteca (o que serve a qualquer vídeo) e os projetos, um por pasta (`projetos/<slug>/`)
BIBLIOTECA = RAIZ / 'biblioteca'
PROJETOS = RAIZ / 'projetos'


class Recusa(Exception):
    """Um pedido recusado, já escrito para quem lê (o Claude ou o criador): a mensagem diz o que vale."""


def pasta(slug: str) -> Path:
    """A pasta de um projeto, pelo slug."""
    p = PROJETOS / slug
    if not (p / 'projeto.json').is_file():
        raise Recusa(f'Projeto não encontrado: {slug} (em {PROJETOS}). Rode ferramentas/preparar.py.')
    return p


@contextmanager
def trava(arquivo: Path):
    """Um processo por vez no que se lê, muda e grava (os subagentes rodam `ed` em paralelo no mesmo projeto e criam
    códigos ao mesmo tempo): um lock exclusivo no arquivo, solto ao sair, mesmo com erro."""
    arquivo = Path(arquivo)
    arquivo.parent.mkdir(parents=True, exist_ok=True)
    with open(arquivo, 'a') as f:
        fcntl.flock(f, fcntl.LOCK_EX)
        try:
            yield
        finally:
            fcntl.flock(f, fcntl.LOCK_UN)


TRAVA_CODIGOS = BIBLIOTECA / '.codigos.trava'  # quem dá um código novo (BAN, BAN-N.k, PRE, MOT, REF/VID) passa por aqui


def ler_json(caminho: Path, padrao=None):
    caminho = Path(caminho)
    if not caminho.exists():
        return padrao
    return json.loads(caminho.read_text(encoding='utf-8'))


def gravar_json(caminho: Path, dados) -> None:
    """Grava de uma vez (arquivo temporário + rename): quem lê nunca vê um JSON pela metade."""
    caminho = Path(caminho)
    caminho.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile('w', encoding='utf-8', dir=caminho.parent, suffix='.tmp', delete=False) as f:
        json.dump(dados, f, ensure_ascii=False, indent=1)
    os.replace(f.name, caminho)


def ffmpeg(*args: str) -> None:
    """Roda o ffmpeg sem perguntar; se falhar, o erro traz o fim da mensagem dele."""
    r = subprocess.run(['ffmpeg', '-v', 'error', '-y', *args], capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError(f'ffmpeg (código {r.returncode}): {r.stderr.strip()[-600:] or "sem mensagem"}')


def inspecionar(arquivo: Path) -> dict:
    """Duração e medidas como o espectador vê (aplica a rotação do metadado: celular em pé diz 3840×2160 cru)."""
    r = subprocess.run(['ffprobe', '-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', str(arquivo)],
                       capture_output=True, text=True)
    if r.returncode:
        raise RuntimeError(f'Não consegui ler {arquivo} (formato não suportado ou arquivo corrompido).')
    dados = json.loads(r.stdout)
    video = next((s for s in dados['streams'] if s['codec_type'] == 'video'), None)
    info = {'duracao': round(float(dados['format'].get('duration', 0)), 3),
            'tem_audio': any(s['codec_type'] == 'audio' for s in dados['streams'])}
    if video:
        w, h = video['width'], video['height']
        rotacao = next((int(d.get('rotation', 0)) for d in video.get('side_data_list', []) if 'rotation' in d), 0)
        if abs(rotacao) % 180 == 90:
            w, h = h, w
        info |= {'largura': w, 'altura': h, 'fps': video.get('avg_frame_rate')}
    return info


def clonar(de: Path, para: Path) -> None:
    """Clone do APFS (instantâneo, sem ocupar espaço); entre volumes diferentes, uma cópia comum. O original não muda."""
    import shutil
    para.parent.mkdir(parents=True, exist_ok=True)
    if subprocess.run(['cp', '-c', str(de), str(para)], capture_output=True).returncode:
        shutil.copy2(de, para)


def env(nome: str) -> str:
    """Uma chave do .env da raiz (nunca imprima o valor)."""
    if nome not in os.environ and (RAIZ / '.env').exists():
        for linha in (RAIZ / '.env').read_text().splitlines():
            if '=' in linha and not linha.lstrip().startswith('#'):
                k, v = linha.split('=', 1)
                os.environ.setdefault(k.strip(), v.strip().strip('"\''))
    if not os.environ.get(nome):
        raise SystemExit(f'Falta {nome} no .env da raiz do projeto.')
    return os.environ[nome]
