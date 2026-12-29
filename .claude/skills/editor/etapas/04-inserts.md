# 04 · Inserts (media, preset, zoom and sounds, in parallel)

The media of each scene and its enrichment are **one job**, done by several subagents at once, each on its own scenes.
You (the main agent) split, brief, **review everything they make** and send back what is bad. This is where the edit is
won or lost: the creator's complaint was media badly chosen, preset badly applied, zoom and encaixe wrong.

## 1. Split and launch

With the direction applied (`03-direcao.md`), fix first anything that changes scene numbers (split, join, move): the
numbers are frozen while the subagents work. Then cut the video into lots of 4 to 6 consecutive scenes, at a change of
subject, at most 5 at a time. A short video (up to ~8 scenes) takes 1 or 2 lots.

`ed <slug> trava ligar "inserts"`, then launch all of them **in one message**, in the background, on your own model
(choosing the media is the hard part, not a job for a smaller one). The prompt of each:

> Leia `.claude/skills/editor/etapas/04-subagente.md` (na raiz do app 24: <raiz>) e siga. Projeto `<slug>`, cenas
> `a-b`. O vídeo: <uma linha: assunto, categoria, público>. As REFs mais parecidas: <REF-…>. O que os vizinhos usam:
> <mídias e presets já decididos que não devem se repetir>. Atenção: <o que o criador pediu, se houver>.

## 2. The review (yours, never skipped)

As each lot comes back, don't trust the report: look.

```bash
uv run ferramentas/quadros.py <slug> a-b      # projetos/<slug>/quadros/c<N>.jpg: 1st frame · ⅓ · ⅔ · last frame
```

Read every strip and judge each scene against the speech:

- **Quality**: does it prove this sentence, at that moment? The real material, the best the bank has, or just the
  first that would do? Readable on a phone?
- **Encaixe**: nothing cut off or outside the frame, no empty band, the content not under the actor or the caption, the
  screen used in 9:16, the media in its own proportion.
- **Preset and zoom**: the movement fits the moment; the zoom lands on the detail the sentence names, or there is none.
- **Rules already learned**: `03-direcao.md` ("General principles"), `04-subagente.md`, `projetos/<slug>/aprendizados.md`.
- **Bugs**: black, white or loading 1st frame; a frame of another shot at the end; a motion that didn't draw; two
  backgrounds; caption together with lettering.

A scene that fails goes **back to the subagent that made it** (SendMessage: it has the context), with the scene, what is
wrong and what you expect, never just "melhore". It fixes, photographs and reports again; you look again. After 2 rounds, fix
it yourself or say it at delivery. Never deliver a scene you know is bad without saying so.

## 3. The whole video (only you see it)

When every lot has passed:

- **Repetition**: the same media twice, neighbouring scenes on the same preset, the same zoom again and again.
- **Splits and moves** the subagents asked for: now you may renumber.
- **Entrances**, below, over the whole video.
- `ed <slug> validar` with nothing missing, then `trava ligar "áudio e legenda"` and `07-audio-e-legenda.md`.

## Entrances (transitions)

The **corte seco is the default of every cut** (since 2026-12-21; the pair of dispositions no longer decides). A special
transition (an effect or a sound: `/api/transicoes`) goes only where the **text** asks for it, with a reason from
`biblioteca/transicoes/motivos.json` (fecha-ponto: a point closes and another opens · virada: the turn, the "mas" ·
revelacao: the reveal, the result · lista: a list item · cta: the CTA comes in). The creator's marked cuts of the examples
are the taste: before choosing, read `biblioteca/exemplos/transicoes-<categoria>.md` (Reels, Ad or VSL): the density at
the top (how many cuts, how many specials) and the marked cases grouped by reason, each with the sentence that leaves ‖
the one that comes in, the transition and the scene code (REF: the examples; VID: the references, marked by the creator).
Match the new video's cuts against those sentences, not against the dispositions. Keep the density close to theirs; never
two specials in a row. The file is rewritten at every mark in the Calibragem (tab Transições) and by
`uv run ferramentas/calibragem.py transicoes`.

`ed <slug> cena N entrada TRA-… <motivo>` (a special, with its reason) · `entrada -` (corte seco) · `entrada auto` (no
choice: also the corte seco). `ed <slug> transicoes` lists every cut. The sound of the transition: `cena N som transicao
SOM-…|-|padrao`. The creator does the same in the Editor's stage **04 Transições** (R plays the cut). The preview and the
export draw the effects and play the sounds.

## Decoration

