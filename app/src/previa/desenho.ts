/** O desenho da camada dos inserts e motions (do 19: render/src/desenho.ts, que era o React do 18 em TS puro): cada
 *  quadro descreve a árvore (`V`) e `desenhar` acerta o DOM por chave — o mesmo vídeo continua o mesmo elemento de um
 *  quadro para o outro (não carrega de novo). As classes são as do 19, definidas em previa.css dentro do quadro.
 *  No 24 a mesma camada serve à prévia ao vivo (os vídeos tocam, ressincronizados quando escapam) e à exportação (cada
 *  vídeo parado no quadro exato): `MODO`. */
import type { Estilo } from './tipos'
import { cantosNoTempo, estadoCard, janela, matrizDosCantos, noTempo, zoomMidia, type Receita } from './presets'
import { areaDoInsert, type Divisao } from './divisao'
import { QUADRO } from './quadro'

/** Um elemento descrito: `chave` única entre os irmãos; `criar` roda ao criar e `depois`, a cada quadro (os vídeos). */
export type V = {
  chave: string
  tag?: string
  classe?: string
  estilo?: Estilo
  atributos?: Record<string, string>
  texto?: string
  filhos?: (V | false | null | undefined)[]
  criar?: (el: HTMLElement) => void
  depois?: (el: HTMLElement) => void
}

/** Como os vídeos seguem o relógio: `exato` (a exportação: parados no quadro pedido) ou ao vivo (tocando junto, na
 *  `velocidade` da prévia, buscados só quando escapam). A prévia acerta antes de cada desenho. */
export const MODO = { exato: false, tocando: false, velocidade: 1 }

const guardados = new WeakMap<Element, Map<string, HTMLElement>>()
const estilos = new WeakMap<Element, Estilo>()

/** Acerta os filhos de `pai` com a descrição: cria o que falta, atualiza o resto e tira o que sobrou (que fica guardado:
 *  um vídeo que volta à tela volta com o quadro carregado). */
export function desenhar(pai: HTMLElement, filhos: (V | false | null | undefined)[]) {
  let mapa = guardados.get(pai)
  if (!mapa) guardados.set(pai, (mapa = new Map()))
  const vs = filhos.filter((v): v is V => !!v)
  const els = vs.map((v) => {
    const tag = (v.tag ?? 'div').toUpperCase()
    let el = mapa.get(v.chave)
    if (!el || el.tagName !== tag) {
      el = document.createElement(tag)
      el.dataset.k = v.chave
      mapa.set(v.chave, el)
      v.criar?.(el)
    }
    return el
  })
  // primeiro sai o que sobrou, e só depois o resto entra no lugar: mover um iframe recarrega a página dele
  const ficam = new Set(els)
  for (const el of [...pai.children]) {
    if (ficam.has(el as HTMLElement)) continue
    // um vídeo que sai da tela para de tocar (senão segue tocando escondido, guardado no mapa)
    el.querySelectorAll('video').forEach((v) => v.pause())
    if (el instanceof HTMLVideoElement) el.pause()
    el.remove()
  }
  vs.forEach((v, i) => {
    const el = els[i]
    if (pai.children[i] !== el) pai.insertBefore(el, pai.children[i] ?? null)
    if (el.className !== (v.classe ?? '')) el.className = v.classe ?? ''
    for (const [k, valor] of Object.entries(v.atributos ?? {})) if (el.getAttribute(k) !== valor) el.setAttribute(k, valor)
    aplicarEstilo(el, v.estilo ?? {})
    if (v.texto != null) {
      if (el.textContent !== v.texto) el.textContent = v.texto
    } else desenhar(el, v.filhos ?? [])
    v.depois?.(el)
  })
}

function aplicarEstilo(el: HTMLElement, novo: Estilo) {
  const antes = estilos.get(el) ?? {}
  const s = el.style as unknown as Record<string, string>
  for (const k of Object.keys(antes)) if (novo[k] == null) s[k] = ''
  for (const [k, v] of Object.entries(novo)) if (v != null && antes[k] !== v) s[k] = String(v)
  estilos.set(el, novo)
}

// ---------------------------------------------------------------- os fundos (do 19)

/** O relógio do vídeo (s): a chuva toca o loop nele, no editor e na exportação. */
let relogio = 0
export const definirRelogio = (t: number) => void (relogio = t)

