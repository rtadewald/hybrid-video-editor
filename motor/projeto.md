# O projeto em disco

Um projeto por pasta, `projetos/<slug>/`, em arquivos pequenos: o app e o Claude leem só o que precisam. Quem lê,
valida e grava é `motor/projeto.py`; as listas fechadas (disposições, estados, autores) moram em
`motor/catalogo.json`; os códigos (BAN, MOT, PRE, TRA, SOM, TRI) em `biblioteca/codigos.json`.

**Tudo depois dos cortes é preso a IDs de palavra.** Segundos só existem em `palavras.json` e nos clipes de
`cortes.json` (tempo do bruto). O tempo do vídeo editado é sempre calculado (`projeto.Tempo`): a cena começa na sua
primeira palavra e vai até a seguinte começar.

| Arquivo | O que guarda | Quem grava |
|---|---|---|
| `projeto.json` | nome, formato, saída, fontes, look, áudio, estado, trava | `preparar.py`; `ed estado` |
| `palavras.json` | a transcrição com os IDs e os silêncios do áudio | `preparar.py` (depois, nunca muda) |
| `cortes.json` | as faixas que ficam e os clipes montados | `cortes.py aplicar` |
| `cenas.json` | as cenas | `ed cenas aplicar`, `ed cena N …` |
| `legenda.json` | os ajustes de texto, por palavra | `ed legenda` |
| `comentarios.json` | os comentários no tempo (presos a uma palavra) | o app (fase 6); `ed comentario … resolver` |
| `versoes/vN.json` | a foto de todos os de cima, menos as palavras | `ed versao salvar` |
| `historico.jsonl` | uma linha por comando aplicado | todo comando que muda algo |
| `midia/` | o bruto clonado, `proxy/f1.mp4`, `rosto/f1.json`, `voz/f1_leve.wav`, `audio.wav` | `preparar.py` |
| `comentarios/` | os anexos dos comentários (`<id>-<k>.<ext>`) | o servidor |
| `capa.jpg` · `exportacao.json` | um quadro para a lista de projetos · o progresso da exportação | o servidor · `servidor/exportar.py` |

## projeto.json

```json
{"versao_formato": 1, "id": "skydive", "nome": "Skydive", "criado_em": "2026-12-17T10:26:00", "categoria": "facecam", "estilo": "facecam",
 "formato": "9:16", "saida": {"largura": 1080, "altura": 1920},
 "fontes": [{"id": "f1", "papel": "bruto", "arquivo": "midia/bruto.mp4", "proxy": "midia/proxy/f1.mp4",
             "rosto": "midia/rosto/f1.json", "duracao": 37.424, "largura": 1080, "altura": 1920, "fps": "30/1"}],
 "enquadramento": {"x": 0.5}, "look": {"lut": null, "intensidade": 1, "vinheta": "leve", "nitidez": "leve"},
 "velocidade": 1.0,
 "audio": {"voz": {"limpeza": "leve", "timbre": "encorpada"}, "nivel_voz": {"fonte": "f1", "db": -10.1},
           "voz_lufs": {"f1_leve": -15.2}, "fundo": null, "fundo_mudo": false, "niveis": {"ator": 0, "presets": 0, "transicoes": 0, "fundo": 0}},
 "legenda": {"ligada": true, "modo": "palavra"},
 "estado": "cortado", "trava": null}
```

- `formato`: `9:16` ou `16:9` (o 16:9 já é aceito, mas ainda não tem disposições: nenhuma cena passa).
- `estado`: preparado → cortado → inserts → enriquecimento → entregue → aprovado.
- `audio.trocas` (opcional): `[{"palavra": "w01057", "trilha": "TRI-02"}]`, a trilha que passa a tocar (do começo) a partir
  da palavra, na ordem da fala (`audio troca <palavra> <TRI|->`): a virada de capítulo. Sem trocas, `fundo` toca o vídeo todo.
- `trava`: `null` ou `{"de": "claude", "desde": "…"}` (enquanto o Claude edita, o criador só assiste; usada a partir da fase 6).

## palavras.json

```json
{"motor": "elevenlabs",
 "palavras": [{"id": "w00000", "texto": "E", "inicio": 0.099, "fim": 0.199}],
 "silencios": [{"inicio": 1.82, "fim": 2.68, "dur": 0.86}]}
```

## cortes.json

