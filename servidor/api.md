# A API local (:8724)

O contrato entre o servidor (`servidor/servidor.py`, `uv run servidor/servidor.py`) e a interface (`app/`). Tudo em JSON;
erros de validação voltam 422 com `{"erro": "<frase>"}` (a frase do `Recusa` do motor); projeto, comentário ou rota que
não existe, 404; projeto com `trava` ligada, 423 em comando, desfazer e voltar versão (os comentários seguem livres). O servidor não decide nada: lê os arquivos do projeto,
chama os mesmos comandos do `ed` (`motor/comandos.py`) e avisa a interface das mudanças.

## Projetos

| Método e rota | O que faz |
|---|---|
| `GET /api/projetos` | `[{slug, nome, categoria, formato, estado, duracao, versao, cenas, pendentes, capa, atualizado}]` (`pendentes`: comentários abertos; `capa`: URL de um quadro, `capa.jpg` tirado do proxy na primeira vez, ou `null`) |
| `GET /api/projetos/<slug>` | o projeto inteiro, já com os tempos calculados (abaixo) |
| `POST /api/projetos/<slug>/comando` | `{args: ["cena","4","opcao","2"], a_pedido?: false}` → `{texto}`; roda `comandos.executar` com `autor="criador"`. Recusa (423) se `trava` está ligada |
| `GET /api/projetos/<slug>/picos` | a onda do bruto para a linha vertical: `{por_segundo: 200, picos: [0–255]}` (guardada em `midia/picos.json`) |
| `GET /api/picos?midia=/midia/…` | a onda de qualquer vídeo servido em `/midia/` (as Referências e a Calibragem): `{por_segundo: 100, picos: [0–255]}` (guardada ao lado do arquivo, `<nome>.picos.json`) |
| `POST /api/projetos/<slug>/desfazer` | o desfazer do criador |
| `POST /api/projetos/<slug>/versoes/<n>/voltar` | volta à versão n |
| `POST /api/projetos/<slug>/comentarios` | `{palavra, texto, midias: ["BAN-…"], anexos: [{nome, dados (base64 ou data URL)}]}` → o comentário criado (os anexos vão para `comentarios/<id>-<k>.<ext>`; no comentário, o caminho relativo ao projeto: o arquivo é `/midia/projetos/<slug>/<anexo>`) |
| `PATCH /api/projetos/<slug>/comentarios/<id>` | `{resolvido?, texto?}` |
| `DELETE /api/projetos/<slug>/comentarios/<id>` | tira o comentário (e os anexos dele) |
| `POST /api/projetos/<slug>/exportar` | começa a exportação em segundo plano (`uv run servidor/exportar.py <slug>`) → `{ok}`; sem o `exportar.py`, `{estado: "erro", erro: "exportação ainda não implementada"}` |
| `GET /api/projetos/<slug>/exportacao` | `{estado: "parada"|"rodando"|"pronta"|"erro", progresso: 0–1, arquivo, erro}` (o que o `exportar.py` grava em `projetos/<slug>/exportacao.json`; `arquivo` volta como URL `/midia/…`) |

`GET /api/projetos/<slug>`:

```json
{"slug": "skydive", "projeto": {…projeto.json…}, "cortes": {…}, "legenda": {…}, "comentarios": [ {…, "t": 22.4} ],
 "duracao": 76.3,
 "clipes": [{"fonte": "f1", "inicio": 0.0, "fim": 2.49, "ini": 0.0, "fim_saida": 2.49}],
 "fontes": {"f1": {"proxy": "/midia/projetos/skydive/midia/proxy/f1.mp4", "original": "/midia/…/midia/bruto.mp4", "rosto": "/midia/…/rosto/f1.json", "largura": 1080, "altura": 1920, "duracao": 37.4}},
 "palavras": [{"id": "w00000", "texto": "E", "ini": 0.1, "fim": 0.2}],
 "cenas": [{"n": 1, …a cena de cenas.json…, "efetiva": {…projeto.efetiva(cena)…, "entrada": TRA-… ou null (corte seco), "entrada_do_par": true se é a automática, "entrada_familia", "entrada_autor"} (o motivo de uma especial vem em `enriquecimento.entrada_motivo`), "ini": 0.0, "fim": 4.1,
            "fala": "…", "opcoes_info": [{"midias": [{codigo, nome, tipo, formato, duracao, largura, altura, recorte, exportacao, miniatura, url}], "motion": {codigo, nome, previa}|null}],
            "encaixe_linha": {"padrao": "PRE-07", "permitidos": ["PRE-07", …]} | null}],
 "versoes": [1, 2], "historico": 42, "trava": null}
```

