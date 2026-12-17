import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import Icone from './Icone'
import Editor from './telas/Editor'
import Biblioteca from './telas/Biblioteca'
import { useApi } from './api'
import { entrada } from './entrada'

// As nove telas do primeiro marco (spec §4).
const TELAS = [
  ['projetos', 'Projetos'], ['editor', 'Editor'], ['banco', 'Banco'], ['presets', 'Presets'], ['motions', 'Motions'],
  ['transicoes', 'Transições'], ['sons', 'Sons'], ['calibragem', 'Calibragem'], ['lixeira', 'Lixeira'],
] as const

type Claude = { estado: 'parado' | 'editando'; titulo?: string; detalhe?: string; ha?: string }

const rota = () => { const r = location.hash.slice(1); return TELAS.some(([id]) => id === r) ? r : 'projetos' }

export default function App() {
  const [tela, setTela] = useState(rota)
  const contagens = useApi<Record<string, number>>('contagens')
  const claude = useApi<Claude>('claude')
  const lado = useRef<HTMLDivElement>(null)
  const pagina = useRef<HTMLDivElement>(null)
  useEffect(() => { const ouvir = () => setTela(rota()); addEventListener('hashchange', ouvir); return () => removeEventListener('hashchange', ouvir) }, [])
  useLayoutEffect(() => { if (lado.current) entrada(lado.current) }, [])
  useLayoutEffect(() => { if (pagina.current) entrada(pagina.current, 150) }, [tela])
  const c = claude.dados
  return (
    <div className="casca">
      <div className="fundo" />
      <div className="coluna-lateral" ref={lado}>
        <aside className="lateral" data-surge>
          <div className="marca"><Icone nome="marca" /><span>Editor</span></div>
          <nav className="menu">
            {TELAS.map(([id, rotulo]) => (
              <a key={id} href={`#${id}`} className={`menu-item${tela === id ? ' ativo' : ''}`}>
                <Icone nome={id} /><span>{rotulo}</span>
                {contagens.dados?.[id] != null && <b className="conta">{contagens.dados[id]}</b>}
              </a>
            ))}
          </nav>
        </aside>
        <section className={`claude${c?.estado === 'editando' ? '' : ' parado'}`} data-surge>
          <div className="claude-topo"><span className="avatar">C</span>{c?.ha && <span className="tag-escura"><i className="ponto" />{c.ha}</span>}</div>
          <h3>{c?.estado === 'editando' ? (c.titulo ?? 'Claude editando') : 'Claude parado'}</h3>
          <p>{c?.estado === 'editando' ? c.detalhe : 'Mande um bruto ou um comentário no chat.'}</p>
          <button className="btn-escuro" disabled><Icone nome="chat" /><span>Ver no chat</span></button>
        </section>
        <div className={`conectado${claude.erro ? ' fora' : ''}`} data-surge><i className="ponto" />{claude.erro ? 'Servidor fora do ar' : 'Servidor conectado'}</div>
      </div>
      <div ref={pagina} style={{ minWidth: 0, minHeight: 0 }} key={tela}>
        {tela === 'editor' ? <Editor /> : <Biblioteca tela={tela} />}
      </div>
    </div>
  )
}
