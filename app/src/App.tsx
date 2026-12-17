import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import Icone from './Icone'
import Editor from './telas/Editor'
import Biblioteca from './telas/Biblioteca'
import { useApi } from './api'
import { entrada } from './entrada'
import { exemplo } from './exemplo'

// A casca (EDT-062): uma janela de vidro esfumaçado solta sobre a floresta. Em cima, como no 18: os projetos abertos
// em abas, as seções e, à direita, Calibragem, Lixeira, o estado do Claude e Exportar. A navegação de dentro de cada
// aba fica na lateral dela (o trilho de ícones do Editor, a lista de filtros das bibliotecas).
const SECOES = [['projetos', 'Projetos'], ['banco', 'Banco'], ['motions', 'Motions'], ['presets', 'Presets'], ['transicoes', 'Transições'], ['sons', 'Sons']] as const
const CANTO = [['calibragem', 'Calibragem', 'ajuste'], ['lixeira', 'Lixeira', 'lixeira']] as const
const TELAS = ['editor', ...SECOES.map(([id]) => id), ...CANTO.map(([id]) => id)]

type Claude = { estado: 'parado' | 'editando'; detalhe?: string }

const rota = () => { const r = location.hash.slice(1); return TELAS.includes(r) ? r : 'editor' }

export default function App() {
  const [tela, setTela] = useState(rota)
  const [aberto, setAberto] = useState(true)
  const claude = useApi<Claude>('claude')
  const janela = useRef<HTMLDivElement>(null)
  useEffect(() => { const ouvir = () => setTela(rota()); addEventListener('hashchange', ouvir); return () => removeEventListener('hashchange', ouvir) }, [])
  useLayoutEffect(() => { if (janela.current) entrada(janela.current, 120) }, [tela])
  const c = claude.dados
  const editando = c?.estado === 'editando'
  return (
    <div className="mundo">
      <div className="janela" ref={janela}>
        <header className="barra" data-surge>
          <a href="#projetos" className="logo" aria-label="Projetos"><Icone nome="marca-q" /></a>
          <span className="nome-app">Editor</span>
          {aberto && (
            <a href="#editor" className={`aba-projeto${tela === 'editor' ? ' ativa' : ''}`}>
              {exemplo.nome}
              <button aria-label="Fechar projeto" onClick={(e) => { e.preventDefault(); setAberto(false); location.hash = 'projetos' }}><Icone nome="fechar" /></button>
            </a>
          )}
          <nav className="secoes">
            {SECOES.map(([id, rotulo]) => <a key={id} href={`#${id}`} className={tela === id ? 'ativa' : ''}>{rotulo}</a>)}
          </nav>
          <nav className="canto">
            {CANTO.map(([id, rotulo, ic]) => <a key={id} href={`#${id}`} className={tela === id ? 'ativa' : ''}><Icone nome={ic} />{rotulo}</a>)}
          </nav>
          <span className={`estado${editando ? '' : ' parado'}`} title={claude.erro ? 'O servidor local (:8724) ainda não responde' : ''}>
            <i className="ponto" />{editando ? `Claude editando · ${c?.detalhe ?? ''}` : claude.erro ? 'Servidor fora do ar' : 'Claude parado'}
          </span>
          {tela === 'editor' && <button className="btn-branco">Exportar</button>}
        </header>
        {tela === 'editor' ? <Editor key="editor" /> : <Biblioteca key={tela} tela={tela} />}
        <button className="perguntar"><Icone nome="brilho" />Perguntar ao Claude</button>
      </div>
    </div>
  )
}
