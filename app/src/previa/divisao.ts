// do 19: render/src/divisao.ts (que veio do 18: frontend/src/presets/divisao.ts). A tela dividida em pé é calculada pela
// mídia, como no 18 (`divisaoPelaMidia`); as outras disposições dizem onde fica o insert (`adaptar.ts`). Daqui vem também
// a receita levada à área e às mídias.
import type { Estilo } from './tipos'
import { comRepouso, type CardReceita, type Propriedade, type Receita } from './presets'
import { LADO, QUADRO } from './quadro'

/** A divisão da tela numa cena com insert: `metade`, o insert em cima (de 0 a `f` da altura) e o ator embaixo; `atras`,
 *  o insert na tela toda e o ator por cima (caixa ou canto). `card`: um card fixo em % da área (não usado no 24 ainda). */
export type TipoDivisao = 'area' | 'card' | 'atras'
export type Divisao = { modo: 'metade' | 'atras'; tipo: TipoDivisao; f: number; card?: { w: number; h: number } }
/** A forma do insert na tela dividida (o ajuste `forma` da cena): um card na proporção da mídia, sobre o fundo, ou a
 *  mídia de ponta a ponta. */
export type Forma = 'card' | 'tela-toda'

const W_H = 9 / 16 // largura ÷ altura do quadro em pé
/** Deitado: largura ÷ altura do quadro e da área do insert lado a lado (9:8). */
const QUADRO_DEITADO = 16 / 9
const AREA_LADO = QUADRO_DEITADO * LADO

/** Deitado, a mídia ocupa a área sem ser cortada: na tela cheia, as horizontais (até o 3:2); lado a lado, só as de
 *  proporção perto da área (9:8). As outras vão num card centrado, inteiras (nada cortado). */
const cabeDeitado = (a: number, formato: string) => (formato === 'dividida' ? Math.abs(a / AREA_LADO - 1) < 0.1 : a >= 1.5)

const MARGEM = 0.06 // em cima e embaixo do card, em fração do quadro

/** Alguma mídia pode ocupar a área toda sem ser cortada? (do 18) Na tela dividida, as horizontais (a área é larga); na
 *  tela cheia e com o ator por cima (Caixa, Canto), as em pé (9:16). */
export const telaTodaPermitida = (formato: string, atras: boolean, aspectos: number[]) =>
  formato === 'dividida' && !atras ? aspectos.some((a) => a >= 0.8) : aspectos.some((a) => a < 0.8)

/** Um mosaico (do 18): vários cards espalhados ao mesmo tempo (3 ou mais lugares diferentes), não uma sequência no mesmo
 *  lugar. Com o ator por cima, o mosaico fica como na tela cheia (os cards nos lugares do desenho). */
export const ehMosaico = (r: Receita) => !r.repete && new Set(r.cards.map((c) => `${Math.round(c.repouso.cx)},${Math.round(c.repouso.cy)}`)).size >= 3

/** A forma que um preset traz, sem escolha na cena: a marcada nele ou, sem marca, "tela toda" se os cards ocupam a área. */
export const formaDoPreset = (p: { divisao_tipo?: TipoDivisao; receita: Receita } | null | undefined): Forma =>
  !p ? 'card' : (p.divisao_tipo ?? (p.receita.cards.every((c) => c.repouso.w >= 99 && c.repouso.h >= 99) ? 'area' : 'card')) === 'area' ? 'tela-toda' : 'card'

/** A forma sem escolha na cena: mídia deitada (16:9, 4:3) vai de borda a borda, com o ator no resto (o padrão desde
 *  2026-12-23, pedido do criador: o 16:9 encosta nas bordas, nada de card com beiradas); as outras, a do preset. */
export const formaSemEscolha = (p: Parameters<typeof formaDoPreset>[0], aspectos: number[]): Forma =>
  aspectos.length > 0 && aspectos.every((a) => a >= 1.3) ? 'tela-toda' : formaDoPreset(p)

