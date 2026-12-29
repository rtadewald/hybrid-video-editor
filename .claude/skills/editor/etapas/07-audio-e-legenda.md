# 07 · Audio, speed, look, framing and captions

The whole-video settings. They can go along with the inserts; the creator changes all of them by hand in the app (Áudio and
Legenda tabs, the Pré-processamento panel). Everything plays live in the preview.

## The track

`ed <slug> audio fundo TRI-…|-` (`-` = none). The list: `curl -s localhost:8724/api/trilhas` (`codigo, id, nome, clima,
bpm, url`). **Pick one per video by its mood** (the subject, the pace of the speech, the energy of the opening),
listening to the candidates (the `url`), never the same out of habit: check the last projects
(`grep -h '"fundo"' projetos/*/projeto.json`) and don't repeat any of the last 3. Instrumental only: avoid
`lofi-piano` and `chillhop` (vocals) and `pads-ambiente` (the creator found it cheesy). At delivery, one line: which one
and why. If the creator chose the track or its level by hand, don't touch it unless he asks.

## Levels and voice

- `ed <slug> audio nivel ator|presets|transicoes|fundo <dB −12 a +6>`, around the default (0). Only with a reason
  (music or sounds covering the voice → `fundo -5`, `presets -3`). `audio mudo sim|nao` mutes the track.
- The voice comes ready from preparing (cleanup Leve, timbre `encorpada`, chosen by him among 5 treatments): don't test
  others unless he asks. ⏳ not in the 24 yet: changing cleanup/timbre and the ducking of the track (spec §4).

## Speed, look, framing

- `ed <slug> velocidade 1,1` (1–1,5) only if the speech drags; the pitch doesn't change.
- Look: the default is bright, no LUT, `vinheta leve`. `ed <slug> look vinheta nenhuma|leve|media|forte`,
  `look lut <id|->` (`/api/luts`), `look intensidade <0–1>`. The look belongs to the creator: if he changed it, leave it.
  ⏳ not in the 24 yet: the LUT drawn in the preview and the export (spec §4/§8.5).
- `ed <slug> enquadramento <0–1>`: only for a horizontal raw video, where the 9:16 crop sits (0,5 = center); check that
  the face isn't cut.

## Captions

On by default, word by word (`legenda ligada sim|nao`, `legenda modo palavra|frase`; `frase` only if he asks). What you
do: **fix the spelling** the transcriber got wrong — tool names, brands, acronyms ("cloud" → "Claude", "gpt" → "GPT"):

```bash
uv run ferramentas/ed.py <slug> legenda w00031 "Claude"     # the text of that word in the caption
uv run ferramentas/ed.py <slug> legenda w00077 -            # back to the transcript
```

Only the spelling, never the speech (the IDs: `cortes.py texto <slug>`). The height follows each scene's disposição
on its own; check on the frames that it covers no content and no face. ⏳ not in the 24 yet: joining/splitting caption
blocks (spec §4).