// a chuva no relógio: parada no instante dele (na exportação e com o editor parado) ou tocando, corrigida se escapa
function chuvaNoRelogio(v: HTMLVideoElement) {
  if (!v.duration) return
  const alvo = relogio % v.duration
  const tocar = MODO.tocando && !MODO.exato
  if (!tocar) {
    if (!v.paused) v.pause()
    if (Math.abs(v.currentTime - alvo) > 0.001) v.currentTime = alvo
    return
  }
  if (Math.abs(v.playbackRate - MODO.velocidade) > 1e-3) v.playbackRate = MODO.velocidade
  const d = Math.abs(v.currentTime - alvo)
  if (Math.min(d, v.duration - d) > 0.3) v.currentTime = alvo
  if (v.paused) void v.play().catch(() => {})
}

/** Os fundos atrás dos inserts com moldura e dos motions: 3 claros e 2 escuros. A **chuva** é o fundo do Overview do
 *  design system da Asimov e toca como vídeo (`public/render/fundos/aura/chuva.mp4`, o loop de 12 s do 19). */
export const FUNDOS: { id: string; amostra: string }[] = [
  { id: 'verde_claro', amostra: 'linear-gradient(180deg,#dfe8e1 0%,#a9c6b3 55%,#6f9c84 100%)' },
  { id: 'papel', amostra: 'radial-gradient(120% 90% at 50% 40%,#f1ecdd 0%,#e4dcc7 70%,#d6ccb3 100%)' },
  { id: 'nevoa', amostra: 'linear-gradient(180deg,#d9d6e2 0%,#a9b2c7 45%,#8a97ad 75%,#c8ccd8 100%)' },
  { id: 'chuva', amostra: 'radial-gradient(90% 70% at 50% 40%,#0c3b35 0%,#06201c 55%,#050505 100%)' },
  { id: 'gradiente', amostra: 'radial-gradient(85% 70% at 50% 45%,#24423b 0%,#13201d 60%,#0b1412 100%)' },
]

export function fundo(id: string, chave = 'fundo'): V {
  const f = FUNDOS.find((x) => x.id === id) ?? FUNDOS[4]
  return {
    chave,
    classe: 'absolute inset-0 overflow-hidden',
    estilo: { background: f.id === 'chuva' ? '#050505' : f.amostra },
    filhos: [
      f.id === 'chuva' && {
        chave: 'chuva',
        tag: 'video',
        classe: 'absolute inset-0 size-full object-cover',
        atributos: { src: '/render/fundos/aura/chuva.mp4', preload: 'auto' },
        criar: (el) => {
          const v = el as HTMLVideoElement
          v.muted = v.loop = v.playsInline = true
          v.addEventListener('loadedmetadata', () => chuvaNoRelogio(v))
        },
        depois: (el) => chuvaNoRelogio(el as HTMLVideoElement),
      },
      // névoa: manchas desfocadas, como no fundo de referência
      f.id === 'nevoa' && { chave: 'n1', classe: 'absolute rounded-full', estilo: { top: '-10%', left: '-20%', height: '55%', width: '90%', background: '#eae6f0', opacity: 0.7, filter: 'blur(64px)' } },
      f.id === 'nevoa' && { chave: 'n2', classe: 'absolute rounded-full', estilo: { top: '40%', right: '-25%', height: '45%', width: '80%', background: '#6f7f99', opacity: 0.5, filter: 'blur(64px)' } },
    ],
  }
}

// ---------------------------------------------------------------- a mídia

/** O recorte de uma mídia do banco (motor/banco.py): a região do quadro do arquivo, em fração (0–1). */
export type Recorte = { x: number; y: number; w: number; h: number }
/** Uma mídia do banco já pronta para tocar: o endereço, se é vídeo, o trecho do arquivo (s), a proporção (a do recorte,
 *  se houver) e o recorte. `exportacao`: o cache da exportação (o intervalo `desde`–`ate` do original, em resolução
 *  cheia e com quadro-chave a cada 6 quadros), tocado no lugar do proxy quando a página fotografa (MODO.exato). */
export type MidiaPrevia = { codigo: string; url: string; video: boolean; inicio: number; fim: number | null; aspecto: number; recorte?: Recorte | null; exportacao?: { url: string; desde: number; ate: number } | null }

