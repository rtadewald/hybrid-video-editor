# SPEC — Hybrid Video Editor (24)

Editor de vídeo local em que **o Claude edita o vídeo inteiro usando o app** e o criador revisa: assiste na prévia ao
vivo, comenta no tempo, e ajusta à mão o que for simples. Junta a estrutura do `18-harness-video-editor` (app com
prévia ao vivo, presets, transições, áudio, algoritmos) com o jeito do `19-agent-video-editor` (o agente edita tudo de
uma vez). As etapas do 18 voltam como abas do Editor (17/12): o Claude continua editando tudo de uma vez; as etapas são
onde o criador vê e ajusta cada camada.

Decidido com Rodrigo em 16–17/12/2026, em rodadas de perguntas (Q1–Q38). Legenda: ✅ decidido por Rodrigo ·
💡 proposta técnica (pode mudar sem nova aprovação, sem contrariar um ✅) · ⏳ em aberto.

Os projetos 18 e 19 são **só leitura**: copia-se código e ideias, nunca se mexe lá. O 19 segue editando os vídeos de
verdade, sem melhorias novas, até o 24 entregar o primeiro vídeo aprovado.

---

## 1. Por que existe

| | 18 · Harness | 19 · Agent | 24 · Hybrid |
|---|---|---|---|
| Quem edita | O criador, etapa por etapa; a IA rascunha | O Claude, tudo de uma vez | O Claude, tudo de uma vez, **pelo app** |
| Como se corrige | Clicando, na hora | Comentário → render → nova versão | Comentário no tempo **ou** clique, na hora |
| O que se vê | Prévia ao vivo | Só o vídeo renderizado | Prévia ao vivo; o MP4 só na exportação |
| Liberdade do agente no encaixe | — | Total (mais de dez parâmetros por insert) | Nenhuma: o encaixe vem de um catálogo fechado |

O que não funcionou no 19 e o 24 ataca: inserts mal encaixados, mídias sem sentido, zoom errado; nenhuma aprovação no
meio; ajuste pequeno custando um render; o projeto pesado em vídeo longo.

## 2. Decisões

### 2.1 Papéis

- ✅ **Todas as decisões editoriais são do Claude** (Claude Code, no terminal), pela skill do 24. O app não decide nada:
  mostra, deixa ajustar, valida e executa.
- ✅ **Nenhuma outra IA decide.** Ficam só dois serviços: o **ElevenLabs** (transcrição) e o **Gemini** (decompor
  vídeos de fora na Calibragem, porque ele assiste com o áudio). O Claude descreve as mídias do banco olhando os quadros.
- ✅ **Trava:** enquanto o Claude edita, o criador assiste e comenta, mas não edita.
- ✅ O que o criador muda à mão fica marcado como dele, e o Claude não mexe a menos que um comentário peça.

### 2.2 O fluxo de uma edição

✅ O mesmo do 19, usando o app. O Claude vai **até o fim sem parar**, em duas fases:

1. **Preparar:** proxy, transcrição, rosto, voz limpa.
2. **Cortes:** as palavras que ficam (o corpo e, se houver, os finais).
3. **Fase 1 · Inserts:** a direção de inserts (§3) e a mídia de cada cena, com alternativas. A mídia entra **parada,
   encaixada, em corte seco**. É a fase que importa: mídia certa no lugar certo.
4. **Fase 2 · Enriquecimento:** preset (como a mídia se mexe), sons de apoio, transições, áudio e legenda.
5. **Entrega:** a versão fica no app, **sem renderizar**. O criador assiste na prévia.
6. **Revisão:** comentários no tempo + ajustes à mão → o Claude aplica → nova versão.
7. **Exportar:** o MP4 4K sai quando o criador pedir, com o mesmo desenho da prévia.
8. **Concluir:** o vídeo aprovado vira exemplo da heurística (§5).

✅ Os passos de cada etapa estão na skill do 24 (`.claude/skills/editor/`: o `SKILL.md` curto e um `etapas/NN-*.md` por
etapa, no molde do 19), 17/12; a direção sai dos exemplos da Calibragem da categoria (sem guias por categoria). ⏳ Os
finos seguem sendo ajustados com o uso, etapa por etapa.

### 2.3 Catálogo fechado de encaixe

