# /// script
# requires-python = ">=3.11,<3.13"
# dependencies = ["mediapipe>=1.1.0", "numpy", "httpx"]
# ///
"""Preparar: do vídeo bruto até a matéria-prima pronta para os cortes (do 19: ferramentas/preparar.py; do 18:
backend/app/pipeline.py), gravando no formato do 24 (`motor/projeto.md`).

    uv run ferramentas/preparar.py <vídeo> [--nome "Nome"] [--slug slug] [--categoria facecam] [--estilo facecam] [--briefing "texto ou arquivo"] [--audio <arquivo>]

Cria `projetos/<slug>/` com o bruto clonado (o original nunca é alterado) e, em paralelo: o 9:16 pelo rosto (só num
bruto horizontal, antes do que depende dele), o proxy 720p e o rosto (numa leitura só do vídeo), o áudio e os silêncios,
a transcrição (ElevenLabs Scribe v2), a voz limpa Leve e o nível da voz; por fim, os arquivos do projeto. Se um passo
falha, diz qual e por quê, e a pasta é apagada (rodar de novo é o "tentar de novo").

`--audio`: a fala gravada à parte (um gravador), sincronizada com a da câmera: a transcrição, os silêncios, a voz limpa
e o nível passam a vir dela.

O 16:9 (vídeo final deitado) ainda não existe no 24: um bruto horizontal sempre vira 9:16 pelo rosto.
"""
import argparse
import re
import shutil
import subprocess
import sys
import threading
import time
import unicodedata
from concurrent.futures import ThreadPoolExecutor, wait
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from motor import enquadramento, rosto, voz  # noqa: E402
from motor.biblioteca import estilo_da, estilos  # noqa: E402
from motor.base import PROJETOS, RAIZ, clonar, env, gravar_json, inspecionar  # noqa: E402
from motor.projeto import VAZIO, VERSAO_FORMATO, Projeto, catalogo  # noqa: E402
from motor.transcricao import extrair_audio, silencios, transcrever  # noqa: E402

ROTULOS = {'enquadramento': 'enquadramento 9:16', 'proxy': 'proxy 720p e rosto', 'audio': 'áudio e silêncios',
           'transcricao': 'transcrição', 'voz': 'voz limpa (Leve)', 'nivel': 'nível da voz',
           'externo': 'áudio à parte (sincronia)'}
# o que se diz quando um passo para; o detalhe vai junto, curto e sem caminhos
FALHA = {
    'enquadramento': 'Não consegui enquadrar o vídeo em 9:16',
    'proxy': 'Não consegui preparar o vídeo para o player (proxy e rosto)',
    'audio': 'Não consegui medir as pausas do áudio',
    'transcricao': 'Não consegui transcrever o áudio',
    'voz': 'Não consegui limpar a voz',
    'nivel': 'Não consegui medir o nível da voz',
    'externo': 'Não consegui sincronizar o áudio gravado à parte com o da câmera',
}
# os padrões de um projeto novo (os do 19)
LOOK = {'lut': None, 'intensidade': 1, 'vinheta': 'leve', 'nitidez': 'leve'}
FORMATO = '9:16'


class Recusa(RuntimeError):
    """Um erro já escrito para gente (passa como está)."""


class _Parou(Exception):
    """Um passo falhou (a mensagem já foi impressa): o resto da cadeia dele não roda."""


def slug(nome: str) -> str:
    s = unicodedata.normalize('NFKD', nome).encode('ascii', 'ignore').decode()
    return re.sub(r'[^a-zA-Z0-9]+', '-', s).strip('-').lower() or 'projeto'


def pasta_livre(base: str) -> Path:
    """`projetos/<base>`, ou `<base>-2`, `<base>-3`… se já existir."""
    n, nome = 1, base
    while (PROJETOS / nome).exists():
        n += 1
        nome = f'{base}-{n}'
    return PROJETOS / nome


def proxy_e_rosto(video: Path, pasta: Path) -> dict:
    """O proxy e o rosto numa leitura só do vídeo (o ffmpeg decodifica uma vez e entrega as duas saídas).
    - O proxy: cópia leve para o player, lado menor 720 px, H.264 por hardware, um quadro-chave a cada 0,5 s (o player
      salta muito entre trechos), AAC 128k, a linha do tempo do bruto → `midia/proxy/f1.mp4`.
    - O rosto: 6 amostras/s nos mesmos quadros → `midia/rosto/f1.json`."""
    destino = pasta / 'midia' / 'proxy' / 'f1.mp4'
    destino.parent.mkdir(parents=True, exist_ok=True)
    tmp = destino.with_name(destino.stem + '.parte.mp4')
    escala = "scale='if(gt(iw,ih),-2,720)':'if(gt(iw,ih),720,-2)'"
    try:
        medida = rosto.medir(video, junto=['-vf', escala, '-c:v', 'h264_videotoolbox', '-b:v', '3M', '-force_key_frames', 'expr:gte(t,n_forced*0.5)',
                                           '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', str(tmp)])
        tmp.replace(destino)
    finally:
        tmp.unlink(missing_ok=True)
    gravar_json(pasta / 'midia' / 'rosto' / 'f1.json', medida)
    achados = sum(1 for a in medida['amostras'] if a['conf'])
    return {'resumo': f'rosto em {achados} de {len(medida["amostras"])} amostras' if medida['amostras'] else 'sem rosto'}


