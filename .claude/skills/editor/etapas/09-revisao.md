# 09 · Review ("marquei tudo")

The creator comments in time in the app (each comment tied to a word, with pasted prints and @mídia) and may change
things by hand. Then he says so in the chat. Nothing is pasted: the work is the **open** comments.

```bash
uv run ferramentas/ed.py <slug> trava ligar "revisão"
uv run ferramentas/ed.py <slug> comentarios          # the open ones: id, word, text, prints, cited media
uv run ferramentas/ed.py <slug> pedidos              # the open Personalizado requests, one per scene
```

**Personalizado** (the Encaixe concept): the creator explains in a scene what he wants that no existing preset, motion or
layout does (a new motion, a different insert). Build it outside the scene (a new motion through `06-motions`, a new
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
| wrong or missing media, another alternative | `04-inserts.md` | `cena N midia`, `opcao` |
| preset, sound, entrance (transition) | `05-enriquecimento.md` | `cena N preset`, `som`, `entrada`; `transicoes` |
| motion | `06-motions.md` | `cena N motion` |
| track, volume, speed, look, captions | `07-audio-e-legenda.md` | `audio`, `velocidade`, `look`, `legenda` |

The fix must not create an error the principles in `03-direcao.md` already describe. Then `comentario <id> resolver` for
each one applied. A comment you didn't apply (a question, or you disagree): leave it open and answer in the chat.
⏳ not in the 24 yet: a written reply on the comment in the app (the 19's `revisao.py responder` is the model).

When he says something holds forever ("sempre", "nunca mais", "regra geral"), confirm the wording and put it in the
step's file right away.

## Close

Look again at what you changed (`08-entrega.md`, critical eye), then `validar` → `versao salvar "revisão N"` →
`estado entregue` → `trava soltar`. In the chat (3–5 lines, PT-BR): what changed, per comment in his words, the comments
left open and why, and any new question with its time.