- `recorte` de uma mídia: `{x, y, w, h}` (fração do quadro do arquivo; a prévia e o render recortam com CSS). `exportacao`:
  `{url, desde, ate}`, o cache de exportação do original que o render toca no lugar do proxy (feito por
  `servidor/exportar.py` só do intervalo usado, em `biblioteca/banco/<id>/.cache/exp-<ini>-<fim>.mp4`), ou `null`.
- `palavras`: só as que tocam no vídeo editado, em segundos **da saída**; `clipes[].ini/fim_saida` dizem onde cada
  clipe do bruto cai na saída (os clipes trazem também `id`, `palavra_ini` e `palavra_fim`). Comentários e cenas também
  em segundos da saída; um comentário preso a uma palavra cortada fica no instante da próxima que toca.
- `intercalados`: `[{midia, depois, ini, fim, inicio, motion, campos}]` (s da saída), os vídeos de fora com o som deles
  (motor/projeto.md, cortes.json). Eles também estão em `clipes` (`intercalado: true`, sem palavra) e em `fontes` (a chave é
  o código da mídia, com o `proxy` e o `original` do arquivo do pai).
- `transcricao`: todas as palavras do bruto `[{id, texto, inicio, fim, fica, t}]` (`inicio`/`fim` no bruto; `fica`:
  se a palavra ficou nos cortes; `t`: o instante na saída, ou `null` se foi cortada).
- `opcoes_info[].midias[]` traz também `id`, `largura` e `altura`; a `url` de um trecho é a do arquivo do pai com
  `#t=ini,fim`. `encaixe_linha` é a linha da opção escolhida (`null` sem mídia, ou com mídia sem formato conhecido).

## Estado do Claude e eventos

| `GET /api/claude` | `{estado: "editando"|"parado", projeto, detalhe}` (de qualquer projeto com `trava` ligada; `detalhe` vem de `trava.detalhe`) |
| `GET /api/eventos` | Server-Sent Events: `data: {"slug": "…", "arquivo": "cenas"}` a cada arquivo de projeto que muda (o app recarrega) |

## Biblioteca e catálogo

