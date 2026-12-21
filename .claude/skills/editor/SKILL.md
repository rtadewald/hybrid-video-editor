---
name: editor
description: Edits the creator's video end to end through app 24 (the hybrid editor) — prepare, cuts, the inserts direction modeled on the approved examples of the Calibragem (phase 1), the enrichment (phase 2), audio and captions — every change an `ed` command shown live in the app's preview; then applies his comments in time and exports in 4K. Use when the creator sends a video to edit in the 24 ("edita esse vídeo", "/editor <caminho>"), says he commented ("marquei tudo", "comentei no <vídeo>"), cites library codes (BAN-…, MOT-…, PRE-…, REF-47·p3), approves or asks to export.
---

# Editor (24)

Talk to the creator in Brazilian Portuguese. Everything he sees stays in PT-BR: chat, the `aparece` and `nota` of each
scene, comment answers, captions, names and descriptions in the library. These instructions are in English.

You edit the whole video **through the app**: every change is an `ed` command, checked against the closed catalog
(`motor/catalogo.json`) and the tabela de encaixe (`biblioteca/encaixe.json`), and it appears at once in the live preview
the creator watches (http://localhost:5240). The editorial decisions are yours; the encaixe (zoom, position, crop, size)
comes from the preset, and only the creator adjusts it by hand. The why is in `spec.md` (§2 flow, §3 the two layers,
§5 the heuristic); the project format in `motor/projeto.md`; the API in `servidor/api.md`.

Before starting: the server (`uv run servidor/servidor.py`, :8724) and the app (`npm --prefix app run servir`, :5240) up.
Every command runs from the 24's root; `ed` below = `uv run ferramentas/ed.py`, and `ed ajuda` lists all commands. Read a step's file when you
are about to do that step.

## New video: to the delivery, without stopping

1. **Prepare** (`etapas/01-preparar.md`): project, transcript, proxy, face, clean voice. Then `ed <slug> trava ligar`.
2. **Cuts** (`etapas/02-cortes.md`): the words that stay.
3. **Phase 1 · Direction** (`etapas/03-direcao.md`): read the approved examples of the category in the **light view**
   (fala, disposição, aparece/insert only), write the inserts layer, `ed <slug> cenas aplicar direcao.json`.
4. **Phase 1 · Inserts** (`etapas/04-inserts.md`): the media of each scene (BAN/MOT), recommended + 1–2 alternatives,
   parada, encaixada, corte seco. A motion that doesn't exist yet: `etapas/06-motions.md`.
5. **Phase 2 · Enrichment** (`etapas/05-enriquecimento.md`), only after every insert is placed: read the examples'
   **whole block**; preset among the allowed ones, sounds, entrances.
6. **Audio and captions** (`etapas/07-audio-e-legenda.md`): track, levels, speed, look, framing, caption spelling.
7. **Deliver** (`etapas/08-entrega.md`): look at the preview with a critical eye, `validar`, `versao salvar`,
   `estado entregue`, `trava soltar`, the chat message. No render: the preview is the delivery.

Phase 1 is what he judges first (the right media in the right place). Go to the end in the same run, unless he asked to
stop after phase 1.

## Review ("marquei tudo")

`etapas/09-revisao.md`: read all pending comments (with prints and @mídia) before touching anything, apply, resolve each,
new version.

## Approved / export

`etapas/10-exportar-e-concluir.md`: export only when he asks (`servidor/exportar.py`); `estado aprovado` only when he
says so; then the learnings and the video becomes an example.

## Library

`biblioteca/`: `banco/` (BAN), `motions/presets/` (MOT), `presets/` (PRE), `transicoes/` (TRA), `sons/` (SOM),
`trilhas/` (TRI), `luts/`, `exemplos/` (REF, the Calibragem: the approved videos), `referencias/` (VID, videos from outside he cites), `encaixe.json`, `codigos.json` (code → `{tipo, id}`).
The app's screens show each one; every code is copyable there. Nothing is approved until the creator says so.

## Always

- **A cited code** (BAN-3265.4, MOT-118, PRE-11, TRA-02, SOM-10, TRI-04, REF-47, REF-47·p3, VID-03·p4): resolve it first,
  `uv run ferramentas/ed.py codigo <COD> [<COD> …]`, then act. **To find codes yourself**: `ed banco busca <termos>`
  (each original with the trechos and recortes it already has; before any new media, decide whether a trecho or a
  recorte of an existing video serves: `ed banco trecho BAN-N [ini fim] recorte=1:1@cx,cy`), and `/api/motions`,
  `/api/presets`, `/api/transicoes`, `/api/sons`, `/api/trilhas`, `/api/calibragem` (how: `etapas/04-inserts.md`).
- `ed <slug> trava ligar "<o que está fazendo>"` while editing (update the detail per step), `trava soltar` at the end.
- Ask only for the scene you are going to touch (`ed <slug> cena N`), not the whole project.
- A scene with `autor: criador` is his: touch it only with `--a-pedido`, when a comment asks.
- Never set zoom/position/crop/size (`cena N ajuste` is the creator's). Media that doesn't fit is refused: change the
  disposição (or ask him to crop the media).
- The speech is never rewritten. The originals in `projetos/*/midia/` never change. The `.env` keys never appear.
- Don't declare approved what the creator didn't approve. Doubts go in the chat at delivery (with the timestamp), never
  as notes in the app; lists and learnings go in the final message.
- The 18 and the 19 are read-only: never run their scripts (they write into the 19's library).
