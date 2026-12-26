// do 19: render/src/presets.ts (a matemática dos presets; sem o que só a tela de Presets usava: ordem, recomendados, usos)
import { bezier, limite01 } from './curvas'
import type { Curva, SomMomento } from './tipos'

/** Presets de enriquecimento (SPEC §8.4): a receita de como as mídias de um insert aparecem, medida nas referências
 *  favoritas. Espelha `presets.py`. Posições e deslocamentos em % da área do insert (a tela toda ou a metade de cima). */
export type Propriedade = 'pos' | 'escala' | 'rot' | 'opacidade' | 'desfoque'
/** `altura`: a altura do card em relação à de repouso, sem deformar a mídia (uma janela que abre na vertical e revela
 *  mais conteúdo); segue a curva da escala. */
export type Estado = { dx: number; dy: number; escala: number; altura?: number; rot: number; rx: number; ry: number; opacidade: number; desfoque: number }
export type Movimento = {
  duracao: number
  curvas: Partial<Record<Propriedade, Curva>>
  atraso: Partial<Record<Propriedade, number>>
  dur: Partial<Record<Propriedade, number>>
} & ({ de: Estado } | { para: Estado })
/** `desfoque`: desfoque permanente, em px a 1080 (um fundo feito da própria mídia). */
type Repouso = { cx: number; cy: number; w: number; h: number; rot: number; rx: number; ry: number; raio: number; sombra: boolean; z: number; desfoque?: number }
export type CardReceita = {
  inicio_frac: number
  sai_antes_do_fim: number
  repouso: Repouso
  entrada: (Movimento & { de: Estado }) | null
  saida: (Movimento & { para: Estado }) | null
  ajuste: 'cover' | 'contain' | 'topo'
  /** Qual mídia do insert este card mostra (padrão: a de mesmo número). Vários cards podem mostrar a mesma, para um
   *  mosaico com mais janelas do que mídias. */
  midia?: number
  /** Movimento lento contínuo enquanto o card está na tela (um zoom de câmera): escala em fração por segundo (0,03 =
   *  cresce 3% por segundo), deslocamento em % da área por segundo e giro em graus por segundo. Conta desde que o card
   *  aparece. */
  continuo?: Continuo | null
  /** Termina nesta fração do insert (uma tomada que acaba no corte), em vez de `sai_antes_do_fim`. */
  fim_frac?: number
  /** Segundos além de `fim_frac` (numa sequência, o card sai enquanto o próximo entra: fica a duração da saída a mais). */
  fim_mais?: number
  zoom?: ZoomMidia | null
  /** Num card que transborda e desliza (o "Cresce e desliza"), quanto ele anda (% da área; sem: o da referência; acima
   *  do que transborda, até a borda). Vem do ajuste rápido "Até onde desliza". */
  deslize?: number
  /** O card pelos 4 cantos ao longo da vida dele (medidos na referência): `f` = fração da vida do card (0 → 1), `q` =
   *  cantos sup-esq, sup-dir, inf-dir, inf-esq em % da área. Entre as chaves, uma curva suave (Catmull-Rom). Manda na
   *  posição: um movimento de câmera qualquer (torções em 3D, zooms), como na referência. */
  quadros?: { f: number; q: [number, number][] }[]
}
/** Zoom no conteúdo do card (a moldura fica igual): começa `inicio` s depois de o card aparecer, dura `duracao` s e
 *  chega a `escala`, ancorado em (`ox`, `oy`) % da mídia. */
type ZoomMidia = { inicio: number; duracao: number; escala: number; ox: number; oy: number; curva: Curva }
type Continuo = { escala: number; dx: number; dy: number; rot?: number }
/** `repete`: serve a qualquer número de mídias (2 ou mais): o último card é o molde da 2ª mídia em diante, cada uma
 *  numa parte igual do insert (ver `paraMidias`). */
