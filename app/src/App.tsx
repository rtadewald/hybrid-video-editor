import { useEffect, useState } from 'react'
import Icone from './Icone'
import Editor from './telas/Editor'
import Biblioteca from './telas/Biblioteca'

// As nove telas do primeiro marco (spec §4).
const TELAS = [
  ['projetos', 'Projetos'], ['editor', 'Editor'], ['banco', 'Banco'], ['presets', 'Presets'], ['motions', 'Motions'],
  ['transicoes', 'Transições'], ['sons', 'Sons'], ['calibragem', 'Calibragem'], ['lixeira', 'Lixeira'],
] as const

const rota = () => { const r = location.hash.slice(1); return TELAS.some(([id]) => id === r) ? r : 'projetos' }

export default function App() {
  const [tela, setTela] = useState(rota)
  useEffect(() => { const ouvir = () => setTela(rota()); addEventListener('hashchange', ouvir); return () => removeEventListener('hashchange', ouvir) }, [])
  return (
    <div className="casca">
      <aside className="lateral">
        <div className="marca"><Icone nome="marca" /><span>Editor</span></div>
        <nav className="menu">
          {TELAS.map(([id, rotulo]) => (
            <a key={id} href={`#${id}`} className={`menu-item${tela === id ? ' ativo' : ''}`}><Icone nome={id} /><span>{rotulo}</span></a>
          ))}
        </nav>
        <div className="claude parado"><p>Claude parado</p></div>
      </aside>
      {tela === 'editor' ? <Editor /> : <Biblioteca tela={tela} />}
    </div>
  )
}
