import { memo, useMemo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import Icone from './Icone'
import EditorTela from './telas/Editor'
import Projetos from './telas/Projetos'
import Banco from './telas/Banco'
import Presets from './telas/Presets'
import Motions from './telas/Motions'
import Transicoes from './telas/Transicoes'
import Sons from './telas/Sons'
import Calibragem, { exemploDaRota } from './telas/Calibragem'
import Lixeira from './telas/Lixeira'
import { aquecer, useApi } from './api'
import { entrada } from './entrada'
import { emCampo, useVivo } from './projeto'
import { TEMAS, aplicarTema, lerTema, type Tema } from './tema'

// A casca, no design system v2 (ds/): à esquerda, a navegação do app numa lateral grafite (a da referência Orra),
// aberta por padrão (⌘B recolhe), com os projetos abertos embaixo de Projetos (o Editor não tem item próprio) e o estado do Claude embaixo. O que é de
// dentro de cada página (as etapas do Editor, os filtros das bibliotecas) vai em abas no topo da própria página.
// a ordem do Rodrigo, em três grupos (o trabalho · a biblioteca · o que fica para trás), com um traço entre eles
const NAV = [
  ['projetos', 'Projetos', 'projetos'], ['|'],
  ['banco', 'Banco', 'banco'], ['motions', 'Motions', 'onda'], ['presets', 'Presets', 'ajuste'],
  ['transicoes', 'Transições', 'transicoes'], ['sons', 'Áudios', 'musica'], ['|'],
  ['calibragem', 'Calibragem', 'barras'], ['lixeira', 'Lixeira', 'lixeira'],
] as const
const ITENS = NAV.filter((x): x is Extract<(typeof NAV)[number], readonly [string, string, string]> => x.length === 3)
const TELAS: string[] = [...ITENS.map(([id]) => id), 'editor']

type Claude = { estado: 'parado' | 'editando'; detalhe?: string; projeto?: string }
type Resumo = { slug: string; nome: string }

// os projetos abertos ficam no navegador (localStorage), como no 18
const lerAbertos = (chave = 'abertos'): string[] => { try { return [...new Set<string>(JSON.parse(localStorage.getItem(chave) ?? '[]'))] } catch { return [] } }

// o Editor só se redesenha pelo que é dele (o projeto, o tempo): a lateral mudando não o arrasta junto
const Editor = memo(EditorTela)
const BIBLIOTECAS: Record<string, () => React.JSX.Element> = { projetos: Projetos, banco: Banco, presets: Presets, motions: Motions, transicoes: Transicoes, sons: Sons, calibragem: Calibragem, lixeira: Lixeira }

// A rota: #<tela>, ou #editor/<slug> para abrir um projeto.
// as Referências viraram parte da Calibragem: o link antigo segue valendo
const rota = () => { if (location.hash.startsWith('#referencias')) location.replace(location.hash.replace('referencias', 'calibragem')); const r = location.hash.slice(1).split('/')[0]; return TELAS.includes(r) ? r : 'projetos' }
const slugDaRota = () => { const [r, s] = location.hash.slice(1).split('/'); return r === 'editor' && s ? decodeURIComponent(s) : undefined }

aquecer(['projetos', 'banco', 'catalogo', 'encaixe', 'presets', 'motions', 'transicoes', 'sons', 'trilhas', 'luts', 'lixeira'])

export default function App() {
  const [tela, setTela] = useState(rota)
  const [slug, setSlug] = useState(() => slugDaRota() ?? lerAbertos()[0])
  const [abertos, setAbertos] = useState(() => lerAbertos())
  // os vídeos abertos da Calibragem (#calibragem/<id>) ficam embaixo do item dela, como os projetos
  const cal = useAbertos('exemplos.abertos')
  const colecoes = { calibragem: cal } as const
  const [recolhida, setRecolhida] = useState(() => localStorage.getItem('nav.recolhida') === '1')
  // o tema: os que já fizemos, num seletor na lateral (guardado no navegador); o escuro é o padrão
  const [tema, setTema] = useState<Tema>(lerTema)
  const [temasAberto, setTemasAberto] = useState(false)
  const claude = useVivo<Claude>('claude')
  const resumos = useApi<Resumo[]>('projetos').dados
  const janela = useRef<HTMLDivElement>(null)
  useEffect(() => { const ouvir = () => { setTela(rota()); const s = slugDaRota(); if (s) setSlug(s) }; addEventListener('hashchange', ouvir); return () => removeEventListener('hashchange', ouvir) }, [])
  useEffect(() => { if (slug) setAbertos((a) => (a.includes(slug) ? a : [...a, slug])) }, [slug])
  useEffect(() => { localStorage.setItem('abertos', JSON.stringify(abertos)) }, [abertos])
  useEffect(() => { localStorage.setItem('nav.recolhida', recolhida ? '1' : '0') }, [recolhida])
  useEffect(() => { aplicarTema(tema); localStorage.setItem('tema', tema) }, [tema])
  useEffect(() => { if (!temasAberto) return; const fechar = () => setTemasAberto(false); addEventListener('click', fechar); return () => removeEventListener('click', fechar) }, [temasAberto])
  // ⌘B (Ctrl+B) recolhe ou abre a lateral, como nos editores de código (e no 18)
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'b' || emCampo(e.target)) return
      e.preventDefault(); setRecolhida((r) => !r)
    }
    addEventListener('keydown', tecla); return () => removeEventListener('keydown', tecla)
  }, [])
  // qualquer código da biblioteca na tela (.cod[data-copiar]) é copiável: na captura, antes do clique do cartão
  useEffect(() => {
    const clique = (e: MouseEvent) => {
      const el = (e.target as HTMLElement).closest?.('[data-copiar]') as HTMLElement | null
      if (!el) return
      e.preventDefault(); e.stopPropagation()
      const texto = el.dataset.copiar!
      navigator.clipboard.writeText(texto).catch(() => {})
      el.classList.add('copiado'); setTimeout(() => el.classList.remove('copiado'), 900)
      const aviso = document.createElement('div')
      aviso.className = 'aviso-copia'; aviso.textContent = `Copiado · ${texto}`
      document.body.appendChild(aviso); setTimeout(() => aviso.remove(), 1800)
    }
    addEventListener('click', clique, true); return () => removeEventListener('click', clique, true)
  }, [])
  // a entrada: a casca inteira só ao abrir o app; ao trocar de tela, só a página (a lateral fica parada)
  const pagina = useRef<HTMLDivElement>(null)
  const primeira = useRef(true)
  useLayoutEffect(() => {
    const alvo = primeira.current ? janela.current : pagina.current
    primeira.current = false
    if (alvo) entrada(alvo, primeira.current ? 120 : 0)
  }, [tela])
  const c = claude.dados
  const editando = c?.estado === 'editando'
  const nome = (s: string) => resumos?.find((r) => r.slug === s)?.nome ?? s
  const fechar = (s: string) => {
    const resto = abertos.filter((x) => x !== s)
    setAbertos(resto)
    if (s === slug) { setSlug(resto[0]); location.hash = resto[0] ? `editor/${encodeURIComponent(resto[0])}` : 'projetos' }
  }
  return (
    <div className={`casca${recolhida ? ' recolhida' : ''}`} ref={janela}>
      <div className="fundo" />
      <nav className="nav" data-surge>
        <div className="nav-topo">
          <a href="#projetos" className="marca" aria-label="Projetos"><Icone nome="marca" /><span>Editor</span></a>
          <span className="nav-topo-acoes">
            <button className="nav-tema" title="Tema" aria-expanded={temasAberto} onClick={(e) => { e.stopPropagation(); setTemasAberto((a) => !a) }}><Icone nome={tema === 'escuro' ? 'lua' : 'sol'} /></button>
            {temasAberto && (
              <ul className="temas" role="menu">
                {TEMAS.map((t) => (
                  <li key={t.id} role="menuitemradio" aria-checked={t.id === tema} className={t.id === tema ? 'ativo' : ''} onClick={() => setTema(t.id)}>
                    <i className={`temas-amostra ${t.id}`} /><span><b>{t.nome}</b><small>{t.sub}</small></span>
                  </li>
                ))}
              </ul>
            )}
            <button className="nav-recolher" title={`${recolhida ? 'Abrir' : 'Recolher'} a lateral (⌘B)`} onClick={() => setRecolhida((r) => !r)}><Icone nome="recolher" /></button>
          </span>
        </div>
        {NAV.map((x, i) => {
          if (x.length !== 3) return <hr key={`sep${i}`} className="nav-sep" />
          const [id, rotulo, ic] = x
          return (
          <div key={id} className="nav-grupo">
            <a href={`#${id}`} className={`nav-item${tela === id && !(id in colecoes && colecoes[id as keyof typeof colecoes].atual) ? ' ativo' : ''}`} title={recolhida ? rotulo : undefined}>
              <Icone nome={ic} /><span>{rotulo}</span>
            </a>
            {id in colecoes && !recolhida && colecoes[id as keyof typeof colecoes].abertos.length > 0 && (() => { const k = colecoes[id as keyof typeof colecoes]; return (
              <div className="nav-abertos">
                {k.abertos.map((x) => (
                  <a key={x} href={`#${id}/${encodeURIComponent(x)}`} className={`nav-projeto${tela === id && x === k.atual ? ' ativo' : ''}`}>
                    <span>{k.nome(x)}</span>
                    <button aria-label="Fechar" onClick={(e) => { e.preventDefault(); k.fechar(x) }}><Icone nome="fechar" /></button>
                  </a>
                ))}
              </div>
            ) })()}
            {id === 'projetos' && recolhida && abertos.length > 0 && (
              // recolhida: cada projeto aberto numa bolinha com as iniciais (o nome no title), como abas
              <div className="nav-mini">
                {abertos.map((s) => (
                  <a key={s} href={`#editor/${encodeURIComponent(s)}`} title={nome(s)} className={tela === 'editor' && s === slug ? 'ativo' : ''}>
                    {iniciais(nome(s))}
                  </a>
                ))}
              </div>
            )}
            {id === 'projetos' && !recolhida && abertos.length > 0 && (
              <div className="nav-abertos">
                {abertos.map((s) => (
                  <a key={s} href={`#editor/${encodeURIComponent(s)}`} className={`nav-projeto${tela === 'editor' && s === slug ? ' ativo' : ''}`}>
                    <span>{nome(s)}</span>
                    <button aria-label="Fechar projeto" onClick={(e) => { e.preventDefault(); fechar(s) }}><Icone nome="fechar" /></button>
                  </a>
                ))}
              </div>
            )}
          </div>
          )
        })}
        <span className={`estado${editando ? ' editando' : ''}`} title={claude.erro ? 'O servidor local (:8724) não responde' : c?.projeto ?? ''}>
          <i className="ponto" /><span>{editando ? <>Claude editando{c?.detalhe && <small> · {c.detalhe}</small>}</> : claude.erro ? 'Servidor fora do ar' : 'Claude parado'}</span>
        </span>
      </nav>
      <div className="pagina" ref={pagina}>
        {/* o Editor fica montado (escondido) enquanto se vê outra página: voltar ao projeto é na hora, sem buscar e montar
            de novo uma VSL de 500 cenas; um projeto por vez (abrir outro troca) */}
        {slug && <div style={{ display: tela === 'editor' ? 'contents' : 'none' }}><Editor key={slug} slug={slug} ativo={tela === 'editor'} /></div>}
        {tela === 'editor' ? !slug && <Editor slug={null} ativo /> : (() => { const Tela = BIBLIOTECAS[tela]; return <Tela key={tela} /> })()}
      </div>
    </div>
  )
}