/** `sai_ultimo`: numa sequência que repete, o último card também sai (senão fica até o corte). */
/** `sons`: os momentos de som (SPEC §8.6; ver `sons.ts`). */
export type Receita = { formato: 'vertical' | 'dividida'; fundo: 'proprio' | 'nenhum'; duracao_ref: number; cards: CardReceita[]; repete?: boolean; sai_ultimo?: boolean; sons?: SomMomento[] }
export type Preset = {
  id: string
  nome: string
  /** O efeito em palavras (presets feitos à mão). */
  descricao?: string
  /** Na tela dividida: a mídia ocupa a área, é um card, ou o insert vai atrás com o ator (do 19). */
  divisao_tipo?: 'area' | 'card' | 'atras'
  formato: 'vertical' | 'dividida'
  receita: Receita
}

const limite = limite01
const NEUTRO: Estado = { dx: 0, dy: 0, escala: 1, altura: 1, rot: 0, rx: 0, ry: 0, opacidade: 1, desfoque: 0 }

/** A receita num insert de `dur` s: num insert mais curto que a referência, quanto antes do fim cada card sai encolhe na
 *  mesma proporção (nenhum card sai antes de entrar); as entradas e saídas mantêm a duração (a suavidade), e só
 *  encolhem se não couberem na vida do card. Num insert mais longo, tudo fica como está (o repouso é que cresce). */
export function noTempo(r: Receita, dur: number): Receita {
  const k = Math.min(1, dur / Math.max(r.duracao_ref, 0.01))
  if (k >= 0.999) return r
  const mov = <M extends CardReceita['entrada'] | CardReceita['saida']>(m: M, f: number): M =>
    m && f < 0.999
      ? ({
          ...m,
          duracao: m.duracao * f,
          atraso: Object.fromEntries(Object.entries(m.atraso ?? {}).map(([p, v]) => [p, (v as number) * f])),
          dur: Object.fromEntries(Object.entries(m.dur ?? {}).map(([p, v]) => [p, (v as number) * f])),
        } as M)
      : m
  return {
    ...r,
    cards: r.cards.map((c) => {
      const sai = c.sai_antes_do_fim * k
      const vida = Math.max(c.fim_frac != null ? c.fim_frac * dur : dur - sai, 0.05) - c.inicio_frac * dur
      const soma = (c.entrada?.duracao ?? 0) + (c.saida?.duracao ?? 0)
      const f = soma > vida ? vida / soma : 1
      return { ...c, sai_antes_do_fim: sai, entrada: mov(c.entrada, f), saida: mov(c.saida, f) }
    }),
  }
}

/** O card com outro repouso (outro tamanho ou lugar). Um mergulho (a saída que amplia o card) guarda o ponto da imagem
 *  que fica parado (o "Mergulha em"), que é relativo ao card: o deslocamento da saída acompanha o tamanho novo. Medido
 *  num card largo, o mesmo deslocamento num card estreito (uma mídia em pé) jogaria o card para fora da área. */
export function comRepouso(c: CardReceita, rep: Partial<CardReceita['repouso']>): CardReceita {
  const novo = { ...c.repouso, ...rep }
  const s = c.saida
  if (!s || s.para.escala <= 1.05 || (novo.w === c.repouso.w && novo.h === c.repouso.h)) return { ...c, repouso: novo }
  const kx = novo.w / Math.max(c.repouso.w, 0.01)
  const ky = novo.h / Math.max(c.repouso.h, 0.01)
  return { ...c, repouso: novo, saida: { ...s, para: { ...s.para, dx: s.para.dx * kx, dy: s.para.dy * ky } } }
}

/** O tempo de cada card num insert de `dur` s: começa em `inicio_frac` da duração e termina `sai_antes_do_fim` antes do fim. */
export function janela(c: CardReceita, dur: number) {
  const ini = c.inicio_frac * dur
  const fim = Math.max(c.fim_frac != null ? Math.min(c.fim_frac * dur + (c.fim_mais ?? 0), dur) : dur - c.sai_antes_do_fim, ini + 0.05)
  return { ini, fim }
}

// o progresso (0 → 1, a curva pode passar do ponto) de uma propriedade num movimento, `t` s depois de ele começar
function progresso(m: Movimento, k: Propriedade, t: number) {
  const atraso = m.atraso?.[k] ?? 0
  const d = m.dur?.[k] ?? m.duracao - atraso
  const curva = m.curvas[k] ?? m.curvas.pos ?? ([0.16, 1, 0.3, 1] as Curva)
  return bezier(...curva)(limite((t - atraso) / Math.max(d, 0.01)))
}
const mistura = (a: number, b: number, p: number) => a + (b - a) * p

