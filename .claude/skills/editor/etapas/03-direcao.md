# 03 · Direction (phase 1: the inserts layer)

You write **what appears on screen at each moment of the cut speech**: the inserts layer of spec §3. No preset, sound,
entrance or decoration here: that is phase 2 (`05-enriquecimento.md`). There are no per-category direction guides: the
direction comes from the **approved examples of the video's category** in the Calibragem.

```bash
uv run ferramentas/ed.py <slug> trava ligar "direção"
uv run ferramentas/cortes.py ver <slug>        # the cut speech
```

## 0. The style's sheet

```bash
uv run ferramentas/calibragem.py estilo <the project's estilo> <Reels|Ad|VSL>
```

It says what the style is, **the only scenes you may decide on** in it and how much of the time each takes in the videos that
teach it. Follow them: the same scenes, about the same proportions, about the same pace. A scene outside the list doesn't
enter. In a style with one fixed scene (Rourke Heath), the direction decides what changes inside it, block by block, not
which layout comes next. The disposições and principles below were learned in **facecam**; in another style, its sheet and
its videos win where they disagree.

## 1. Read the examples — the light view only

Each example is `biblioteca/exemplos/<id>.json` (also `GET :8724/api/calibragem`), with `categoria` (`VSL` or
`Reels` or `Ad`), the code REF-… (in `biblioteca/codigos.json`) and `cenas` [{n, fala, disposicao, aparece (what to
insert: the kind of insert that fits and why), usado ([{codigo, nome}] of what actually went in), insert (its description,
for media from outside the bank: what appears), destaque, midias, motion, preset, texto_na_tela, zoom_ator, camera, duracao, ini, fim}]; beside
it, `exemplos/<id>/roteiro.md` (the same direction in the creator's format, the Completo mode of the app). Category of the
project → examples: `vsl` → `VSL`; ad, cta → `Ad` (style `ads`; while it has fewer than 3 examples, run it again with `facecam 'Reels'`); facecam, voiceover, nativo → `Reels`. Examples with `analise.estado` other
than `pronto` are still being decomposed (or failed): skip them. The
Calibragem also has the **external videos** he sent (`biblioteca/referencias/`, code VID-…; the app shows them on the same
page): they are examples too. Where they disagree with a project (REF), the project wins.

In the direction you read **only fala + disposição + aparece/insert** of each scene (the examples still carry an old
`tipo` label: ignore it). Preset, sounds, entrance,
on-screen text and zoom are noise at this point: don't load them. Run this (from the 24's root; the style, the category, then
optional terms that filter by speech or intent — the kind of moment: `ferramenta`, `nome`, `prova`, `lista`, `preço`…):

```bash
python3 - facecam 'Reels' [termos…] <<'PY'
import glob, json, sys
estilo, cat, termos = sys.argv[1], sys.argv[2], [t.lower() for t in sys.argv[3:]]
ref = {v['id']: k for k, v in json.load(open('biblioteca/codigos.json')).items() if v['tipo'] in ('exemplo', 'referencia')}
for f in sorted(glob.glob('biblioteca/exemplos/*.json')) + sorted(glob.glob('biblioteca/referencias/*.json')):
    e, i = json.load(open(f)), f.rsplit('/', 1)[1][:-5]
    if (e.get('estilo') or ('ads' if e.get('categoria') == 'Ad' else 'facecam')) != estilo or e.get('categoria') != cat or (e.get('analise') or {}).get('estado', 'pronto') != 'pronto' or e.get('arquivado'):
        continue
    print(f"\n## {ref.get(i)} · {e['nome']}")
    for c in e['cenas']:
        usado = ', '.join(f"{u['nome']} ({u['codigo']})" for u in c.get('usado') or []) or c.get('insert') or '—'
        linha = f"{ref.get(i)}·p{c['n']} [{c.get('disposicao')}: {c.get('aparece') or '—'} | usado: {usado}] \"{c['fala']}\""
        if not termos or any(t in linha.lower() for t in termos):
            print(linha)
PY
```

Read **all** examples of the category without terms once (a long VSL: at least its first ~80 scenes and the offer), then
query by terms for each kind of moment. Note the 2–3 most similar to this video (style, kind of proof, length).

## 2. Model each sentence on a similar moment

Split the speech into scenes, one per change of what appears. For each, find how a similar moment was solved (same kind
of speech: hook, tool name, proof, list, opinion, price, CTA) and model on it: the same disposição, the same kind of
insert, the same kind of material. Cite the scene you modeled on (`REF-47·p3`) in the recommended option's `nota`, with
the why in a few words. **Invent only when nothing similar exists**, and say which scenes at delivery.

## 3. Write the inserts layer, then apply it

Think in the creator's format (the Direção tab of the app shows it exactly so; the time is where the speech starts):

```
[Canto: o filme oficial, o agente abre o Mail e escreve o e-mail sozinho]
0.0s: "A OpenAI acabou de lançar uma IA que usa o seu computador mais rápido do que você."

[Full ator]
3.4s: "O nome dela é"

[Insert tela cheia: o nome Skydive sozinho na tela]
4.3s: "Skydive."
```