def _s(x: float) -> str:
    return f'{x:.1f}'.replace('.', ',')


def _mensagem(nome: str, e: Exception, pasta: Path) -> str:
    """O erro já escrito para gente passa como está; o resto vira a frase do passo, com o detalhe curto e sem caminhos."""
    if isinstance(e, Recusa):
        return str(e)
    linhas = [x for x in str(e).replace(f'{pasta}/', '').replace(f'{PROJETOS.parent}/', '').splitlines() if x.strip()]
    detalhe = ' '.join(linhas[-1].split()).rstrip('.') if linhas else ''
    detalhe = detalhe[:160] + ('…' if len(detalhe) > 160 else '')
    return FALHA[nome] + (f' ({detalhe}).' if detalhe else '.')


class Execucao:
    """Roda os passos (cada um medido) e imprime cada um assim que termina."""

    def __init__(self, pasta: Path):
        self.pasta = pasta
        self.erros: list[str] = []
        self._trava = threading.Lock()

    def passo(self, nome: str, fazer, *args):
        t0 = time.perf_counter()
        try:
            r = fazer(*args)
        except Exception as e:  # noqa: BLE001 — vira a mensagem do passo
            msg = _mensagem(nome, e, self.pasta)
            with self._trava:
                self.erros.append(f'{ROTULOS[nome]}: {msg}')
                print(f'  ✗ {ROTULOS[nome]}: {msg}', flush=True)
            raise _Parou from e
        dt = time.perf_counter() - t0
        resumo = r.get('resumo') if isinstance(r, dict) else None
        with self._trava:
            print(f'  ✓ {ROTULOS[nome]:<20}{_s(dt):>6} s' + (f'   {resumo}' if resumo else ''), flush=True)
        return r


def audio_externo(pasta: Path, camera: Path, externo: Path) -> tuple[Path, dict]:
    """A fala gravada à parte, clonada para `midia/` (o original intocado) e alinhada à câmera em `midia/voz/externo.wav`."""
    copia = pasta / 'midia' / f'audio_externo{externo.suffix.lower()}'
    clonar(externo, copia)
    r = voz.alinhar(camera, copia, pasta / 'midia' / 'voz' / 'externo.wav')
    if r['sobra_ms'] > 10:
        raise Recusa(f"O áudio à parte não alinhou bem com o da câmera (sobra de {r['sobra_ms']} ms): confira se é a mesma gravação.")
    return pasta / 'midia' / 'voz' / 'externo.wav', {'arquivo': str(copia.relative_to(pasta)), 'nome_original': externo.name, **r}