Tarja (the post's text at the top in the first seconds), decorative highlight, ManyChat word, question box, overlaid
print. ⏳ not in the 24 yet: these elements (the 19's `render/src/elementos.ts` is the model). If the examples use one
at a similar moment, say at delivery where it would go.

## The actor

⏳ not in the 24 yet: the zoom on the actor in Full ator (`zoom_ator`/`camera` in the examples). Don't emulate it; the
actor's position and size in the disposições are the creator's (by hand in the app).

Then `trava ligar "áudio e legenda"` and `07-audio-e-legenda.md`.

## The name and tags of a bank item

Other agents find media by its `nome` and its tags, so both say what the media is, not where it came from. Every item
is born with them when it enters the bank (a capture, a download, a recording, a trecho, a crop), and step 10 checks
them again. An item without tags disappears from the Banco's tag tree: never leave one without.

- **type + subject**, in PT-BR, up to ~60 characters. The type: BRoll (a camera filming a screen or a person), Gravação
  de tela, Print, Motion / Motion 3D, Foto, Imagem, Vídeo (someone else's: an interview, an official film), Aula. The
  subject: the product, tool, project or person, and what it shows. E.g. `BRoll da interface 3D do LangClean`,
  `Print do Instagram da Asimov Academy (467K seguidores)`, `Motion 3D: notebook envia pedido aos servidores`.
- **No origin**: not the video, lead or scene it was made for (`FIA 18`, `lead 3 · p39`), no version, fps, resolution,
  crop or orientation (`em pé`, `9:16`: the `formato` field says it), no long sentences. All that goes in `descricao`.
- A trecho (`pai`) keeps its parent's subject and differs by what it shows.
- **Tags**: exactly 1 for now (rule of the creator, 2026-12-25), always `grupo/subgrupo` from this tree. When two
  fit, the first group in this order wins: motion · web · asimov · broll · projetos · ia · pessoas. Never a loose word, never the origin
  (the video or campaign it was made for), never the type alone (the name already says it).
  - `asimov/`: Asimov's own recordings and pages (classes, landing pages, certificates, community): aulas · hub ·
    trilhas (covers, formações, cursos) · prisma · ofertas · site. Stage, podcast and team footage is `broll/autoridade`
  - `ia/`: the creator's own recordings of AI tools: claude · chatgpt · gemini · agentes (computer use, browser use, official agent demos) · skills · dev (docs,
    frameworks) · voz · automacao (n8n) · empresas (other AI companies)
  - `projetos/`: the creator's own builds, the proof: agentes · interfaces · sites (sites he built for clients, e.g. the
    Sálvia) · design-systems · neo-stitch · neo-obsidian · editor · skills · testes
  - `web/`: everything from the web that isn't his: videos (YouTube, official demos and launch films of AI companies,
    other people's videos) · redes (posts and videos from X, Instagram, Facebook) · noticias (blogs, articles,
    announcements, the OpenAI function calling post) · sites (third-party sites, docs, GitHub) · mercado (jobs) ·
    sites-3d · sites-bonitos · ai-slop. His own (Asimov lives, his podcasts, his repos, AI videos he generated) stay
    in their group
  - `broll/`: any real support footage or photo (a camera filming, a real photo): rodrigo · aline · pessoas (anyone
    else) · telas (a screen or object filmed, no one in it: the trading desk, the books, the ASIMOV sign) · autoridade
    (stage, events, podcasts, the team). The creator's past (trading, Quantitas) lives here, not in a group of its own.
  - `pessoas/`: famosos · time-asimov (a Nadella interview is `web/videos`)
  - `motion/`: 3d · 2d · lettering
  Every new item follows this tree. If nothing fits, do not invent a tag: propose the new subgroup (or group) to the
  creator in the chat, with the items it would hold, and wait for his approval; until then the item takes the closest
  existing tag.
- **State**: every item is `aprovado`, `revisar` or `recusado` (the chip on the card). A new item enters as `revisar`;
  it becomes `aprovado` when the creator approves it in the app (or the video that uses it is approved). Never mark
  anything `aprovado` yourself; never use a `recusado` item.

## A clip that plays with its own sound (an interview, a speech)
When the creator says "let his video play, with the audio", the clip is not a scene insert (inserts are mute, under his
voice): it goes between two of his sentences, `ed <slug> cortes intercalar <last word before> BAN-… motion=MOT-156
nome=… cargo=… traducao='[{"ini": s, "texto": "…"}]'`. Cut a trecho of the speech itself (no half sentence at the ends);
foreign speech gets the PT-BR translation over the original caption (MOT-156; times in s from the clip start, one short
line each); the scene after it is usually him, full ator, commenting. Don't show the same person again right after.