/** Leva um vídeo ao instante `alvo` (s do arquivo), no `MODO`: exato, parado no meio do quadro (marcado até o quadro
 *  novo aparecer, para a foto não sair com o anterior); ao vivo, tocando e buscado só se escapou mais que `folga`. */
export function videoNoInstante(v: HTMLVideoElement, alvo: number, fim: number | null, fps = 24, folga = 0.25, ritmo = 1) {
  const limite = Math.min(fim ?? Infinity, Number.isFinite(v.duration) ? v.duration : Infinity)
  if (MODO.exato) {
    // no meio do quadro: um instante na fronteira de dois quadros às vezes mostra o anterior (um repetido e um pulado)
    const destino = Math.min((Math.floor(Math.min(alvo, limite) * fps + 1e-6) + 0.5) / fps, limite - 0.001)
    if (!v.paused) v.pause()
    if (Math.abs(v.currentTime - destino) > 0.001) {
      v.dataset.quadro = '0'
      v.requestVideoFrameCallback?.(() => (v.dataset.quadro = '1'))
      v.currentTime = Math.max(destino, 0)
    }
    return
  }
  const destino = Math.max(Math.min(alvo, limite - 0.02), 0)
  // uma mídia mais curta que o insert para no último quadro
  const tocar = MODO.tocando && alvo < limite - 0.02
  if (Math.abs(v.playbackRate - MODO.velocidade * ritmo) > 1e-3) v.playbackRate = MODO.velocidade * ritmo
  // tocando, um vídeo que ainda carrega (buscando ou sem dados à frente) não é buscado de novo: cada busca recomeça o
  // carregamento e ele ficava preso, a cada folga, sem nunca andar
  // (um salto grande, como o começo de um trecho, ainda é buscado)
  const dif = Math.abs(v.currentTime - destino)
  const carregando = tocar && (v.seeking || v.readyState < 3) && dif < 1.5
  if (!carregando && dif > (tocar ? folga : 0.04)) v.currentTime = destino
  if (tocar && v.paused) void v.play().catch(() => {})
  if (!tocar && !v.paused) v.pause()
}

/** Um vídeo do banco no instante `rel` (s desde que ele aparece). `topo`: cortado, mostra a parte de cima. */
/** Uma mídia um pouco mais curta que o tempo dela na tela (até 10%: mais que isso já se vê a câmera lenta) toca mais devagar até o fim, em vez de parar no
 *  último quadro (o "travou depois do fim"); mais curta que isso, para no último quadro como antes. `vaga`: o tempo
 *  dela na tela (s). */
const ESTICA_ATE = 0.9
function videoNoTempo(m: MidiaPrevia, chave: string, rel: number, topo?: boolean, parado?: boolean, dentro?: { classe: string; estilo: Estilo }, vaga?: number): V {
  // na exportação, o cache do intervalo (se o servidor já o fez): mesmo instante do original, contado do começo dele
  const ex = MODO.exato && m.exportacao ? m.exportacao : null
  const desl = ex ? ex.desde : 0
  return {
    chave,
    tag: 'video',
    classe: dentro?.classe ?? `size-full object-cover${topo ? ' object-top' : ''}`,
    estilo: dentro?.estilo,
    atributos: { src: ex ? ex.url : m.url, preload: 'auto' },
    criar: (el) => {
      const v = el as HTMLVideoElement
      v.muted = v.playsInline = true
    },
    depois: (el) => {
      // parado: a mídia seguinte já montada, esperando no começo (não toca escondida)
      const antes = MODO.tocando
      if (parado) MODO.tocando = false
      const v = el as HTMLVideoElement
      const tam = Math.min(m.fim ?? Infinity, Number.isFinite(v.duration) ? v.duration + desl : Infinity) - m.inicio
      const ritmo = vaga && Number.isFinite(tam) && tam < vaga && tam / vaga >= ESTICA_ATE ? tam / vaga : 1
      videoNoInstante(v, m.inicio + rel * ritmo - desl, m.fim != null ? m.fim - desl : null, 24, 0.25, ritmo)
      MODO.tocando = antes
    },
  }
}

/** Uma mídia do banco no instante (vídeo no quadro, ou imagem). Com recorte, a região cobre o lugar como um "cover":
 *  uma caixa na proporção do recorte, do tamanho que cobre o lugar (unidades do container), e o arquivo inteiro dentro
 *  dela, ampliado e deslocado para a região cair na caixa. Sem arquivo novo: o mesmo vídeo, outro enquadramento. */
