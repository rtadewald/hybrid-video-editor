import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { ler, useApi } from '../api'
import { exemplo, tempo } from '../exemplo'
import Biblioteca, { Aviso, Grupo, casa } from './Biblioteca'

// Projetos: os vídeos em edição, com a capa 9:16, o estado e o que espera o criador. Clicar abre no Editor.
type Projeto = { slug: string; nome: string; categoria?: string; formato?: string; estado?: string; duracao?: number; versao?: number | string; cenas?: number; pendentes?: number; capa?: string | null; atualizado?: string; tamanho?: number }

// a cor do estado: em andamento (azul-ardósia), entregue = esperando o criador (laranja), aprovado (verde), arquivado (cinza)
const ESTADOS: Record<string, string> = { preparado: 'Preparado', cortado: 'Cortado', inserts: 'Inserts', enriquecimento: 'Enriquecimento', entregue: 'Entregue', aprovado: 'Aprovado', arquivado: 'Arquivado' }
const rotulo = (e?: string) => (e ? ESTADOS[e] ?? e : 'Sem estado')
const corEstado = (e?: string) => (e === 'entregue' ? '#f0531c' : e === 'aprovado' ? '#1f9d55' : e === 'arquivado' ? '#8e8e93' : '#5b6b82')
// a cor da categoria: fixa para as de sempre; as outras, uma da paleta pelo nome
const CORES_CAT: Record<string, string> = { vsl: '#7c3aed', ad: '#2563eb', cta: '#0d9488', reels: '#db2777', carrossel: '#ca8a04' }
const PALETA = ['#7c3aed', '#2563eb', '#0d9488', '#db2777', '#ca8a04', '#0891b2', '#9333ea', '#65a30d']
const corCat = (c: string) => CORES_CAT[c.toLowerCase()] ?? PALETA[[...c].reduce((h, ch) => h + ch.charCodeAt(0), 0) % PALETA.length]
const catDe = (p: { categoria?: string; formato?: string }) => p.categoria || p.formato || ''

// como no 19: os em edição em cima; os aprovados embaixo, os de hoje numa linha e os antigos por mês (da última mexida)
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
function grupos(l: Projeto[]): [string, Projeto[]][] {
  const hoje = new Date().toISOString().slice(0, 10)
  const dia = (p: Projeto) => String(p.atualizado ?? '').slice(0, 10)
  const aprovados = l.filter((p) => p.estado === 'aprovado')
  const antigos = aprovados.filter((p) => dia(p) !== hoje)
  const meses = [...new Set(antigos.map((p) => dia(p).slice(0, 7)))].sort().reverse()
  const nomeMes = (m: string) => (m ? `${MESES[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}` : 'sem data')
  return ([['Em edição', l.filter((p) => p.estado !== 'aprovado' && p.estado !== 'arquivado')], ['Aprovados · hoje', aprovados.filter((p) => dia(p) === hoje)],
    ...meses.map((m): [string, Projeto[]] => [`Aprovados · ${nomeMes(m)}`, antigos.filter((p) => dia(p).slice(0, 7) === m)]), ['Arquivados', l.filter((p) => p.estado === 'arquivado')]] as [string, Projeto[]][])
    .filter(([, ps]) => ps.length)
}

const bytes = (n: number) => n >= 1e9 ? `${(n / 1e9).toFixed(n >= 1e10 ? 0 : 1).replace('.', ',')} GB` : `${Math.max(1, Math.round(n / 1e6))} MB`

