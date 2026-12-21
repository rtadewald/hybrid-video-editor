# 04 · Inserts (phase 1: the media of each scene)

Each scene whose disposição takes an insert gets its media: a bank item (BAN) or a motion (MOT). It enters **parada, encaixada, em corte
seco**: the encaixe comes from the default preset of the tabela de encaixe; you never set zoom or position. Work on each
until it is "that's it", not the first one that will do.

```bash
uv run ferramentas/ed.py <slug> cena N                         # the scene: speech, direction, options, encaixe
uv run ferramentas/ed.py <slug> cena N midia BAN-… [BAN-…]      # the recommended (creates option 1)
uv run ferramentas/ed.py <slug> cena N motion MOT-… campo=valor # or a motion (fields: /api/motions → campos)
uv run ferramentas/ed.py <slug> cena N opcao +BAN-… nota="…"    # an alternative
uv run ferramentas/ed.py <slug> cena N opcao +MOT-… disposicao=insert-tela-cheia aparece="…" campo=valor
uv run ferramentas/ed.py <slug> trava ligar "inserts 7/18"      # the progress, after each few scenes
```

## Alternatives

Every scene whose media came from a search has **the recommended (applied) + 1 or 2 alternatives**, a click away in the
preview. An alternative can be **another concept** (the recommended is a screen recording, the alternative a motion;
then give it its own `aparece` and, if needed, `disposicao`). Where the media is obvious (his own recording, the
official video of the thing named), only one. `opcao K` chooses, `opcao -K` removes.

## Finding codes