```json
{"mantidas": [["w00000", "w00010"], ["w00014", "w00120"]],
 "duvidas": [{"ini": "w00040", "fim": "w00044", "motivo": "retomada?"}],
 "parametros": {"pausa_max": 0.15, "folga_inicio": 0.06, "folga_fim": 0.04},
 "clipes": [{"id": "c1", "fonte": "f1", "inicio": 0.0, "fim": 2.49, "palavra_ini": "w00000", "palavra_fim": "w00010"}]}
```

O Claude escolhe as `mantidas`; os `clipes` são calculados (bordas no silêncio e na voz). O criador muda as `mantidas` pelo app (`ed <slug> cortes tirar|manter <ini> <fim>`): os `clipes` são recalculados na hora. `mover` (opcional): trechos
que tocam fora da ordem da fala; o clipe movido ganha `ordem`.
`intercalados` (opcional): vídeos de fora que tocam inteiros, com o som deles, entre duas falas
(`ed <slug> cortes intercalar <palavra> BAN-… [motion=MOT-… campo=valor …]`): `[{"depois": "w05288", "midia": "BAN-3272.4",
"inicio": 1.35, "fim": 10.17, "motion": "MOT-156", "campos": {…}}]`. `depois` é a última palavra de um clipe; `inicio`/`fim`
são do arquivo (os do trecho). O `Tempo` põe o vídeo logo depois desse clipe (não acelera com o ator), e a cena que o
cobriria acaba onde ele começa: a tela dele é o motion (o MOT-156 põe a tradução por cima da legenda original) ou, sem
motion, a mídia na tela toda. A exportação toca o som dele no nível da voz.

## cenas.json

```json
{"cenas": [
 {"palavras": ["w00054", "w00078"],
  "disposicao": "dividida-70-30",
  "aparece": "o filme oficial: o agente abre o Mail e escreve o e-mail sozinho",
  "opcoes": [
   {"midias": ["BAN-110"]},
   {"midias": ["BAN-220"], "nota": "mais curto"},
   {"motion": "MOT-03", "campos": {"texto": "abra o Mail"}, "aparece": "o prompt digitado"}],
  "escolhida": 0,
  "encaixe": {"preset": null, "ajustes": {}},
  "enriquecimento": {"entrada": null, "sons": [{"som": "SOM-01", "palavra": "w00060"}]},
  "autor": "claude"}
]}
```

- O número da cena é a posição na lista (`ed cena 4`).
- `pedido` (opcional): o Personalizado, `{"texto", "autor", "quando", "feito"}`: o que o criador pediu para o Claude
  criar por fora (um motion novo, um insert diferente) e trazer como variação do Personalizado (`ed <slug> pedidos`).
- `palavras`: a primeira e a última. As cenas ficam em ordem, sem sobrepor.
- `disposicao`: do catálogo, que diz o que ela aceita (mídia do banco, motion ou nada). Uma disposição sem insert
  (`full-ator`) não tem `aparece` nem opção.
- `aparece`: a direção da cena, o que deve aparecer na tela, descrito (a fonte e o momento: o filme oficial, a página,
  a nossa gravação…). Não há categoria de insert: o antigo `tipo` saiu em 2026-12-18 e, se vier de um projeto antigo,
  é ignorado.
- `opcoes`: a primeira é a **recomendada**, as outras são as alternativas; `escolhida` diz qual está aplicada. Cada
  opção tem a sua mídia (`midias`, um ou mais BAN) **ou** o seu motion (`motion` + `campos`), nunca os dois, conforme o
  que a disposição aceita. Uma alternativa que é outro conceito traz o seu `aparece` e até `disposicao`, que valem no lugar dos da cena.
  Um motion pode levar `recorte: {palco: vertical|dividida|alto, cx, cy}`: a página desenhada nesse palco e, na área
  da disposição, a janela na proporção dela centrada em (cx, cy). O recorte de uma mídia não fica na opção: é um trecho
  do banco (`ed banco trecho BAN-N … recorte=…`, `motor/banco.py`), com código próprio.
  Uma cena com insert e sem opções está esperando a mídia (aparece em `ed <slug> validar` como pendência).
