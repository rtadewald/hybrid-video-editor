import { useEffect, useMemo, useRef, useState } from 'react'
import Icone from '../Icone'
import { useApi } from '../api'
import Biblioteca, { Aviso, Grupo, casa, segundos } from './Biblioteca'

// Sons (com as Trilhas): duas abas no filtro; uma lista com play/pause (um só <audio> para a tela), o nome, o código e
// a duração. Nos sons de apoio, a família (Clique, Whoosh…) filtra também.
type Som = { codigo: string; id: string; nome: string; familia?: string; clima?: string; bpm?: number; duracao?: number; url?: string | null }
// o grupo de um som: a família (Clique, Whoosh…); de uma trilha, o primeiro termo do clima ("calmo, focado" → calmo)
const grupo = (s: Som) => s.familia ?? s.clima?.split(',')[0].trim() ?? ''

export default function Sons() {
  const sons = useApi<Som[]>('sons')
  const trilhas = useApi<Som[]>('trilhas')
  const [aba, setAba] = useState<'sons' | 'trilhas'>('sons')
  const [familia, setFamilia] = useState('todas')
  const [busca, setBusca] = useState('')
  const [tocando, setTocando] = useState<string | null>(null)
  const audio = useRef<HTMLAudioElement>(null)
  const api = aba === 'sons' ? sons : trilhas
  const todos = useMemo(() => api.dados ?? [], [api.dados])
  const familias = [...new Set(todos.map((s) => grupo(s)).filter(Boolean))].sort()
  const itens = todos.filter((s) => (familia === 'todas' || grupo(s) === familia) && casa(busca, s.nome, s.codigo, s.familia, s.clima, s.id))

  const tocar = (s: Som) => {
    const a = audio.current
    if (!a || !s.url) return
    if (tocando === s.codigo) { a.pause(); setTocando(null); return }
    a.src = s.url
    a.play().then(() => setTocando(s.codigo)).catch(() => setTocando(null))
  }
  useEffect(() => { audio.current?.pause(); setTocando(null); setFamilia('todas') }, [aba])

  const filtros = <>
    <Grupo titulo="Tipo" valor={aba} onValor={setAba} opcoes={[['sons', 'Sons de apoio', sons.dados?.length], ['trilhas', 'Trilhas', trilhas.dados?.length]]} />
    {familias.length > 0 && <Grupo titulo={aba === 'sons' ? 'Família' : 'Clima'} valor={familia} onValor={setFamilia} opcoes={[['todas', 'Todas', todos.length], ...familias.map((f): [string, string, number] => [f, f, todos.filter((s) => grupo(s) === f).length])]} />}
  </>

  return (
    <Biblioteca titulo={aba === 'sons' ? 'Sons' : 'Trilhas'} sub={aba === 'sons' ? 'de apoio' : 'de fundo'} filtros={filtros} busca={busca} onBusca={setBusca}>
      <audio ref={audio} onEnded={() => setTocando(null)} />
      <Aviso estado={api} total={itens.length} filtrado={todos.length > 0} vazio={aba === 'sons' ? 'Cliques, whooshes e impactos.' : 'As trilhas de fundo.'} />
      {itens.length > 0 && (
        <ul className="painel lista" data-surge key={aba}>
          {itens.map((s) => (
            <li key={s.codigo} className={`item${tocando === s.codigo ? ' tocando' : ''}`} onClick={() => tocar(s)}>
              <button className="tocar" aria-label={tocando === s.codigo ? 'Pausar' : 'Tocar'} disabled={!s.url}>
                {tocando === s.codigo ? <span className="pausa"><i /><i /></span> : <Icone nome="tocar" />}
              </button>
              <b>{s.nome}</b>
              {(s.familia ?? s.clima) && <span className="tag clara">{s.familia ?? s.clima}</span>}
              {s.bpm ? <small>{Math.round(s.bpm)} bpm</small> : null}
              <span className="cod">{s.codigo}</span>
              <small>{segundos(s.duracao)}</small>
            </li>
          ))}
        </ul>
      )}
    </Biblioteca>
  )
}
