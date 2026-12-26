/** O adaptador: o projeto do 24 (como a API entrega, servidor/api.md) → o que o desenho do 19 espera. No 19 a página
 *  lia o `edicao.json` (planos da direção, pedidos de insert com preset e divisão calculada pela mídia); no 24 cada cena
 *  já diz tudo: a disposição (onde ficam o insert e o ator), a opção escolhida (as mídias, ou o motion e os campos), o
 *  preset do encaixe (ou o padrão da tabela), os ajustes do criador e os sons. Daqui sai a `Montagem`: as cenas prontas
 *  para desenhar, a sequência dos clipes, a legenda e os sons. Puro: nada de DOM nem de rede. */
import type { BibliotecaPrevia, CenaApi, EfeitoTransicao, MidiaApi, PresetApi, ProjetoApi } from './tipos'
import type { AjusteAtor, ModoAtor } from './ator'
import type { Divisao } from './divisao'
import type { AjusteEncaixe, FormatoMotion, MidiaPrevia, Sobreposto } from './desenho'
import type { Fala } from './motions'
import { cantosNoTempo, comTempos, estadoCard, janela, noFormato, noTempo, type Receita } from './presets'
import { comAjustes } from './ajustes'
import { divisaoPelaMidia, formaSemEscolha, RECEITA_CARD, receitaParaInsert, type Forma } from './divisao'
import { eventoNoTempo, eventosDaReceita, INTENSIDADES, type Catalogo, type EventoSom } from './sons'
import { ALTURA_PADRAO, blocosDaLegenda, foraDoInsert, type Bloco } from './legenda'

/** Como cada disposição do catálogo (motor/catalogo.json, 9:16) se desenha:
 *  - `ator`: `cheio` (o quadro todo), `metade` (embaixo do insert, enquadrado pelo rosto), `atras` (por cima do insert,
 *    no `modo` do 19: caixa ou canto) ou null (sem ator);
 *  - `divisao`: a área do insert (`f`: a fração da altura que ele ocupa em cima; `atras`: a tela toda);
 *  - `formato`: o formato do preset (a receita do 19 é desenhada para a tela cheia ou para a metade de cima);
 *  - `palco`: o palco do motion (1080×1920, 1080×960 ou 1080×1344).
 *  O `canto` do 24 é o ator recortado (só a pessoa, motor/recorte.py); enquanto não há a máscara do recorte, vai o canto do
 *  19 (o ator inteiro encolhido, de cantos redondos). Com a máscara, a `caixa` ganha a cabeça saindo por cima dela. O `comentario` (em aberto no spec §9) vai como a dividida 50/50. */
export type Disposicao = { ator: 'cheio' | 'metade' | 'atras' | null; divisao: Divisao | null; formato: 'vertical' | 'dividida'; palco: FormatoMotion; modo?: ModoAtor; semPreset?: true; sobreposto?: true }
const metade = (f: number): Divisao => ({ modo: 'metade', tipo: 'area', f })
const ATRAS: Divisao = { modo: 'atras', tipo: 'atras', f: 1 }
export const DISPOSICOES: Record<string, Disposicao> = {
  'full-ator': { ator: 'cheio', divisao: null, formato: 'vertical', palco: 'vertical' },
  'dividida-50-50': { ator: 'metade', divisao: metade(0.5), formato: 'dividida', palco: 'dividida' },
  'dividida-70-30': { ator: 'metade', divisao: metade(0.7), formato: 'dividida', palco: 'alto' },
  caixa: { ator: 'atras', divisao: ATRAS, formato: 'vertical', palco: 'vertical', modo: 'caixa' },
  canto: { ator: 'atras', divisao: ATRAS, formato: 'vertical', palco: 'vertical', modo: 'canto' },
  'insert-tela-cheia': { ator: null, divisao: null, formato: 'vertical', palco: 'vertical' },
  comentario: { ator: 'metade', divisao: metade(0.5), formato: 'dividida', palco: 'dividida' },
  // a Peça pronta (Personalizado, rota 2): a peça feita por fora na tela toda, como foi feita, sem preset
  peca: { ator: null, divisao: null, formato: 'vertical', palco: 'vertical', semPreset: true },
  // o Sobreposto: o ator na tela toda e a mídia por cima dele (uma imagem, um vídeo, uma tarja), sem preset; onde, de que
  // tamanho e como entra vêm do ajuste `sobreposto` (desenho.ts, sobrepostoNoLugar)
  sobreposto: { ator: 'cheio', divisao: null, formato: 'vertical', palco: 'vertical', semPreset: true, sobreposto: true },
}