/** A tela dividida em pé (do 18, `divisaoDe`): a altura do insert sai da proporção da 1ª mídia (`aspectos`, largura ÷
 *  altura), e o ator fica com o resto.
 *  - tela toda: a mídia de borda a borda na largura, a área na altura dela (sem zoom nem corte; só uma mídia mais alta
 *    que a fatia da disposição é cortada), e o ator fica com o resto;
 *  - card: um card na proporção da mídia (até 90% da largura), com margens em cima e embaixo (o insert de 40 a 62%).
 *  `varios`: um preset de vários cards (empilhados, sequência, mosaico): a área fica fixa e cada card se ajusta; numa
 *  `sequencia` (várias mídias, uma depois da outra no mesmo lugar) em tela toda, a área segue a 1ª mídia, como com uma só. */
export function divisaoPelaMidia(forma: Forma, aspectos: number[], varios = false, fatia = 0.5, sequencia = false): Divisao {
  const a = aspectos[0] || 16 / 9
  // tela toda: a mídia encaixa de borda a borda na largura e a área tem a altura dela (16:9 → 32% da tela), sem zoom nem
  // corte; o ator fica com o resto. Uma mídia mais alta que a fatia da disposição é cortada nela. Vários cards: a fatia.
  if (forma === 'tela-toda') return { modo: 'metade', tipo: 'area', f: varios && !sequencia ? fatia : Math.min(W_H / a, Math.max(fatia, 0.5)) }
  const tipo: TipoDivisao = 'card'
  if (varios) return { modo: 'metade', tipo, f: 0.56 }
  const livre = 0.62 // a altura máxima da área do insert
  let cw = 0.9 // largura do card, fração do quadro
  let ch = (cw * W_H) / a // altura do card, fração do quadro
  if (ch > livre - 2 * MARGEM) {
    ch = livre - 2 * MARGEM
    cw = (ch * a) / W_H
  }
  const f = Math.min(Math.max(ch + 2 * MARGEM, 0.4), livre)
  return { modo: 'metade', tipo, f, card: { w: cw * 100, h: (ch / f) * 100 } }
}

/** O card sem preset (a forma Card sem receita escolhida): a mídia parada num card de cantos redondos, com sombra, sobre
 *  o fundo; com várias mídias, uma depois da outra, em partes iguais. */
export const RECEITA_CARD: Receita = {
  formato: 'dividida',
  fundo: 'proprio',
  duracao_ref: 4,
  repete: true,
  cards: [{ inicio_frac: 0, sai_antes_do_fim: 0, repouso: { cx: 50, cy: 50, w: 90, h: 80, rot: 0, rx: 0, ry: 0, raio: 2.2, sombra: true, z: 0 }, entrada: null, saida: null, ajuste: 'cover' }],
}

/** A receita pronta para o insert: cada card na proporção da sua mídia (`aspectos`, largura ÷ altura, por mídia).
 *  - um card só, com a divisão calculada (`d.card`): o card da divisão, centrado;
 *  - cards que ocupam a área toda: preenchem a área presos no topo (uma tela em pé nunca perde o topo), e a câmera lenta
 *    cresce a partir do canto superior esquerdo;
 *  - os outros: o card fica no lugar e no tamanho do preset, mas com a proporção da mídia, cabendo na caixa dele (e na
 *    área). Os guiados por cantos medidos ficam como estão. */
