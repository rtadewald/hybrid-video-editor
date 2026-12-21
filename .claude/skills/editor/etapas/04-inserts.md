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
SOM, TRI, REF, and an example's scene `REF-47·p3`, which also shows the media it used). To search yourself, the API
(`:8724`) returns each library with its codes:

```bash
# the bank: every term must appear in name, description or tags; approved first, then the ones already used
curl -s localhost:8724/api/banco | python3 -c '
import json, sys
termos = [t.lower() for t in sys.argv[1:]]
texto = lambda m: " ".join([m.get("nome") or "", m.get("descricao") or "", *(m.get("tags") or [])]).lower()
itens = [m for m in json.load(sys.stdin) if m.get("estado") != "recusado" and all(t in texto(m) for t in termos)]
itens.sort(key=lambda m: (m.get("estado") != "aprovado", not m.get("usado_em")))
for m in itens[:25]:
    print(m["codigo"], m.get("estado") or "-", m.get("formato") or "?", round(m.get("duracao") or 0, 1), "|", m["nome"], "|", (m.get("descricao") or "")[:140])
' skydive oficial
```

- Prefer items with `estado: aprovado` and those `usado_em` approved videos (validated material); never a `recusado`.
  Try synonyms and the product's name in English and Portuguese; a trecho has its own code (`BAN-3265.4`).
- `/api/motions` (`codigo, id, nome, descricao, campos`), `/api/presets`, `/api/transicoes`, `/api/sons`, `/api/trilhas`,
  `/api/calibragem`: the same filter idea over `nome`/`descricao`. `biblioteca/codigos.json` maps code → `{tipo, id}`;
  the item lives in `biblioteca/banco/<id>/` (`item.json`, `original.mp4`, `proxy.mp4`, `miniatura.jpg`).
- The example scene you modeled on (`ed codigo REF-…·pN`) tells which media it used: reuse it when it fits this sentence.

## Where the material comes from (in order)

1. What the creator sent (`projetos/<slug>/apoio/`, his b-rolls, his recordings) and the bank.
2. A real recording of the thing (his app operated, the page browsed, the tool running): the strongest proof.
3. The official video and community videos (X, Instagram, TikTok, YouTube); the URL goes in the description.
4. A capture of the site.

⏳ not in the 24 yet: adding a file to the bank (with a code), clipping a trecho, cropping a media, recording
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
never `dividida-50-50` — or choose another media. Never force a fit; cropping is done on purpose in the Banco (⏳ see above).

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
