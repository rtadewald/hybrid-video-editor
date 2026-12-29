# 01 · Prepare

From the raw video to the raw material: the project in `projetos/<slug>/`, the 9:16, the word-by-word transcript with
IDs, the silences, the 720p proxy, the face and the clean voice.

```bash
uv run ferramentas/preparar.py "<vídeo>" --nome "<nome curto>" --categoria <cat> --estilo <id> [--briefing "<texto ou arquivo>"] [--audio "<arquivo>"]
uv run ferramentas/ed.py <slug> trava ligar "preparado; cortes"
```

- **Name**: 2–3 words, the subject only, no subtitle ("Claude Advisor", not the Reels title). It becomes the slug.
- **Category** (`--categoria`): `facecam` (default: him in the studio talking to the camera), `voiceover`, `nativo`,
  `vsl`, `ad`, `cta`. Infer it from the briefing and the raw video; when in doubt, ask. It decides **which examples the
  direction reads**: `vsl` → the `VSL` examples; `ad` and `cta` → `Ad`; everything else → `Reels` (`etapas/03-direcao.md`).
- **Style** (`--estilo`): the calibragem the direction follows (SKILL.md, "The editing style"); `ads` for an `ad` or `cta`, `facecam` for
  the rest (VSLs too) when not said. He may still ask for another one (an ad in Rourke Heath). Not answered yet? Prepare with the
  default and fix it with `ed <slug> estilo <id>`.
- **Audio recorded separately** (a .m4a/.wav next to the video, the same speech at higher quality): `--audio`. It is
  synced with the camera's and the transcript, silences and clean voice come from it. Not to be confused with an audio
  briefing (which talks *about* the video).
- A horizontal raw video becomes 9:16 following the face. ⏳ not in the 24 yet: the 16:9 output (`--deitado`), swapping
  the audio of a prepared project (`--trocar-audio`) and two videos in one raw file (the 19's `preparar.py` is the model);
  ask the creator before working around them.
- **The raw video lives in the project** (the creator's rule): when `preparar.py` succeeds it deletes the file he sent
  (and the `--audio` one) from where it was (Movies…), so the only copy is in `projetos/<slug>/midia/`. On failure the
  original stays. Never point a project at a raw file outside its folder, and never re-copy it back to Movies.
- Support material he mentioned: copy it with `cp -c` to `projetos/<slug>/apoio/`.
- If it fails, it says which step and deletes the folder: read the message; don't switch engines without talking to him.

## Check

The printed summary: duration, number of words (2 min of speech ≈ 300–400 words; far fewer means bad audio or the wrong
language). `ed <slug>` shows the project summary.
