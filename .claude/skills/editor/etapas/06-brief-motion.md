Write a new motion preset for app 24 (the creator's hybrid video editor) at
{raiz}/biblioteca/motions/presets/{preset}.html (id: `{preset}`). Work from {raiz}; read the files named here, don't
guess them.

## The scene

{contexto}
Format: `{formato}` (stage {palco}, transparent background; the app draws the scene's background behind it) · plays
for ~{duracao} s · the speech, word by word, in s from the start of the scene: {fala}
Request: {pedido}

## Read first

1. The creator's taste for motions, in full (it ends this brief).
2. The rejected ones, `biblioteca/motions/presets/_recusados/` (the `motivo` in the JSON at the top of each): never
   repeat them.
3. The structure to copy: `biblioteca/motions/presets/entrada-saida-3d.html`, in full (the Three.js importmap at
   `/render/motion/three/`, the whole scene drawn inside `motion.aCada` from `t`, with no state between frames, bloom,
   reflective floor, glass and metal, the camera always moving), and `lettering-palavras.html` (the `<script id="preset">`
   with nome, descricao, fundo, duracao, sons, `"a_revisar": true`, `"projeto": "{projeto}"`; the `<script id="campos">`;
   the paused GSAP timeline delivered with `motion.pronto(tl)`). The runtime is `app/public/render/motion/runtime.js`
   (`motion.som`, `motion.digitar`, `motion.curva`, `motion.aCada`, `motion.depois`).
4. The approved motions closest in kind, as the style model (watch their previews in
   `biblioteca/motions/previas/<id>.mp4`, pulling 3 frames with ffmpeg, and read the code of the one nearest to the
   request): {modelos}
{refs}
## How

- 3D by default (glass with lit edges, metal, reflective floor, bloom, the camera always moving); 2D only for the
  window of a real app, which copies the real app (fonts, colors, the whole window, the real text).
- The renderer with `preserveDrawingBuffer: true`; the `EffectComposer` gets
  `new THREE.WebGLRenderTarget(W * pr, H * pr, {{ type: THREE.HalfFloatType, samples: 4 }})` (without it the edges
  come out jagged); `pr = MOTION.pr || Math.min(2, devicePixelRatio)` (otherwise the app's modal freezes). A card that
  fades in writes depth only when opaque (`material.depthWrite = opacidade > 0.98`): otherwise it shows a black hole on
  the frame it appears. Video as a texture: draw it in `motion.depois(f)` and give the `<video>` `width`/`height`
  (without them the texture is black). HTML text on top is projected from the scene after `cam.updateMatrixWorld()`;
  text meant to be read (a price) is not reflected on the floor.
- Few elements; text only as short labels (fields with these defaults), ≥ ~28 px on the 1080 stage; fonts Inter,
  Instrument Serif or SF Pro.
- Short, smooth entrance and a long arrival (a curve close to 0.25,0.1,0.1,1 over 0.8–1 s), never linear. Something is
  on screen on the 1st frame; each element enters on the word that names it (the speech timing above); the scene never
  stops until the cut. Keep `duracao` near the scene's (~{duracao} s) and time everything from `MOTION.duracao`.
- Never zoom on media inside a card or frame (it stays still, filling it); a push-in, if any, is on the whole card or
  scene. Centered and filling the stage: never half of it empty. Say at what height (fraction) the caption fits.
- Sounds only from `biblioteca/sons/catalogo.json`, each on a visible movement: `motion.som(m, t)` puts the sound's
  peak (the catalog's `ataque`) at t; `motion.som(m, t, dur)` starts at t and cuts at dur. Pop or click when an element
  appears, a low whoosh in the middle of a large displacement (not on all), never a long sound (> 0.5 s) without dur.

## Test, preview, register

```bash
uv run ferramentas/motion.py teste {preset} --formato {formato}      # 4 instants as PNG (prints the paths)
```
Look at each image (and at the instant of each sound: the movement must be there); fix until it is clean, legible and
nothing flickers or touches the edges. Then:
```bash
uv run ferramentas/motion.py previa {preset}                         # the preview the Motions page plays
uv run ferramentas/motion.py registrar {preset} motion/3d <tema/…>   # its MOT code and 1–2 tags (from _tags.json)
```
Don't link it to the scene and don't edit other files. Reply with the MOT code, the fields, the caption height and one
line on how it turned out.

## The creator's taste for motions

{gosto}