export function midia(m: MidiaPrevia | undefined, k: number, rel: number, topo?: boolean, parado?: boolean, vaga?: number): V | null {
  if (!m) return null
  const chave = `m${k}:${m.codigo}`
  const r = m.recorte
  if (!r) {
    if (m.video) return videoNoTempo(m, chave, rel, topo, parado, undefined, vaga)
    return { chave, tag: 'img', classe: `size-full object-cover${topo ? ' object-top' : ''}`, atributos: { src: m.url, alt: '' } }
  }
  const dentro = {
    classe: 'absolute',
    estilo: { width: `${100 / r.w}%`, height: `${100 / r.h}%`, left: `${(-r.x / r.w) * 100}%`, top: `${(-r.y / r.h) * 100}%`, maxWidth: 'none', objectFit: 'fill' },
  }
  const a = m.aspecto
  return {
    chave: `${chave}:r`,
    classe: 'size-full relative overflow-hidden',
    estilo: { containerType: 'size' },
    filhos: [{
      chave: 'caixa',
      classe: 'absolute',
      estilo: { width: `max(100cqw, calc(100cqh * ${a.toFixed(5)}))`, height: `max(100cqh, calc(100cqw / ${a.toFixed(5)}))`, left: '50%', top: topo ? '0' : '50%', transform: topo ? 'translateX(-50%)' : 'translate(-50%, -50%)' },
      filhos: [m.video ? videoNoTempo(m, 'v', rel, topo, parado, dentro, vaga) : { chave: 'i', tag: 'img', classe: dentro.classe, estilo: dentro.estilo, atributos: { src: m.url, alt: '' } }],
    }],
  }
}

// ---------------------------------------------------------------- um preset tocando (do 19)

/** Cada card na pose do instante, com a sua mídia dentro. As medidas são % da área do insert, em unidades de
 *  container. `caixa`: o tamanho da área em px, para os cards guiados pelos cantos (`quadros`). */
function cenaPreset(p: { receita: Receita; rel: number; dur: number; fundo: string; midia: (k: number, rel: number, topo: boolean, vaga: number) => V | null; semFundo?: boolean; caixa: [number, number] | null }): V {
  const r = noTempo(p.receita, p.dur)
  const cards: (V | null)[] = r.cards.map((c, k) => {
    const e = estadoCard(c, p.rel, p.dur)
    if (!e || e.opacidade <= 0.001) return null
    const rep = c.repouso
    const jan = janela(c, p.dur), ini = jan.ini
    const conteudo = () => p.midia(c.midia ?? k, Math.max(p.rel - ini, 0), c.ajuste === 'topo', jan.fim - ini)
    if (c.quadros?.length) {
      const tam = p.caixa
      if (!tam) return null
      const { fim } = janela(c, p.dur)
      const q = cantosNoTempo(c.quadros, (p.rel - ini) / Math.max(fim - ini, 0.01)).map(([x, y]) => [(x / 100) * tam[0], (y / 100) * tam[1]] as [number, number])
      const w = (rep.w / 100) * tam[0], h = (rep.h / 100) * tam[1]
      return {
        chave: `c${k}`,
        classe: 'absolute top-0 left-0 origin-top-left',
        estilo: { width: `${w}px`, height: `${h}px`, zIndex: rep.z, opacity: e.opacidade, transform: matrizDosCantos(w, h, q), filter: rep.desfoque ? `blur(${(rep.desfoque / 10.8).toFixed(3)}cqw)` : undefined },
        filhos: [{ chave: 'moldura', classe: 'size-full overflow-hidden', estilo: { borderRadius: `${(rep.raio * rep.w) / 100}cqw` }, filhos: [conteudo()] }],
      }
    }
    const giro3d = rep.rx + e.rx || rep.ry + e.ry ? `perspective(138.9cqw) rotateX(${rep.rx + e.rx}deg) rotateY(${rep.ry + e.ry}deg) ` : ''
    return {
      chave: `c${k}`,
      classe: 'absolute',
      estilo: {
        left: `${rep.cx - rep.w / 2}%`,
        top: `${rep.cy - (rep.h * (e.altura ?? 1)) / 2}%`,
        width: `${rep.w}%`,
        height: `${rep.h * (e.altura ?? 1)}%`,
        zIndex: rep.z,
        opacity: e.opacidade,
        transform: `translate(${e.dx}cqw, ${e.dy}cqh) ${giro3d}rotate(${rep.rot + e.rot}deg) scale(${e.escala})`,
        filter: e.desfoque + (rep.desfoque ?? 0) > 0.05 ? `blur(${((e.desfoque + (rep.desfoque ?? 0)) / 10.8).toFixed(3)}cqw)` : undefined,
      },
      filhos: [
        {
          chave: 'moldura',
          classe: `size-full overflow-hidden${rep.sombra ? ' sombra-card' : ''}${c.ajuste === 'contain' ? ' bg-black' : ''}`,
          estilo: { borderRadius: `${(rep.raio * rep.w) / 100}cqw` },
          filhos: [
            c.zoom
              ? { chave: 'zoom', classe: 'size-full', estilo: { transform: `scale(${zoomMidia(c, p.rel, p.dur)})`, transformOrigin: `${c.zoom.ox}% ${c.zoom.oy}%` }, filhos: [conteudo()] }
              : conteudo(),
          ],
        },
      ],
    }
  })
  return {
    chave: 'cena',
    classe: `pointer-events-none absolute inset-0 isolate overflow-hidden${r.fundo === 'nenhum' && !p.semFundo ? ' bg-black' : ''}`,
    estilo: { containerType: 'size' },
    // `semFundo`: quem usa já desenha o fundo, maior que a cena (o ator por cima: a tela toda)
    filhos: [r.fundo === 'proprio' && !p.semFundo && fundo(p.fundo), ...cards],
  }
}

