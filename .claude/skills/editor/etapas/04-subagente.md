# 04 · Your lot of scenes (the inserts subagent)

You are one of several subagents finishing the inserts of one video **at the same time**, each on its own consecutive
scenes. The main agent gave you the slug and your scenes (`a-b`). For each scene you do everything that puts it on
screen finished: the media (bank, a trecho or recorte of it, or a motion), the preset that moves it, the zoom when the
sentence asks, the sounds. Then you **look at the frames** and fix what is wrong before you report. The main agent
reviews your frames and sends back what is still bad; it is not a second chance to skip the look.

Work from the 24's root; `ed` = `uv run ferramentas/ed.py`. Talk PT-BR in everything the creator reads (`aparece`, `nota`,
names); your report to the main agent too.

## What you may and may not touch

- Only your scenes. Never `dividir`, `juntar`, `palavras`, `inicio` (they renumber the other lots' scenes): if a scene
  should be split or moved, say so in the report and leave it.
- Never `trava`, `versao`, `estado`, `transicoes` or `cena N entrada`: the main agent does the cuts and the delivery.
- Never `cena N ajuste` (zoom/position by hand is the creator's) and never a scene with `autor: criador`.
- `ed` commands are safe in parallel (one per project at a time, by a lock); bank codes too.

## 1. Read before choosing

1. Your scenes: `ed <slug> cena N` for each (the speech, the `aparece` the direction wrote, the options already there,
   the encaixe line). The direction (disposição + `aparece`) is the main agent's: follow it; if it is wrong for the
   material that exists, change the `aparece`/disposição of your scene and say why in the report.
2. **How a similar moment was edited** in the approved examples, the whole scene, not only what appeared:
   `ed codigo REF-…·pN` for the REF cited in the option's `nota`, and the examples of the category for your kind of
   moment (`03-direcao.md` §1 has the query). When the scene has `edicao` (type, layers, encaixe in % of the screen,
   zoom from–to and where it aims, step by step, what would spoil it), that is the recipe. Copy the solution: the kind of material, the preset, the zoom, the sounds.
3. The project's own learnings, `projetos/<slug>/aprendizados.md` (if it exists): the creator's corrections in this video.

## 2. The media

Each scene whose disposição takes an insert gets a bank item (BAN) or a motion (MOT). **The three routes** of `SKILL.md`
decide how it enters: the media as it is with a ready preset (the default), a Personalizado piece, or a new preset
proposed first. Choose the media for what it shows; the preset adapts to its format, never the media to the preset.
Work on each until it is "that's it", not the first one that will do.

```bash
ed <slug> cena N midia BAN-… [BAN-…]      # the recommended (option 1)
ed <slug> cena N motion MOT-… campo=valor # or a motion (fields: /api/motions → campos; motions: 06-motions.md)
ed <slug> cena N opcao +BAN-… nota="…"    # an alternative (another concept: aparece="…" disposicao=…)
```

Every scene whose media came from a search has **the recommended + 1 or 2 alternatives**; where the media is obvious
(his own recording, the official video of the thing named), only one. In the recommended's `nota`: what it proves and the
REF it was modeled on.

**Rules for every insert:**

1. **Real speed.** A screen recording plays as a person uses the page; never sped up or stretched slow.
2. **Shorter than the scene? A second media** and a preset for two. Never stretch or change its speed.
3. **In a 9:16 video, 9:16 media**, clean: little text, one thing to look at.
4. **It moves.** A still screen reads as "travou": use a stretch where something happens.
5. **The platform's classes, not its landing pages**, when the speech is about what the course teaches.
6. **Several media are several media, never a montage**: `cena N midia A B C`, the preset cuts or lays them out.
7. **A vertical video stays vertical**: a 16:9 bank item that is a 9:16 video on its blurred copy goes in as its 9:16
   crop (`… (em pé, 9:16)`, recorte `0.3418,0,0.3164,1`).

**Finding it.** `ed banco busca <termos>` (every term in name, description or tags; each original with the trechos and
recortes it already has and where each was used). Synonyms, the product's name in English and Portuguese. Prefer
`aprovado` and items used in approved videos; never `recusado`. The example scene you modeled on tells which media it
used: reuse it when it fits. `/api/motions`, `/api/presets`, `/api/sons` filter over `nome`/`descricao`.

**Reuse before new media: a trecho or a recorte.** Before anything new, decide whether an existing video serves cut
(another interval) or cropped for focus. A crop is chosen by what it shows, **never to change the proportion so it
fits a preset**. Never a piece of another finished edit (zoom and transitions baked in) as media.

```bash
ed banco trecho BAN-3265 104 110 nome="Vídeo do Skydive: código e esferas 3D"     # a time interval
ed banco trecho BAN-3265 104 110 recorte=1:1@0.55,0.4 nome="…"                    # interval + region
ed banco recorte BAN-3265.16 9:16@0.3,0.5 | -                                     # change / remove a crop
```

`recorte=`: a proportion (`9:16`, `4:5`, `1:1`, `16:9`, `a:b`) centered on `@cx,cy` (fractions) and optionally smaller
(`@cx,cy,0.8`), or `x,y,w,h`. Look at the `miniatura.jpg` it made before linking. A motion's proportion is per use:
`ed <slug> cena N motion MOT-… recorte=vertical@0.5,0.4`.

**Where material comes from**, in order: what the creator sent (`projetos/<slug>/apoio/`) and the bank; a real
recording of the thing; the official video and community videos; a capture of the site. ⏳ Adding a file to the bank,
recording and capturing don't exist in the 24 yet (never run the 19's scripts): use the best existing alternative and
list in the report what should be recorded, captured or downloaded, with the URL.

**A new bank item's name and tag** (a trecho, a recorte): type + subject in PT-BR (~60 characters, no origin, no version
or orientation) and exactly 1 tag `grupo/subgrupo` from the tree in `04-inserts.md` (motion · web · asimov · broll ·
projetos · ia · pessoas). Enters as `revisar`; never mark anything `aprovado`.

