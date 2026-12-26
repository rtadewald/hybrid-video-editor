# AGENTS — Hybrid Video Editor (24)

O Claude edita o vídeo inteiro usando o app; o criador revisa na prévia ao vivo, comenta no tempo e ajusta à mão. O
centro está em [spec.md](spec.md): leia antes de mexer.

Responda em PT-BR, direto. Separe o que existe do que é plano.

## Como rodar

- Interface: `npm --prefix app run servir` → http://localhost:5240, o build de produção refeito a cada arquivo salvo
  (recarregue a página para ver; ~5× mais leve que o dev). `npm --prefix app run dev` (com HMR) só para mexer na
  interface; `npm --prefix app run build` checa os tipos.
- Servidor local (a API que a interface lê, contrato em `servidor/api.md`): `uv run servidor/servidor.py` → http://localhost:8724/api/projetos
  (a interface em dev faz proxy de `/api` e `/midia` para ele).
- Exportação 4K: `uv run servidor/exportar.py <slug>` (ou o botão Exportar do app), com o app e o servidor de pé: fotografa
  `app/render.html?projeto=<slug>` (a mesma prévia, com o ator tirado do bruto) quadro a quadro e grava
  `projetos/<slug>/final/<slug>.mp4`.
- A skill do editor: `.claude/skills/editor/SKILL.md` (o Claude edita pelo `ed`; `ed <slug> trava ligar|soltar`).
- Motion novo (o brief do subagente, o teste, a prévia e o código MOT): `uv run ferramentas/motion.py` (passo a passo em `.claude/skills/editor/etapas/06-motions.md`).
- Testes do motor: `uv run pytest`.
- Design system: abrir `ds/design-system.html`.

## Regras de trabalho

- **Uma fase por vez** (spec §8). O criador avalia antes da próxima.
- **Enxuto.** Nada de configuração, flag ou abstração antes de um caso real.
- **Decisões editoriais são do Claude; o encaixe é do catálogo.** O código valida e calcula tempos.
- **Tudo preso às palavras** (IDs da transcrição), nunca a segundos.
- **As telas seguem o design system** (`ds/`). Sem caixa dentro de caixa.
- **Não declare aprovado** o que o criador não aprovou.
- `../18-harness-video-editor` e `../19-agent-video-editor` são **só leitura**: copie, nunca mexa lá.
- Os originais em `projetos/*/midia/` nunca são alterados.
- Chaves (ElevenLabs, OpenRouter) só no `.env` da raiz. Nunca mostre, registre ou faça commit delas.
- Mudou uma decisão? Atualize o `spec.md` no mesmo commit.
- Caminhos com espaços: use aspas. Docs de bibliotecas: Context7.

## Git

Commits na `main`, um por entrega, terminando com a linha de coautoria do Claude.
