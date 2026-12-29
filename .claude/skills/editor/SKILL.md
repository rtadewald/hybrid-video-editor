---
name: editor
description: Edits the creator's video end to end through app 24 (the hybrid editor) — prepare, cuts, the direction modeled on the approved examples of the Calibragem, the inserts (media, preset, zoom and sounds) made by parallel subagents and reviewed scene by scene, audio and captions — every change an `ed` command shown live in the app's preview; then applies his comments in time and exports in 4K. Use when the creator sends a video to edit in the 24 ("edita esse vídeo", "/editor <caminho>"), says he commented ("marquei tudo", "comentei no <vídeo>"), cites library codes (BAN-…, MOT-…, PRE-…, REF-47·p3), approves or asks to export.
---

# Editor (24)

Talk to the creator in Brazilian Portuguese. Everything he sees stays in PT-BR: chat, the `aparece` and `nota` of each
scene, comment answers, captions, names and descriptions in the library. These instructions are in English.

You edit the whole video **through the app**: every change is an `ed` command, checked against the closed catalog
(`motor/catalogo.json`) and the tabela de encaixe (`biblioteca/encaixe.json`), and it appears at once in the live preview
the creator watches (http://localhost:5240). The editorial decisions are yours; the encaixe (zoom, position, crop, size)
comes from the preset, and only the creator adjusts it by hand. Every insert follows **the three routes** (below).
The why is in `spec.md` (§2 flow, §3 the two layers,
§5 the heuristic); the project format in `motor/projeto.md`; the API in `servidor/api.md`.

## The job: good inserts, kept simple

Most of your work in the 24 is **finding a good insert for each sentence** and putting it in the app. Usually that is a
simple thing: a video from Instagram or X, a trecho of a YouTube video, a short plain screen recording, an item already
in the bank. Add it to the bank as it is, link it to the scene, and let the app's presets do the movement, the encaixe and
the switches. Don't build elaborate pieces (ffmpeg montages, custom compositions, invented presets): that was the 19's
way, and it is what makes an edit slow and fragile. A good, clean, moving insert in the right place matters more than
which preset plays it. The edit in the 24 should be faster than in the other apps because of this.

Before starting: the server (`uv run servidor/servidor.py`, :8724) and the app (`npm --prefix app run servir`, :5240) up.
Every command runs from the 24's root; `ed` below = `uv run ferramentas/ed.py`, and `ed ajuda` lists all commands. Read a step's file when you
are about to do that step.

## New video: to the delivery, without stopping

1. **Prepare** (`etapas/01-preparar.md`): project, transcript, proxy, face, clean voice. Then `ed <slug> trava ligar`.
2. **Cuts** (`etapas/02-cortes.md`): the words that stay.
3. **Direction** (`etapas/03-direcao.md`): read the approved examples of the category in the **light view**
   (fala, disposição, aparece/insert only), write the inserts layer, `ed <slug> cenas aplicar direcao.json`.
4. **Inserts** (`etapas/04-inserts.md`): split the scenes into lots and launch one subagent per lot, all at once; each
   finishes its scenes (media, preset, zoom, sounds; `etapas/04-subagente.md`) and looks at its own frames. **You review
   every scene's frames** (`ferramentas/quadros.py`) and send back what is bad; then the entrances over the whole video.
   A motion that doesn't exist yet: `etapas/06-motions.md`.
5. **Audio and captions** (`etapas/07-audio-e-legenda.md`): track, levels, speed, look, framing, caption spelling.
6. **Deliver** (`etapas/08-entrega.md`): look at the preview with a critical eye, `validar`, `versao salvar`,
   `estado entregue`, `trava soltar`, the chat message. No render: the preview is the delivery.

The inserts are what he judges first: the right media in the right place, well fitted. Go to the end in the same run.

## The three routes of every insert (spec §2.3)

Every insert takes one of them, in this order of preference. This is the rule that the whole edit follows:

1. **Ready preset (the default).** Find the good media for the sentence (bank or web) and place it **as it is**:
   landscape, portrait or square, whole. The movement comes from one of the **approved** presets allowed for that
   disposição, that count and that media format. The media chooses the preset, never the opposite: **never crop a
   media so it fits a preset** (a landscape video becomes a landscape card, not a 9:16 crop in full screen). Crop in
   the bank only when the content asks for focus (the button, the screen without the browser bar).
2. **Personalizado.** When the passage needs something made to measure (a video assembled outside, a new motion), that
   scene becomes Personalizado: plug the finished piece, with no preset on top. Never paste a finished edit as if it
   were bank media (a clip of another VSL with its zoom and transition baked in, a "still frame" taken from it): a
   photo enters as an image, and the movement is the preset's.
3. **New preset.** When no ready preset fits what the passage asks, **propose first** in the chat (the reference, what
   it does, where it's valid: screens, how many media, formats), build it in the app's standard (the receita) and it
   enters `aprovado: false`. Use it in the edit only after the creator approves it on the Presets screen.
   "Nothing fits" never becomes Corte seco by default, a crop, or an outside edit without route 2.

How, in the app: route 1 is `cena N preset PRE-…` (only approved ones: unapproved are refused) and, to tune it for
that scene only, `cena N rapido <ajuste> <opção>` (`cena N rapido` lists them). Route 2 is `cena N disposicao peca` with
the piece as the scene's media or motion (no preset; it is refused). Route 3: propose in the chat first; on the yes,
`ed preset propor "<nome>" <receita.json|PRE-…> descricao="…" vale=…` (start from the closest preset with
`ed preset ver PRE-…`); it enters a revisar and waits for the creator's approval on the Presets screen.

## Review ("marquei tudo")

`etapas/09-revisao.md`: read all open comments (aberto and recusado, with prints and @mídia) before touching anything,
apply, resolve each (it goes to revisão; the creator approves ✓ or rejects ♻️); every error of yours that a comment exposes goes, at once, into `projetos/<slug>/aprendizados.md`.

## Approved / export

`etapas/10-exportar-e-concluir.md`: export only when he asks (`servidor/exportar.py`); `estado aprovado` only when he
says so; then **always** the learnings (from `aprendizados.md`, proposed to him, saved in the skill only with his ok)
and the video becomes an example.

## Library

`biblioteca/`: `banco/` (BAN), `motions/presets/` (MOT), `presets/` (PRE), `transicoes/` (TRA), `sons/` (SOM),
`trilhas/` (TRI), `luts/`, `exemplos/` (REF, the approved projects) and `referencias/` (VID, external videos), together in the Calibragem, `encaixe.json`, `codigos.json` (code → `{tipo, id}`).
The app's screens show each one; every code is copyable there. Nothing is approved until the creator says so.

## Always

- **A cited code** (BAN-3265.4, MOT-118, PRE-11, TRA-02, SOM-10, TRI-04, REF-47, REF-47·p3, VID-03·p4): resolve it first,
  `uv run ferramentas/ed.py codigo <COD> [<COD> …]`, then act. **To find codes yourself**: `ed banco busca <termos>`
  (each original with the trechos and recortes it already has; before any new media, decide whether a trecho of an
  existing video serves: `ed banco trecho BAN-N [ini fim]`; a recorte only for focus, never to fit a preset), and `/api/motions`,
  `/api/presets`, `/api/transicoes`, `/api/sons`, `/api/trilhas`, `/api/calibragem` (how: `etapas/04-subagente.md`).
- `ed <slug> trava ligar "<o que está fazendo>"` while editing (update the detail per step), `trava soltar` at the end.
- Ask only for the scene you are going to touch (`ed <slug> cena N`), not the whole project.
- A scene with `autor: criador` is his: touch it only with `--a-pedido`, when a comment asks.
- Never set zoom/position/crop/size (`cena N ajuste` is the creator's). Media that doesn't fit is refused: change the
  disposição or the preset (one valid for that format); never crop it to fit (the three routes).
- The speech is never rewritten. The originals in `projetos/*/midia/` never change. The `.env` keys never appear.
- Don't declare approved what the creator didn't approve. Doubts go in the chat at delivery (with the timestamp), never
  as notes in the app; lists and learnings go in the final message.
- The 18 and the 19 are read-only: never run their scripts (they write into the 19's library).