export function receitaParaInsert(r: Receita, d: Divisao | null, aspectos: number[], formato: string): Receita {
  // o mosaico com o ator por cima ocupa a tela toda: vale o desenho da tela cheia, com os cards nos lugares dele (do 18;
  // senão cada card ia para o meio, um em cima do outro)
  if (d?.modo === 'atras' && ehMosaico(r)) return receitaParaInsert(r, null, aspectos, formato)
  // largura ÷ altura da área do insert (deitado, lado a lado: a área à esquerda, na altura toda)
  const areaAsp = QUADRO.deitado ? (formato === 'dividida' ? QUADRO_DEITADO * (d?.f ?? LADO) : QUADRO_DEITADO)
    : formato === 'dividida' ? W_H / (d?.f ?? 0.5) : W_H
  const cards = r.cards.map((c, k) => {
    if (c.quadros?.length) return c
    // a forma Tela toda na dividida (a área escolhida pela cena): o card único do preset cobre a área, com a entrada e o
    // movimento dele
    const cheio = (c.repouso.w >= 99 && c.repouso.h >= 99) || (formato === 'dividida' && d?.tipo === 'area' && (r.cards.length === 1 || !!r.repete))
    const a0 = aspectos[c.midia ?? k] ?? aspectos[0]
    // deitado, ator no canto e mídia na proporção do quadro (16:9): a mídia vai de ponta a ponta, sem card nem margem
    if (QUADRO.deitado && d?.modo === 'atras' && !d.card && a0 && Math.abs(a0 / QUADRO_DEITADO - 1) < 0.04)
      return { ...comRepouso(c, { cx: 50, cy: 50, w: 100, h: 100, raio: 0, sombra: false }), ajuste: 'cover' as const }
    // na tela cheia, ocupar a tela só se a mídia é em pé (9:16); 1:1, 4:3, 16:9 viram um card centrado (90% da largura)
    // ocupando a área, só se a mídia cabe sem cortar (telaTodaPermitida); senão, um card centrado na proporção dela
    const cabe = !a0 || (formato === 'dividida' && d?.tipo === 'area') ? true : QUADRO.deitado ? cabeDeitado(a0, formato) : formato === 'dividida' && d?.modo !== 'atras' ? a0 >= 0.8 : a0 < 0.8
    if (cheio && !cabe && a0) {
      let w = 90
      let h = (w * areaAsp) / a0
      if (h > 90) {
        h = 90
        w = (h * a0) / areaAsp
      }
      return { ...comRepouso(c, { cx: 50, cy: 50, w, h, raio: c.repouso.raio || 2.2, sombra: true }), ajuste: 'cover' as const }
    }
    if (cheio) {
      const z = c.continuo
      // o zoom contínuo cresce a partir do centro na horizontal; na vertical, preso pelo topo (a parte de cima da mídia em
      // pé continua à vista), a não ser que a receita tenha a própria deriva vertical (uma rolagem, por exemplo). Um zoom
      // que afasta (escala < 0) descobriria o fundo nas bordas, e a tela toda deixaria de ser toda: vira o mesmo zoom
      // lento aproximando, preso pelo topo (a câmera continua andando, sem abrir margens)
      const continuo = !z ? z : z.escala < 0 ? { ...z, escala: -z.escala, dx: 0, dy: (-z.escala * 100) / 2 } : { ...z, dy: z.dy || (z.escala * 100) / 2 }
      const cc = comRepouso(c, { cx: 50, cy: 50, w: 100, h: 100 })
      return { ...cc, ajuste: 'topo' as const, continuo, saida: saidaCobrindo(cc.saida) }
    }
    if (d?.card && r.cards.length === 1) return { ...comRepouso(c, { cx: 50, cy: 50, w: d.card.w, h: d.card.h }), ajuste: 'cover' as const }
    const a = aspectos[c.midia ?? k] ?? aspectos[0]
    if (!a) return c
    // a caixa do preset, sem passar de 96% da área
    // mídia em pé num card largo: a caixa cresce na altura (até 84% da área), para a mídia não ficar pequena
    const emPe = a < 0.9 && c.repouso.w > c.repouso.h
    // no "ator embaixo", o espaço acima da janela é largo e baixo: o card vai quase até as bordas e um pouco acima do meio
    const atras = d?.modo === 'atras'
    const desliza = deslizeTransbordando(c, a, areaAsp, atras)
    if (desliza) return desliza
    const bw = atras ? 96 : Math.min(c.repouso.w, 96)
    // deitado, na tela cheia, a caixa do preset (desenhada num quadro em pé: a altura de um card horizontal ali é ~35%)
    // não limita a altura: o card vai até 90% da largura ou da altura, o que vier antes
    const bh = QUADRO.deitado && (formato !== 'dividida' || atras) ? 90 : emPe ? Math.max(Math.min(c.repouso.h, 96), 84) : Math.min(c.repouso.h, 96)
    let w = bw
    let h = (w * areaAsp) / a
    if (h > bh) {
      h = bh
      w = (h * a) / areaAsp
    }
    // a caixa maior continua dentro da área
    // em pé, o card é alto: fica centrado na área (no "ator embaixo" também), e a deriva vertical (o "flutuar") encolhe
    // na proporção da folga que sobrou, para ele não correr para fora do topo
    // com vários cards, o que encolhe na altura fica preso pela borda virada para o meio da área: o vão entre eles continua
    // o do desenho (em vez de crescer)
    // (só cards empilhados de verdade: longe do meio; numa sequência — um card substitui o outro no mesmo lugar, como no
    // "Empurra a próxima de baixo" — cada um fica centrado no seu lugar, senão o 1º descia até a costura)
    const empilhado = r.cards.length > 1 && !r.repete && Math.abs(c.repouso.cy - 50) > 10
    const junto = empilhado ? Math.sign(50 - c.repouso.cy) * Math.max(0, c.repouso.h - h) / 2 : 0
    const cy = emPe || (atras && QUADRO.deitado) ? 50 : atras ? Math.max(h / 2 + 3, 44) : c.repouso.cy + junto
    const folga = emPe ? Math.max(0, 98 - h) / Math.max(1, 98 - Math.min(c.repouso.h, 96)) : 1
    const continuo = c.continuo && folga < 1 ? { ...c.continuo, dy: c.continuo.dy * folga } : c.continuo
    // um card desenhado maior que a área (passando da borda) e que encolheu para caber a mídia: fica no meio do pedaço
    // que aparecia na área (um card centrado que transbordava dos dois lados continua centrado; um que saía por um lado
    // continua daquele lado), sem passar das bordas
    const visivel = [Math.max(c.repouso.cx - c.repouso.w / 2, 0), Math.min(c.repouso.cx + c.repouso.w / 2, 100)]
    const meio = Math.min(Math.max((visivel[0] + visivel[1]) / 2, w / 2 + 2), 98 - w / 2)
    const cx = atras || emPe ? 50 : c.repouso.w > 96 ? meio : c.repouso.cx
    return { ...comRepouso(c, { w, h, cy, cx }), continuo, ajuste: 'cover' as const }
  })
  return { ...r, cards }
}