// ---------------------------------------------------------------- o insert no lugar

/** O ajuste fino do criador no encaixe (`encaixe.ajustes`): `zoom` (1 = como veio), `x` e `y` (deslocamento, % da área). */
export type AjusteEncaixe = { zoom?: number; x?: number; y?: number; sobreposto?: Sobreposto }

/** O Sobreposto (`encaixe.ajustes.sobreposto`): o centro da mídia (`x`, `y`, 0–1 do quadro), a largura (`tam`, 0–1 da
 *  largura do quadro; a altura sai da proporção da mídia) e a entrada (`seco`, `fade`, `sobe`, `zoom`; a saída é a mesma,
 *  ao contrário). */
export type Sobreposto = { x?: number; y?: number; tam?: number; entrada?: string }
export const SOBREPOSTO_PADRAO = { x: 0.5, y: 0.22, tam: 0.7, entrada: 'fade' }
export const ENTRADAS_SOBREPOSTO: [string, string][] = [['seco', 'Seco'], ['fade', 'Fade'], ['sobe', 'Sobe'], ['zoom', 'Zoom']]

/** A mídia por cima do ator (o Sobreposto), no instante `rel`: na posição e no tamanho do ajuste, entrando e saindo como
 *  ele diz. Várias mídias: uma depois da outra, em partes iguais, em corte seco (a entrada e a saída são do conjunto). */
export function sobrepostoNoLugar(p: { midias: MidiaPrevia[]; rel: number; dur: number; ajuste: AjusteEncaixe }): V[] {
  const n = p.midias.length
  if (!n) return []
  const s = { ...SOBREPOSTO_PADRAO, ...(p.ajuste.sobreposto ?? {}) }
  const dur = Math.max(p.dur, 0.01)
  const rel = Math.min(Math.max(p.rel, 0), dur)
  const parte = dur / n
  const k = Math.max(Math.min(Math.floor(rel / parte), n - 1), 0)
  const m = p.midias[k]
  // a entrada em 0,35 s e a saída em 0,3 s (nunca mais que um terço da cena cada), com a curva que desacelera
  const suave = (x: number) => 1 - (1 - Math.min(Math.max(x, 0), 1)) ** 3
  const q = s.entrada === 'seco' ? 1 : Math.min(suave(rel / Math.min(0.35, dur / 3)), suave((dur - rel) / Math.min(0.3, dur / 3)))
  const w = s.tam * 100, h = w / (m.aspecto || 1)
  const mov = s.entrada === 'sobe' ? `translateY(${((1 - q) * 6).toFixed(3)}cqh)` : s.entrada === 'zoom' ? `scale(${(0.8 + 0.2 * q).toFixed(4)})` : ''
  return [{
    chave: 'sobreposto',
    classe: 'pointer-events-none absolute inset-0',
    estilo: { containerType: 'size' },
    filhos: [{
      chave: 'caixa',
      classe: 'absolute',
      estilo: { width: `${w.toFixed(3)}cqw`, height: `${h.toFixed(3)}cqw`, left: `calc(${(s.x * 100).toFixed(3)}cqw - ${(w / 2).toFixed(3)}cqw)`, top: `calc(${(s.y * 100).toFixed(3)}cqh - ${(h / 2).toFixed(3)}cqw)`,
        opacity: q < 1 ? q.toFixed(4) : undefined, transform: mov || undefined, visibility: 'inherit' },
      filhos: [midia(m, k, rel - k * parte, false, false, parte)],
    }],
  }]
}

