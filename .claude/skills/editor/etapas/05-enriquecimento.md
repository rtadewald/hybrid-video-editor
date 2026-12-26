# 05 · Enrichment (phase 2)

Only after **every insert is placed** (phase 1 complete: `ed <slug> validar` with no missing media). How each media moves
(the preset), the supporting sounds, the entrances and the decoration. `trava ligar "enriquecimento"`.

## Read the examples — now the whole block

For the scenes you modeled on (the REF codes in each option's `nota`) and the similar moments of the category:

```bash
uv run ferramentas/ed.py codigo REF-47·p3 REF-47·p18 REF-05·p7     # the whole scene: preset, texto_na_tela, camera, zoom_ator…
```

or the running text `biblioteca/exemplos/<id>/roteiro.md` ("Edição", "Texto na tela"). As the 24's videos get approved,
the examples also carry the sounds, the entrance and `trocado de X` (what the creator swapped by hand): a swap is the
strongest signal of his taste — follow the final choice, never the one he replaced.

## The preset (how the media moves)

The tabela de encaixe is the lock; the examples are the taste. Each scene starts on its line's default; change it only to
one of the **allowed** presets of that line, and only to an **approved** one (`/api/presets` → `aprovado`; the table
still lists some that aren't):

```bash
curl -s localhost:8724/api/projetos/<slug> | python3 -c '
import json, sys
for c in json.load(sys.stdin)["cenas"]:
    l = c.get("encaixe_linha")
    if l: print(c["n"], c["disposicao"], "preset:", c["encaixe"]["preset"] or "padrão " + l["padrao"], "| permitidos:", " ".join(l["permitidos"]))'
uv run ferramentas/ed.py <slug> cena N preset PRE-…|padrao
```

What each preset does: `/api/presets` (`nome`, `descricao`) and the Presets screen (with a preview). Choose what the
moment calls for, modeled on the preset the similar example scene used; vary between similar neighboring scenes so the
video doesn't get repetitive, and keep the default on the most important ones (opening, the main tool). Use the range:
the presets with real movement (a card that rises, a window that opens, a cascade, a mosaic for several media) are the
point of the library; a video where almost every scene is Corte seco or a full-screen dry preset isn't using it. Never
a flashy effect the moment doesn't ask for. **With no preset that fits**, don't fall back to Corte seco by default:
take route 2 (Personalizado) or route 3 (propose a new preset in the chat first), per `SKILL.md`.

## Sounds

`ed <slug> cena N som +SOM-… <palavra>` (the sound's peak lands on that word; `som -K` removes). The list:
`/api/sons` (`nome`, `familia`, `ataque`). A sound tied to what happens: the click on a click, typing while letters
appear, a pop when something appears; no sound without visible movement, nothing that enters silent. Whoosh and riser
low and only now and then. The presets already bring their own sounds: don't double them.

## Entrances (transitions)

The **corte seco is the default of every cut** (since 2026-12-21; the pair of dispositions no longer decides). A special
transition (an effect or a sound: `/api/transicoes`) goes only where the **text** asks for it, with a reason from
`biblioteca/transicoes/motivos.json` (fecha-ponto: a point closes and another opens · virada: the turn, the "mas" ·
revelacao: the reveal, the result · lista: a list item · cta: the CTA comes in). The creator's marked cuts of the examples
are the taste: before choosing, read `biblioteca/exemplos/transicoes-<categoria>.md` (Reels, Ad or VSL): the density at
the top (how many cuts, how many specials) and the marked cases grouped by reason, each with the sentence that leaves ‖
the one that comes in, the transition and the scene code (REF: the examples; VID: the references, marked by the creator).
Match the new video's cuts against those sentences, not against the dispositions. Keep the density close to theirs; never
two specials in a row. The file is rewritten at every mark in the Calibragem (tab Transições) and by
`uv run ferramentas/calibragem.py transicoes`.

`ed <slug> cena N entrada TRA-… <motivo>` (a special, with its reason) · `entrada -` (corte seco) · `entrada auto` (no
choice: also the corte seco). `ed <slug> transicoes` lists every cut. The sound of the transition: `cena N som transicao
SOM-…|-|padrao`. The creator does the same in the Editor's stage **04 Transições** (R plays the cut). The preview and the
export draw the effects and play the sounds.

## Decoration

Tarja (the post's text at the top in the first seconds), decorative highlight, ManyChat word, question box, overlaid
print. ⏳ not in the 24 yet: these elements (the 19's `render/src/elementos.ts` is the model). If the examples use one
at a similar moment, say at delivery where it would go.

## The actor

⏳ not in the 24 yet: the zoom on the actor in Full ator (`zoom_ator`/`camera` in the examples). Don't emulate it; the
actor's position and size in the disposições are the creator's (by hand in the app).

Then `trava ligar "áudio e legenda"` and `07-audio-e-legenda.md`.