export type InsertMidia = { tipo: 'midia'; midias: MidiaPrevia[]; receita: Receita | null; preset: string | null }
/** `formato`: o palco em que a página é desenhada; `area`: o da disposição. Com `recorte` (por uso), eles diferem e a
 *  janela na proporção da área, centrada em (cx, cy) do palco, cobre a área. */
export type InsertMotion = { tipo: 'motion'; id: string; codigo: string; campos: Record<string, unknown>; formato: FormatoMotion; area?: FormatoMotion; recorte?: { cx: number; cy: number } | null }
/** Uma cena pronta para desenhar, no tempo da saída. `insert` null numa disposição com insert: a mídia ainda não veio
 *  (a prévia mostra a área vazia). */
/** As caixas (topo, base, em fração da altura) dos cards de um preset na tela num instante `rel` da cena, com o ajuste
 *  do encaixe (zoom e posição). Ficam de fora os que cobrem a tela quase toda (um fundo feito da mídia, desfocado). */
function caixasDoInsert(receita: Receita, rel: number, dur: number, aj: AjusteEncaixe): [number, number][] {
  const r = noTempo(receita, dur)
  const zoom = aj.zoom ?? 1, dy = aj.y ?? 0
  const caixas: [number, number][] = []
  for (const c of r.cards) {
    const e = estadoCard(c, rel, dur)
    if (!e || e.opacidade < 0.2) continue
    const rep = c.repouso
    if ((rep.desfoque ?? 0) > 0.5 || (rep.w >= 95 && rep.h >= 95)) continue
    let topo: number, base: number
    if (c.quadros?.length) { // o card pelos cantos (a cascata, as torções): a altura que eles ocupam agora
      const jan = janela(c, dur)
      const ys = cantosNoTempo(c.quadros, (rel - jan.ini) / Math.max(jan.fim - jan.ini, 0.01)).map(([, y]) => y)
      topo = Math.min(...ys); base = Math.max(...ys)
    } else {
      const h = rep.h * (e.altura ?? 1) * e.escala, cy = rep.cy + e.dy
      topo = cy - h / 2; base = cy + h / 2
    }
    const [a, b] = [topo, base].map((y) => (50 + (y - 50) * zoom + dy) / 100)
    caixas.push([a, b])
  }
  return caixas
}

export type CenaMontada = {
  n: number
  ini: number
  fim: number
  disposicao: string
  /** A altura da legenda só nesta cena (`cena N legenda`), ou null: a da disposição. */
  legendaY: number | null
  /** A legenda desligada só nesta cena (`cena N legenda nao`). */
  semLegenda?: boolean
  d: Disposicao
  insert: InsertMidia | InsertMotion | null
  /** Os ajustes do criador: o do encaixe (zoom e posição do insert) e o do ator (`ajustes.ator`, o `AjusteAtor` do 19). */
  ajuste: AjusteEncaixe
  ajusteAtor: AjusteAtor | null
  fala: Fala
}

export type Clipe = { fonte: string; inicio: number; fim: number; ini: number; fim_saida: number }
/** Um som no relógio da saída, com o endereço do arquivo. */
export type SomNoTempo = EventoSom & { url: string }

export type Montagem = {
  largura: number
  altura: number
  deitado: boolean
  duracao: number
  clipes: Clipe[]
  fontes: ProjetoApi['fontes']
  /** O ponto do bruto (o clipe e o instante no arquivo) que toca no instante `s` da saída. */
  noBruto: (s: number) => { k: number; t: number }
  /** O instante da saída do ponto `t` do arquivo dentro do clipe `k`. */
  naSaida: (k: number, t: number) => number
  enquadramentoX: number
  vinheta: string | null
  /** O fundo atrás dos inserts com moldura (o card da tela dividida), o mesmo no vídeo todo (`projeto.fundo`). */
  fundo: string
  /** O volume do ator (o nível em dB do projeto), de 0 a 1. */
  volumeAtor: number
  cenas: CenaMontada[]
  cenaEm: (t: number) => CenaMontada | null
  legenda: Bloco[]
  /** Os sons que já se sabem sem abrir as páginas dos motions: os da cena (`enriquecimento.sons`) e os dos presets. */
  sons: SomNoTempo[]
  catalogo: Catalogo
  ganhoPresets: number
  /** Os cortes com efeito visual (luz, brilho, zoom): o instante do corte na saída e o efeito da transição que vale. */
  efeitos: { t: number; efeito: EfeitoTransicao }[]
  /** A trilha de fundo em trechos: cada uma de `ini` até a próxima (a primeira em 0; as trocas na palavra escolhida). */
  trilhas: { ini: number; codigo: string | null }[]
}

const db = (x: number | undefined) => Math.pow(10, (x ?? 0) / 20)
/** O nível da fala (dBFS, percentil 90 em janelas de 50 ms) nas referências do 18: os sons de apoio foram medidos para ela. */
const VOZ_REF = -14

