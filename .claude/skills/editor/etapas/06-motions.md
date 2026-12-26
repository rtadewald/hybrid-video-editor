# 06 · Motions

A `motion` or `lettering` scene (or an alternative of another concept) uses an HTML + GSAP animation from
`biblioteca/motions/presets/<id>.html`, with fillable fields. The disposição decides how it enters the screen
(`insert-tela-cheia`, the whole screen without him, or in the insert area of `dividida-50-50`, `caixa`, `canto`).

## An existing one

`curl -s localhost:8724/api/motions` (`codigo, id, nome, descricao, campos`); the Motions screen of the app plays each.
Use one when it is perfect for the sentence, never because it "sort of fits". The usual ones:

| code | id | for |
|---|---|---|
| MOT-118 | `lettering-palavras` | **the default lettering**: each word appears as it is spoken (`texto`), always on one line (the font shrinks to fit; never breaks), with a slow zoom in |
| MOT-128 | `claude-code-app` | **the default Claude**: the Claude Code start screen in the app, the prompt typed (`prompt`, `repo`…) |
| MOT-108 | `claude-desktop` | the Claude desktop when the conversation or the sessions need to appear (`fase`, `saudacao`, `prompt`) |
| MOT-04 | `site` | a search bar with the `url` |

**Lettering follows the speech exactly.** Each word enters when it is spoken, never before, and the text is the words
said, in their order: the speech "trilha, formação, Engenheiro de Agentes de IA" shows "trilha", "formação",
"Engenheiro de Agentes de IA", each on its word. It is quick and in sync; no script or tool is needed for this, only the
`texto` field matching the speech and the scene starting on the first word.

`ed <slug> cena N motion MOT-… campo=valor …`. Fill the fields with what the speech says (a typed prompt or link follows
the spoken words). Never an empty background: something is on screen on the scene's 1st frame. Rejected ones live in
`biblioteca/motions/presets/_recusados/` (the `motivo` at the top): never repeat them. MOT-02 `lettering` (with
highlight) only if the creator asks.

## A new one

When no motion fits and the idea is simple (a number that grows, two logos side by side, a list that builds up, a bar
chart), a **background subagent** (`model: opus`) writes a new preset while you continue:

```bash
uv run ferramentas/motion.py brief <slug> <cena> <id-novo> [--pedido "<what to show>"] [--duracao <s>]
```
It writes `projetos/<slug>/briefs/motion-<id>.md` from the template `06-brief-motion.md` (change the brief there):
the scene, the speech word by word in time, the stage of its disposição, the approved 3D motions closest to the
request as the style model, the scene's refs, the rejected list, the test and, inside it, the taste below and this
video's motion lessons. Launch the subagent with **only** `Leia <caminho> e siga.` It tests the motion
(`motion.py teste`, 4 instants), records its preview (`motion.py previa`) and registers it (`motion.py registrar`:
the MOT code and 1–2 tags). When it answers, watch the preview yourself and link it with `ed <slug> cena N motion MOT-…`.
From a reference (the creator cited a `REF-…·pN` or said "como este"), put it in the `--pedido`: the subagent copies
its frames, never a memory of it. Anything more elaborate than a simple motion: change the scene to a real insert or
Full ator and tell him the idea at delivery.

## Taste for new motions

- **Simple**: few elements, almost no text beyond short labels, text ≥ ~28 px on the 1080 stage; the scene never stops
  (something keeps moving until the cut); smooth curves, never linear; centered, never half the screen empty.
- **Indirect**: the motion complements the speech, it never writes it. No title or label that repeats what is being said
  ("Crescimento exponencial" over "a gente tá no começo dessa nova tecnologia"): the drawing says it (the curve, the dot that
  climbs, the group left behind); text only for what the speech leaves out (the years, a number) or when the creator asks.
  Writing the speech is the lettering's job (MOT-118).
- **Hierarchy, never homogeneous**: one big title per beat (~90 px on the 1080 stage), labels about half of it, the accent
  color on one thing (a subtitle, the key item); the camera pulls back between beats and comes in again, so things are not
  all the same size at the same distance. A real screen inside the 3D (a video on a glass screen) stays white and legible:
  out of the bloom and its halo, with a neutral tone mapping on it (the VSL FIA 19 canvas, MOT-150, does it).
- **The preset's `duracao` is a minimum, not a default**: the app plays the motion for max(scene, preset) and cuts it at the
  end of the scene, without speeding it up. A preset written for 6,6 s in a 4,7 s scene never reaches its end (the dot never
  got to the top, the camera never pulled back: the creator read it as "travado"). Keep `duracao` at ~3 s and time
  everything from `MOTION.duracao`; and nothing stops in the middle: a dot that halts at every step reads as stuck.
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
- Test it with `motion.py teste <id>` (4 instants): fix until clean and legible, then `previa` and `registrar`.
