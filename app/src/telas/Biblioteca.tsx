import { useState } from 'react'
import Icone from '../Icone'
import { useApi } from '../api'
import { exemplo, tempo } from '../exemplo'

// As telas de biblioteca, como no 18: à esquerda, a navegação de dentro da aba (os filtros); no centro, a busca e a
// grade (ou a lista) do que o servidor entrega em /api/<tela>.
type Item = { id: string; codigo?: string; nome: string; capa?: string; detalhe?: string; link?: string }
type Config = { titulo: string; sub?: string; grupos: [string, string[]][]; forma: 'retrato' | 'paisagem' | 'lista'; vazio: string }

const TELAS: Record<string, Config> = {
  projetos: { titulo: 'Projetos', sub: 'em edição', grupos: [['Estado', ['Todos', 'Em edição', 'Aguardando você', 'Aprovados']], ['Formato', ['Reels', 'Ad', 'VSL', 'CTA']]], forma: 'retrato', vazio: 'Mande um bruto ao Claude para começar.' },
  banco: { titulo: 'Banco', sub: 'de inserts', grupos: [['Estado', ['Tudo', 'Usados', 'Aprovados', 'Recusados']], ['Tags', ['asimov/', 'projeto/', 'ferramentas/', 'sites/', 'motion/3d', 'noticias', 'broll']]], forma: 'paisagem', vazio: 'As mídias dos inserts aparecem aqui.' },
  motions: { titulo: 'Motions', sub: 'prontos', grupos: [['Estado', ['Todos', 'Aprovados', 'A revisar']]], forma: 'retrato', vazio: 'As animações em HTML e GSAP.' },
  presets: { titulo: 'Presets', sub: 'e encaixe', grupos: [['Formato', ['9:16', '16:9']], ['Disposição', ['Full ator', 'Dividida 50/50', 'Dividida 70/30', 'Caixa', 'Canto', 'Insert tela cheia', 'Motion tela cheia']]], forma: 'retrato', vazio: 'Como cada mídia entra em cada disposição.' },
  transicoes: { titulo: 'Transições', sub: 'entre cenas', grupos: [['Estado', ['Todas', 'Favoritas por par']]], forma: 'paisagem', vazio: 'As passagens de uma cena para a outra.' },
  sons: { titulo: 'Sons', sub: 'e trilhas', grupos: [['Tipo', ['Sons de apoio', 'Trilhas']]], forma: 'lista', vazio: 'Cliques, whooshes e as trilhas de fundo.' },
  calibragem: { titulo: 'Calibragem', sub: 'da direção', grupos: [['Exemplos', ['Aprovados', 'De fora']]], forma: 'paisagem', vazio: 'Os vídeos aprovados que ensinam a direção.' },
  lixeira: { titulo: 'Lixeira', grupos: [['Tipo', ['Tudo', 'Projetos', 'Mídias', 'Motions']]], forma: 'lista', vazio: 'O que você apaga vem para cá.' },
}

export default function Biblioteca({ tela }: { tela: string }) {
  const cfg = TELAS[tela]
  const { dados, erro, carregando } = useApi<Item[]>(tela)
  const [filtro, setFiltro] = useState(`${cfg.grupos[0][0]}:0`)
  const [busca, setBusca] = useState('')
  // Sem servidor, Projetos mostra o projeto de exemplo (o mesmo do Editor).
  const base = dados ?? (tela === 'projetos' && erro ? [{ id: 'exemplo', nome: exemplo.nome, capa: '/exemplo/quadro.jpg', detalhe: `${exemplo.formato} · ${exemplo.versao} · ${tempo(exemplo.duracao)} · exemplo`, link: '#editor' }] : [])
  const itens = base.filter((i) => (i.nome + (i.codigo ?? '')).toLowerCase().includes(busca.toLowerCase()))
  return (
    <div className="biblioteca">
      <aside className="painel p-filtros" data-surge>
        {cfg.grupos.map(([grupo, opcoes]) => (
          <div key={grupo} className="grupo">
            <small>{grupo}</small>
            {opcoes.map((o, i) => (
              <button key={o} className={`filtro${filtro === `${grupo}:${i}` ? ' ativo' : ''}`} onClick={() => setFiltro(`${grupo}:${i}`)}>{o}</button>
            ))}
          </div>
        ))}
      </aside>
      <main className="p-conteudo">
        <header className="b-topo" data-surge>
          <h1>{cfg.titulo} {cfg.sub && <em>{cfg.sub}</em>}</h1>
          <label className="busca"><Icone nome="busca" /><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder={`Buscar em ${cfg.titulo.toLowerCase()}…`} /></label>
        </header>
        {itens.length === 0 ? (
          <div className="vazio" data-surge>
            <b>{carregando ? 'Carregando…' : erro ? 'Servidor fora do ar' : 'Nada aqui ainda'}</b>
            <span>{erro ? 'O servidor local (:8724) ainda não responde.' : cfg.vazio}</span>
          </div>
        ) : cfg.forma === 'lista' ? (
          <ul className="painel lista" data-surge>{itens.map((i) => <li key={i.id} className="item"><span className="num">{i.codigo}</span><b>{i.nome}</b><small>{i.detalhe}</small></li>)}</ul>
        ) : (
          <div className={`grade ${cfg.forma}`} data-surge>
            {itens.map((i) => (
              <a key={i.id} href={i.link} className="item">
                {i.capa ? <img className="capa" src={i.capa} alt="" loading="lazy" /> : <span className="capa" />}
                <b>{i.nome}</b><small>{[i.codigo, i.detalhe].filter(Boolean).join(' · ')}</small>
              </a>
            ))}
          </div>
        )}
      </main>
    </div>
  )
}