✅ O Claude escolhe **o conteúdo** (a mídia, o motion, que podem ser novos a cada vídeo) e **a disposição**. Ele **não
escolhe** zoom, posição, recorte nem tamanho: isso vem do preset, e só o criador ajusta à mão.

✅ **Disposições 9:16** (lista fechada; nova só com o criador):

| # | Disposição | O que é |
|---|---|---|
| 1 | Full ator | Só o ator |
| 2 | Dividida 50/50 | Insert em cima, ator embaixo |
| 3 | Dividida 70/30 | Insert em 70%, ator nos 30% de baixo |
| 4 | Caixa | Insert em tela cheia, ator numa caixa recortada |
| 5 | Canto | Insert em tela cheia, ator recortado no canto |
| 6 | Insert tela cheia | Sem o ator: a mídia ou o motion na tela toda (a Motion tela cheia entrou aqui em 20/12/2026) |
| 7 | Comentário | O card de comentário de seguidor com o ator ⏳ (confirmar se ainda se usa) |

✅ **16:9 é outro universo:** as suas disposições e os seus presets, definidos à parte (podem parecer com os do 9:16).

✅ **Tipos de insert** (lista fechada): gravação de tela nossa · vídeo oficial · vídeo da comunidade · página ou print ·
b-roll do criador · b-roll real (a tela encaixada numa tomada) · motion · lettering.

✅ **Tabela de encaixe** (a trava): para cada combinação *disposição + formato da mídia + quantas mídias*, a lista dos
presets permitidos e o padrão. O app aplica o padrão; o Claude só troca por outro da mesma linha. O Claude monta a
primeira versão a partir dos 18 presets aprovados do 19 e o criador revisa na tela de Presets antes do primeiro vídeo.

✅ **Mídia que não cabe é recusada.** Cada linha da tabela declara o formato que aceita. Nada de corte ou zoom
automático para fazer caber: troca-se a disposição ou recorta-se a mídia de propósito no Banco.

✅ **Motion novo** pode nascer durante a edição (cada vídeo pede algo), com a mesma lógica de desenho do 19 (HTML +
GSAP, campos preenchíveis). O que é fechado é como ele entra na tela.

### 2.4 Alternativas

✅ Toda cena cuja mídia vem de busca tem **a recomendada (já aplicada) e 1 ou 2 alternativas**, a um clique na prévia.
A alternativa pode ser outra mídia ou **outro conceito** (a recomendada é uma gravação de tela, a alternativa é um
motion). Onde a mídia é óbvia (uma gravação do criador, o vídeo oficial), só uma.

### 2.5 Revisão

- ✅ **Comentários no tempo**, visíveis numa trilha própria da linha do tempo, com **prints colados** e **@mídia** (o
  `@` abre o Banco). Sem desenho livre sobre o quadro. Na janela do Banco (o `@`, a troca e as opções de uma cena), soltar
  arquivos, ou o botão Subir, sobe vídeos e imagens ao banco (`POST /api/banco/enviar`, o próximo `BAN-`) e já os marca.
- ✅ Ficam salvos no projeto (JSON). O criador avisa no chat ("marquei tudo") e o Claude aplica. Sem botão que acorda o
  Claude.
- ✅ **À mão, no app:** trocar a mídia de um insert · trocar o preset · mudar a disposição · posição e tamanho do ator ·
  texto da legenda · transição · trilha e volumes · esticar ou mover uma cena. **Cortes palavra por palavra** ficam para
  a segunda leva.
- ✅ **Versão** = uma foto do projeto (JSON) a cada entrega do Claude, com os comentários presos a ela, mais o desfazer
  passo a passo. Voltar a uma versão é um clique.

### 2.6 Prévia e exportação

- ✅ **A prévia é a entrega.** O vídeo toca ao vivo no app, com inserts, presets, motions, transições, look, áudio e
  legenda, sem render.
- ✅ Presets e inserts são aplicados **em tempo real** na prévia.
- ✅ A exportação usa **o mesmo desenho da prévia**, para os dois nunca divergirem.
- ✅ Formatos: **9:16 e 16:9, de curtos a longos.** O formato do projeto já nasce pronto para os dois e para vídeo longo.
- ✅ O projeto tem de ser **leve**: não pesar a máquina do criador nem o trabalho do Claude.

### 2.7 Biblioteca