/** A proporção (largura ÷ altura) de uma mídia: pelas medidas, ou pelo formato ("16:10"); sem nada, 16:9. */
export function aspecto(m: MidiaApi): number {
  if (m.largura && m.altura) return m.largura / m.altura
  const f = m.formato?.match(/^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/)
  return f ? Number(f[1]) / Number(f[2]) : 16 / 9
}

/** O vídeo da prévia direto do servidor (:8724), por um de vários nomes `*.localhost` (o Chrome os manda todos para
 *  esta máquina). O Chrome abre só 6 conexões por endereço: com a API, os eventos ao vivo e todos os vídeos no mesmo
 *  :5240, os vídeos tocando e carregando ocupavam todas, e o insert seguinte (ou um fetch da API) esperava na fila.
 *  Cada arquivo cai sempre no mesmo nome (o cache do navegador vale), espalhados em `GRUPOS` endereços. */
const GRUPOS = 6
export function midiaPorHost(u: string, grupo?: string): string {
  if (!u.startsWith('/midia/') || typeof location === 'undefined') return u
  // de outro aparelho (pelo Tailscale), `*.localhost` seria o próprio aparelho: a mídia vai pelo endereço do app
  if (location.hostname !== 'localhost' && location.hostname !== '127.0.0.1') return u
  let h = 0
  for (const ch of u) h = (h * 31 + ch.charCodeAt(0)) | 0
  return `${location.protocol}//${grupo ?? `m${Math.abs(h) % GRUPOS}`}.localhost:8724${u}`
}

/** A mídia pronta para tocar. Um trecho vem com a `url` do arquivo do pai e `#t=ini,fim` (servidor/api.md). */
function midiaPrevia(m: MidiaApi): MidiaPrevia {
  const [cru, frag] = (m.url ?? '').split('#') // sem arquivo (um trecho quebrado no banco): não derruba a prévia
  const url = midiaPorHost(cru)
  const t = frag?.match(/^t=([\d.]+)(?:,([\d.]+))?$/)
  return {
    codigo: m.codigo,
    url,
    video: m.tipo !== 'imagem',
    inicio: t ? Number(t[1]) : m.inicio ?? 0,
    fim: t?.[2] ? Number(t[2]) : m.fim ?? null,
    aspecto: aspecto(m),
    recorte: m.recorte ?? null,
    exportacao: m.exportacao ? { ...m.exportacao, url: midiaPorHost(m.exportacao.url) } : null,
  }
}

/** O insert da cena: as mídias da opção escolhida, encaixadas pelo preset (o escolhido ou o padrão da tabela de encaixe;
 *  sem nenhum, o encaixe simples), ou o motion com os campos. */
/** A tela dividida em três proporções fixas (a fração do insert): 50/50, 60/40 e 70/30. Uma `proporcao` livre de antes
 *  vai para a mais perto. */
export const proporcaoFixa = (v: number) => [0.5, 0.6, 0.7].reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a))

/** O insert que ocupa o quadro todo (Insert tela cheia, Caixa, Canto) em card (o preset desenha a mídia numa janela) ou cheio (a mídia cobre o quadro todo, sem preset):
 *  o que o criador escolheu (`encaixe.ajustes.cheio`); sem escolha, a mídia em pé (9:16) vai cheia, como no 18, e a
 *  deitada, em card. */
export function telaCheia(c: CenaApi): boolean {
  const v = (c.encaixe?.ajustes ?? {}).cheio
  if (typeof v === 'boolean') return v
  const ms = c.opcoes_info?.[c.escolhida]?.midias ?? []
  return ms.length > 0 && ms.every((m) => aspecto(m) < 0.75)
}

