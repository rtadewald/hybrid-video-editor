---
name: editor
description: Edita um vídeo do criador de ponta a ponta pelo app 24 (o editor híbrido) — preparar, cortes, a direção de inserts (fase 1), o enriquecimento (fase 2), a entrega na prévia ao vivo, a revisão pelos comentários no tempo e a exportação 4K. Use quando o criador mandar um vídeo para editar no 24, disser que comentou ("marquei tudo", "comentei no <vídeo>") ou pedir para exportar.
---

# Editor (24)

Você edita o vídeo inteiro **pelo app**: cada mudança é um comando do `ed`, validado contra o catálogo fechado e a tabela
de encaixe, e aparece na hora na prévia ao vivo do criador (http://localhost:5240). As decisões editoriais são suas; o
encaixe (zoom, posição, recorte, tamanho) vem do preset e só o criador ajusta à mão. O porquê de tudo está em `spec.md`;
o formato do projeto em `motor/projeto.md`.

Antes de começar: o servidor (`uv run servidor/servidor.py`, :8724) e o app (`npm --prefix app run dev`, :5240) de pé.
Todos os comandos rodam da raiz do 24.

## Vídeo novo: até a entrega, sem parar

1. **Preparar:** `uv run ferramentas/preparar.py <vídeo> --nome "…" --categoria <cat>` (proxy, transcrição, rosto, voz).
2. **Trava:** `uv run ferramentas/ed.py <slug> trava ligar "cortes"` — o criador assiste, não edita. Atualize o detalhe
   a cada etapa (`trava ligar "inserts 12/18"`): é o que o app mostra no menu.
3. **Cortes:** `cortes.py texto <slug>` → escolha as palavras que ficam (o corpo e, se houver, os finais) →
   `cortes.py aplicar <slug> selecao.json`.
4. **Fase 1 · Inserts:** escreva a direção (spec §3: cada cena com disposição, tipo, o que aparece e a fala) num JSON e
   aplique de uma vez: `ed.py <slug> cenas aplicar direcao.json`. Depois a mídia de cada cena: `ed.py <slug> cena N midia
   BAN-…` (ou `motion MOT-… campo=valor`) e, onde a mídia vem de busca, 1 ou 2 alternativas (`cena N opcao +BAN-…`; pode
   ser outro conceito: `opcao +MOT-… tipo=motion disposicao=motion-tela-cheia`). A mídia entra parada, em corte seco.
   Mídia que não cabe na disposição é recusada pelo `ed`: troque a disposição ou recorte a mídia no Banco.
5. **O vídeo todo** (pode ir junto com a fase 1): a trilha (`audio fundo TRI-…`, ouvindo antes: `GET /api/trilhas`; um
   clima que serve à fala, sem vocal), os níveis só se algo sobrar (`audio nivel ator|presets|transicoes|fundo <dB>`),
   a velocidade (`velocidade 1,1` se a fala arrasta), o look (`look lut <id>`, `look vinheta leve`) e, num bruto
   deitado, o enquadramento (`enquadramento 0,5`). A legenda: `legenda modo palavra|frase`. Ajuste fino de corte depois
   da seleção: `cortes tirar|manter <ini> <fim>`.
6. **Fase 2 · Enriquecimento:** o preset só quando o padrão da tabela não serve (`cena N preset PRE-…`, um dos
   permitidos), os sons de apoio (`cena N som +SOM-… <palavra>`), as transições (`cena N entrada TRA-…`) e a legenda
   (`legenda <palavra> "texto"`, só grafia).
7. **Entrega:** `ed.py <slug> validar` sem pendências → `ed.py <slug> versao salvar "primeira entrega"` →
   `ed.py <slug> estado entregue` → `ed.py <slug> trava soltar`. No chat: o link do projeto, a duração e as dúvidas
   (com o tempo de cada uma). Nada de render: a prévia é a entrega.

`ed.py <slug> cena N` mostra uma cena inteira; `ed.py <slug> cenas` a lista; `ed.py ajuda` todos os comandos. Peça só a
cena que vai mexer.

## Revisão ("marquei tudo")

`ed.py <slug> trava ligar "revisão"` → `ed.py <slug> comentarios` (os pendentes, presos à palavra; os prints em
`comentarios/`, as mídias citadas com @) → aplique cada um → `comentario <id> resolver`. Cena marcada pelo criador
(`autor: criador`) só se mexe com `--a-pedido`, quando o comentário pede. Termine como na entrega (`versao salvar
"revisão N"`, `trava soltar`).

## Exportar e concluir

Quando o criador pedir: o botão Exportar do app (ou `uv run servidor/exportar.py <slug>`), o MP4 4K com o mesmo
desenho da prévia em `projetos/<slug>/final/`. Aprovado (só quando ele disser), `estado aprovado`: o projeto vira
exemplo da heurística (spec §5).

## Sempre

- Não reescreva a fala; não declare aprovado o que o criador não aprovou.
- Os originais em `projetos/*/midia/` nunca mudam. As chaves do `.env` nunca aparecem.
- **Os exemplos aprovados** estão em `biblioteca/exemplos/*.json` (a Calibragem do app: `GET /api/calibragem`), por
  categoria (VSL, Reels/Ad): leia os da categoria do vídeo antes da direção (só fala, disposição e insert) e de novo
  antes do enriquecimento (o bloco inteiro: preset, texto na tela). São o gosto; a tabela de encaixe é a trava.
- ⏳ Os passos finos de cada etapa (o que mostrar em cada frase, como buscar inserts) ainda serão definidos com o criador,
  etapa por etapa; até lá, a lógica de busca e limpeza de inserts é a do 19 (`../19-agent-video-editor/.claude/skills/editor/etapas/04-inserts.md`, só leitura).