- ✅ O 24 tem **a sua própria biblioteca**, importada do 19: banco (27 GB), motions (131), presets (18), transições (7),
  sons (50), trilhas (39) e LUTs (4). 💡 Importada como clones do APFS (`cp -c`): não ocupa disco até um lado mudar.
- ✅ A lógica de **buscar e limpar inserts** é a do 19 (ordem das fontes, gravação própria, captura de site, trechos,
  aviso de corte de cena, descrição e tags).
- ✅ As referências da Calibragem (23 GB) entram depois, quando a heurística estiver definida.

### 2.8 Escopo

- ✅ **Primeiro marco:** um Reels 9:16 curto de ponta a ponta (o Claude edita pelo app, o criador assiste, comenta,
  ajusta e exporta), com **b-rolls reais** e **CTAs** (as saídas com vários finais; os CTAs são projetos de uma
  categoria própria, como no 19).
- ✅ **Segundo marco:** 16:9 e vídeo longo.
- ✅ Ficam no 19 até pedido: carrossel, animações, publicar.
- ✅ **Ambiente separado:** o 24 roda sozinho, com as suas skills (o editor reescrito e os b-rolls reais portados).

## 3. A direção em duas camadas

✅ A direção de um vídeo são dois registros, presos aos mesmos números de cena.

**Inserts** (o que o Claude escreve e monta primeiro; o que o criador julga na fase 1):

```
#1 [Dividida 70/30 · vídeo oficial: o agente abre o Mail e escreve o e-mail sozinho]
"A OpenAI acabou de lançar uma IA que usa o seu computador mais rápido do que você."

#2 [Full ator]
"O nome dela é"

#3 [Insert tela cheia · lettering: «Skydive»]
"Skydive."
```

Cada cena diz: a **disposição**, o **tipo de insert**, **o que aparece** e **a fala**. Lettering e elementos que carregam
conteúdo (o nome da ferramenta, a pergunta do seguidor) são desta camada.

**Enriquecimento** (só depois dos inserts):

```
#1 preset: PRE-07 Vitrine · entrada: corte seco · sons: —
#3 preset: lettering-palavras · sons: clique em "Skydive"
#11 preset: grade 3x3 · entrada: TRA-04 zoom in · sons: whoosh baixo
```

Tarja e destaque decorativo são desta camada.

## 4. As telas

✅ Nove, no primeiro marco: **Projetos · Editor · Banco · Presets · Motions · Transições · Sons** (com as Trilhas) **·
Calibragem · Lixeira.**

**Editor** (a principal; 17/12: cada etapa com a disposição dela, a do 18):

- ✅ em cima, as **etapas em abas**: Pré-processamento (a Transcrição, os Cortes e o Ajuste do 18 juntos, como lá) ·
  Direção · Inserts · Transições · Áudio · Legenda; à direita, desfazer, versões e Exportar. O vídeo (9:16, com tocar,
  tempo, barra, velocidade, tela cheia) está em todas;
- ✅ **Pré-processamento**, sem linha do tempo: à esquerda a **linha vertical do bruto** (a onda, as palavras e os cortes
  hachurados, de cima para baixo; zoom; "Cortar trecho" arrastando na onda; ✕ devolve um corte; o Roteiro com o que
  saiu riscado; as **alças** nas pontas de cada corte, como no 18: arrastar move a ponta, focada ↑/↓ andam 10 ms, ⇧ 1 ms,
  ⌥ 50 ms; a ponta acertada à mão vai para `cortes.json` `bordas` e vale por cima da automática enquanto a palavra for
  ponta de um trecho, `ed cortes borda <palavra> inicio|fim <s|->`. A alça pega a borda toda e anda livre: passar do
  meio de uma palavra corta a palavra (para dentro do corte, devolve), e chegar a outro corte junta os dois; as cenas
  seguem o que fica: começam e acabam numa palavra mantida, a que perde todas sai e as devolvidas entram na de antes); no meio o vídeo e o **detalhe** da palavra ou do
  corte em ms (ouvir, ouvir a emenda, tirar, devolver; a ponta ajustada à mão, com o automático e Restaurar);
  à direita **velocidade**, **look** (LUT, intensidade, vinheta) e **enquadramento** (só quando o bruto vem deitado);