/** O estado do card no instante `rel` (s desde o começo do insert): o repouso, ou no meio da entrada ou da saída; `null`
 *  = fora da tela. */
export function estadoCard(c: CardReceita, rel: number, dur: number): Estado | null {
  const { ini, fim } = janela(c, dur)
  if (rel < ini || rel > fim) return null
  let e: Estado = { ...NEUTRO }
  if (c.entrada && rel < ini + c.entrada.duracao) {
    const t = rel - ini
    const de = c.entrada.de
    const pp = progresso(c.entrada, 'pos', t)
    const pr = progresso(c.entrada, 'rot', t)
    e = {
      dx: mistura(de.dx, 0, pp),
      dy: mistura(de.dy, 0, pp),
      escala: mistura(de.escala, 1, progresso(c.entrada, 'escala', t)),
      altura: mistura(de.altura ?? 1, 1, progresso(c.entrada, 'escala', t)),
      rot: mistura(de.rot, 0, pr),
      rx: mistura(de.rx, 0, pr),
      ry: mistura(de.ry, 0, pr),
      opacidade: limite(mistura(de.opacidade, 1, progresso(c.entrada, 'opacidade', t))),
      desfoque: Math.max(0, mistura(de.desfoque, 0, progresso(c.entrada, 'desfoque', t))),
    }
  }
  if (c.saida && rel > fim - c.saida.duracao) {
    const t = rel - (fim - c.saida.duracao)
    const pa = c.saida.para
    const pp = progresso(c.saida, 'pos', t)
    const pr = progresso(c.saida, 'rot', t)
    e = {
      dx: e.dx + mistura(0, pa.dx, pp),
      dy: e.dy + mistura(0, pa.dy, pp),
      escala: e.escala * mistura(1, pa.escala, progresso(c.saida, 'escala', t)),
      altura: (e.altura ?? 1) * mistura(1, pa.altura ?? 1, progresso(c.saida, 'escala', t)),
      rot: e.rot + mistura(0, pa.rot, pr),
      rx: e.rx + mistura(0, pa.rx, pr),
      ry: e.ry + mistura(0, pa.ry, pr),
      opacidade: e.opacidade * limite(mistura(1, pa.opacidade, progresso(c.saida, 'opacidade', t))),
      desfoque: e.desfoque + Math.max(0, mistura(0, pa.desfoque, progresso(c.saida, 'desfoque', t))),
    }
  }
  const z = c.continuo
  if (z) {
    const t = rel - ini
    e = { ...e, escala: e.escala * Math.pow(1 + z.escala, t), dx: e.dx + z.dx * t, dy: e.dy + z.dy * t, rot: e.rot + (z.rot ?? 0) * t }
  }
  return e
}

/** A escala do conteúdo do card no instante `rel` (1 = sem zoom). */
export function zoomMidia(c: CardReceita, rel: number, dur: number) {
  const z = c.zoom
  if (!z) return 1
  const t = rel - janela(c, dur).ini - z.inicio
  return mistura(1, z.escala, bezier(...z.curva)(limite(t / Math.max(z.duracao, 0.01))))
}

/** Os cantos do card (em % da área) na fração `f` da vida dele, entre as chaves medidas. */
export function cantosNoTempo(qs: NonNullable<CardReceita['quadros']>, f: number): [number, number][] {
  if (qs.length === 1 || f <= qs[0].f) return qs[0].q
  if (f >= qs[qs.length - 1].f) return qs[qs.length - 1].q
  let i = 0
  while (qs[i + 1].f < f) i++
  const a = qs[Math.max(i - 1, 0)], b = qs[i], c = qs[i + 1], d = qs[Math.min(i + 2, qs.length - 1)]
  const t = (f - b.f) / Math.max(c.f - b.f, 1e-6)
  const cr = (p0: number, p1: number, p2: number, p3: number) =>
    0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t)
  return b.q.map((_, k) => [cr(a.q[k][0], b.q[k][0], c.q[k][0], d.q[k][0]), cr(a.q[k][1], b.q[k][1], c.q[k][1], d.q[k][1])] as [number, number])
}