def preparar(video: Path, nome: str, pasta: Path, briefing: str | None, categoria: str, externo: Path | None = None, estilo: str = 'facecam') -> None:
    t0 = time.perf_counter()
    midia = pasta / 'midia'
    bruto = midia / f'bruto{video.suffix.lower()}'
    clonar(video, bruto)
    try:
        info = inspecionar(bruto)
    except RuntimeError:
        raise Recusa('Não consegui ler o vídeo (formato não suportado ou arquivo corrompido).') from None
    if 'largura' not in info:
        raise Recusa('Este arquivo não tem imagem: escolha um vídeo.')
    if not info['tem_audio']:
        raise Recusa('Este vídeo não tem áudio: o editor precisa da fala para transcrever e cortar.')
    if briefing:
        (pasta / 'briefing.md').write_text(briefing.strip() + '\n', encoding='utf-8')
    horizontal = info['largura'] > info['altura']
    if horizontal:  # o enviado vai para midia/original/ (intocado); o 9:16 pelo rosto passa a ser a fonte
        original = midia / 'original' / bruto.name
        original.parent.mkdir(parents=True, exist_ok=True)
        bruto.rename(original)
        bruto = original
    fonte = {'id': 'f1', 'papel': 'bruto', 'arquivo': str(bruto.relative_to(pasta)), 'nome_original': video.name, **info}
    m, s = divmod(round(info['duracao']), 60)
    print(f'Preparando "{nome}" em projetos/{pasta.name}/ ({m}:{s:02d}, {info["largura"]}×{info["altura"]}'
          f'{", horizontal: vira 9:16 pelo rosto" if horizontal else ""})', flush=True)

    ex = Execucao(pasta)
    res: dict = {'enquadramento': {'x': 0.5}}
    fala = bruto  # de onde vêm a transcrição, os silêncios, a voz limpa e o nível

    if externo:
        def alinhar_externo():
            nonlocal fala
            fala, fonte['audio_externo'] = audio_externo(pasta, bruto, externo)
            r = fonte['audio_externo']
            return {'resumo': f"atraso {_s(r['atraso'])} s, deriva {_s(r['deriva_ms'])} ms, sobra {_s(r['sobra_ms'])} ms"}
        ex.passo('externo', alinhar_externo)

    def enquadrar():
        r = enquadramento.aplicar(pasta, bruto)
        res['enquadramento'] = r['enquadramento']
        fonte.update(r['fonte'])
        return {'resumo': f'recorte de {r["recorte"]} px, rosto em {r["rostos"]} amostras' + (f' ({r["aviso"]})' if r.get('aviso') else '')}

    def cadeia_video():  # o 9:16 antes do que depende dele (o proxy e o rosto)
        if horizontal:
            ex.passo('enquadramento', enquadrar)
        ex.passo('proxy', proxy_e_rosto, pasta / fonte['arquivo'], pasta)
        fonte.update(proxy='midia/proxy/f1.mp4', rosto='midia/rosto/f1.json')

    def cadeia_audio():  # o áudio do enviado (num 16:9, o 9:16 leva o mesmo áudio): não espera o enquadramento
        def audio():
            extrair_audio(fala, midia / 'audio.wav')
            res['silencios'] = silencios(midia / 'audio.wav')
            return {'resumo': f'{len(res["silencios"])} silêncio' + ('s' if len(res['silencios']) != 1 else '')}
        ex.passo('audio', audio)

        def transcricao():
            res['palavras'] = transcrever(midia / 'audio.wav')
            if not res['palavras']:
                raise Recusa('Não encontrei fala neste vídeo: a transcrição não achou nenhuma palavra. O editor precisa da fala para cortar.')
            return {'resumo': f'{len(res["palavras"])} palavras'}
        ex.passo('transcricao', transcricao)

    def voz_limpa():
        arq = voz.limpar(fala, midia / 'voz' / 'f1_leve.wav', 'leve')
        res['voz_lufs'] = round(voz.lufs(arq, como_voz=True), 1)
        return {'resumo': f'{_s(res["voz_lufs"])} LUFS'}

    def nivel():
        res['nivel_voz'] = voz.nivel_da_voz(fala)
        return {'resumo': f'{_s(res["nivel_voz"])} dB'}

    def rodar(f, *a):
        try:
            f(*a)
        except _Parou:
            pass

    with ThreadPoolExecutor(4) as pool:
        wait([pool.submit(rodar, cadeia_video), pool.submit(rodar, cadeia_audio),
              pool.submit(rodar, ex.passo, 'voz', voz_limpa), pool.submit(rodar, ex.passo, 'nivel', nivel)])
    if ex.erros:
        raise _Parou
    # os silêncios valem na voz limpa: num lugar com ruído de fundo (rua, vento, ar-condicionado) o áudio cru nunca cai
    # abaixo do limite e a detecção volta vazia (o Skydive A, 17/12: 0 no cru, 60 na voz limpa)
    if (midia / 'voz' / 'f1_leve.wav').exists():
        res['silencios'] = silencios(midia / 'voz' / 'f1_leve.wav')

    projeto = {
        'versao_formato': VERSAO_FORMATO, 'id': pasta.name, 'nome': nome, 'criado_em': datetime.now().isoformat(timespec='seconds'),
        'categoria': categoria, 'estilo': estilo, 'formato': FORMATO, 'saida': dict(catalogo()['formatos'][FORMATO]['saida']),
        'fontes': [fonte],
        'enquadramento': res['enquadramento'],
        'look': LOOK,
        'velocidade': 1.0,
        'audio': {'voz': {'limpeza': 'leve', 'timbre': 'encorpada'}, 'nivel_voz': {'fonte': 'f1', 'db': res['nivel_voz']},
                  'voz_lufs': {'f1_leve': res['voz_lufs']}, 'fundo': None, 'fundo_mudo': False,
                  'niveis': {'ator': 0.0, 'presets': 0.0, 'transicoes': 0.0, 'fundo': 0.0}},
        'legenda': {'ligada': True, 'modo': 'palavra'},
        'estado': 'preparado',
        'trava': None,
    }
    gravar_json(pasta / 'projeto.json', projeto)
    gravar_json(pasta / 'palavras.json', {'motor': 'elevenlabs', 'palavras': res['palavras'], 'silencios': res['silencios']})
    for nome_arq, vazio in VAZIO.items():
        gravar_json(pasta / f'{nome_arq}.json', vazio)
    (pasta / 'historico.jsonl').touch()
    (pasta / 'versoes').mkdir(exist_ok=True)
    erros = Projeto(pasta).validar()
    if erros:
        raise Recusa('O projeto preparado não passou no validador:\n' + '\n'.join(erros))
    print(f'Pronto em {_s(time.perf_counter() - t0)} s: {fonte["largura"]}×{fonte["altura"]}, {_s(fonte["duracao"])} s, '
          f'{len(res["palavras"])} palavras → projetos/{pasta.name}/', flush=True)
    # o recorte do ator (só a pessoa) é lento (~0,5 s por segundo de vídeo) e a edição não espera por ele: vai em segundo
    # plano; a prévia passa a usá-lo quando o arquivo aparece
    log = pasta / 'midia' / 'recorte.log'
    subprocess.Popen(['uv', 'run', '-q', str(Path(__file__).with_name('recorte.py')), pasta.name], cwd=Path(__file__).resolve().parents[1],
                     stdout=log.open('w'), stderr=subprocess.STDOUT, start_new_session=True)
    print('O recorte do ator segue em segundo plano (midia/recorte.log).', flush=True)