- ✅ **Direção**, sem linha do tempo: à esquerda a **linha vertical das cenas** (a fala, os blocos na cor da disposição,
  a troca entre cenas arrastável até o começo de uma palavra); no meio o vídeo; à direita a cena (a fala, disposição,
  insert, o que aparece, dividir, juntar) e os Comentários; o botão direito numa palavra da lista corta a cena antes
  dela (a de depois nasce na mesma disposição, sem a mídia; vale também para o S e o Dividir);
- ✅ **Inserts** (desenho de Rodrigo): o vídeo à esquerda e o **painel da cena** em três colunas: **Opções** (as
  miniaturas), **Encaixe** (disposição e preset em pílulas, posição e tamanho do ator) e **Comentários**;
- ✅ **Transições**: as entradas da cena (os cartões com o vídeo de cada uma, o escolhido com o anel verde; R mostra o
  corte) | o vídeo | Comentários; **Áudio**: a voz (a limpeza, só leitura) e a trilha (ouvir sozinha) | o vídeo | o
  **mixer** (ator, sons, transições, trilha em dB; mudo) e Comentários; **Legenda**: ligada, o ritmo (palavra ou frase)
  e a palavra sob a agulha (mudar, esconder, voltar) | o vídeo | Comentários;
- ✅ nessas quatro, embaixo, a **linha do tempo** com as faixas da etapa (Comentários e Cenas, mais Fala/Sons/Trilha nos
  Inserts, Entradas nas Transições, Voz/Sons/Trilha no Áudio, os blocos na Legenda) e os atalhos acima dela;
- ✅ **atalhos** (o ? da linha do tempo, e no Pré o da linha do bruto, lista os da etapa): Espaço toca · ←/→ um quadro
  (no Pré-processamento, 0,5 s; com ⇧, 5 s; com ⌥, 10 ms) · ⇧←/→ cena · R repete a cena ·
  C comenta · F tela cheia · ⌘Z desfaz · ⌘B recolhe a lateral · E ouve a próxima emenda · S divide e ⌫ junta (Direção)
  · Esc fecha o menu ou sai do corte. Num campo de texto as teclas são do campo; num slider, as setas são dele.
- ⏳ Ainda não: a LUT e os faders de sons/transições na prévia, ducking da trilha, trocar limpeza/timbre pelo app, bordas
  dos cortes em ms, juntar/separar blocos da legenda.

⏳ A UX do Editor ainda não está ideal (Rodrigo, 17/12): o que vale é o **design system**; a tela será refinada no uso.

## 5. A heurística (como o 24 aprende)

✅ Cada vídeo aprovado vira um exemplo, cena por cena, guardando tudo:

```
#4 [Dividida 70/30 · vídeo oficial: BAN-110, o agente abre o Mail]
    preset: PRE-07 · sons: clique em "digitando" · entrada: corte seco
    trocado de: Alternativa 1 (motion de lista)
"Basta você falar o que quer, que ela já sai usando o seu computador."
```

- ✅ **Duas vistas do mesmo exemplo.** Na direção de inserts, o Claude lê só a fala, a disposição e o insert. No
  enriquecimento, lê o bloco inteiro. Assim a direção não recebe sujeira.
- ✅ **A tabela de encaixe é a trava; a heurística é o gosto**: ela diz qual dos presets permitidos escolher.
- ✅ **As trocas entram no exemplo**: quando o criador troca a recomendada por uma alternativa, ou muda o preset à mão, o
  exemplo guarda a escolha final e marca "trocado de X".
- ✅ Os vídeos feitos no 24 não precisam de decomposição: o projeto já é o exemplo. Vídeos de fora continuam passando
  pela Calibragem (Gemini).
- ✅ Primeiros exemplos, convertidos do 19 (escolha de Rodrigo, 17/12), em duas categorias: **VSL** (VSL FID 10, VSL
  FIA 18 · Lead 4) e **Reels/Ad** (48_image_to_html_Manychat, Eu errei, Skill do Karpathy). O Skydive A fica de fora:
  é o vídeo de teste do 24 e serve de gabarito para comparar. Na conversão, a tela dividida do 19 vira a 50/50 (a 70/30
  foi recusada), a caixa e o recorte embaixo viram `caixa` e `canto`, e o card de seguidor vira `comentario`.
