/** A página de um motion (do 19: render/motion.html, que montava o documento do 18 no navegador): o preset de
 *  `biblioteca/motions/presets/<id>.html` num palco do tamanho do formato, com as fontes, o GSAP, os dados (`MOTION`) e
 *  o runtime (app/public/render/motion/, copiados do 19). No 24 o documento vira o `srcdoc` do iframe, montado aqui com
 *  fetch (o 19 lia síncrono, com document.write). Quem manda no tempo é a prévia: `__ir(t)` e `__sons()` do runtime. */
import type { FormatoMotion } from './desenho'
import { PALCO } from './desenho'

/** As palavras ditas na cena, em s desde o começo dela (a digitação dos presets acompanha a fala). */
export type Fala = { texto: string; ini: number; fim: number }[]
/** O que o JSON `preset` da página declara (o fundo, a duração e os sons de cada momento). */
export type InfoMotion = { fundo?: string; duracao?: number; sons?: Record<string, { som?: string | null; intensidade?: string }> }

const HERDADOS = ['tipo', 'formato', 'largura', 'altura', 'arquivo', 'proxy', 'cortes'] // o que um trecho herda do original
const BIB = '/midia/biblioteca'

const texto = (url: string) => fetch(url).then((r) => (r.ok ? r.text() : null)).catch(() => null)
const json = async <T,>(url: string): Promise<T | null> => {
  const t = await texto(url)
  try {
    return t ? (JSON.parse(t) as T) : null
  } catch {
    return null
  }
}

function jsonDoScript<T extends object>(fragmento: string, id: string): T {
  const m = fragmento.match(new RegExp(`<script[^>]*id=["']${id}["'][^>]*>([\\s\\S]*?)</script>`))
  try {
    const d = m ? JSON.parse(m[1]) : {}
    return d && typeof d === 'object' && !Array.isArray(d) ? d : ({} as T)
  } catch {
    return {} as T
  }
}

let codigos: Promise<Record<string, { tipo: string; id: string }>> | null = null
/** Um item do banco pelo código (BAN-…) ou pelo id (10 hex); um trecho com o que herda do original, e o endereço. */
async function itemDoBanco(v: unknown, exportacao: boolean) {
  if (typeof v !== 'string') return null
  let id = v
  if (/^BAN-\d+(\.\d+)*$/.test(v)) { // o trecho também (BAN-12.3)
    codigos ??= json<Record<string, { tipo: string; id: string }>>(`${BIB}/codigos.json`).then((c) => c ?? {})
    id = (await codigos)[v]?.id ?? ''
  }
  if (!/^[0-9a-f]{10}$/.test(id)) return null
  let i = await json<Record<string, unknown>>(`${BIB}/banco/${id}/item.json`)
  if (!i) return null
  if (i.pai) {
    const pai = (await json<Record<string, unknown>>(`${BIB}/banco/${i.pai}/item.json`)) ?? {}
    i = { ...Object.fromEntries(HERDADOS.map((k) => [k, pai[k]])), ...i }
  }
  const base = `${BIB}/banco/${(i.pai as string) || id}/`
  // na exportação, o arquivo cheio (o 19 preferia o exportacao.mp4, com quadro-chave a cada 6 quadros); ao vivo, o proxy
  const arquivo = i.tipo === 'imagem' ? i.arquivo : exportacao ? i.arquivo : i.proxy || i.arquivo
  return { id, url: base + String(arquivo), tipo: i.tipo as string, largura: i.largura, altura: i.altura, desde: (i.inicio as number) || 0, ate: i.fim != null ? i.fim : (i.duracao as number) || null }
}

/** O HTML do preset e o que ele declara (lido uma vez por preset). */
const presets = new Map<string, Promise<{ fragmento: string; info: InfoMotion; campos: Record<string, { tipo?: string; padrao?: unknown }> }>>()
export function lerPreset(id: string) {
  if (!presets.has(id))
    presets.set(id, texto(`${BIB}/motions/presets/${id}.html`).then((f) => {
      const fragmento = (/^[a-z0-9-]{1,60}$/.test(id) && f) || ''
      return { fragmento, info: jsonDoScript<InfoMotion>(fragmento, 'preset'), campos: jsonDoScript(fragmento, 'campos') }
    }))
  return presets.get(id)!
}