- `encaixe.preset`: `null` = o padrão da tabela de encaixe; um PRE escolhido tem de ser um dos permitidos da linha.
  `encaixe.ajustes`: zoom, posição, recorte, tamanho; só o criador grava. O do insert: `zoom`, `x`, `y`, `cheio` (a mídia na
  tela toda, sem preset), `proporcao` (a altura do insert na dividida: 0,5, 0,6 ou 0,7; 0,5 é a `dividida-50-50`, as outras
  a `dividida-70-30`). O enquadramento (`zoom`, `x`, `y`, e a `forma` e a `proporcao` da dividida) é do encaixe em uso (disposição, preset, tela cheia e opção): trocar um deles guarda o de antes em `encaixe.guardados` e traz o do novo; escolher um preset grava `cheio: false`. O do ator, em `ator`: `x`, `y`, `escala`, `dy`, `zoom` (na Full ator é o zoom nele, preso ao rosto)
  e `cabeca` (saindo por cima da Caixa, com o recorte; na dividida o ator fica na área dele). O do Sobreposto, em
  `sobreposto`: `{x, y}` (o centro da mídia, 0–1 do quadro), `tam` (a largura, 0–1 do quadro) e `entrada` (`seco`, `fade`,
  `sobe`, `zoom`); sem ele, em cima no centro, 70% da largura, com fade. Com várias mídias, `tempos`: a parte do tempo da cena de cada uma, na ordem (ex.: `[0.3, 0.7]`, a faixa "Tempo de cada mídia" no app); sem ele, as partes do preset (iguais, em geral).
- `enriquecimento`: `entrada` (TRA; `null` = a do par: a 1ª favorita de Transições para o grupo da disposição anterior → o desta, ou corte seco sem favorita; o corte seco escolhido é o código dele) e `sons`, cada um preso a uma palavra da cena.
- `autor`: quem mudou a cena por último. Numa cena do `criador`, o Claude só mexe com `--a-pedido`.

## A tabela de encaixe (`biblioteca/encaixe.json`)

```json
{"criterio": "…como a versão foi montada…",
 "linhas": [{"disposicao": "dividida-70-30", "formato_midia": "paisagem", "quantas": 1,
             "permitidos": ["PRE-11", "PRE-05", "PRE-16"], "padrao": "PRE-11"}]}
```

- Uma linha por *disposição + formato da mídia + quantas mídias*. `formato_midia`: `paisagem` (largura/altura acima
  de 1,2), `retrato` (abaixo de 0,85) ou `quadrado`, lido do `item.json` do banco (um trecho usa o do pai). `quantas`:
  1, 2 ou 3 (3 = 3 ou mais). Mídias de formatos diferentes: valem os presets comuns às linhas de cada uma.
- **Sem linha, a mídia não cabe** e o validador recusa dizendo em que disposições ela cabe. Disposições sem mídia
  (full-ator, comentário) e os motions não têm linha. Mídia sem medidas no banco não é conferida por formato.
- Quem lê e confere: `motor/encaixe.py` (`linha`, `conferir`). O criador revisa na tela de Presets (`PUT /api/encaixe`).
- A primeira versão (2026-12-17, 42 linhas) saiu dos 17 presets aprovados do 19: um preset entra se serve à disposição
  (o seu formato: dividida → 50/50 e 70/30; vertical → caixa, canto e insert tela cheia; mais as telas declaradas no
  19), aceita aquele número de mídias e o card principal mostra pelo menos 55% da mídia; a ordem e o padrão vêm do
  `presets/ordem.json` do 19. Retrato não tem linha em dividida 50/50.

## legenda.json · comentarios.json

```json
{"ajustes": {"w00012": {"texto": "Asimov"}}}
```
```json
{"comentarios": [{"id": "k1", "palavra": "w00031", "texto": "troca esse insert", "autor": "criador",
                  "anexos": ["comentarios/k1.png"], "midias": ["BAN-110"], "criado_em": "…", "resolvido": false}]}
```

Opcionais: `ate` (a palavra em que um trecho termina, marcado com I e O no app) e `geral: true` (um comentário sobre o
vídeo todo; a `palavra` é só onde a agulha estava).

## versoes/vN.json · historico.jsonl

```json
{"n": 1, "quando": "…", "autor": "claude", "nota": "primeira entrega", "formato": 1,
 "arquivos": {"projeto": {}, "cortes": {}, "cenas": {}, "legenda": {}, "comentarios": {}}}
```
```json
{"n": 12, "quando": "…", "autor": "claude", "comando": "cena 4 midia BAN-111",
 "mudancas": [{"arquivo": "cenas", "em": 3, "antes": [{"…": "a cena como era"}], "depois": [{"…": "como ficou"}]}]}
```

Em `cenas`, a mudança guarda só o pedaço da lista que mudou (`em` = a posição): com centenas de cenas, cada linha
segue pequena. Nos outros arquivos, guarda o arquivo inteiro de antes e de depois. Desfazer acrescenta uma linha
`{"desfaz": 12}`; se o arquivo mudou por fora depois do comando, o desfazer recusa.