function insertDa(c: CenaApi, d: Disposicao, bib: BibliotecaPrevia): InsertMidia | InsertMotion | null {
  const info = c.opcoes_info?.[c.escolhida]
  const ef = c.efetiva
  if (ef.motion) {
    const id = bib.motions.find((m) => m.codigo === ef.motion)?.id ?? info?.motion?.id
    const rc = ef.recorte
    return id ? { tipo: 'motion', id, codigo: ef.motion, campos: ef.campos ?? {}, formato: rc?.palco ?? d.palco, area: d.palco, recorte: rc ? { cx: rc.cx, cy: rc.cy } : null } : null
  }
  const midias = (info?.midias ?? []).map(midiaPrevia)
  if (!midias.length) return null
  // quando o insert ocupa o quadro todo (a tela cheia, a Caixa e o Canto), a mídia em card (o preset) ou cheia (sem preset)
  if (d.semPreset) return { tipo: 'midia', midias, receita: null, preset: null }
  if ((!d.divisao || d.divisao === ATRAS) && telaCheia(c)) {
    // o Corte seco na tela cheia (as mídias trocam no corte); com o "Zoom lento" (`rapidos.camera`), cada mídia entra no corte e vai aproximando,
    // devagar, desde que aparece (a cena inteira, não a mídia dentro de um card)
    const cam = c.encaixe?.rapidos?.camera
    const z = cam === 'Mais' ? 0.03 : cam === 'Leve' ? 0.015 : 0
    // várias mídias: trocam no corte, em partes iguais do tempo da cena (a k-ésima de k/n a (k+1)/n)
    // uma mídia deitada (4:3, 16:9) aparece inteira, na proporção dela, sobre o fundo: nunca cortada para 9:16
    const deitada = midias.some((m) => m.aspecto >= 0.75)
    if (!z && midias.length < 2 && !deitada) return { tipo: 'midia', midias, receita: null, preset: null }
    // um card por mídia, cada um na sua parte do tempo; a deitada na largura toda, na altura da proporção dela (a
    // em pé cobre o quadro)
    const n = midias.length
    const base: Receita = { formato: 'vertical', fundo: deitada ? 'proprio' : 'nenhum', duracao_ref: 3, sons: [], cards: midias.map((m, k) => ({
      midia: k, inicio_frac: k / n, sai_antes_do_fim: 0, fim_frac: k === n - 1 ? 1 : (k + 1) / n, ajuste: 'cover', zoom: null, entrada: null, saida: null,
      repouso: { cx: 50, cy: 50, w: 100, h: Math.min(100, (100 * 9) / 16 / Math.max(m.aspecto, 0.01)), rot: 0, rx: 0, ry: 0, raio: 0, z: 1 + k, sombra: false },
      continuo: z ? { escala: z, dx: 0, dy: 0, rot: 0 } : null })) } as unknown as Receita
    const pronto = noFormato({ id: 'cheia', nome: 'Tela cheia', formato: 'vertical', receita: base }, d.formato, midias.length)
    return { tipo: 'midia', midias, receita: comTempos(pronto.receita, c.encaixe?.ajustes?.tempos), preset: null }
  }
  const p = presetDa(c, bib)
  let receita: Receita | null = null
  if (p) {
    // os ajustes rápidos da cena (`encaixe.rapidos`, do 18): "antes" na receita original, "depois" na já posta na mídia
    const rap = c.encaixe?.rapidos
    const pronto = noFormato({ ...p, receita: comAjustes(p.receita, rap, 'antes') }, d.formato, midias.length)
    receita = comTempos(comAjustes(receitaParaInsert(pronto.receita, d.divisao, midias.map((m) => m.aspecto), d.formato), rap, 'depois'), c.encaixe?.ajustes?.tempos)
  } else if (d.divisao?.card) {
    // o card da tela dividida sem preset: a mídia num card na proporção dela, sobre o fundo
    const pronto = noFormato({ id: 'card', nome: 'Card', formato: 'dividida', receita: RECEITA_CARD }, 'dividida', midias.length)
    receita = receitaParaInsert(pronto.receita, d.divisao, midias.map((m) => m.aspecto), d.formato)
  }
  return { tipo: 'midia', midias, receita, preset: p?.codigo ?? null }
}

function presetDa(c: CenaApi, bib: BibliotecaPrevia) {
  const codigo = c.encaixe?.preset ?? c.encaixe_linha?.padrao ?? null
  return codigo ? bib.presets.find((x) => x.codigo === codigo || x.id === codigo) ?? null : null
}

/** A tela dividida em pé com mídia: a área do insert sai da mídia e da forma (card ou tela toda), como no 18; com um
 *  motion (ou deitado) fica a da disposição. A forma: a escolhida na cena (`ajustes.forma`) ou a que o preset traz. */
function divididaPelaMidia(c: CenaApi, d: Disposicao, bib: BibliotecaPrevia, deitado: boolean): Disposicao {
  if (deitado || d.formato !== 'dividida' || d.ator !== 'metade' || c.efetiva?.motion) return d
  const midias = c.opcoes_info?.[c.escolhida]?.midias ?? []
  if (!midias.length) return d
  return { ...d, divisao: divisaoDaDividida(presetDa(c, bib), midias.map(aspecto), c.encaixe?.ajustes?.forma, d.divisao?.f) }
}

/** A divisão da tela dividida em pé pela mídia (`divisaoPelaMidia`): a forma escolhida na cena (`ajustes.forma`) ou a
 *  que o preset traz; vários cards ao mesmo tempo ou em sequência (várias mídias, ou um preset de vários cards; o que se
 *  repete por mídia, com uma só, é um card) deixam a área fixa. */
