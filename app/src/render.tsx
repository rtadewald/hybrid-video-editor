// A página de render (render.html?projeto=<slug>): a prévia no tamanho da saída, parada no instante que a exportação
// pede. O contrato (o mesmo espírito do 19, render/src/pagina.ts):
//  - `duracao` (s) do vídeo editado;
//  - `ir(t)`: leva a página ao instante t e resolve com o quadro pintado (o ator, as mídias e os motions no quadro certo);
//  - `sons()`: os sons de apoio no relógio da saída, `{t, url, ganho, desde, dur?, vel?}` (a voz e a trilha são da
//    exportação). O título da página vira `erro: …` se o projeto não carregar.
import { useEffect, useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { Previa } from './previa/Previa'
import { adaptar } from './previa/adaptar'
import { pronto, sonsParaExportar } from './previa/exportacao'
import type { BibliotecaPrevia, ProjetoApi } from './previa/tipos'

declare global {
  interface Window {
    __render?: { duracao: number; ir: (t: number) => Promise<void>; sons: () => Promise<{ t: number; url: string; ganho: number; desde: number; dur?: number; vel?: number }[]>; trilhas: { ini: number; codigo: string | null }[] }
  }
}

const json = <T,>(url: string): Promise<T> => fetch(url).then((r) => (r.ok ? (r.json() as Promise<T>) : Promise.reject(new Error(`${url}: ${r.status}`))))

function Render({ dados, biblioteca }: { dados: ProjetoApi; biblioteca: BibliotecaPrevia }) {
  const [t, setT] = useState(0)
  const m = useMemo(() => adaptar(dados, biblioteca), [dados, biblioteca])
  useEffect(() => {
    window.__render = {
      duracao: m.duracao,
      ir: async (alvo) => {
        flushSync(() => setT(alvo))
        await pronto()
      },
      sons: () => sonsParaExportar(m, biblioteca),
      trilhas: m.trilhas,
    }
  }, [m, biblioteca])
  return <Previa dados={dados} biblioteca={biblioteca} t={t} tocando={false} modo="render" />
}

async function iniciar() {
  const slug = new URLSearchParams(location.search).get('projeto') ?? ''
  const [dados, presets, motions, sons, transicoes] = await Promise.all([
    json<ProjetoApi>(`/api/projetos/${encodeURIComponent(slug)}`),
    json<BibliotecaPrevia['presets']>('/api/presets'),
    json<BibliotecaPrevia['motions']>('/api/motions'),
    json<BibliotecaPrevia['sons']>('/api/sons'),
    json<NonNullable<BibliotecaPrevia['transicoes']>>('/api/transicoes'),
  ])
  createRoot(document.getElementById('root')!).render(<Render dados={dados} biblioteca={{ presets, motions, sons, transicoes }} />)
}

void iniciar().catch((e) => {
  console.error(e)
  document.title = `erro: ${(e as Error).message}`
})