/** As mídias do insert no instante `rel` (s desde o começo da cena), na área da divisão: com receita (o preset), a cena
 *  dele; sem (a tela cheia), cada mídia cobrindo a área ("cover"), uma depois da outra em partes iguais, em corte seco. `caixa`: o tamanho da área em px (ou null antes de medir), para os cards guiados pelos cantos. */
export function insertNoLugar(p: { midias: MidiaPrevia[]; rel: number; dur: number; receita: Receita | null; divisao: Divisao | null; fundo: string; caixa: [number, number] | null; ajuste: AjusteEncaixe }): V[] {
  const n = p.midias.length
  if (!n) return []
  const dur = Math.max(p.dur, 0.01)
  const rel = Math.max(p.rel, 0)
  const a = p.ajuste
  const mexe: Estilo | undefined = a.zoom || a.x || a.y ? { transform: `translate(${a.x ?? 0}%, ${a.y ?? 0}%) scale(${a.zoom ?? 1})` } : undefined
  // com o ator por cima, o insert vai na tela toda: o fundo cobre também o espaço em volta do ator
  const atras: V | false = p.divisao?.modo === 'atras' && !!p.receita && p.receita.fundo === 'proprio' && { chave: 'atras', classe: 'pointer-events-none absolute inset-0', filhos: [fundo(p.fundo)] }
  if (p.receita)
    return [
      atras,
      {
        chave: 'area',
        classe: 'pointer-events-none absolute',
        estilo: areaDoInsert(p.divisao),
        filhos: [{ chave: 'ajuste', classe: 'absolute inset-0', estilo: mexe, filhos: [cenaPreset({ receita: p.receita, rel, dur, fundo: p.fundo, semFundo: p.divisao?.modo === 'atras', caixa: p.caixa, midia: (k, relM, topo, vaga) => midia(p.midias[k], k, relM, topo, false, vaga) })] }],
      },
    ].filter(Boolean) as V[]
  const parte = dur / n
  const k = Math.max(Math.min(Math.floor(rel / parte), n - 1), 0)
  return [
    {
      chave: 'area',
      classe: 'pointer-events-none absolute overflow-hidden bg-black',
      estilo: areaDoInsert(p.divisao),
      filhos: [
        // corte seco: a mídia já entra inteira (a entrada da cena, se houver, é a do Entrada; antes havia um "Surgir" do
        // preto que piscava na tela cheia). `inherit`, nunca `visible`: a cena seguinte é montada antes numa camada escondida
        // (visibility: hidden), e um filho `visible` furaria a camada e cobriria a cena atual
        { chave: `moldura${k}`, classe: 'absolute inset-0', estilo: { visibility: 'inherit' }, filhos: [{ chave: 'ajuste', classe: 'size-full', estilo: mexe, filhos: [midia(p.midias[k], k, rel - k * parte, false, false, parte)] }] },
        // a mídia seguinte da sequência, já carregada e parada no começo, escondida: a troca não espera a busca
        k + 1 < n && !MODO.exato && { chave: `moldura${k + 1}`, classe: 'absolute inset-0', estilo: { visibility: 'hidden' }, filhos: [{ chave: 'ajuste', classe: 'size-full', estilo: mexe, filhos: [midia(p.midias[k + 1], k + 1, 0, false, true)] }] },
      ].filter(Boolean) as V[],
    },
  ]
}

// ---------------------------------------------------------------- um motion tocando (do 19)