function divisaoDaDividida(p: PresetApi | null, aspectos: number[], escolhida?: unknown, fatia = 0.5): Divisao {
  const forma: Forma = escolhida === 'card' || escolhida === 'tela-toda' ? escolhida : formaSemEscolha(p, aspectos)
  const varios = aspectos.length > 1 || (!!p && !p.receita.repete && p.receita.cards.length > 1)
  // sem preset (o card simples), com um de card único ou com um que repete por mídia, várias mídias são uma sequência no
  // mesmo lugar
  const sequencia = aspectos.length > 1 && (!p || !!p.receita.repete || p.receita.cards.length === 1)
  return divisaoPelaMidia(forma, aspectos, varios, fatia, sequencia)
}

/** Um preset numa situação simulada (a página Presets, como a Simulação do 18): a disposição e as proporções das mídias
 *  (largura ÷ altura), pelas mesmas regras da prévia — a divisão pela mídia na tela dividida, a mídia em pé cobrindo a
 *  tela inteira sem preset onde o ator não divide a tela (`telaCheia`), a receita no formato e nas mídias. */
export function simular(p: PresetApi, disposicao: string, aspectos: number[], forma?: Forma): { d: Disposicao; receita: Receita | null; cheia: boolean } {
  const d0 = DISPOSICOES[disposicao] ?? DISPOSICOES['dividida-50-50']
  const d = d0.formato === 'dividida' && d0.ator === 'metade' ? { ...d0, divisao: divisaoDaDividida(p, aspectos, forma, d0.divisao?.f) } : d0
  const cheia = (!d.divisao || d.divisao === ATRAS) && aspectos.every((a) => a < 0.75)
  if (cheia) return { d, receita: null, cheia }
  return { d, receita: receitaParaInsert(noFormato(p, d.formato, aspectos.length).receita, d.divisao, aspectos, d.formato), cheia }
}

const numero = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)