def main() -> None:
    ap = argparse.ArgumentParser(description='Prepara um vídeo bruto para a edição.')
    ap.add_argument('video', help='o vídeo bruto')
    ap.add_argument('--audio', help='a fala gravada à parte, de melhor qualidade (sincronizada com a da câmera)')
    ap.add_argument('--nome', help='o nome do projeto (padrão: o nome do arquivo)')
    ap.add_argument('--slug', help='a pasta em projetos/ (padrão: do nome)')
    ap.add_argument('--categoria', default='facecam', help='a categoria do vídeo (facecam, vsl, ad, cta…); padrão: facecam')
    ap.add_argument('--estilo', help='o estilo de edição, um dos cadastrados na Calibragem (calibragem.py estilos); padrão: ads num anúncio, facecam no resto')
    ap.add_argument('--briefing', help='o briefing: o texto ou o caminho de um arquivo')
    a = ap.parse_args()
    a.estilo = a.estilo or estilo_da(a.categoria)
    if a.estilo not in (ids := [e['id'] for e in estilos()]):
        raise SystemExit(f'O estilo {a.estilo} não existe. Cadastrados: {", ".join(ids)}.')
    video = Path(a.video).expanduser().resolve()
    if not video.is_file():
        raise SystemExit(f'Não achei o vídeo: {a.video}')
    externo = Path(a.audio).expanduser().resolve() if a.audio else None
    if externo and not externo.is_file():
        raise SystemExit(f'Não achei o áudio: {a.audio}')
    env('ELEVENLABS_API_KEY')  # sem a chave, nem começa
    briefing = a.briefing
    if briefing and Path(briefing).expanduser().is_file():
        briefing = Path(briefing).expanduser().read_text(encoding='utf-8')
    nome = (a.nome or video.stem).strip()
    pasta = pasta_livre(slug(a.slug or nome))
    pasta.mkdir(parents=True)
    try:
        preparar(video, nome, pasta, briefing, a.categoria, externo, a.estilo)
    except (Exception, KeyboardInterrupt) as e:
        shutil.rmtree(pasta, ignore_errors=True)
        if isinstance(e, Recusa):
            raise SystemExit(str(e)) from None
        if isinstance(e, _Parou):
            raise SystemExit('O preparo parou (a pasta do projeto foi apagada; rode de novo depois de resolver).') from None
        if isinstance(e, KeyboardInterrupt):
            raise SystemExit('Interrompido (a pasta do projeto foi apagada).') from None
        raise
    # o bruto mora no projeto (regra do criador, 2026-12-25): com o preparo pronto, a cópia está em midia/ e o enviado
    # sai de onde estava (Movies…); só se apaga depois do sucesso, para uma falha nunca levar o único bruto
    for de in (video, externo):
        copias = [f for f in (pasta / 'midia').rglob('*') if f.is_file() and f.stat().st_size == de.stat().st_size] if de else []
        if de and copias and not de.resolve().is_relative_to(RAIZ.resolve()):  # nunca apaga o que já é do app (outro projeto, banco)
            de.unlink()
            print(f'O original saiu de {de.parent}: o bruto fica só em projetos/{pasta.name}/{copias[0].relative_to(pasta)}', flush=True)


if __name__ == '__main__':
    main()