| `GET /api/catalogo` | o `motor/catalogo.json` |
| `GET /api/encaixe` / `PUT /api/encaixe` | a tabela de encaixe (`biblioteca/encaixe.json`, ver `motor/encaixe.py`): `{criterio, linhas: [{disposicao, formato_midia, quantas, permitidos, padrao}]}`; o PUT manda a tabela inteira (`{linhas}`), conferida (422 com o que está errado) |
| `GET /api/banco` | `[{codigo, id, nome, descricao, tipo, formato, duracao, largura, altura, tags, miniatura, url, pai, estado, usado_em, criado_em}]` (`estado`: o do item.json, hoje só `aprovado`, senão `usado` se aparece em alguma cena, senão `null`; `usado_em`: `[{projeto, cena}]`; trecho: `pai` e a `url` com `#t=ini,fim`; recorte: `recorte: {x, y, w, h}` (fração do quadro do pai) e `proporcao`, com `largura`/`altura`/`formato` já os do recorte) |
| `POST /api/banco/enviar?arquivo=<nome>&tags=a,b` | o arquivo cru no corpo (MP4, MOV, WebM, PNG, JPG, WebP) → `{codigo, id, nome, tipo}`: mídia nova do banco com o próximo `BAN-`, a versão leve e a miniatura (`banco.adicionar`); a descrição fica pendente para o Claude |
| `POST /api/banco/apagar` | `{codigos: [BAN-…]}` → `{apagados, recusados: [{codigo, motivo}]}`: para a Lixeira (o código fica no registro, para restaurar); recusa a que alguma cena usa; um vídeo leva os trechos junto |
| `POST /api/banco/<código>/trechos` | `{inicio?, fim?, recorte?, nome?}` → uma saída nova do vídeo ou imagem, sem arquivo (`motor/banco.py`), com as tags do pai e o próximo código (`BAN-074.15`). Num vídeo, sem início/fim = o vídeo inteiro (mínimo 0,2 s); numa imagem, só recorte. `recorte`: `{x, y, w, h, proporcao?}` (frações) ou `"1:1"`, `"1:1@cx,cy[,escala]"`, `"x,y,w,h"` |
| `PATCH /api/banco/<código>` | `{nome?, inicio?, fim?, recorte?}`: o nome de uma mídia; num trecho, o intervalo e o recorte (`null` tira); refaz a miniatura (recortada) |
| `POST /api/banco/<código>/aparar` | `{inicio, fim, executar?}`: regrava o original só com o intervalo (o antigo vai para a Lixeira), refaz proxy e miniatura e rebaseia os trechos; recusa (422) se um trecho ou um uso cai fora. Sem `executar: true`, só devolve o que faria (`{de, para, trechos_rebaseados, antes}`; com: `depois`, em bytes) |
| `GET /api/banco/<código>/tira` | `{url}`: a tira de 24 quadros do vídeo (o fundo da linha do tempo dos trechos), feita uma vez em `tira.jpg` |
| `GET /api/presets` | `[{codigo, id, nome, descricao, formato, receita, aprovado, previa, fontes, formatos, referencia}]` (`referencia`: o trecho no vídeo da referência, `{url, inicio, fim}`, quando ela está no 24) |
| `PATCH /api/presets/<PRE-…>` | `{nome?, aprovado?, sons?}` (os sons por momento da receita); devolve o preset |
| `GET /api/transicoes/pares` | `{pares, ordem, familias, refs}`: os pares de situações das referências (do 18), as favoritas por grupo (`familia:<ator|dividida|cheia>><…>`; os cortes sem escolha alternam entre elas: `biblioteca.transicoes_automaticas`), o grupo de cada disposição e as referências com vídeo aqui |
| `PUT /api/transicoes/ordem/<familia:de>para>` | `{ids, favoritas}` (até 2) |
| `GET /api/motions` | `[{codigo, id, nome, descricao, previa, campos, html}]` |
| `GET /api/transicoes` · `/api/sons` · `/api/trilhas` · `/api/luts` | `[{codigo, id, nome, …, url}]` (as LUTs não têm código: `codigo: null`) |
| `GET /api/transicoes/motivos` / `PUT /api/transicoes/motivos` | `{motivos: [{id, nome}]}`: o porquê de uma transição especial (`biblioteca/transicoes/motivos.json`; sem o arquivo, os de partida de `biblioteca.MOTIVOS_PADRAO`). O PUT manda a lista inteira, conferida (ids em minúsculas com hífen, únicos; nomes não vazios) |
| `GET /api/calibragem` | os exemplos da heurística (`biblioteca/exemplos/*.json`), cada um com `codigo` (REF-…), `miniatura`, `video`, `palavras` (URL do palavras.json), `roteiro` (o texto corrido da direção) e, em cada cena, `ini`, `fim` e `quadro` |
| `GET` / `PUT /api/estilos` | os estilos de edição, `{estilos: [{id, nome, descricao, cenas: [{id, nome, o_que_e, no_editor}]}]}`; o PUT grava a lista inteira (facecam e ads não saem, nem um estilo com vídeos) |
| `PATCH /api/calibragem/<id>` | `nome`, `categoria`, `estilo`, `favorito`, `arquivado` de um exemplo ou referência |
| `PATCH /api/calibragem/<id>/cenas/<n>` | corrige uma cena de um exemplo ou referência (`disposicao`, `aparece`, `insert`, `midias`, `motion`, `preset`, `entrada`, `destaque`, `sons`, `texto_na_tela`, e os da página Referências: `mostra`, `favorito`, `estado`; vazio tira) e refaz o roteiro.md. `transicao: {codigo: TRA-…, motivo: id ou null}` marca a entrada da cena como especial (a aba Transições; não marca `editado`); o corte seco não se marca: `transicao: {}` ou `null` volta a ele. A cada `transicao`, refaz `exemplos/transicoes-<categoria>.md` |
| `GET /api/lixeira` | `[{id, tipo, nome, apagado_em, origem}]`; `POST /api/lixeira/<id>/restaurar` (a lixeira é `lixeira/` na raiz: `<id>/` com o que saiu e `<id>.json`; o servidor tem `para_lixeira`, ainda sem rota que apague) |
| `GET /api/contagens` | `{projetos, banco, presets, motions, transicoes, sons, calibragem, lixeira}` |

## Arquivos

`GET /midia/<caminho>`: um arquivo de `projetos/` ou `biblioteca/` (caminho relativo à raiz do 24), com `Range` (o
`<video>` busca no meio do arquivo; também `HEAD`). Nada fora dessas duas pastas é servido (`..` e pastas ocultas
voltam 404).

`GET /api/motions/fonte/<pro|rounded|mono>`: as fontes SF que os motions usam, lidas do próprio Mac.
