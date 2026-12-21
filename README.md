# hybrid-video-editor

Um editor de vídeo em que o **Claude edita o vídeo inteiro usando o app** e você revisa ao vivo. Você manda o bruto e ele
entrega a edição completa: cortes, direção visual, inserts reais, presets, transições, áudio e legenda. Cada mudança
aparece na hora na prévia que você está vendo. Para corrigir, você comenta no ponto exato do vídeo ou ajusta à mão, sem
esperar um render. O MP4 em 4K só sai na exportação.

![O Editor: a prévia ao vivo, o encaixe de cada cena e a linha do tempo](docs/editor.jpg)

É o meio do caminho entre dois projetos anteriores:

| | Harness (18) | Agent (19) | **Hybrid (24)** |
|---|---|---|---|
| Quem edita | você, etapa por etapa; a IA rascunha | o Claude, tudo de uma vez | o Claude, tudo de uma vez, **pelo app** |
| Como se corrige | clicando, na hora | comentário → render → nova versão | comentário no tempo **ou** clique, na hora |
| O que se vê | prévia ao vivo | só o vídeo renderizado | prévia ao vivo; o MP4 só na exportação |
| Encaixe dos inserts | — | livre (mais de dez parâmetros por insert) | de um catálogo fechado: disposição + preset |

## Como funciona

O Claude trabalha por comandos (`ed`), e cada um é validado contra o catálogo fechado (`motor/catalogo.json`) antes de
gravar. Dessa forma o agente decide **o que** entra em cada cena, e **como** entra (o zoom, a posição, o corte, o tamanho)
vem do preset. Quem ajusta à mão é você.

A skill [`editor`](.claude/skills/editor/SKILL.md) vai do bruto à entrega sem parar:

1. **Preparar:** o projeto, a transcrição palavra a palavra, o proxy, o rosto e a voz limpa.
2. **Cortes:** as palavras que ficam.
3. **Direção:** o que aparece em cada frase. O Claude se guia pelos vídeos aprovados da Calibragem, da mesma categoria.
4. **Inserts:** a mídia de cada cena (do banco ou um motion), com a recomendada e uma ou duas alternativas.
5. **Enriquecimento:** o preset de cada insert, os sons e as entradas.
6. **Áudio e legenda:** trilha, níveis, velocidade, look, enquadramento e grafia.
7. **Entrega:** ele confere a prévia, valida e salva a versão. Não há render: a prévia já é a entrega.

Depois disso você comenta ("marquei tudo"), ele aplica e responde cada comentário. Quando você aprova, ele exporta.

Tudo fica preso às palavras da transcrição (IDs), nunca a segundos: um corte novo não desmonta o resto. O formato do
projeto está em [`motor/projeto.md`](motor/projeto.md) e as decisões em [`spec.md`](spec.md).

### A direção, no formato do criador

Cada cena é escrita como um diretor falaria: a disposição, o que aparece na tela e por quê, e o tempo em que a fala
começa.

```
[Canto: o produto fazendo a tarefa sozinho na tela, do comando ao resultado, porque a fala promete velocidade
e só ver acontecer prova]
2.1s: "que controla seu computador"
```

No Editor, a aba Direção mostra o roteiro assim, em texto corrido. O bloco atual fica destacado e as palavras se marcam
enquanto o vídeo toca.

## A Calibragem: os vídeos que ensinam a direção

![Calibragem: os vídeos de referência por categoria](docs/calibragem.jpg)

A Calibragem guarda **só os vídeos editados no app e aprovados**, decompostos cena a cena: é com eles que o Claude
aprende a direção. Os vídeos de fora (o Reel de outro criador, um anúncio que funcionou, um vídeo antigo) vão para
**Referências**, com um código `VID-…` próprio para citar nos comentários ("faz como no VID-03·p4"). Lá, **Enviar vídeo**
decupa sozinho, em cerca de 1,5 min para um Reel de 45 s:

1. transcrição (ElevenLabs);
2. cortes de cena (PySceneDetect);
3. o modelo assiste a cada trecho, com vídeo e áudio, e diz a disposição, o que aparece, a entrada, o destaque, os sons
   e o texto na tela;