export default function Projetos() {
  const api = useApi<Projeto[]>('projetos')
  const [estado, setEstado] = useState('todos')
  const [cat, setCat] = useState('todas')
  const [busca, setBusca] = useState('')
  // depois de uma ação do menu, a lista nova (o useApi não recarrega sozinho)
  const [nova, setNova] = useState<Projeto[] | null>(null)
  const [menu, setMenu] = useState<{ x: number; y: number; p: Projeto } | null>(null)
  const [erro, setErro] = useState('')
  const recarregar = () => ler<Projeto[]>('projetos').then(setNova).catch(() => {})
  const pedir = async (url: string, init: RequestInit) => {
    setErro('')
    const r = await fetch(`/api/${url}`, { headers: { 'Content-Type': 'application/json' }, ...init })
    if (!r.ok) setErro((await r.json().catch(() => ({}))).erro ?? `Erro ${r.status}`)
    recarregar()
  }
  const mudarEstado = (p: Projeto, e: string) => pedir(`projetos/${p.slug}/comando`, { method: 'POST', body: JSON.stringify({ args: ['estado', e] }) })
  const apagar = (p: Projeto) => { if (confirm(`Mandar "${p.nome}" para a lixeira? (dá para restaurar na página Lixeira)`)) pedir(`projetos/${p.slug}`, { method: 'DELETE' }) }
  // o menu do botão direito: abrir, aprovar ou voltar a entregue, arquivar, mudar o estado e apagar
  const itensMenu = (p: Projeto): [string, () => void, string?][] => [
    ['Abrir', () => { location.hash = `#editor/${p.slug}` }],
    ['Abrir em outra aba', () => window.open(`#editor/${p.slug}`, '_blank')],
    ...(p.estado !== 'aprovado' ? [['Aprovar', () => mudarEstado(p, 'aprovado'), 'verde'] as [string, () => void, string]] : [['Voltar para entregue', () => mudarEstado(p, 'entregue')] as [string, () => void]]),
    ...(p.estado === 'arquivado' ? [['Desarquivar', () => mudarEstado(p, 'entregue')] as [string, () => void]] : [['Arquivar', () => mudarEstado(p, 'arquivado')] as [string, () => void]]),
    ...Object.keys(ESTADOS).filter((e) => e !== p.estado && !['aprovado', 'arquivado'].includes(e) && !(e === 'entregue' && ['aprovado', 'arquivado'].includes(p.estado ?? ''))).map((e): [string, () => void, string] => [`Marcar como ${ESTADOS[e].toLowerCase()}`, () => mudarEstado(p, e), 'sub']),
    ['Abrir no Finder', () => pedir(`projetos/${p.slug}/finder`, { method: 'POST' })],
    ['Copiar o slug', () => navigator.clipboard?.writeText(p.slug)],
    ['Apagar (lixeira)', () => apagar(p), 'perigo'],
  ]
  // Sem servidor, fica o projeto de exemplo (o mesmo do Editor).
  const todos: Projeto[] = useMemo(() => nova ?? api.dados ?? (api.erro ? [{ slug: '', nome: exemplo.nome, categoria: 'Reels', formato: exemplo.formato, estado: 'entregue', duracao: exemplo.duracao, versao: exemplo.versao, cenas: exemplo.cenas.length, pendentes: 2, capa: '/exemplo/quadro.jpg' }] : []), [nova, api.dados, api.erro])
  const conta = (f: (p: Projeto) => boolean) => todos.filter(f).length
  const estados = [...new Set(todos.map((p) => p.estado ?? ''))].sort((a, b) => Object.keys(ESTADOS).indexOf(a) - Object.keys(ESTADOS).indexOf(b))
  const cats = [...new Set(todos.map((p) => p.categoria || p.formato || ''))].filter(Boolean).sort()
  const itens = todos
    .filter((p) => (estado === 'todos' ? p.estado !== 'arquivado' : true))
    .filter((p) => estado === 'todos' || (estado === 'pendentes' ? (p.pendentes ?? 0) > 0 : (p.estado ?? '') === estado))
    .filter((p) => cat === 'todas' || (p.categoria || p.formato) === cat)
    .filter((p) => casa(busca, p.nome, p.slug, p.categoria))
    .sort((a, b) => String(b.atualizado ?? '').localeCompare(String(a.atualizado ?? '')))

  const filtros = <>
    <Grupo titulo="Estado" valor={estado} onValor={setEstado} opcoes={[['todos', 'Todos', conta((p) => p.estado !== 'arquivado')], ['pendentes', 'Aguardando você', conta((p) => (p.pendentes ?? 0) > 0)], ...estados.map((e): [string, string, number, string] => [e, rotulo(e), conta((p) => (p.estado ?? '') === e), corEstado(e)])]} />
    {cats.length > 0 && <Grupo titulo="Categoria" valor={cat} onValor={setCat} opcoes={[['todas', 'Todas', todos.length], ...cats.map((c): [string, string, number, string] => [c, c, conta((p) => (p.categoria || p.formato) === c), corCat(c)])]} />}
  </>

  return (
    <Biblioteca titulo="Projetos" sub={api.erro ? 'de exemplo' : 'em edição'} filtros={filtros} busca={busca} onBusca={setBusca}>
      {erro && <p className="aviso" onClick={() => setErro('')}>{erro}</p>}
      <Aviso estado={api} total={itens.length} filtrado={todos.length > 0} vazio="Mande um bruto ao Claude para começar." />
      {grupos(itens).map(([titulo, ps]) => (
        <section key={titulo} className="secao-projetos">
          <h2 className="eyebrow-secao">{titulo} · {ps.length}</h2>
          <div className="grade retrato" data-surge>
            {ps.map((p) => (
              <a key={p.slug || 'exemplo'} href={p.slug ? `#editor/${p.slug}` : '#editor'} className={`item projeto${p.estado === 'arquivado' ? ' arquivado' : ''}`}
                onContextMenu={p.slug ? (e) => { e.preventDefault(); setMenu({ x: Math.min(e.clientX, innerWidth - 230), y: Math.min(e.clientY, innerHeight - 380), p }) } : undefined}>
                <span className="capa">
                  {p.capa && <img src={p.capa} alt="" loading="lazy" />}
                  <span className="tags-projeto">
                    <span className="tag tag-cor" style={{ background: corEstado(p.estado) }}>{rotulo(p.estado)}</span>
                    {catDe(p) && <span className="tag tag-cor" style={{ background: corCat(catDe(p)) }}>{catDe(p)}</span>}
                  </span>
                  {(p.pendentes ?? 0) > 0 && <span className="pend" title="Comentários abertos">{p.pendentes}</span>}
                  {!!p.tamanho && <span className="chip-tamanho" title="Espaço que o projeto ocupa (sem os inserts do banco)">{bytes(p.tamanho)}</span>}
                </span>
                <span className="pe-projeto">
                  <span className="txt">
                    <b>{p.nome}</b>
                    <small>{[p.categoria, p.formato, p.versao != null ? (String(p.versao).startsWith('v') ? p.versao : `v${p.versao}`) : null].filter(Boolean).join(' · ')}</small>
                  </span>
                  {!!p.duracao && <span className="chip-duracao">{tempo(p.duracao)}</span>}
                  {p.slug && <button className="abrir-finder" title="Abrir a pasta no Finder" aria-label="Abrir a pasta no Finder"
                    onClick={(e) => { e.preventDefault(); e.stopPropagation(); pedir(`projetos/${p.slug}/finder`, { method: 'POST' }) }}>
                    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M5 11 11 5M6 5h5v5" /></svg>
                  </button>}
                </span>
              </a>
            ))}
          </div>
        </section>
      ))}
      {menu && createPortal(<div className="menu-midia-fundo" onClick={() => setMenu(null)} onContextMenu={(e) => { e.preventDefault(); setMenu(null) }}>
        <div className="menu-midia menu-projeto" style={{ left: menu.x, top: menu.y }}>
          <small className="mp-nome">{menu.p.nome}</small>
          {itensMenu(menu.p).map(([rot, f, tipo]) => <button key={rot} className={tipo} onClick={(e) => { e.stopPropagation(); setMenu(null); f() }}>{rot}</button>)}
        </div>
      </div>, document.body)}
    </Biblioteca>
  )
}