/** O documento da página do motion: o preset `id` com os `valores` dos campos (o padrão onde não há), no palco do
 *  `formato`, durando `duracao` s, com a `fala` da cena. */
export async function paginaDoMotion(p: { id: string; valores: Record<string, unknown>; formato: FormatoMotion; duracao: number; fala: Fala; exportacao: boolean }): Promise<string> {
  const { fragmento, info, campos: declarados } = await lerPreset(p.id)
  const { w, h } = PALCO[p.formato]
  const campos: Record<string, unknown> = {}
  for (const [k, c] of Object.entries(declarados)) {
    if (!c || typeof c !== 'object') continue
    let v = k in p.valores ? p.valores[k] : c.padrao !== undefined ? c.padrao : ''
    // um campo de imagem vira o endereço do banco; uma lista de mídias, {id: {id, url, tipo, largura, altura, desde, ate}}
    if (c.tipo === 'imagem') v = (await itemDoBanco(v, p.exportacao))?.url ?? ''
    if (c.tipo === 'midias') {
      let ids: unknown = v
      if (typeof v === 'string') {
        try {
          ids = JSON.parse(v)
        } catch {
          ids = []
        }
      }
      const out: Record<string, unknown> = {}
      for (const bid of Array.isArray(ids) ? ids : []) {
        const im = await itemDoBanco(bid, p.exportacao)
        if (im) out[String(bid)] = im
      }
      v = out
    }
    campos[k] = v
  }
  // o motion anda no ritmo dele: numa cena mais curta que a duração do preset ele não acelera, é cortado no fim da cena
  // (os sons depois do fim já caem em sonsDoMotion e na prévia)
  const duracao = Math.max(p.duracao || 0, Number(info.duracao) || 0) || 3
  const dados = JSON.stringify({ duracao, largura: w, altura: h, campos, fala: p.fala }).replace(/<\//g, '<\\/')
  return (
    '<!doctype html><html><head><meta charset="utf-8"><link rel="icon" href="data:,">' +
    '<link rel="stylesheet" href="/render/motion/fonts.css">' +
    `<style>html,body{margin:0;padding:0;background:transparent;overflow:hidden}#palco{position:relative;width:${w}px;height:${h}px;overflow:hidden;font-family:Inter,sans-serif}</style>` +
    `<script>window.MOTION=${dados}</script>` +
    '<script src="/render/motion/gsap.min.js"></script>' +
    '<script src="/render/motion/runtime.js"></script>' +
    `</head><body><div id="palco">\n${fragmento}\n</div></body></html>`
  )
}

/** As marcas de som de uma página de motion já aberta (espera a cena estar montada). */
export type Marca = { momento: string; t: number; dur?: number }
export const marcasDe = (w: Window | null | undefined): Promise<Marca[]> =>
  (w as (Window & { __sons?: () => Promise<Marca[]> }) | null)?.__sons?.().catch(() => []) ?? Promise.resolve([])

/** As marcas de som de uma página, abrindo-a num iframe escondido (a exportação lê de todos os motions). */
export function marcasDaPagina(doc: string, formato: FormatoMotion): Promise<Marca[]> {
  return new Promise((ok) => {
    const f = document.createElement('iframe')
    f.style.cssText = `position:fixed;left:-99999px;top:0;width:1080px;height:${PALCO[formato].h}px;visibility:hidden`
    const fim = (m: Marca[]) => {
      clearTimeout(limite)
      f.remove()
      ok(m)
    }
    const limite = window.setTimeout(() => fim([]), 15_000)
    f.onload = () => void marcasDe(f.contentWindow).then(fim)
    f.srcdoc = doc
    document.body.appendChild(f)
  })
}
