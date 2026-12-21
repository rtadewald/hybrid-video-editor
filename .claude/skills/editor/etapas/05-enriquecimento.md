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
one of the **allowed** presets of that line:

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
video doesn't get repetitive, and keep the default on the most important ones (opening, the main tool). With no preset
that fits, stay simple (PRE-11 Corte seco), never a flashy effect the moment doesn't ask for.

## Sounds

`ed <slug> cena N som +SOM-… <palavra>` (the sound's peak lands on that word; `som -K` removes). The list:
`/api/sons` (`nome`, `familia`, `ataque`). A sound tied to what happens: the click on a click, typing while letters
appear, a pop when something appears; no sound without visible movement, nothing that enters silent. Whoosh and riser
low and only now and then. The presets already bring their own sounds: don't double them.

## Entrances (transitions)

`ed <slug> cena N entrada TRA-…|-|auto` (`-` = corte seco; `auto` = none chosen: the automatic one; the list:
`/api/transicoes`, the pairs: `/api/transicoes/pares`). A scene with no choice already gets the **automatic** transition
(`motor/biblioteca.py` `transicoes_automaticas`, the 18's algorithm without the dice): the favorites of the cut's group
pair in Transições (Full ator / Tela dividida / Tela cheia, previous disposition → this one), the pair's automatic cuts
alternating between them (1st, 2nd, 1st…); never three visual effects (luz, brilho, zoom) in a row (the third becomes the
pair's dry favorite or the corte seco); never the same transition with sound on two cuts in a row. A choice (anyone's)
counts in that sequence but never changes. `ed <slug> transicoes` lists every cut with its transition and who chose it
(or "automática"). `ed <slug> transicoes auto` writes the automatic one into the cuts nobody chose (author claude;
`refazer` also redoes Claude's own; the creator's only with `--a-pedido`) — only to freeze them; usually leave them
automatic. Choose by hand only to give weight to a moment (the turning point) or to silence a cut; the sound of the
transition: `cena N som transicao SOM-…|-|padrao`. The creator does the same in the Editor's stage **04 Transições**
(the cut under the needle, the pair's favorites and the others, the sound, R plays the cut). The preview and the export
draw the effects (luz colorida, brilho branco, zoom com desfoque, the 18's curves) and play the sounds.

## Decoration

Tarja (the post's text at the top in the first seconds), decorative highlight, ManyChat word, question box, overlaid
print. ⏳ not in the 24 yet: these elements (the 19's `render/src/elementos.ts` is the model). If the examples use one
at a similar moment, say at delivery where it would go.

## The actor

⏳ not in the 24 yet: the zoom on the actor in Full ator (`zoom_ator`/`camera` in the examples). Don't emulate it; the
actor's position and size in the disposições are the creator's (by hand in the app).

Then `trava ligar "áudio e legenda"` and `07-audio-e-legenda.md`.