When the creator cites a code, resolve it first: `uv run ferramentas/ed.py codigo <COD> [<COD> …]` (BAN, MOT, PRE, TRA,
SOM, TRI, REF, and an example's scene `REF-47·p3`, which also shows the media it used). To search the bank yourself:

```bash
uv run ferramentas/ed.py banco busca skydive oficial    # every term in name, description or tags (of the video or of a trecho of it)
```

It returns each **original** (video or image) that matches, approved and used first, **with the trechos and recortes it
already has** under it (`└ BAN-3265.4 · 104–110 s · recorte 1:1 (1080×1080) …`, and where each was used). One media in
the bank gives many outputs without a new file: a **trecho** (a time interval) and/or a **recorte** (a region of the
frame, in a proportion), each with its own code, played from the parent's file by the preview and the export.

- Prefer items with `estado: aprovado` and those `usado_em` approved videos (validated material); never a `recusado`.
  Try synonyms and the product's name in English and Portuguese.
- `/api/motions` (`codigo, id, nome, descricao, campos`), `/api/presets`, `/api/transicoes`, `/api/sons`, `/api/trilhas`,
  `/api/calibragem`: filter over `nome`/`descricao` (the raw bank list is `/api/banco`, with `pai`, `recorte`, `usado_em`).
  `biblioteca/codigos.json` maps code → `{tipo, id}`; the item lives in `biblioteca/banco/<id>/` (`item.json`,
  `original.*`, `proxy.mp4`, `miniatura.jpg`).
- The example scene you modeled on (`ed codigo REF-…·pN`) tells which media it used: reuse it when it fits this sentence.

## Reuse before new media: a trecho or a recorte of what exists

**Before downloading, recording or capturing anything, look at what the bank already has** (`ed banco busca`) and
decide whether an existing video serves this sentence **cut** (another interval of the same b-roll: 4–7 s here, a longer
piece elsewhere) or **cropped** (the same video in another proportion: 1:1 or 4:5 instead of 9:16, only the screen
without the browser bar, a close on the button). If it serves, make the output, never a copy of the file:

```bash
uv run ferramentas/ed.py banco trecho BAN-3265 104 110 nome="Vídeo do Skydive: código e esferas 3D"      # a time interval
uv run ferramentas/ed.py banco trecho BAN-3265 104 110 recorte=1:1@0.55,0.4 nome="…"                     # interval + 1:1 region
uv run ferramentas/ed.py banco trecho BAN-2963 recorte=4:5                                                # the whole video, cropped
uv run ferramentas/ed.py banco recorte BAN-3265.16 9:16@0.3,0.5 | -                                       # change / remove the crop
```

`recorte=`: a proportion (`9:16`, `4:5`, `1:1`, `16:9` or `a:b`), the largest that fits, centered on `@cx,cy` (fractions
of the frame, default the center) and optionally smaller (`@cx,cy,0.8`); or `x,y,w,h` (fractions). Look at the
`miniatura.jpg` it made (already cropped) before linking. The new item gets the parent's tags: give it a name and tags
for what it shows (below). The `largura/altura/formato` of a cropped item are the crop's, so the encaixe and the split
screen use the crop's proportion. A motion's proportion is per use, not in the bank:
`ed <slug> cena N motion MOT-… recorte=vertical@0.5,0.4` draws it in the vertical stage and shows, in the scene's area,
the window centered there (only when its layout in the disposition's own stage is worse).

## Where the material comes from (in order)

1. What the creator sent (`projetos/<slug>/apoio/`, his b-rolls, his recordings) and the bank.
2. A real recording of the thing (his app operated, the page browsed, the tool running): the strongest proof.
3. The official video and community videos (X, Instagram, TikTok, YouTube); the URL goes in the description.
4. A capture of the site.

⏳ not in the 24 yet: adding a file to the bank (with a code), recording
(`gravar.py`), capturing a site (`captura.py`), the Claude desktop redrawn (`claude-desktop.html`) — the 19's
`banco.py`, `gravar.py`, `captura.py` and `render/claude-desktop.html` are the model. **Never run the 19's scripts**: they
write into the 19's library. Until they exist, use only what is already in the 24's bank and motions; when a sentence
needs new material, choose the best existing alternative (or a motion), and list at delivery what you would record,
capture or download, with the URL.

## The name and tags of a bank item

Other agents find media by its `nome` and its tags, so both say what the media is, not where it came from. Every item
is born with them when it enters the bank (a capture, a download, a recording, a trecho, a crop), and step 10 checks
them again. An item without tags disappears from the Banco's tag tree: never leave one without.

- **type + subject**, in PT-BR, up to ~60 characters. The type: BRoll (a camera filming a screen or a person), Gravação
  de tela, Print, Motion / Motion 3D, Foto, Imagem, Vídeo (someone else's: an interview, an official film), Aula. The
  subject: the product, tool, project or person, and what it shows. E.g. `BRoll da interface 3D do LangClean`,
  `Print do Instagram da Asimov Academy (467K seguidores)`, `Motion 3D: notebook envia pedido aos servidores`.
- **No origin**: not the video, lead or scene it was made for (`FIA 18`, `lead 3 · p39`), no version, fps, resolution,
  crop or orientation (`em pé`, `9:16`: the `formato` field says it), no long sentences. All that goes in `descricao`.
- A trecho (`pai`) keeps its parent's subject and differs by what it shows.
- **Tags**: 1 or 2 paths of the existing tree (`grupo/subgrupo`: the counts are in `/api/banco`), the subject first
  (`ferramentas/claude`, `projeto/interfaces`, `asimov/ofertas`) and, for a motion rendered into the bank, `motion/…`.
  A new tag only when nothing fits, under an existing group. A trecho gets its own tags (what it shows), not only the parent's.

## Media that doesn't fit

The `ed` refuses media with no line in the tabela de encaixe (disposição + formato + how many) and says where it fits.
Change the disposição (`cena N disposicao …`) — e.g. a portrait media goes to `caixa`, `canto` or `insert-tela-cheia`,
never `dividida-50-50` — or choose another media. Never force a fit; or crop on purpose: a recorte of the media in the proportion that fits (`ed banco trecho BAN-N recorte=…`, above).

## Before linking: look at it

Look at the frames at the moment of the speech, large, not the bank description (`ffmpeg -ss <s> -i
biblioteca/banco/<id>/original.mp4 -frames:v 1 <scratch>.jpg`, then read the image). Check:
- **it proves this sentence**, at the instant the thing happens, readable on a phone at the size it will appear;
- **computer screen at real usage size**, the whole interface, zoom ≤ ~1.15×; a chat already mid-conversation. An
  enlarged screen is the insert that comes back most in review;
- **1st frame with content** (no white, loader or black);
- **duration ≥ the scene** (`ed cena N` shows the scene's time; the bank, `duracao`): shorter media freezes on its last
  frame — choose a longer one or split the scene (`cena N dividir <palavra>`) between two media;
- **smoothness**: `ffmpeg -v debug -i <arq> -vf "mpdecimate=hi=64*4:lo=64*2:frac=0.1" -f null - 2>&1 | grep -c " drop pts"`
  (0 is right); never stretched slow motion;
- **clean**: no browser bar, cookie banner, watermark, captions from the original; private data blurred;
- a clip of an already-edited film starts and ends inside one shot of it (crossing a scene cut leaves a stray frame).

In the option's `nota` (PT-BR, short): what the media proves and the REF it was modeled on.
