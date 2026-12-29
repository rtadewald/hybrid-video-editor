# 09 · Review ("marquei tudo", "revisa os comentários")

The creator comments in time in the app (each comment tied to a word, with pasted prints and @mídia) and may change
things by hand. Then he says so in the chat. Nothing is pasted: the work is the **open** comments.

Each comment has one of four states, shown in the app as filters, badges and timeline dots: **aberto** (orange: his,
waiting for you), **revisão** (blue: you fixed it and answered; he hasn't judged it yet), **aprovado** (green: he
accepted it; done, don't touch it again) and **recusado** (amber, ♻️: your fix didn't work, it is open for you again).

```bash
uv run ferramentas/ed.py <slug> trava ligar "revisão"
uv run ferramentas/ed.py <slug> comentarios          # the open ones (aberto and recusado): id, [refazer · antes: …] or [editando], word, text, prints, cited media
uv run ferramentas/ed.py <slug> pedidos              # the open Personalizado requests, one per scene
```

**Personalizado** (the Encaixe concept; route 2 of the three routes in `SKILL.md`): the creator explains in a scene what
he wants that no existing preset, motion or layout does (a new motion, a different insert). When what he asks is a new
way for media to move (not a one-off piece), it's route 3: propose a new preset first. Build it outside the scene (a new motion through `06-motions`, a new
variation in `motor/catalogo.json` with `"personalizado": true`, which shows up as a variation of Personalizado in the
app), apply it to the scene, then `ed <slug> pedidos feito N`. The follower comment card (Caixinha) is the first one.

## First: read everything and plan

1. **Open the attachments**: each print in `projetos/<slug>/comentarios/` (read the image); a video, pull a few frames
   with ffmpeg. **Resolve every cited code** (pasted from the app, or `@BAN-111 @MOT-07`): `ed codigo <COD> …` — it is the
   exact media, motion, preset, transition, track, sound or example scene he means. Several @ in one comment are the
   options he points to for that spot. "Faz como no REF-47·p3": copy that scene's solution (`ed codigo` shows it).
2. **Read all open comments before touching anything**: some apply to the whole video ("ocupa a tela", "menos de 60 s")
   and change what the others ask.
3. **Plan, short**: what changes in the whole video, what each comment asks, where else the same request applies (a
   comment about a kind of error is about every scene with that error), the order (what changes timings first — cuts —
   before the rest).
4. **Look at what he changed by hand** (`ed <slug> historico 30`, lines with `autor: criador`; scenes with
   `autor: criador`): those are his. Touch them only with `--a-pedido`, when a comment asks.

## Apply

Comments are tied to a word: use the word's ID, not the second. Each kind of request goes by its step:

| asks about | step | commands |
|---|---|---|
| speech (cut, restore, repetition) | `02-cortes.md` | `cortes tirar` / `manter` |
| disposição, what appears, scene boundaries | `03-direcao.md` | `cena N disposicao`, `aparece`, `inicio`, `dividir`, `juntar` |
| wrong or missing media, another alternative | `04-subagente.md` | `cena N midia`, `opcao` |
| preset, sound, entrance (transition) | `04-subagente.md` (preset, sound), `04-inserts.md` (entrance) | `cena N preset`, `som`, `entrada`; `transicoes` |
| motion | `06-motions.md` | `cena N motion` |
| track, volume, speed, look, captions | `07-audio-e-legenda.md` | `audio`, `velocidade`, `look`, `legenda` |

`comentario <id>[,<id>…] pegar` shows "Claude editando" on it in the app while you work on it (optional, for long ones).

The fix must not create an error the principles in `03-direcao.md` already describe. When one is done, `comentario <id>
resolver "<what changed, one short sentence>"`: it goes to **revisão** with your answer under it. A comment you didn't
apply (a question, or you disagree): leave it open (`comentario <id> soltar` if you had taken it) and answer in the chat.

A **recusado** comment (`[refazer · antes: <your previous answer>]` in `comentarios`) means your fix didn't work: read
the comment again (why it didn't work is the last line of the text, after `♻️`, when he wrote it), redo it differently, resolve it again (it goes back to
revisão) and log the miss in `aprendizados.md`.

**Log what each comment taught you, at the moment you resolve it** (rule of the creator, 2026-12-23). When the comment
exposes an error of yours (not a new taste of his: that one is logged too, marked "gosto"), append one line to
`projetos/<slug>/aprendizados.md` (create it with a `# Aprendizados · <slug>` title):

```
- 2026-12-23 · k153 · gravação · <what went wrong> → causa: <why it happened> → regra: <what would have prevented it>
```

Areas: `gravação` (screen recordings and captures made for inserts: speed, login, cluttered page, crop, legibility,
what is on screen), `insert` (choice of media), `motion`, `preset`, `cortes`, `audio`, `legenda`, `ferramenta` (a defect
of a script or the app). Errors you catch yourself during the work go in too. A comment that repeats an error already in
the log: add the comment id to that line and mark it `(repetido)`: a repeated error is the strongest sign the skill
must change. This file is the raw material of the learnings when the video closes (`10-exportar-e-concluir.md`); it
never replaces asking him before writing a rule into the skill.

When he says something holds forever ("sempre", "nunca mais", "regra geral"), confirm the wording and put it in the
step's file right away.

## Close

Look again at what you changed (`08-entrega.md`, critical eye), then `estado entregue` → `trava soltar`. In the chat
(3–5 lines, PT-BR): what changed, per comment in his words, the comments left open and why, and any new question with
its time.