- ✅ A heurística melhora com o tempo, a cada vídeo aprovado.
- ✅ **Transições pelo contexto, não pelo par** (Rodrigo, 21/12): o corte seco é o padrão de todo corte; as transições
  especiais (com efeito ou som) entram onde o texto pede — fecha um ponto e abre outro, virada, revelação, item de
  lista, entrada do CTA (os motivos, `biblioteca/transicoes/motivos.json`). O criador marca os cortes especiais dos
  exemplos na Calibragem (aba Transições do exemplo: a fala corrida, um traço em cada corte seco e um chip em cada
  especial; o campo `transicao: {codigo, motivo}` da cena); as das Referências vieram pré-marcadas do texto da análise.
  Cada marca reescreve `biblioteca/exemplos/transicoes-<categoria>.md` (a densidade e os casos por motivo), que a
  direção lê antes de marcar as especiais com o motivo (`ed cena N entrada TRA-… <motivo>`; no Editor, um chip na troca
  entre cenas). As favoritas por par (a cadeia do 18) saíram do algoritmo.

## 6. Design

- ✅ Processo: referência → propostas no Neo Stitch → `img2html` → aprovado → `extract-ds` → **design system** → as
  telas seguem o design system (não uma tela específica).
- ✅ **Visual: o design system v2** (`ds/`, 2026-12-17): tirado da tela A2 do Editor (EDT-032, as duas referências
  Orra misturadas). Fundo em degradê vertical em duas luzes; painéis foscos de um nível; grafite para o trilho e o que
  está ativo; título grande em semibold (preto + cinza). Testamos depois a janela de vidro da EDT-062 e voltamos a ele.
- ✅ **Tema escuro, o padrão do app** (`ds/escuro/`, 17/12, da tela EDT-083 do Neo Stitch): carvão quase preto com
  grade de pontos, painéis foscos, **um só painel de vidro fumê com brilho vermelho por tela** (a cena em edição), o
  escolhido em **cobre** (no escuro o cobre faz o papel do verde; o laranja fica nos pontos e marcos); Urbanist,
  título fino (300) e rótulos médios (500).
- ✅ **Versão clara desse design** (pedido do Rodrigo, 17/12): o mesmo desenho em papel quente, com pontos escuros,
  painéis brancos foscos e a cena num fosco branco com o brilho cobre. No app é `app/src/tema.css`: o desenho mora em
  `.neo` e só lê tokens; `<html class="neo escuro">` ou `<html class="neo clara">` dão os valores.
- ✅ **Seletor de temas** (17/12): o botão ao lado de recolher a lateral abre os temas já feitos (Escuro, Claro e o
  Claro v2, o primeiro, sem classe), guardado no navegador (`app/src/tema.ts`). Tema novo entra na lista de lá.
- ✅ **Design system das duas luzes** (18/12): `ds/escuro/` tem o seletor Escuro | Claro no topo (a Overview e os
  componentes trocam juntos). Cadastrado no Neo Stitch como **EDT-095** (projeto editor-24, saindo da EDT-083).
- ✅ **Acentos que marcam, não enfeitam** (17/12; os cartões em degradê com números saíram): **laranja** = onde se está
  (a etapa ativa, a cena e a palavra sob a agulha, a agulha, o comentário pendente, o Claude editando); **verde** = o
  que está escolhido ou feito (a opção escolhida, a entrada escolhida, o comentário aplicado, o que o criador mudou).
- ✅ **Navegação** (17/12, referência Orra): à esquerda, uma **lateral grafite**, aberta por padrão (⌘B recolhe), com
  Projetos · Editor (e embaixo dele os projetos abertos) · Banco · Presets · Motions · Transições · Sons · Calibragem ·
  Lixeira, e o estado do Claude no pé. O que é de dentro de uma página vai em **abas no topo dela** (as etapas do
  Editor, os filtros das bibliotecas). Sem título grande nas páginas. As telas são desenhadas pelo Rodrigo.
- ✅ **Entrada animada:** ao abrir uma tela, os blocos surgem um de cada vez (fade leve), e o que mora dentro deles em
  cascata curta.
- 💡 Todas as cores são variáveis desde o primeiro dia.

## 7. Arquitetura (💡 proposta)

