import { useState } from 'react'
import Icone from '../Icone'
import { useApi } from '../api'

// Uma tela de biblioteca: trilha, título, filtros (pílulas de indicador) e a grade ou a lista do que o servidor
// entrega em /api/<tela>.
type Item = { id: string; codigo?: string; nome: string; capa?: string; detalhe?: string }
type Config = { titulo: [string, string]; filtros: [string, string][]; forma: 'grade' | 'larga' | 'lista'; vazio: string }

const TELAS: Record<string, Config> = {
  projetos: { titulo: ['Projetos', 'em edição'], filtros: [['projetos', 'Todos'], ['formato', 'Reels'], ['exportar', 'Ad'], ['editor', 'VSL'], ['chat', 'CTA']], forma: 'larga', vazio: 'Mande um bruto ao Claude para começar.' },
  banco: { titulo: ['Banco', 'de inserts'], filtros: [['banco', 'Tudo'], ['editor', 'Vídeos'], ['presets', 'Imagens'], ['transicoes', 'Trechos'], ['check', 'Usados'], ['lixeira', 'Recusados']], forma: 'grade', vazio: 'As mídias dos inserts aparecem aqui.' },
  presets: { titulo: ['Presets', 'e encaixe'], filtros: [['formato', '9:16'], ['layout', '16:9'], ['ajuste', 'Tabela de encaixe']], forma: 'grade', vazio: 'Como cada mídia entra em cada disposição.' },
  motions: { titulo: ['Motions', 'prontos'], filtros: [['motions', 'Todos'], ['check', 'Aprovados'], ['comentario', 'A revisar']], forma: 'grade', vazio: 'As animações em HTML e GSAP.' },
  transicoes: { titulo: ['Transições', 'entre cenas'], filtros: [['transicoes', 'Todas'], ['check', 'Favoritas por par']], forma: 'grade', vazio: 'As passagens de uma cena para a outra.' },
  sons: { titulo: ['Sons', 'e trilhas'], filtros: [['sons', 'Sons de apoio'], ['volume', 'Trilhas']], forma: 'lista', vazio: 'Cliques, whooshes e as trilhas de fundo.' },
  calibragem: { titulo: ['Calibragem', 'da heurística'], filtros: [['check', 'Exemplos aprovados'], ['editor', 'Vídeos de fora']], forma: 'larga', vazio: 'Os vídeos aprovados que ensinam a direção.' },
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
      <header className="b-topo">
        <div>
          <p className="trilha-nav" data-surge>Biblioteca / {cfg.titulo[0]}</p>
          <h1 data-surge>{cfg.titulo[0]} {cfg.titulo[1] && <em>{cfg.titulo[1]}</em>}</h1>
          {cfg.filtros.length > 0 && (
            <div className="stats" data-surge>
              {cfg.filtros.map(([ic, f], i) => (
                <button key={f} className={`stat${filtro === i ? ' ativo' : ''}`} onClick={() => setFiltro(i)}>
                  <span className="stat-ic"><Icone nome={ic} /></span><span><small>Filtro</small><b>{f}</b></span>
                </button>
              ))}
            </div>
          )}
        </div>
        <label className="busca" data-surge><Icone nome="busca" /><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar…" /></label>
      </header>
      {itens.length === 0 ? (
        <div className="vazio" data-surge><p><b>{carregando ? 'Carregando…' : erro ? 'Servidor fora do ar' : 'Nada aqui ainda'}</b>{erro ? 'O servidor local (:8724) ainda não responde.' : cfg.vazio}</p></div>
      ) : cfg.forma === 'lista' ? (
        <ul className="painel lista" data-surge>{itens.map((i) => <li key={i.id}><span className="num">{(i.codigo ?? '').slice(-2)}</span><b>{i.nome}</b><small>{i.detalhe}</small></li>)}</ul>
      ) : (
        <div className={`grade${cfg.forma === 'larga' ? ' larga' : ''}`} data-surge>
          {itens.map((i) => <div key={i.id} className="item">{i.capa ? <img className="capa" src={i.capa} alt="" loading="lazy" /> : <div className="capa" />}<b>{i.nome}</b><small>{[i.codigo, i.detalhe].filter(Boolean).join(' · ')}</small></div>)}
        </div>
      )}
    </main>
  )
}
