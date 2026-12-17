import { useEffect, useRef, useState, type ReactNode } from 'react'
import Icone from '../Icone'
import type { Estado } from '../api'
import './bibliotecas.css'

// A casca das telas de biblioteca, como no 18: à esquerda, a navegação de dentro da aba (os filtros); no centro, o
// título, a busca e o conteúdo; à direita, quando a tela tem, o detalhe do que se escolheu. Cada tela (Projetos, Banco,
// Presets…) mora no seu arquivo e só monta os filtros e o conteúdo.
type Props = {
  titulo: string; sub?: string
  filtros?: ReactNode
  busca?: string; onBusca?: (v: string) => void
  topo?: ReactNode            // o que vai ao lado da busca (o seletor 9:16/16:9 dos Presets)
  lado?: ReactNode            // o painel de detalhe à direita
  children: ReactNode
}

export default function Biblioteca({ titulo, sub, filtros, busca, onBusca, topo, lado, children }: Props) {
  return (
    <div className={`biblioteca${lado ? ' com-lado' : ''}`}>
      <aside className="painel p-filtros" data-surge>{filtros}</aside>
      <main className="p-conteudo">
        <header className="b-topo" data-surge>
          <h1>{titulo} {sub && <em>{sub}</em>}</h1>
          <div className="b-acoes">
            {topo}
            {onBusca && <label className="busca"><Icone nome="busca" /><input value={busca} onChange={(e) => onBusca(e.target.value)} placeholder={`Buscar em ${titulo.toLowerCase()}…`} /></label>}
          </div>
        </header>
        {children}
      </main>
      {lado}
    </div>
  )
}

// Um grupo de filtros: o rótulo e as opções, com a contagem à direita.
export function Grupo<T extends string>({ titulo, opcoes, valor, onValor }: { titulo: string; opcoes: [T, string, number?][]; valor: T; onValor: (v: T) => void }) {
  return (
    <div className="grupo">
      <small>{titulo}</small>
      {opcoes.map(([v, rotulo, n]) => (
        <button key={v} className={`filtro${valor === v ? ' ativo' : ''}`} onClick={() => onValor(v)}>
          <span>{rotulo}</span>{n !== undefined && <i className="conta">{n}</i>}
        </button>
      ))}
    </div>
  )
}

// Carregando, erro ou vazio: o mesmo bloco em todas as telas. Não aparece quando há o que mostrar.
export function Aviso({ estado, total, vazio, filtrado }: { estado: Estado<unknown>; total: number; vazio: string; filtrado?: boolean }) {
  if (total > 0) return null
  const [b, s] = estado.carregando ? ['Carregando…', 'Lendo do servidor local.']
    : estado.erro ? ['Servidor fora do ar', 'O servidor local (:8724) ainda não responde.']
    : filtrado ? ['Nada com esse filtro', 'Tente outra busca ou outro filtro.'] : ['Nada aqui ainda', vazio]
  return <div className="vazio" data-surge><b>{b}</b><span>{s}</span></div>
}

// A busca do cliente: tudo minúsculo e sem acento.
export const normal = (s: unknown) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
export const casa = (busca: string, ...campos: unknown[]) => { const b = normal(busca.trim()); return !b || campos.some((c) => normal(c).includes(b)) }

export const segundos = (s?: number | null) => s == null ? '' : s < 60 ? `${s.toFixed(1).replace('.', ',')} s` : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

const VIDEO = /\.(mp4|webm|mov|m4v)(\?|#|$)/i
export const ehVideo = (url?: string | null) => !!url && VIDEO.test(url)

// A miniatura que toca o vídeo ao passar o mouse (Banco, Motions, Transições). Sem vídeo, fica a imagem.
export function Previa({ imagem, video, className = 'capa' }: { imagem?: string | null; video?: string | null; className?: string }) {
  const [sobre, setSobre] = useState(false)
  const ref = useRef<HTMLVideoElement>(null)
  const v = ehVideo(video) ? video! : null
  const img = imagem ?? (!v ? video : null)
  useEffect(() => { const el = ref.current; if (!el) return; if (sobre) el.play().catch(() => {}); else el.pause() }, [sobre])
  return (
    <span className={`${className} previa-hover`} onMouseEnter={() => setSobre(true)} onMouseLeave={() => setSobre(false)}>
      {img && <img src={img} alt="" loading="lazy" />}
      {v && (sobre || !img) && <video ref={ref} src={v} muted loop playsInline preload={img ? 'auto' : 'metadata'} className={img ? 'por-cima' : ''} />}
    </span>
  )
}

// Paginação simples: mostra de 120 em 120; quando o fim da lista aparece, entra mais um lote.
export function useLote<T>(itens: T[], passo = 120) {
  const [n, setN] = useState(passo)
  const fim = useRef<HTMLDivElement>(null)
  useEffect(() => { setN(passo) }, [itens, passo])
  useEffect(() => {
    const el = fim.current
    if (!el) return
    const obs = new IntersectionObserver((e) => { if (e[0].isIntersecting) setN((v) => v + passo) }, { rootMargin: '400px' })
    obs.observe(el)
    return () => obs.disconnect()
  }, [n, itens.length, passo])
  return { visiveis: itens.slice(0, n), sentinela: n < itens.length ? <div ref={fim} className="sentinela" /> : null }
}