There is **no insert category** (the old `tipo` — vídeo oficial, gravação de tela, lettering… — was dropped on
2026-12-18 by the creator: "prefiro uma boa descrição do que deveria estar aparecendo na tela"). Everything the category
said goes into `aparece`: the source and the moment (the official film, a community video, our screen recording, the
page) as part of the description.

and write it as `projetos/<slug>/direcao.json`:

```json
{"cenas": [
 {"palavras": ["w00000", "w00012"], "disposicao": "canto",
  "aparece": "o filme oficial: o agente abre o Mail e escreve o e-mail sozinho",
  "opcoes": [{"midias": ["BAN-3265.6"], "nota": "como REF-47·p18: a ferramenta na tela, provando"}]},
 {"palavras": ["w00013", "w00015"], "disposicao": "full-ator"},
 {"palavras": ["w00016", "w00016"], "disposicao": "insert-tela-cheia",
  "aparece": "o nome Skydive sozinho na tela", "opcoes": [{"motion": "MOT-118", "campos": {"texto": "Skydive"}}]}
]}
```

```bash
uv run ferramentas/ed.py <slug> cenas aplicar projetos/<slug>/direcao.json
uv run ferramentas/ed.py <slug> cenas          # check: every word covered, times, disposições
```

- Scene keys: `palavras` [first, last] (in order, no overlap, covering the whole cut speech), `disposicao`,
  `aparece`, `opcoes`. `opcoes` may stay empty here and be filled in `04-inserts.md`; `validar` lists what is missing.
- `disposicao` comes from `ed catalogo` (it says whether the scene takes a bank media, a motion or nothing).
  `full-ator` has no `aparece` and no option.
- `aparece` (PT-BR, he reads it): what happens on screen, concretely and in order — the exact material when you know it
  (the site, the screen, the moment of the film, the detail that matters), not the layout the disposição already says.
  It is the whole direction of the scene: the creator reads only this line and the speech.
  Vague (`uma notícia sobre…`) becomes a search in the dark.
- **Lettering and elements that carry content** (the tool's name, the follower's question) belong to this layer (a
  lettering scene, MOT-118 `lettering-palavras`, the default). Tarja and decorative highlight belong to phase 2.
- Fixing one scene afterwards: `cena N disposicao|aparece|palavras|inicio|dividir|juntar` (`ed ajuda`).

## The disposições

`dividida-50-50` is the default split (insert on top, him below). **`dividida-70-30` was rejected by the creator**: don't
use it unless he asks. `canto` and `caixa` put the proof on the whole screen with him small; `insert-tela-cheia` without him
(a bank media or a motion); `comentario` (the follower's card) ⏳ still open in spec §9 — confirm with him before
using it. The tabela de encaixe decides which media fit each one (a portrait media has no line in `dividida-50-50`).

## General principles (the examples carry the taste)

- **Every sentence proven on screen with something real**, chosen for it, at the instant the thing happens. If you must
  explain why the visual fits the sentence, it is wrong. He stays on camera for what is his: opinion, turn, call to action.
- **The cited detail big and readable** on a phone, when it is said (a number, a name, a line).
- **Tool or brand mentioned → the brand itself** on the word: the product in use, the official video, the site; the name,
  when introduced, as lettering alone on screen, the page after.
- **Real before motion**: real video > page > motion. Motion is for the abstract (concept, numbers, comparison); apps and
  AI at work are shown for real.
- **The Claude shown is the desktop app** (white screen) or MOT-128 `claude-code-app`; never the black terminal or a
  generic prompt box.
- **Pacing**: change screens at the end of a sentence or at a pause, never mid-word; one idea per screen; never the same
  material twice in a row; a list, one item per word; a long sentence over one recording, cut between its moments.
- A lettering or card scene starts on the word itself; nothing appears before it is said.
- Never the caption together with a lettering: the app hides the caption during the scene of a motion that writes the
  spoken words (a `lettering…`, or one with `"escreve_fala": true` in its `preset` header; VSL 19, k78: "legenda com
  lettering nunca"). A new motion that writes the words on screen gets that flag.
- **Several media are several media, never a montage.** A sequence of proofs (authority, projects, a grid of apps) goes
  in the scene as the separate bank items, one after another (`cena N midia A B C`): the app cuts between them (Corte
  seco) or lays them out by the preset (cascade, grid). A rendered montage (`Montagem…` in the bank) is only a fallback
  when a piece has no bank item of its own; build that piece first (VSL 19: "você fez todo com montagens, fugindo
  nossa regra").
- **A vertical video stays vertical.** A 16:9 bank item that is a 9:16 video centred on its own blurred copy (the
  phone/reels exports) goes in as its 9:16 crop (`… (em pé, 9:16)`, recorte `0.3418,0,0.3164,1`), never the whole
  frame with the blurred sides (VSL 19: the Aline b-rolls).
- Truthful: no generated image pretending to be a product, no invented numbers.

Then update the lock (`trava ligar "inserts 0/N"`) and go to `04-inserts.md`.