export function adaptar(dados: ProjetoApi, bib: BibliotecaPrevia): Montagem {
  const pj = dados.projeto
  const largura = pj.saida?.largura ?? 1080
  const altura = pj.saida?.altura ?? 1920
  const clipes = [...dados.clipes].sort((a, b) => a.ini - b.ini)
  const duracao = dados.duracao || clipes[clipes.length - 1]?.fim_saida || 0
  // a aceleração do ator vem embutida nos clipes: cada segundo do bruto dura (fim_saida − ini) ÷ (fim − inicio) na saída
  const passo = (c: Clipe) => (c.fim_saida - c.ini) / Math.max(c.fim - c.inicio, 1e-6)
  const noBruto = (s: number) => {
    let k = clipes.findIndex((c) => s < c.fim_saida)
    if (k < 0) k = clipes.length - 1
    const c = clipes[k]
    if (!c) return { k: 0, t: 0 }
    return { k, t: c.inicio + Math.min(Math.max((s - c.ini) / passo(c), 0), c.fim - c.inicio) }
  }
  const naSaida = (k: number, t: number) => {
    const c = clipes[k]
    return c ? c.ini + (Math.min(Math.max(t, c.inicio), c.fim) - c.inicio) * passo(c) : 0
  }

  const palavras = [...dados.palavras].sort((a, b) => a.ini - b.ini)
  // a primeira palavra que começa em `t` ou depois (busca binária: as palavras de cada cena e as cenas da legenda saíam
  // de varreduras inteiras, 500 cenas × 7 mil palavras a cada montagem, e a montagem se refaz a cada passo de um arrasto)
  const desde = <T extends { ini: number }>(xs: T[], t: number) => {
    let a = 0, b = xs.length
    while (a < b) { const m = (a + b) >> 1; if (xs[m].ini < t) a = m + 1; else b = m }
    return a
  }
  const falaEntre = (ini: number, fim: number) => {
    const r = []
    for (let k = desde(palavras, ini - 0.01); k < palavras.length && palavras[k].ini < fim; k++) r.push(palavras[k])
    return r
  }
  const inicioDa = new Map(palavras.map((w) => [w.id, w.ini]))
  const comRecorte = Object.values(dados.fontes ?? {}).some((f) => f.recorte)
  const cenas: CenaMontada[] = dados.cenas
    .filter((c) => c.ini != null && c.fim != null && c.fim > c.ini)
    .map((c) => {
      const disposicao = c.efetiva?.disposicao ?? c.disposicao
      const aj = c.encaixe?.ajustes ?? {}
      // a tela dividida na proporção que o criador escolheu (`ajustes.proporcao`: 0,5, 0,6 ou 0,7, a fração do insert)
      const d0 = DISPOSICOES[disposicao] ?? DISPOSICOES['full-ator']
      const prop = numero(aj.proporcao)
      const d: Disposicao = divididaPelaMidia(c, prop && disposicao.startsWith('dividida') ? { ...d0, divisao: metade(proporcaoFixa(prop)) } : d0, bib, largura > altura)
      const ator = aj.ator && typeof aj.ator === 'object' ? (aj.ator as AjusteAtor) : null
      const ini = c.ini!
      const fim = c.fim!
      return {
        n: c.n,
        ini,
        fim,
        disposicao,
        legendaY: c.legenda_y ?? null,
        semLegenda: !!c.sem_legenda,
        d,
        insert: d.divisao || !d.ator || d.sobreposto ? insertDa(c, d, bib) : null,
        ajuste: { zoom: numero(aj.zoom), x: numero(aj.x), y: numero(aj.y), sobreposto: aj.sobreposto && typeof aj.sobreposto === 'object' ? (aj.sobreposto as Sobreposto) : undefined },
        // com o recorte do ator pronto: o canto vira só a pessoa (sem o cenário); na caixa a cabeça sai por cima dela (a não
        // ser que o criador a ponha para dentro). Na tela dividida a cabeça nunca sai: o ator fica na área dele
        ajusteAtor: d.modo
          ? { ...(ator ?? {}), modo: d.modo === 'canto' && comRecorte ? 'recortado' : d.modo, cabeca: d.modo === 'caixa' && comRecorte && (ator?.cabeca ?? true) }
          : ator && { ...ator, cabeca: false },
        fala: falaEntre(ini, fim).map((w) => ({ texto: w.texto, ini: +(w.ini - ini).toFixed(3), fim: +(w.fim - ini).toFixed(3) })),
      }
    })
    .sort((a, b) => a.ini - b.ini)
  const doApi = [...cenas] // as montadas na ordem da API (os sons e as transições contam por ela)
  // os intercalados: a cena que cobriria o vídeo de fora acaba onde ele começa, e no lugar dele entra a tela dele (o motion
  // com a mídia e os campos; sem motion, a mídia cobrindo o quadro), sem ator e sem legenda (não há fala do ator ali)
  for (const [k, x] of (dados.intercalados ?? []).entries()) {
    const antes = cenas.find((c) => c.ini < x.ini + 1e-6 && c.fim > x.ini + 1e-6)
    if (antes) antes.fim = x.ini
    const d = DISPOSICOES['insert-tela-cheia']
    const id = x.motion ? bib.motions.find((m) => m.codigo === x.motion)?.id : undefined
    const f = dados.fontes[x.midia]
    const insert: InsertMidia | InsertMotion | null = id
      ? { tipo: 'motion', id, codigo: x.motion!, campos: { ...(x.campos ?? {}), midia: [x.midia] }, formato: 'vertical', area: 'vertical', recorte: null }
      : f ? { tipo: 'midia', midias: [midiaPrevia({ codigo: x.midia, tipo: 'video', url: `${f.proxy}#t=${x.inicio},${x.inicio + x.fim - x.ini}`, largura: 9, altura: 16 })], receita: null, preset: null } : null
    cenas.push({ n: 10000 + k, ini: x.ini, fim: x.fim, disposicao: 'insert-tela-cheia', legendaY: null, d, insert, ajuste: {}, ajusteAtor: null, fala: [] })
  }
  cenas.sort((a, b) => a.ini - b.ini)
  const cenaEm = (t: number) => {
    const k = desde(cenas, t + 1e-9) - 1 // a última que começa até `t`
    const c = k >= 0 && t < cenas[k].fim ? cenas[k] : cenas.find((x) => t >= x.ini && t < x.fim)
    return c ?? (t >= duracao && cenas.length ? cenas[cenas.length - 1] : null)
  }

  const ligada = pj.legenda?.ligada ?? true
  // nunca a legenda junto de um lettering (o comentário k78 da VSL 19): as palavras ditas durante uma cena de um motion
  // que as escreve (`escreve_fala` no cabeçalho dele, ou um `lettering…`) ficam fora da legenda
  const escreve = new Set(bib.motions.filter((m) => m.escreve_fala).map((m) => m.id))
  const ehLettering = (c: CenaMontada | null) => c?.insert?.tipo === 'motion' && (escreve.has(c.insert.id) || c.insert.id.startsWith('lettering'))
  // e as de uma cena com a legenda desligada (`cena N legenda nao`)
  const faladas = palavras.filter((w) => { const c = cenaEm(w.ini + 0.01); return !ehLettering(c) && !c?.semLegenda })
  const legenda = ligada ? blocosDaLegenda(faladas, pj.legenda?.modo ?? 'palavra', dados.legenda?.ajustes ?? {}, (t) => cenaEm(t)?.disposicao ?? 'full-ator',
    (t) => {
      const c = cenaEm(t), d = c?.d
      if (c?.legendaY != null) return c.legendaY // a altura escolhida só nesta cena (`cena N legenda`)
      if (d?.formato === 'dividida' && d.ator === 'metade' && d.divisao) return d.divisao.f
      // o insert na tela toda num preset que não a cobre (um card quadrado no meio): a legenda vai abaixo (ou acima) dele
      return c && !d?.ator && d?.formato === 'vertical' && c.insert?.tipo === 'midia' && c.insert.receita
        ? foraDoInsert(caixasDoInsert(c.insert.receita, t - c.ini, c.fim - c.ini, c.ajuste), ALTURA_PADRAO[c.disposicao]) : null
    }) : []

  // os sons: o catálogo da biblioteca (o id, a duração e o golpe de cada som), os da cena e os dos presets
  const catalogo: Catalogo = {
    sons: bib.sons.map((s) => ({ id: s.id, nome: s.nome ?? s.id, familia: '', duracao: s.duracao ?? 0.3, ataque: s.ataque ?? 0 })),
    intensidades: INTENSIDADES,
  }
  const url = new Map(bib.sons.map((s) => [s.id, s.url]))
  const porCodigo = new Map(bib.sons.map((s) => [s.codigo, s.id]))
  // os sons de apoio na mesma relação com a voz que nas referências (do 18: sons.fator_da_voz): numa voz mais baixa
  // (−26 dB numa VSL contra −14 dB das referências), tudo desce junto; numa mais alta, sobe (de 0,1× a 3×)
  const nivelVoz = (pj.audio as { nivel_voz?: { db?: number } } | undefined)?.nivel_voz?.db
  const fatorVoz = nivelVoz == null ? 1 : Math.min(Math.max(Math.pow(10, (nivelVoz - VOZ_REF) / 20), 0.1), 3)
  const ganhoPresets = db(pj.audio?.niveis?.presets) * fatorVoz
  const ganhoTransicoes = db((pj.audio?.niveis as { transicoes?: number } | undefined)?.transicoes) * fatorVoz
  const sons: SomNoTempo[] = []
  const com = (e: EventoSom | null) => {
    const u = e && url.get(e.som)
    if (e && u) sons.push({ ...e, ganho: e.ganho * ganhoPresets, url: u })
  }
  for (const c of dados.cenas) {
    for (const s of c.enriquecimento?.sons ?? []) {
      const quando = inicioDa.get(s.palavra)
      const id = porCodigo.get(s.som) ?? s.som
      if (quando != null) com(eventoNoTempo({ som: id, intensidade: 'baixo', atraso: 0 }, quando, catalogo))
    }
  }
  // os sons do preset, com a escolha da cena em cada momento (`encaixe.ajustes.sons`: um som das opções, ou null, mudo)
  const idDe = (x: string | null | undefined) => (x ? porCodigo.get(x) ?? x : null)
  // as cenas da API na mesma ordem das montadas (as sem tempo ficaram de fora)
  const apis = dados.cenas.filter((c) => c.ini != null && c.fim != null && c.fim > c.ini)
  apis.forEach((api, i) => {
    const c = doApi[i]
    if (!(c?.insert?.tipo === 'midia' && c.insert.receita)) return
    const escolha = ((api.encaixe?.ajustes ?? {}) as { sons?: Record<string, string | null> }).sons ?? {}
    const sonsR = (c.insert.receita.sons ?? []).map((s) => ({ ...s, som: idDe(s.momento in escolha ? escolha[s.momento] : s.som) }))
    for (const e of eventosDaReceita({ ...c.insert.receita, sons: sonsR }, c.fim - c.ini, catalogo)) com({ ...e, t: e.t + c.ini })
  })
  // o som da transição de entrada, com o golpe no corte (a escolha da cena: `enriquecimento.entrada_som`)
  const transicoes = new Map((bib.transicoes ?? []).flatMap((x) => [[x.codigo ?? x.id, x], [x.id, x]] as const))
  const efeitos: Montagem['efeitos'] = []
  apis.forEach((api, i) => {
    // a transição que vale: a escolhida ou, sem escolha, a automática (o servidor resolve: `efetiva.entrada`)
    const ent = api.efetiva?.entrada !== undefined ? api.efetiva.entrada : api.enriquecimento?.entrada
    const tr = ent ? transicoes.get(ent) : null
    const c = doApi[i]
    if (i > 0 && c && tr?.efeito && tr.efeito.tipo !== 'seco') efeitos.push({ t: c.ini, efeito: tr.efeito })
    if (!tr?.som || !c) return
    const enr = api.enriquecimento as { entrada_som?: string | null }
    const som = idDe('entrada_som' in enr ? enr.entrada_som : tr.som.som)
    const e = eventoNoTempo({ som, intensidade: tr.som.intensidade === 'medio' ? 'medio' : 'baixo', atraso: tr.som.atraso ?? 0 }, c.ini, catalogo)
    const u = e && url.get(e.som)
    if (e && u) sons.push({ ...e, ganho: e.ganho * ganhoTransicoes, grupo: 'transicoes', url: u })
  })
  sons.sort((a, b) => a.t - b.t)

  return {
    largura,
    altura,
    deitado: largura > altura,
    duracao,
    clipes,
    fontes: dados.fontes,
    noBruto,
    naSaida,
    enquadramentoX: pj.enquadramento?.x ?? 0.5,
    vinheta: pj.look?.vinheta ?? null,
    fundo: pj.fundo ?? 'gradiente',
    volumeAtor: Math.min(db(pj.audio?.niveis?.ator), 1),
    cenas,
    cenaEm,
    legenda,
    sons,
    catalogo,
    ganhoPresets,
    efeitos,
    trilhas: [{ ini: 0, codigo: pj.audio?.fundo ?? null },
      ...(pj.audio?.trocas ?? []).flatMap((x) => { const t = inicioDa.get(x.palavra); return t == null ? [] : [{ ini: t, codigo: x.trilha }] })]
      .sort((a, b) => a.ini - b.ini),
  }
}