/** A matrix3d do CSS que leva o retângulo (0,0)–(w,h) px para os 4 cantos `q` (px): uma homografia. */
export function matrizDosCantos(w: number, h: number, q: [number, number][]): string {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q
  // homografia do quadrado unitário para o quadrilátero
  const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2
  const sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3
  const den = dx1 * dy2 - dx2 * dy1
  const g = (sx * dy2 - dx2 * sy) / den, hh = (dx1 * sy - sx * dy1) / den
  const a = x1 - x0 + g * x1, b = x3 - x0 + hh * x3, c = x0
  const d = y1 - y0 + g * y1, e = y3 - y0 + hh * y3, f = y0
  // do retângulo w×h para o unitário: dividir x por w e y por h
  const m = [a / w, d / w, 0, g / w, b / h, e / h, 0, hh / h, 0, 0, 1, 0, c, f, 0, 1]
  return `matrix3d(${m.map((v) => +v.toFixed(8)).join(',')})`
}

/** Quantas mídias a receita pede (os cards podem repetir mídias). */
export const nMidias = (r: Receita) => Math.max(...r.cards.map((c, k) => (c.midia ?? k) + 1))
/** A receita para `n` mídias. Numa receita que repete, os cards fixos ficam e o último (o molde) vira um card por mídia
 *  restante: a mídia k entra em k/n do insert e, se o molde termina antes do fim (uma sequência), sai em (k+1)/n. Com
 *  tantas mídias quanto os cards da receita (as da referência), os tempos medidos valem como estão (só o último card vai
 *  até o fim e sai só com `sai_ultimo`, como em qualquer número). */
/** Numa receita que não repete e pede mais mídias do que o insert tem (marcada para valer com menos, no "Vale em"), os
 *  cards das mídias que faltam mostram as que há, em rodízio (a 3ª janela da cascata volta à 1ª mídia). */
/** E com mais mídias do que a receita pede (a cascata medida com 3 mídias em rodízio, a cena com 8), cada card mostra
 *  uma mídia diferente, na ordem, e só repete quando acabam (com mais mídias do que cards, as que sobram não entram). */
export function paraMidias(r: Receita, n: number): Receita {
  if (!r.repete && n >= 1 && n < nMidias(r)) return { ...r, cards: r.cards.map((c, k) => ({ ...c, midia: (c.midia ?? k) % n })) }
  if (!r.repete && n > nMidias(r)) return { ...r, cards: r.cards.map((c, k) => ({ ...c, midia: k % n })) }
  if (!r.repete || n < 1) return r
  const fixos = r.cards.slice(0, -1)
  const molde = r.cards[r.cards.length - 1]
  // é sequência se algum card termina antes do fim (o molde pode ser o último, que vai até o fim)
  const seq = r.cards.some((c) => c.fim_frac != null && c.fim_frac < 1)
  // numa sequência com saída, cada card sai enquanto o próximo entra: fica na tela além da sua parte o tempo da saída
  const fimDe = (_c: CardReceita, k: number) => (k === n - 1 ? 1 : (k + 1) / n)
  // a saída começa quando o próximo entra: o card fica a duração dela além da sua parte
  const mais = (c: CardReceita, k: number) => (k < n - 1 && c.saida ? c.saida.duracao : 0)
  const ultimoSai = (k: number) => k < n - 1 || !!r.sai_ultimo
  // o número da referência: os fixos ficam como medidos e o molde entra quando entrava nela
  const comoMedida = n === r.cards.length
  const cards: CardReceita[] = fixos.map((c, k) => (seq && !comoMedida ? { ...c, fim_frac: fimDe(c, k), fim_mais: mais(c, k), saida: ultimoSai(k) ? c.saida : null } : c))
  for (let k = fixos.length; k < n; k++)
    cards.push({
      ...molde,
      midia: k,
      inicio_frac: k === 0 || comoMedida ? molde.inicio_frac : k / n,
      fim_frac: seq ? fimDe(molde, k) : molde.fim_frac,
      fim_mais: seq ? mais(molde, k) : molde.fim_mais,
      saida: seq && !ultimoSai(k) ? null : molde.saida,
      repouso: { ...molde.repouso, z: molde.repouso.z + k },
    })
  return { ...r, cards: n < fixos.length ? cards.slice(0, n) : cards }
}
/** O preset serve a um insert: o mesmo número de mídias e um dos formatos marcados (no outro formato, a receita se
 *  adapta: ver `paraFormato`). */