4. as cenas são montadas, e os inserts, revistos inteiros;
5. o "o que inserir" de cada cena: o tipo de insert que cabe ali e por quê;
6. o código do vídeo, para citar no chat (`VID-03·p4` é a cena 4; na Calibragem, `REF-47·p3`).

![Um exemplo aberto: o vídeo, a direção e o enriquecimento do trecho atual](docs/exemplo.jpg)

Ao abrir um exemplo, você vê o vídeo, a direção no formato acima e, à direita, o enriquecimento do trecho atual: a mídia
que entrou, o preset (com a prévia), o texto na tela e a referência.

## O app

| Página | O que tem |
|---|---|
| **Projetos** | os vídeos em edição e os entregues, com o estado, a categoria e o código |
| **Editor** | a prévia ao vivo e as abas Pré-processamento, Direção, Inserts (o insert, o encaixe e o preset de cada cena), Transições (a de cada corte: a automática das favoritas do par ou a escolhida, e o som), Áudio e Legenda; a linha do tempo (cenas, fala, sons, trilha e comentários); os comentários no tempo, com prints |
| **Banco** | as mídias dos inserts (vídeos e imagens reais), com trechos, tags e o código `BAN-…` |
| **Motions** | as animações em código (HTML + GSAP), com a prévia |
| **Presets** | as receitas de encaixe por disposição, cada uma com a referência e o mock animado |
| **Transições** e **Áudios** | os cortes entre cenas, as trilhas e os sons |
| **Calibragem** | os vídeos editados no app e aprovados, decompostos, por categoria (📱 Reels, 📺 VSL): o que treina a direção |
| **Referências** | os vídeos de fora, enviados e decupados, com código `VID-…` para citar nos comentários |
| **Lixeira** | o que se apaga no app, para restaurar ou apagar de vez |

| | |
|---|---|
| ![Projetos](docs/projetos.jpg) | ![Presets](docs/presets.jpg) |
| ![Banco](docs/banco.jpg) | ![Calibragem](docs/calibragem.jpg) |

## Estrutura

| Pasta | O que tem |
|---|---|
| `.claude/skills/editor/` | a skill: `SKILL.md` e um `.md` por etapa em `etapas/` |
| `motor/` | o núcleo em Python: o projeto e a validação, os comandos `ed`, o catálogo, os cortes, o encaixe, a transcrição, o rosto e a voz (com testes) |
| `servidor/` | a API local (`servidor.py`, contrato em `api.md`) e a exportação 4K (`exportar.py`) |
| `ferramentas/` | `ed.py` (o editor por comandos), `preparar.py`, `cortes.py`, `calibragem.py` (decupar, inserir, roteiro) e `importar_biblioteca.py` |
| `app/` | a interface (React + Vite + TypeScript): as telas, a prévia e a página de render |
| `ds/` | o design system das telas |
| `docs/` | os prints deste README |
| `biblioteca/` e `projetos/` | o que é do criador, fora do git: banco, presets, motions, sons, exemplos da Calibragem; um vídeo por pasta |

## Rodar

Você precisa de [uv](https://docs.astral.sh/uv/), Node, ffmpeg e o [Claude Code](https://claude.com/claude-code). As
chaves ficam num `.env` na raiz e nunca vão para o git:

```bash
OPENROUTER_API_KEY=...
OPENROUTER_MODEL=...
ELEVENLABS_API_KEY=...
```

```bash
uv run servidor/servidor.py          # a API, em http://localhost:8724
npm --prefix app install
npm --prefix app run servir          # o app, em http://localhost:5240 (o build, refeito ao salvar)
```

Comandos do dia a dia:

```bash
uv run ferramentas/ed.py ajuda                                              # todos os comandos do editor
uv run ferramentas/ed.py <slug> validar                                     # o que falta no projeto
uv run servidor/exportar.py <slug>                                          # o final em 4K
uv run ferramentas/calibragem.py decupar <vídeo> --nome "…" --referencia     # um vídeo de fora vira referência (VID)
uv run --with pytest pytest -q motor/testes                                 # os testes do motor
```

Para usar, abra o Claude Code na raiz e mande o vídeo: `/editor /caminho/do/bruto.mp4`.