// ---------------------------------------------------------------- o efeito das transições no quadro (do 18)

/** O vídeo da luz colorida (do 18: 540×960, 30 fps, VP9 com transparência, 0,433 s; começa `antes` s antes do corte). */
export const LUZ = { src: '/midia/biblioteca/transicoes/luz.webm', duracao: 0.433 }
const suave = (u: number) => { const x = Math.min(Math.max(u, 0), 1); return x * x * (3 - 2 * x) }
/** O envelope de um efeito em volta do corte (o do 18, `transicoes.envelope`): sobe até o corte em `antes` s e desce em
 *  `depois` s (smoothstep). */
function envelope(e: EfeitoTransicao, tCorte: number, t: number): number {
  const antes = e.antes ?? 0, depois = e.depois ?? 0
  if (t < tCorte) return antes > 0 ? suave((t - (tCorte - antes)) / antes) : 0
  return depois > 0 ? 1 - suave((t - tCorte) / depois) : 0
}
/** O que as transições fazem no instante `t` (o `efeitoNoTempo` do 18, a mesma curva da exportação de lá): a escala e o
 *  desfoque (0–1) do zoom, o branco do brilho, o preto do mergulho e a luz (o instante dentro do vídeo dela). */
export type EfeitoNoTempo = { escala: number; desfoque: number; branco: number; preto: number; luz: number | null }
export function efeitoNoTempo(efeitos: Montagem['efeitos'], t: number): EfeitoNoTempo {
  const r: EfeitoNoTempo = { escala: 1, desfoque: 0, branco: 0, preto: 0, luz: null }
  for (const { t: tc, efeito: e } of efeitos) {
    const antes = e.antes ?? 0, depois = e.depois ?? 0, forca = e.forca ?? 1
    if (t < tc - antes - 0.01 || t > tc + Math.max(depois, e.tipo === 'luz' ? LUZ.duracao : 0) + 0.01) continue
    const k = envelope(e, tc, t)
    if (e.tipo === 'zoom') {
      r.escala += 0.22 * forca * k
      r.desfoque = Math.max(r.desfoque, Math.min(forca * k, 1))
    } else if (e.tipo === 'brilho') r.branco = Math.max(r.branco, 0.85 * forca * k)
    else if (e.tipo === 'preto') r.preto = Math.max(r.preto, forca * k)
    else if (e.tipo === 'luz') {
      const rel = t - (tc - antes)
      if (rel >= 0 && rel <= LUZ.duracao) r.luz = rel
    }
  }
  return r
}

/** Os sons de um motion a partir das marcas da página dele (o momento e o instante) e dos sons que o preset declara. */
export function sonsDoMotion(m: Montagem, bib: BibliotecaPrevia, c: CenaMontada, marcas: { momento: string; t: number; dur?: number }[], declarados: Record<string, { som?: string | null; intensidade?: string }>): SomNoTempo[] {
  const url = new Map(bib.sons.map((s) => [s.id, s.url]))
  return marcas.flatMap((mk) => {
    const d = declarados[mk.momento]
    if (!d?.som || mk.t >= c.fim - c.ini) return []
    const e = eventoNoTempo({ som: d.som, intensidade: d.intensidade === 'medio' ? 'medio' : 'baixo', atraso: 0 }, mk.t, m.catalogo, mk.dur)
    const u = e && url.get(e.som)
    return e && u ? [{ ...e, t: e.t + c.ini, ganho: e.ganho * m.ganhoPresets, url: u }] : []
  })
}
