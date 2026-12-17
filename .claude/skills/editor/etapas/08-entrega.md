# 08 · Delivery

No render: **the preview is the delivery**. Before it, watch it the way the creator will, on a phone, and fix what isn't
good. Reviewing is part of editing.

## Look with a critical eye

- Open the project in the app (http://localhost:5240/#editor/<slug>) and play it; for still frames at full size, the
  render page `http://localhost:5240/render.html?projeto=<slug>`: run `await window.__render.ir(<t>)` and take a
  screenshot (the Browser pane tools, or Playwright). One frame every ~1 s and the frames around each change. ⏳ not in
  the 24 yet: a contact-sheet tool (the 19's `folha.py` is the model).
- Each scene: does it prove the sentence at the right moment? is it readable on a phone? the real material, at real size?
  the same media twice in the video? something entering before its word, or silence waiting for it? the sound matching
  what happens? Could another insert, recording or motion explain it better? Note improvements, not only errors.
- Every cut, listened to: a stutter at a join, a breath, silence after the last word.

## Close the version

```bash
uv run ferramentas/ed.py <slug> validar                 # no errors and no pendências
uv run ferramentas/ed.py <slug> versao salvar "primeira entrega"
uv run ferramentas/ed.py <slug> estado entregue
uv run ferramentas/ed.py <slug> trava soltar
```

(`estado inserts` / `enriquecimento` along the way are fine; never `aprovado` — that is his.)

## The chat message (PT-BR, short)

- the link (http://localhost:5240/#editor/<slug>) and the final duration;
- the video's shape in one or two lines: how many scenes, how many from the bank, how many motions, which REFs it was
  modeled on, the track and why;
- the scenes **with no reference** (invented) and the ones where the material is a placeholder for something that
  should be recorded, captured or downloaded (with the URL);
- the open questions, each with its time in the video and the line (e.g. "0:12 · «…» — pergunta retórica ou leitura de
  comentário?");
- what you couldn't do (the ⏳ gaps that touched this video).

Questions and lists go here, in the message — never as notes or comments in the app, and never before a question box.
