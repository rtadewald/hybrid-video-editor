/** O que a página de render (render.tsx) precisa além da prévia: esperar o quadro pintado e juntar os sons. */
import type { BibliotecaPrevia } from './tipos'
import { sonsDoMotion, type Montagem, type SomNoTempo } from './adaptar'
import { lerPreset, marcasDaPagina, paginaDoMotion } from './motions'

const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms))
const doisQuadros = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))

/** Espera tudo o que está na tela mostrar o instante novo (do 19: render/src/pagina.ts): fontes, imagens, cada vídeo já
 *  no quadro pedido (e apresentado), a página de cada motion montada, carregada e no instante. */
export async function pronto() {
  await document.fonts.ready
  const limite = Date.now() + 15_000
  const ok = () => [...document.querySelectorAll('video')].every((v) => v.error || !v.getAttribute('src') || (v.readyState >= 2 && !v.seeking))
  while (!ok() && Date.now() < limite) await esperar(5)
  // o quadro buscado já apresentado; uma busca que cai no mesmo quadro pode não avisar: no máximo 300 ms
  const apresentado = Date.now() + 300
  while (document.querySelector('video[data-quadro="0"]') && Date.now() < apresentado) await esperar(5)
  await Promise.all([...document.images].map((i) => (i.complete ? null : i.decode().catch(() => {}))))
  const motions = () => !document.querySelector('[data-pendente], iframe[data-pronto="0"], iframe[data-pintando]')
  await doisQuadros()
  while (!motions() && Date.now() < limite) await esperar(10)
  await doisQuadros()
}

/** Todos os sons de apoio no relógio da saída: os da cena e dos presets (já na montagem) e os dos motions (as marcas de
 *  cada página, aberta escondida). `{t, url, ganho, desde, dur?, vel?}`. */
export async function sonsParaExportar(m: Montagem, bib: BibliotecaPrevia): Promise<SomNoTempo[]> {
  const dosMotions: SomNoTempo[] = []
  for (const c of m.cenas) {
    if (c.insert?.tipo !== 'motion') continue
    const ins = c.insert
    const doc = await paginaDoMotion({ id: ins.id, valores: ins.campos, formato: ins.formato, duracao: c.fim - c.ini, fala: c.fala, exportacao: true })
    const [marcas, p] = await Promise.all([marcasDaPagina(doc, ins.formato), lerPreset(ins.id)])
    dosMotions.push(...sonsDoMotion(m, bib, c, marcas, p.info.sons ?? {}))
  }
  return [...m.sons, ...dosMotions].sort((a, b) => a.t - b.t)
}
