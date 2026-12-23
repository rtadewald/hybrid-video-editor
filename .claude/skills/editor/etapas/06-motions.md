# 06 · Motions

A `motion` or `lettering` scene (or an alternative of another concept) uses an HTML + GSAP animation from
`biblioteca/motions/presets/<id>.html`, with fillable fields. The disposição decides how it enters the screen
(`insert-tela-cheia`, the whole screen without him, or in the insert area of `dividida-50-50`, `caixa`, `canto`).

## An existing one

`curl -s localhost:8724/api/motions` (`codigo, id, nome, descricao, campos`); the Motions screen of the app plays each.
Use one when it is perfect for the sentence, never because it "sort of fits". The usual ones:

| code | id | for |
|---|---|---|
| MOT-118 | `lettering-palavras` | **the default lettering**: each word appears as it is spoken (`texto`; `" / "` breaks the line) |
| MOT-128 | `claude-code-app` | **the default Claude**: the Claude Code start screen in the app, the prompt typed (`prompt`, `repo`…) |
| MOT-108 | `claude-desktop` | the Claude desktop when the conversation or the sessions need to appear (`fase`, `saudacao`, `prompt`) |
| MOT-04 | `site` | a search bar with the `url` |

`ed <slug> cena N motion MOT-… campo=valor …`. Fill the fields with what the speech says (a typed prompt or link follows
the spoken words). Never an empty background: something is on screen on the scene's 1st frame. Rejected ones live in
`biblioteca/motions/presets/_recusados/` (the `motivo` at the top): never repeat them. MOT-02 `lettering` (with
highlight) only if the creator asks.

## A new one

When no motion fits and the idea is simple (a number that grows, two logos side by side, a list that builds up, a bar
chart), write a new preset — yourself, or a background subagent (`model: opus`) with a self-contained brief (the
request, the format and stage, the duration, the speech, and the rules below) while you continue.

- Copy the structure of two existing presets (e.g. `lettering-palavras.html` and a recent 3D one): the
  `<script type="application/json" id="preset">` (nome, descricao, fundo, duracao, sons, `"a_revisar": true`,
  `"projeto": "<slug>"`), the `<script id="campos">`, the `<style>`, the paused GSAP timeline delivered with
  `motion.pronto(tl)`; the runtime is `app/public/render/motion/runtime.js` (GSAP, Three.js, fonts beside it).
- Give it 1 or 2 tags in `biblioteca/motions/_tags.json` (`"<id>": ["motion/3d", "ferramentas/claude"]`): what the
  animation is (`motion/…`) and its subject, from the tags already there; without them it is lost in the Motions filters.
- **Simple**: few elements, almost no text beyond short labels, text ≥ ~28 px on the 1080 stage; the scene never stops
  (something keeps moving until the cut); smooth curves, never linear; centered, never half the screen empty.
- The creator's style since 2026-11: **3D** (glass and metal, reflective floor, bloom, the camera always moving; the
  EffectComposer with a `samples: 4` render target, pixel ratio `MOTION.pr || Math.min(2, devicePixelRatio)`); 2D only
  for the window of a real app, which copies the real app (fonts, colors, the whole window).
- Each element enters on the word that names it; something is on screen on the 1st frame.
- A 2D diagram on the `chuva` background (cards, links, a flow) speaks the language of MOT-80 `wp-visita` and MOT-67
  `codigo-jaula`: read both before writing one. Glass cards (`#ffffff0d`, a 1.5 px `#ffffff1f` border, a 12 px blur),
  the chuva visible through them (never a dark fill); Inter **400**, white at ~90%, labels of 32–36 px on the 1080
  stage, short words only; thin white links (`#ffffff8c`, 3 px) with a white light that runs along them; the highlight
  is a white ring, and at most one accent color. Bold big type, colored pills and blue/orange halos read as AI slop.
- Sounds only from `biblioteca/sons/catalogo.json`, each one on a visible movement (`motion.som(m, t)` puts the peak at t).
- From a reference (`REF-…·pN` or "como este"): resolve it (`ed codigo`), extract and look at its frames
  (`biblioteca/exemplos/<id>/proxy.mp4` at `ini`–`fim`) and copy the rhythm, switch, size and curve; never from memory.
- Test it on the app's Motions screen (http://localhost:5240/#motions): look at 4 instants, fix until clean and legible.

⏳ not in the 24 yet: giving a new motion its MOT code (without one, `ed` can't link it) and recording its preview video
(the 19's `inserts.py motion-brief` and `render.py previas-motions` are the model). Until then, ask the creator before
adding the `"MOT-<next>": {"tipo": "motion", "id": "<id>"}` line to `biblioteca/codigos.json` by hand; anything more
elaborate than a simple motion: change the scene to a real insert or Full ator and tell him the idea at delivery.
