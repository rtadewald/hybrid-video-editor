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
import { ouvirEventos } from './projeto'

// A casca, no design system v2 (ds/, Orra/A2): o fundo claro em duas luzes e, em cima, como no 18, os projetos
// abertos em abas, as seções e, à direita, Calibragem, Lixeira, o estado do Claude e Exportar. A navegação de dentro
// de cada aba fica na lateral dela (o trilho grafite do Editor, os filtros das bibliotecas).
const SECOES = [['projetos', 'Projetos'], ['banco', 'Banco'], ['motions', 'Motions'], ['presets', 'Presets'], ['transicoes', 'Transições'], ['sons', 'Sons']] as const
const CANTO = [['calibragem', 'Calibragem', 'ajuste'], ['lixeira', 'Lixeira', 'lixeira']] as const
const TELAS = ['editor', ...SECOES.map(([id]) => id), ...CANTO.map(([id]) => id)]

type Claude = { estado: 'parado' | 'editando'; detalhe?: string; projeto?: string }
type Resumo = { slug: string; nome: string }
type Exportacao = { estado: 'parada' | 'rodando' | 'pronta' | 'erro'; progresso?: number; arquivo?: string; erro?: string }

// os projetos abertos em abas ficam no navegador (localStorage), como no 18
const lerAbertos = (): string[] => { try { return [...new Set<string>(JSON.parse(localStorage.getItem('abertos') ?? '[]'))] } catch { return [] } }

/** Um JSON do servidor relido a cada `ms` e a cada evento de projeto (o estado do Claude, a exportação). */
function useVivo<T>(caminho: string | null, ms = 3000) {
  const [dados, setDados] = useState<T | null>(null)
  const [erro, setErro] = useState(false)
  useEffect(() => {
    if (!caminho) { setDados(null); return }
    let vivo = true
    const ler = () => fetch(`/api/${caminho}`).then((r) => (r.ok ? r.json() : Promise.reject())).then((d) => { if (vivo) { setDados(d); setErro(false) } }).catch(() => vivo && setErro(true))
    ler()
    const i = setInterval(ler, ms)
    const parar = ouvirEventos(ler)
    return () => { vivo = false; clearInterval(i); parar() }
  }, [caminho, ms])
  return { dados, erro }
}

const BIBLIOTECAS: Record<string, () => React.JSX.Element> = { projetos: Projetos, banco: Banco, presets: Presets, motions: Motions, transicoes: Transicoes, sons: Sons, calibragem: Calibragem, lixeira: Lixeira }

// A rota: #<tela>, ou #editor/<slug> para abrir um projeto.
const rota = () => { const r = location.hash.slice(1).split('/')[0]; return TELAS.includes(r) ? r : 'editor' }
const slugDaRota = () => { const [r, s] = location.hash.slice(1).split('/'); return r === 'editor' && s ? decodeURIComponent(s) : undefined }

export default function App() {
  const [tela, setTela] = useState(rota)
  const [slug, setSlug] = useState(() => slugDaRota() ?? lerAbertos()[0])
  const [abertos, setAbertos] = useState(lerAbertos)
  const claude = useVivo<Claude>('claude')
  const resumos = useApi<Resumo[]>('projetos').dados
  const exportacao = useVivo<Exportacao>(slug && tela === 'editor' ? `projetos/${encodeURIComponent(slug)}/exportacao` : null, 2000).dados
  const janela = useRef<HTMLDivElement>(null)
  useEffect(() => { const ouvir = () => { setTela(rota()); const s = slugDaRota(); if (s) setSlug(s) }; addEventListener('hashchange', ouvir); return () => removeEventListener('hashchange', ouvir) }, [])
  useEffect(() => { if (slug) setAbertos((a) => (a.includes(slug) ? a : [...a, slug])) }, [slug])
  useEffect(() => { localStorage.setItem('abertos', JSON.stringify(abertos)) }, [abertos])
  useLayoutEffect(() => { if (janela.current) entrada(janela.current, 120) }, [tela])
  const c = claude.dados
  const editando = c?.estado === 'editando'
  const nome = (s: string) => resumos?.find((r) => r.slug === s)?.nome ?? s
  const fechar = (s: string) => {
    const resto = abertos.filter((x) => x !== s)
    setAbertos(resto)
    if (s === slug) { setSlug(resto[0]); location.hash = resto[0] ? `editor/${encodeURIComponent(resto[0])}` : 'projetos' }
  }
  const exportar = () => slug && fetch(`/api/projetos/${encodeURIComponent(slug)}/exportar`, { method: 'POST' })
  const rodando = exportacao?.estado === 'rodando'
  return (
    <div className="casca" ref={janela}>
      <div className="fundo" />
        <header className="barra" data-surge>
          <a href="#projetos" className="marca" aria-label="Projetos"><Icone nome="marca" /><span>Editor</span></a>
          {abertos.map((s) => (
            <a key={s} href={`#editor/${encodeURIComponent(s)}`} className={`aba-projeto${tela === 'editor' && s === slug ? ' ativa' : ''}`}>
              {nome(s)}
              <button aria-label="Fechar projeto" onClick={(e) => { e.preventDefault(); fechar(s) }}><Icone nome="fechar" /></button>
            </a>
          ))}
          <nav className="secoes">
            {SECOES.map(([id, rotulo]) => <a key={id} href={`#${id}`} className={tela === id ? 'ativa' : ''}>{rotulo}</a>)}
          </nav>
          <nav className="canto">
            {CANTO.map(([id, rotulo, ic]) => <a key={id} href={`#${id}`} className={tela === id ? 'ativa' : ''}><Icone nome={ic} />{rotulo}</a>)}
          </nav>
          <span className={`estado${editando ? '' : ' parado'}`} title={claude.erro ? 'O servidor local (:8724) não responde' : c?.projeto ?? ''}>
            <i className="ponto" />{editando ? `Claude editando${c?.detalhe ? ` · ${c.detalhe}` : ''}` : claude.erro ? 'Servidor fora do ar' : 'Claude parado'}
          </span>
          {tela === 'editor' && slug && (
            exportacao?.estado === 'pronta' && exportacao.arquivo
              ? <a className="btn-preto" href={exportacao.arquivo} target="_blank" rel="noreferrer" title="Exportar de novo: clique com Alt" onClick={(e) => { if (e.altKey) { e.preventDefault(); exportar() } }}><Icone nome="exportar" />Abrir o MP4</a>
              : <button className="btn-preto" disabled={rodando} onClick={exportar} title={exportacao?.erro ?? ''}>
                  <Icone nome="exportar" />{rodando ? `Exportando ${Math.round((exportacao?.progresso ?? 0) * 100)}%` : exportacao?.estado === 'erro' ? 'Exportar (falhou)' : 'Exportar'}
                </button>
          )}
        </header>
        {tela === 'editor' ? <Editor key={slug ?? 'nenhum'} slug={slug} /> : (() => { const Tela = BIBLIOTECAS[tela]; return <Tela key={tela} /> })()}
    </div>
  )
}