```
24-hybrid-video-editor/
  spec.md            este arquivo
  AGENTS.md          regras de trabalho
  .claude/skills/    a skill do editor (reescrita, curta) e a dos b-rolls reais
  motor/             Python: preparar, cortes, áudio, look, rosto, exportação (portados do 18 e do 19)
  servidor/          a API local: lê e grava o projeto, valida cada comando, avisa o app das mudanças
  app/               a interface (as nove telas e a prévia ao vivo)
  ds/                o design system
  ferramentas/       a linha de comando do Claude (`ed`)
  biblioteca/        fora do git
  projetos/          fora do git
```

**O projeto em disco**, em arquivos pequenos para que nem o app nem o Claude carreguem tudo:

| Arquivo | O que guarda | Muda quando |
|---|---|---|
| `projeto.json` | nome, formato, saída, look, áudio, estado, trava | raramente |
| `palavras.json` | a transcrição, com os IDs das palavras | nunca, depois de preparar |
| `cortes.json` | os clipes que ficam | nos cortes |
| `cenas.json` | as cenas: palavras, disposição, tipo, opções (recomendada + alternativas), encaixe, enriquecimento, autor | na edição |
| `legenda.json` | os ajustes de texto | na legenda |
| `comentarios.json` | os comentários no tempo, com anexos e @mídia | na revisão |
| `versoes/vN.json` | a foto dos arquivos acima em cada entrega | a cada entrega |
| `historico.jsonl` | uma linha por comando aplicado (para desfazer) | a cada comando |

- **Tudo preso às palavras** (IDs da transcrição), nunca a segundos. Os tempos são sempre calculados.
- **O Claude opera por comandos** (`ed cena ver 4`, `ed cena midia 4 BAN-110`, `ed cena disposicao 4 dividida-70-30`):
  cada um é validado contra o catálogo e a tabela de encaixe, aparece no app na hora e entra no histórico. Ele pede só a
  cena que vai mexer.
- **Prévia:** um vídeo só tocando o proxy 720p, com as camadas desenhadas pelo navegador por cima (a base é o player do
  18 e a página de render do 19). Só a cena sob a agulha fica montada.
- **Exportação:** a mesma página da prévia, fotografada quadro a quadro, mais uma passada do ffmpeg (o caminho do 19,
  com os caches).

**O que se porta** (código sem IA, já medido e corrigido): colar o corte no silêncio · câmera que segue o rosto ·
recorte da pessoa · LUT e vinheta · cadeia de áudio (limpeza, ducking, −14 LUFS) · transições · legenda · a matemática
dos presets e das disposições · o render · o banco (adicionar, trecho, recorte, corte de cena, estados).

**O que nasce novo:** a interface, o formato do projeto, a linha de comando, a tabela de encaixe, as alternativas, a
heurística em duas vistas, a skill.

## 8. Ordem de construção

1. **Fundação:** a pasta, este spec, o design system, o esqueleto do app com as nove telas navegáveis. *(feito)*
2. **Motor:** biblioteca importada, preparar, cortes, o formato do projeto, a linha de comando. *(feito)*
3. **Prévia ao vivo:** o ator, as disposições, os inserts parados, a legenda, o áudio. *(feito, 17/12; falta a máscara
   do ator no Canto)*
4. **Fase 1 de ponta a ponta:** direção de inserts, alternativas, tabela de encaixe, a tela do Editor de verdade.
   *(app e servidor feitos, 17/12: a tabela tem a 1ª versão, 42 linhas, a revisar na tela de Presets; falta um vídeo
   real editado pela skill)*
5. **Fase 2:** presets em tempo real, sons, transições. *(presets e sons na prévia; faltam as transições e a LUT)*
6. **Revisão:** comentários no tempo, prints, @mídia, edição à mão, versões, trava. *(feito, 17/12: na mão, por ora,
   opção, disposição e preset; o resto da lista do §2.5 vem com o uso)*
7. **Exportação 4K**, saídas e CTAs, b-rolls reais. *(a exportação 4K existe, 17/12; saídas, CTAs e b-rolls reais
   não)*
8. **Heurística e Calibragem.**
9. **Segundo marco:** 16:9 e vídeo longo.

Cada fase termina com o criador avaliando. Não se declara aprovado o que ele não aprovou.

## 9. Em aberto

- Os passos finos de cada etapa da edição.
- As disposições e os presets do 16:9.
- A disposição "Comentário" continua?
- Qual vídeo é "o img2html" nos primeiros exemplos.
- A UX final do Editor.