/** A receita levada para o outro formato. A metade de cima da tela dividida é a faixa central da tela cheia, na mesma
 *  largura: de tela cheia para dividida, o que está no meio da tela continua no meio e as alturas dobram (o que passa
 *  da área fica cortado); de dividida para tela cheia, os cards vão para a faixa do meio com metade da altura. */
function paraFormato(r: Receita, formato: Receita['formato']): Receita {
  if (r.formato === formato) return r
  const k = formato === 'dividida' ? 2 : 0.5 // quanto as medidas verticais (em % da área) mudam
  const y = (v: number) => (formato === 'dividida' ? (v - 25) * 2 : v / 2 + 25)
  const mov = <M extends CardReceita['entrada'] | CardReceita['saida']>(m: M): M => {
    if (!m) return m
    const chave = 'de' in m ? 'de' : 'para'
    const e = (m as unknown as Record<string, Estado>)[chave]
    return { ...m, [chave]: { ...e, dy: e.dy * k } }
  }
  return {
    ...r,
    formato,
    cards: r.cards.map((c) => ({
      ...c,
      repouso: { ...c.repouso, cy: y(c.repouso.cy), h: c.repouso.h * k },
      entrada: mov(c.entrada),
      saida: mov(c.saida),
      continuo: c.continuo ? { ...c.continuo, dy: c.continuo.dy * k } : c.continuo,
    })),
  }
}

/** O preset pronto para um insert do formato dado: a receita adaptada se o preset é do outro formato. */
export const noFormato = (p: Preset, formato: string, n?: number): Preset & { adaptado?: boolean } => {
  const r = n ? paraMidias(p.receita, n) : p.receita
  const q = r === p.receita ? p : { ...p, receita: r }
  return q.formato === formato || (formato !== 'vertical' && formato !== 'dividida') ? q : { ...q, receita: paraFormato(q.receita, formato), adaptado: true }
}

/** As fronteiras entre as mídias de uma receita já posta nas mídias: a fração do insert em que cada mídia (da 2ª em
 *  diante) entra, com 0 e 1 nas pontas. Sem uma ordem crescente (cards que não seguem as mídias), null. */
export function fronteiras(r: Receita, n: number): number[] | null {
  if (n < 2) return null
  const b = [0]
  for (let k = 1; k < n; k++) {
    const ini = r.cards.filter((c, j) => (c.midia ?? j) === k).map((c) => c.inicio_frac)
    if (!ini.length) return null
    b.push(Math.min(...ini))
  }
  b.push(1)
  return b.every((v, k) => k === 0 || v > b[k - 1]) ? b : null
}

/** A receita com o tempo de cada mídia na proporção escolhida na cena (`ajustes.tempos`, uma parte por mídia, somando 1):
 *  os tempos dos cards se esticam entre as fronteiras de antes e as novas (o que entrava no meio da parte da mídia 2 entra
 *  no meio da parte nova dela). Sem `tempos` (ou num número de mídias diferente), a receita como está. */
export function comTempos(r: Receita, tempos?: unknown): Receita {
  if (!Array.isArray(tempos) || tempos.length < 2 || tempos.some((t) => typeof t !== 'number' || !(t > 0))) return r
  const n = tempos.length
  const de = fronteiras(r, n)
  if (!de) return r
  const soma = (tempos as number[]).reduce((a, b) => a + b, 0)
  const para = [0]
  for (const t of tempos as number[]) para.push(para[para.length - 1] + t / soma)
  para[n] = 1
  const w = (t: number) => {
    const k = Math.max(0, Math.min(n - 1, de.findIndex((v, j) => j > 0 && t <= v) - 1))
    const f = de[k + 1] > de[k] ? (t - de[k]) / (de[k + 1] - de[k]) : 0
    return para[k] + Math.max(0, Math.min(1, f)) * (para[k + 1] - para[k])
  }
  return { ...r, cards: r.cards.map((c) => ({ ...c, inicio_frac: w(c.inicio_frac), ...(c.fim_frac != null ? { fim_frac: w(c.fim_frac) } : {}) })) }
}