/** Um card desenhado maior que a área que DESLIZA na horizontal (o "Cresce e desliza": cresce preso por um lado,
 *  transbordando pelo outro, e desliza revelando o resto): o transbordo é o efeito, então o card não encolhe para caber
 *  — fica com a largura do desenho (só limitado pela altura, numa mídia alta), preso pela borda do desenho, a entrada
 *  cresce a partir dela e o deslize anda `DESLIZE` (o da referência) sem passar do que transborda, qualquer que seja a
 *  proporção da mídia. `null`: não é esse caso. */
const DESLIZE = 23 // % da área (o da referência)
function deslizeTransbordando(c: CardReceita, a: number, areaAsp: number, atras: boolean): CardReceita | null {
  const dx = c.saida?.para.dx ?? 0
  if (atras || c.repouso.w <= 100 || Math.abs(dx) < 5 || (c.saida?.para.escala ?? 1) > 1.05) return null
  let w = c.repouso.w
  let h = (w * areaAsp) / a
  const hMax = Math.min(c.repouso.h, 96)
  if (h > hMax) {
    h = hMax
    w = (h * a) / areaAsp
  }
  if (w <= 100) return null // a mídia alta não transborda mais: o card comum
  // preso pela borda oposta ao deslize (desliza para a esquerda: preso à esquerda e revela a direita)
  const esq = dx < 0
  const borda = esq ? c.repouso.cx - c.repouso.w / 2 : c.repouso.cx + c.repouso.w / 2
  const cx = esq ? borda + w / 2 : borda - w / 2
  // o deslize anda o que a referência anda (medido no Cresce e desliza: ~23% da tela, devagar e reto até o corte), sem
  // passar do que transborda: nunca abre margem do lado que estava para fora
  const sobra = esq ? cx + w / 2 - 100 : -(cx - w / 2)
  const deslize = (esq ? -1 : 1) * Math.max(Math.min(c.deslize ?? DESLIZE, sobra), 0)
  const e = c.entrada
  // a entrada que cresce: começa no mesmo lado preso (o centro desloca metade do que falta crescer)
  const entrada = e && e.de.escala < 0.98 ? { ...e, de: { ...e.de, dx: ((esq ? -1 : 1) * (w / 2) * (1 - e.de.escala)) } } : e
  return { ...c, repouso: { ...c.repouso, w, h, cx }, entrada, saida: c.saida && { ...c.saida, para: { ...c.saida.para, dx: deslize } }, ajuste: 'cover' as const }
}

