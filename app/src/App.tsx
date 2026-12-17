import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import Icone from './Icone'
import Editor from './telas/Editor'
import Projetos from './telas/Projetos'
import Banco from './telas/Banco'
import Presets from './telas/Presets'
import Motions from './telas/Motions'
import Transicoes from './telas/Transicoes'
import Sons from './telas/Sons'
import Calibragem from './telas/Calibragem'
import Lixeira from './telas/Lixeira'
import { useApi } from './api'
import { entrada } from './entrada'
import { exemplo } from './exemplo'

// A casca, no design system v2 (ds/, Orra/A2): o fundo claro em duas luzes e, em cima, como no 18, os projetos
// abertos em abas, as seções e, à direita, Calibragem, Lixeira, o estado do Claude e Exportar. A navegação de dentro
// de cada aba fica na lateral dela (o trilho grafite do Editor, os filtros das bibliotecas).
const SECOES = [['projetos', 'Projetos'], ['banco', 'Banco'], ['motions', 'Motions'], ['presets', 'Presets'], ['transicoes', 'Transições'], ['sons', 'Sons']] as const
const CANTO = [['calibragem', 'Calibragem', 'ajuste'], ['lixeira', 'Lixeira', 'lixeira']] as const
const TELAS = ['editor', ...SECOES.map(([id]) => id), ...CANTO.map(([id]) => id)]

type Claude = { estado: 'parado' | 'editando'; detalhe?: string }

const BIBLIOTECAS: Record<string, () => React.JSX.Element> = { projetos: Projetos, banco: Banco, presets: Presets, motions: Motions, transicoes: Transicoes, sons: Sons, calibragem: Calibragem, lixeira: Lixeira }

// A rota: #<tela>, ou #editor/<slug> para abrir um projeto.
const rota = () => { const r = location.hash.slice(1).split('/')[0]; return TELAS.includes(r) ? r : 'editor' }
const slugDaRota = () => { const [r, s] = location.hash.slice(1).split('/'); return r === 'editor' && s ? decodeURIComponent(s) : undefined }

export default function App() {
  const [tela, setTela] = useState(rota)
  const [slug, setSlug] = useState(slugDaRota)
  const [aberto, setAberto] = useState(true)
  const claude = useApi<Claude>('claude')
  const janela = useRef<HTMLDivElement>(null)
  useEffect(() => { const ouvir = () => { setTela(rota()); setSlug(slugDaRota()) }; addEventListener('hashchange', ouvir); return () => removeEventListener('hashchange', ouvir) }, [])
  useLayoutEffect(() => { if (janela.current) entrada(janela.current, 120) }, [tela])
  const c = claude.dados
  const editando = c?.estado === 'editando'
  return (
    <div className="casca" ref={janela}>
      <div className="fundo" />
        <header className="barra" data-surge>
          <a href="#projetos" className="marca" aria-label="Projetos"><Icone nome="marca" /><span>Editor</span></a>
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
          {tela === 'editor' && <button className="btn-preto"><Icone nome="exportar" />Exportar</button>}
        </header>
        {tela === 'editor' ? <Editor key="editor" {...({ slug } as object)} /> : (() => { const Tela = BIBLIOTECAS[tela]; return <Tela key={tela} /> })()}
    </div>
  )
}
