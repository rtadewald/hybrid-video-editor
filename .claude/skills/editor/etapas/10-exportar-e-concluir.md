# 10 · Export and wrap up

## Export (only when he asks)

Approving is not asking for the export. When he asks:

```bash
uv run servidor/exportar.py <slug>        # or the app's Exportar button
```

With the app (:5240) and the server (:8724) up: it photographs `render.html?projeto=<slug>` frame by frame in 4K (the
same drawing as the preview), mixes the audio at −14 LUFS and writes `projetos/<slug>/final/<slug>.mp4`; progress in
`projetos/<slug>/exportacao.json`. If the project changed after the version he approved, warn and ask first. Deliver the
path and `open -R "<arquivo>"`. Check free disk space (`df -h .`) before a long video.

⏳ not in the 24 yet: the transcript `.md` beside the final, exporting the outputs (body + endings, CTAs) and the
entrances/LUT in the export (the 19's `render.py --final --saidas` and `encaixar.py` are the model).

## Approved (only when he says)

`ed <slug> estado aprovado`. The approved project becomes an example of the heuristic (spec §5): each scene with its
direction, preset, sounds, entrance and `trocado de X` where he swapped an alternative or a preset by hand.
⏳ not in the 24 yet: turning an approved 24 project into a Calibragem example (`biblioteca/exemplos/<id>.json` with its
REF code, read by `/api/calibragem`; the 19's `calibragem.py de-projeto` is the model). Until then, tell him it is
approved but not yet in the Calibragem. Once an example's JSON exists (from the 19 or, later, from here), it goes
through `uv run ferramentas/calibragem.py inserir <id>` (the "o que inserir": the kind of insert that fits and why) and
`uv run ferramentas/calibragem.py roteiro <id>` (the used media's name and code, and the roteiro.md).

The Calibragem holds the projects edited in the app and approved (REF, chip "Projeto") and the external videos (VID, chip
"Externo"). A video from outside (someone else's Reel, an older video of his, a final file) enters by "Enviar vídeo" on that page,
or `uv run ferramentas/calibragem.py decupar <vídeo> --nome "…" --categoria Reels|Ad|VSL --estilo <id> --referencia` (an Instagram
link: `yt-dlp` into the scratchpad first). It runs transcription, scene cuts, the model per trecho (with the video and
audio), the inserts watched whole, the "o que inserir" and the roteiro.md, and creates a **VID** code
(`biblioteca/referencias/<id>.json`); ~1.5 min for a 45 s Reel. A failed one shows the error on its card with "Tentar de
novo" (`decupar --id <id>` reuses what was done). Both teach; where they disagree, the project wins. He cites them in comments
("faz como no VID-03·p4").

## Learnings (always, when the video closes)

Not optional: when he approves the video or says it is done, before the bank tags and before saying goodbye, you
propose the learnings. The goal is a skill that is **better and shorter** for the next video, not a pile of cases.

1. **Start from the log**: `projetos/<slug>/aprendizados.md` (written comment by comment in `09-revisao.md`), then check
   it against everything else that happened: the comments of every version (`ed <slug> comentarios` and
   `comentarios.json`, resolved included), what he changed by hand (`ed <slug> historico`, `autor: criador`), what he
   said in the chat, what you fixed yourself. Anything missing from the log goes in now.
2. **Find the cause of each error**, grouping those with the same cause: missing from the skill; in the skill and not
   followed (not clear, or not where the decision happens: move it there); a tool defect (fix the code, not the text);
   a new taste. Lines marked `(repetido)` come first: the same error twice means the current text failed.
3. **Propose the rewrite**: **the principle, not the case** — written for an agent without this conversation (no project
   name, no words of the speech, no comment ids); remove what no longer holds or became code; merge repeats. Where it
   goes: screen recordings and captured inserts → `04-inserts.md` (the checklist before recording and before using a
   capture); other execution rules → the step's file in `etapas/`; a fix in a script → the code. **Direction is learned
   from the examples** (the approved video itself), so only a principle that repeats across videos goes to
   `03-direcao.md`.
4. **Show him, in one message** (the list in the body, never before a question box), grouped by area, `gravação` first:
   each error (what went wrong, how many times, the cause, the general rule) and the file it goes to. Save only what he
   approves, then mark each line of the log `→ gravado em <arquivo>` or `→ recusado`. One commit with the rewrite.

Also: improve the bank items this video used or made and that stay (`biblioteca/banco/<id>/item.json`), so they can be
found again: the name (type + subject, no origin: the rule in `04-inserts.md`, "The name of a bank item"), the
description (what appears and what it illustrated) and the tags (the same rule). The motions this video made get their
tags in `biblioteca/motions/_tags.json` (`06-motions.md`).