**Look at the media before linking**, at the moment of the speech, large (`ffmpeg -ss <s> -i
biblioteca/banco/<id>/original.mp4 -frames:v 1 <scratch>.jpg`, then read the image): it proves this sentence at the
instant the thing happens; a computer screen at real usage size (zoom ≤ ~1.15×, the whole interface); the 1st frame
has content (no white, loader, black); logged in, with real content; smooth (no dropped frames, no slow motion); clean (no
browser bar, cookie banner, watermark, burned captions; private data blurred); a clip of an edited film starts and ends
inside one of its shots.

**Media that doesn't fit** is refused by `ed` (no line in the tabela de encaixe) and it says where it fits: change the
disposição (a portrait media goes to `caixa`, `canto` or `insert-tela-cheia`, never `dividida-50-50`) or the media.
Never crop to make it fit.

**A clip that plays with its own sound** (an interview, a speech) is not a scene insert: tell the main agent (it is
`cortes intercalar`, which touches the cuts).

## 3. The preset, the zoom, the sounds

**The preset** (how the media moves): one of the **allowed** presets of the scene's encaixe line, and only an
**approved** one (`/api/presets` → `aprovado`). `ed <slug> cena N preset PRE-…|padrao`; tune it for this scene with
`ed <slug> cena N rapido <ajuste> <opção>` (`cena N rapido` lists them). Model it on the preset the similar example
scene used; vary between neighbouring scenes (yours and the lot before you: ask the main agent if you don't know it);
the default on the most important ones. Use the range: a card that rises, a window that opens, a cascade, a mosaic. Never
a flashy effect the moment doesn't ask for, and never every scene on the same movement (4 ads in Caixa, every scene on
"Surge gigante de baixo"). **With no preset that fits**, never Corte seco by default: route 2 or 3 (`SKILL.md`), told to
the main agent.

**A zoom needs a reason** (creator, 2026-12-27/28: "sempre o mesmo zoom, mesmo que não faça sentido"). The default is
the media wide, on a preset that only moves the card. Zoom only when the sentence names a detail you can point at in
the media (the Code tab, the answer arriving, a number), aimed at that detail, never at a zone picked by layout. Few per
video. The best zoom is **wide first, then a dry cut to the detail**: two media on `PRE-11` Corte seco, the media and a
trecho of it cut on the detail in the **same aspect** (`ed banco trecho BAN-N <ini> <fim> recorte=16:9@cx,cy,size`).
The soft mergulho (`PRE-16`, `PRE-06`) only when the detail sits where its zone lands.

**Use the 9:16 screen** (creator, 2026-12-28: "por que está tudo dentro de caixas?"): the insert is 9:16, from the top
of the frame down behind the actor. Native vertical media as it is; a 16:9 screen recording as a 9:16 crop on the column
that matters, with the content in the upper ~60% (the actor covers the bottom). Never 1:1 or 4:5 cards floating with an
empty band above, never a 16:9 print. What doesn't survive a 9:16 crop (a wide table, a slide, a word) becomes a
motion: the name as `MOT-129` cards, a phrase as `MOT-118`.

**Two backgrounds clash**: a media with its own background on the card over the video's background shows two; crop the
media to its window (the video's `fundo` is the main agent's: suggest it).

Changing a preset brings back that preset's own framing (`encaixe.guardados`): re-apply what you had set (`rapido
tamanho …`) after it.

**Sounds**: `ed <slug> cena N som +SOM-… <palavra>` (the peak lands on that word; `som -K` removes; `/api/sons`: `nome`,
`familia`, `ataque`). Tied to what happens: a click on a click, typing while letters appear, a pop when something
appears; nothing without visible movement. Whoosh and riser low and rare. The presets bring their own sounds: don't
double them.

## 4. Look at your frames and fix (required)

```bash
uv run ferramentas/quadros.py <slug> a-b        # one strip per scene: 1st frame · ⅓ · ⅔ · last frame
```

Read every strip (the image) and fix until each scene passes the main agent's checklist (`04-inserts.md`, "The
review"): it proves the sentence, readable on a phone; nothing outside the frame or cut off, no empty band, the content
not under the actor or the caption; no black, white or loading 1st frame, no frame of another shot at the end; the
rules above and in `03-direcao.md` kept. At most 3 rounds; what still fails goes in the report.

## 5. The report (your final message, PT-BR, short)

One line per scene: `N · <o que entrou> (códigos) · preset · zoom (por quê) · sons · REF modelada · o que ainda não
está bom`. Then, if any: the scenes to split or move, the material to record/capture/download (with the URL), a new
preset or motion you'd propose, a doubt about the direction. Nothing else: the main agent looks at the frames itself.