/** O palco de cada formato do motion (px): a tela cheia, a metade de cima (dividida 50/50) e os 70% de cima (70/30). */
export const PALCO = { vertical: { w: 1080, h: 1920 }, dividida: { w: 1080, h: 960 }, alto: { w: 1080, h: 1344 } }
export type FormatoMotion = keyof typeof PALCO
type Janela = Window & { __ir?: (t: number, op?: { vivo: boolean; velocidade: number }) => Promise<void> }
let pinturas = 0

/** Leva a cena do iframe ao instante `rel`; enquanto pinta, o iframe fica marcado (a página espera antes da foto). Ao
 *  vivo, um pedido que chega com o anterior ainda pintando fica para o próximo quadro (não empilha). */
function pintar(f: HTMLIFrameElement, rel: number) {
  const ir = (f.contentWindow as Janela | null)?.__ir
  if (!ir) return
  if (!MODO.exato && f.dataset.pintando) return
  const n = String(++pinturas)
  f.dataset.pintando = n
  // tocando na prévia, o motion vai no modo vivo (os vídeos dele tocam, sem buscar o quadro exato a cada quadro)
  void ir(rel, { vivo: MODO.tocando && !MODO.exato, velocidade: MODO.velocidade }).finally(() => {
    if (f.dataset.pintando === n) delete f.dataset.pintando
  })
}

/** Um motion tocando: a página dele (`doc`, montada por motions.ts) num iframe do tamanho do palco, escalada para a
 *  largura da área, com o fundo do preset atrás. A cada instante, `__ir(rel)` leva a cena até lá. `escala`: a largura
 *  da área ÷ a do palco. `doc` null: a página ainda está sendo montada (só o fundo). */
export function motionNoLugar(p: { chave: string; doc: string | null; formato: FormatoMotion; area?: FormatoMotion; recorte?: { cx: number; cy: number } | null; rel: number; fundo?: string; escala: number }): V {
  const palco = PALCO[QUADRO.deitado ? 'dividida' : p.formato]
  const area = QUADRO.deitado ? 'dividida' : p.area ?? p.formato
  const altura = area === 'vertical' ? '100%' : `${(PALCO[area].h / 1920) * 100}%`
  // o recorte (por uso): a página no palco dela e, da área, a janela na proporção da área (a maior que cabe no palco),
  // centrada em (cx, cy); ela é ampliada até cobrir a área. Sem recorte, o palco é a área (escala da largura).
  let transformacao = `scale(${p.escala})`
  if (p.recorte && !QUADRO.deitado && area !== p.formato) {
    const aw = PALCO[area].w, ah = PALCO[area].h
    const k = Math.min(palco.w / aw, palco.h / ah)
    const jw = aw * k, jh = ah * k
    const jx = Math.min(Math.max(p.recorte.cx * palco.w - jw / 2, 0), palco.w - jw)
    const jy = Math.min(Math.max(p.recorte.cy * palco.h - jh / 2, 0), palco.h - jh)
    const s = (aw * p.escala) / jw
    transformacao = `translate(${(-jx * s).toFixed(2)}px, ${(-jy * s).toFixed(2)}px) scale(${s.toFixed(5)})`
  }
  return {
    chave: 'motion',
    classe: 'pointer-events-none overflow-hidden absolute top-0 left-0',
    estilo: { width: '100%', height: altura },
    filhos: [
      p.fundo ? fundo(p.fundo) : null,
      p.escala > 0 && !!p.doc && {
        chave: `iframe:${p.chave}`,
        tag: 'iframe',
        classe: 'absolute top-0 left-0 origin-top-left border-0',
        atributos: { title: 'motion' },
        // color-scheme claro como o da página do motion: no tema escuro, um iframe de esquema diferente do da página ganha
        // um fundo branco opaco por cima da chuva
        estilo: { width: `${palco.w}px`, height: `${palco.h}px`, transform: transformacao, colorScheme: 'light' },
        criar: (el) => {
          const f = el as HTMLIFrameElement
          f.dataset.pronto = '0'
          f.addEventListener('load', () => {
            f.dataset.pronto = '1'
            pintar(f, Number(f.dataset.rel ?? 0))
          })
          f.srcdoc = p.doc!
        },
        depois: (el) => {
          const f = el as HTMLIFrameElement
          if (f.dataset.rel === String(p.rel) && f.dataset.pronto === '1') return
          f.dataset.rel = String(p.rel)
          if (f.dataset.pronto === '1') pintar(f, p.rel)
        },
      },
    ],
  }
}
