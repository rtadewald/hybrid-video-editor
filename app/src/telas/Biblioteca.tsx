import { useState } from 'react'
import Icone from '../Icone'
import { useApi } from '../api'

// Uma tela de biblioteca: título, filtros e a grade (ou a lista) do que o servidor entrega em /api/<tela>.
type Item = { id: string; codigo?: string; nome: string; capa?: string; detalhe?: string }
type Config = { titulo: [string, string]; filtros: string[]; forma: 'grade' | 'larga' | 'lista'; vazio: string }

const TELAS: Record<string, Config> = {
  projetos: { titulo: ['Projetos', 'em edição'], filtros: ['Todos', 'Reels', 'Ad', 'VSL', 'CTA'], forma: 'larga', vazio: 'Mande um bruto ao Claude para começar.' },
  banco: { titulo: ['Banco', 'de inserts'], filtros: ['Tudo', 'Vídeos', 'Imagens', 'Trechos', 'Usados', 'Recusados'], forma: 'grade', vazio: 'As mídias dos inserts aparecem aqui.' },
  presets: { titulo: ['Presets', 'e encaixe'], filtros: ['9:16', '16:9', 'Tabela de encaixe'], forma: 'grade', vazio: 'Como cada mídia entra em cada disposição.' },
  motions: { titulo: ['Motions', 'prontos'], filtros: ['Todos', 'Aprovados', 'A revisar', '3D'], forma: 'grade', vazio: 'As animações em HTML e GSAP.' },
  transicoes: { titulo: ['Transições', 'entre cenas'], filtros: ['Todas', 'Favoritas por par'], forma: 'grade', vazio: 'As passagens de uma cena para a outra.' },
  sons: { titulo: ['Sons', 'e trilhas'], filtros: ['Sons de apoio', 'Trilhas'], forma: 'lista', vazio: 'Cliques, whooshes e as trilhas de fundo.' },
  calibragem: { titulo: ['Calibragem', 'da heurística'], filtros: ['Exemplos aprovados', 'Vídeos de fora'], forma: 'larga', vazio: 'Os vídeos aprovados que ensinam a direção.' },
  lixeira: { titulo: ['Lixeira', ''], filtros: [], forma: 'lista', vazio: 'O que você apaga vem para cá.' },
}

export default function Biblioteca({ tela }: { tela: string }) {
  const cfg = TELAS[tela]
  const { dados, erro, carregando } = useApi<Item[]>(tela)
  const [filtro, setFiltro] = useState(0)
  const [busca, setBusca] = useState('')
  const itens = (dados ?? []).filter((i) => (i.nome + (i.codigo ?? '')).toLowerCase().includes(busca.toLowerCase()))
  return (
    <main className="pagina">
      <header className="topo">
        <div>
          <h1>{cfg.titulo[0]} <em>{cfg.titulo[1]}</em></h1>
          <div className="chips">
            {cfg.filtros.map((f, i) => <button key={f} className={`chip${filtro === i ? ' ativo' : ''}`} onClick={() => setFiltro(i)}>{f}</button>)}
          </div>
        </div>
        <div className="acoes"><label className="busca" style={{ width: 300, background: 'var(--painel)' }}><Icone nome="busca" /><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar…" /></label></div>
      </header>
      {itens.length === 0 ? (
        <div className="vazio"><p><b>{carregando ? 'Carregando…' : erro ? 'Servidor fora do ar' : 'Nada aqui ainda'}</b>{erro ? 'O servidor local (:8724) ainda não responde.' : cfg.vazio}</p></div>
      ) : cfg.forma === 'lista' ? (
        <ul className="painel lista">{itens.map((i) => <li key={i.id}><small>{i.codigo}</small><b>{i.nome}</b><small>{i.detalhe}</small></li>)}</ul>
      ) : (
        <div className={`grade${cfg.forma === 'larga' ? ' larga' : ''}`}>
          {itens.map((i) => <div key={i.id} className="item">{i.capa ? <img className="capa" src={i.capa} alt="" loading="lazy" /> : <div className="capa" />}<b>{i.nome}</b><small>{[i.codigo, i.detalhe].filter(Boolean).join(' · ')}</small></div>)}
        </div>
      )}
    </main>
  )
}