// os vídeos abertos da Calibragem (os projetos e os externos), guardados no navegador
function useAbertos(chave: string) {
  const [abertos, setAbertos] = useState(() => lerAbertos(chave))
  const [atual, setAtual] = useState(exemploDaRota)
  const projetos = useApi<{ id: string; nome: string }[]>('calibragem').dados, externos = useApi<{ id: string; nome: string }[]>('referencias').dados
  const lista = useMemo(() => projetos && externos && [...projetos, ...externos], [projetos, externos])
  useEffect(() => { const ouvir = () => setAtual(exemploDaRota()); addEventListener('hashchange', ouvir); return () => removeEventListener('hashchange', ouvir) }, [])
  useEffect(() => { if (atual) setAbertos((a) => (a.includes(atual) ? a : [...a, atual])) }, [atual])
  useEffect(() => { if (lista) setAbertos((a) => a.filter((x) => lista.some((e) => e.id === x))) }, [lista])
  useEffect(() => { localStorage.setItem(chave, JSON.stringify(abertos)) }, [abertos, chave])
  return {
    abertos, atual,
    nome: (id: string) => lista?.find((e) => e.id === id)?.nome ?? id,
    fechar: (id: string) => { setAbertos((a) => a.filter((x) => x !== id)); if (id === atual) location.hash = 'calibragem' },
  }
}

// "VSL FIA 19" → "V19"; "Teste do motor" → "TM": as letras das palavras (sem as curtas) e o número, se houver
function iniciais(nome: string) {
  const num = /\d+/.exec(nome)?.[0] ?? ''
  const letras = nome.split(/\s+/).filter((w) => w.length > 2 && !/^\d/.test(w)).map((w) => w[0].toUpperCase())
  return (num ? letras.slice(0, 1).join('') + num : letras.slice(0, 2).join('')) || nome.slice(0, 2)
}