/** A saída de um card que ocupa a área toda, sem descobrir o fundo (a tela toda continua toda):
 *  - um mergulho (a saída que amplia) fica com o ponto que não se mexe dentro do card: com ele fora (o "Base à esquerda"
 *    medido num card largo), a borda do lado oposto entrava na tela durante o zoom;
 *  - uma saída que só desliza um pouco (até 1/4 da área, sem sumir nem mudar de tamanho: no desenho, um card maior que a
 *    tela correndo de lado) amplia junto, na mesma curva, o bastante para continuar cobrindo — a câmera corre e aproxima.
 *  As que somem, encolhem ou saem de cena mostram o fundo de propósito e ficam como estão. */
function saidaCobrindo(s: CardReceita['saida']): CardReceita['saida'] {
  if (!s || s.para.opacidade < 0.99) return s
  const { dx, dy, escala } = s.para
  if (escala > 1.05) {
    const m = 50 * (escala - 1) // o deslocamento que leva o ponto parado à borda do card
    return { ...s, para: { ...s.para, dx: Math.min(Math.max(dx, -m), m), dy: Math.min(Math.max(dy, -m), m) } }
  }
  const d = Math.max(Math.abs(dx), Math.abs(dy))
  if (escala < 0.999 || d < 0.5 || d > 25) return s
  // a escala anda junto com a posição (mesma curva, atraso e duração): a cada instante, o tanto que ampliou cobre o que andou
  const comoPos = <T,>(o: Partial<Record<Propriedade, T>> | undefined): Partial<Record<Propriedade, T>> => {
    const resto = Object.fromEntries(Object.entries(o ?? {}).filter(([k]) => k !== 'escala')) as Partial<Record<Propriedade, T>>
    return o?.pos != null ? { ...resto, escala: o.pos } : resto
  }
  return { ...s, para: { ...s.para, escala: Math.max(escala, 1 + (2 * d) / 100) }, curvas: comoPos(s.curvas), atraso: comoPos(s.atraso), dur: comoPos(s.dur) }
}

/** A área do insert no quadro (estilo CSS em %). */
export const areaDoInsert = (d: Divisao | null): Estilo =>
  !d ? { inset: 0 } : QUADRO.deitado ? { left: 0, top: 0, bottom: 0, width: `${d.f * 100}%` } : { left: 0, right: 0, top: 0, height: `${d.f * 100}%` }
