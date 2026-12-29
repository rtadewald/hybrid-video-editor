import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import Icone from '../Icone'
import { cache, ler } from '../api'
import { DISP } from './Calibragem'

// Os estilos de edição (facecam, Rourke Heath…): cada um é uma calibragem à parte, com as cenas que se decidem nele, os
// vídeos que o ensinam e as referências. O cadastro abre pelo botão "Categorias" da Calibragem (na tela, o estilo se chama categoria); a skill pergunta o estilo
// antes de editar e lê só os vídeos dele.
export type CenaEstilo = { id: string; nome: string; o_que_e?: string; no_editor?: boolean }
export type Estilo = { id: string; nome: string; descricao?: string; cenas: CenaEstilo[] }
export const PADRAO = 'facecam'
const FIXOS = [PADRAO, 'ads']  // os que não se apagam: é neles que cai um vídeo sem estilo
export const estiloDe = (e: { estilo?: string; categoria?: string }) => e.estilo || (e.categoria === 'Ad' ? 'ads' : PADRAO)

/** Os estilos cadastrados e o recarregar. */
export function useEstilos(): [Estilo[], (l: Estilo[]) => void] {
  const [lista, setLista] = useState<Estilo[]>(() => (cache.get('estilos') as { estilos?: Estilo[] } | undefined)?.estilos ?? [])
  useEffect(() => {
    ler<{ estilos: Estilo[] }>('estilos').then((d) => setLista(d.estilos)).catch(() => {})
    // a lateral também os mostra: o que o cadastro grava chega nela
    const ouvir = (e: Event) => setLista((e as CustomEvent<Estilo[]>).detail)
    addEventListener('estilos-mudaram', ouvir); return () => removeEventListener('estilos-mudaram', ouvir)
  }, [])
  for (const e of lista) for (const c of e.cenas) DISP[c.id] ??= c.nome  // os nomes das cenas criadas num estilo
  return [lista, (l) => { cache.set('estilos', { estilos: l }); dispatchEvent(new CustomEvent('estilos-mudaram', { detail: l })) }]
}

const slug = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
const livre = (base: string, usados: string[]) => { let id = base; for (let k = 2; usados.includes(id); k++) id = `${base}-${k}`; return id }

export function ModalEstilos({ estilos, conta, inicial, onMudou, onFechar }: {
  estilos: Estilo[]; conta: (id: string) => number; inicial?: string; onMudou: (l: Estilo[]) => void; onFechar: () => void
}) {
  const [catalogo, setCatalogo] = useState<CenaEstilo[]>([])
  useEffect(() => { ler<{ formatos: Record<string, { disposicoes: CenaEstilo[] }> }>('catalogo').then((c) => setCatalogo(c.formatos['9:16'].disposicoes.filter((d) => d.id !== 'peca'))).catch(() => {}) }, [])
  const [ativo, setAtivo] = useState(inicial ?? estilos[0]?.id ?? PADRAO)
  const [e, setE] = useState<Estilo>(() => estilos.find((x) => x.id === ativo) ?? { id: '', nome: '', cenas: [] })
  const [nova, setNova] = useState('')
  const [erro, setErro] = useState('')
  const [salvo, setSalvo] = useState(false)
  const original = estilos.find((x) => x.id === ativo)
  const mudou = JSON.stringify(original ?? { id: '', nome: '', cenas: [] }) !== JSON.stringify(e)
  const podeSair = () => !mudou || confirm('Descartar o que você mudou nesta categoria?')
  const abrir = (id: string) => {
    if (!podeSair()) return
    setAtivo(id); setErro(''); setSalvo(false); setNova('')
    setE(estilos.find((x) => x.id === id) ?? { id: '', nome: '', cenas: [] })
  }
  const campo = (p: Partial<Estilo>) => { setSalvo(false); setE((x) => ({ ...x, ...p })) }
  const gravar = (lista: Estilo[], depois: () => void) => fetch('/api/estilos', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ estilos: lista }) })
    .then(async (r) => { const d = await r.json().catch(() => ({})); if (!r.ok) throw new Error(d.erro ?? `O servidor respondeu ${r.status}`); onMudou(d.estilos); setErro(''); depois(); return d.estilos as Estilo[] })
    .catch((x) => { setErro((x as Error).message); return null })
  const salvar = async () => {
    const id = e.id || livre(slug(e.nome), estilos.map((x) => x.id)), novo = { ...e, id, nome: e.nome.trim() }
    const l = await gravar(original ? estilos.map((x) => (x.id === id ? novo : x)) : [...estilos, novo], () => { setAtivo(id); setSalvo(true) })
    if (l) setE(l.find((x) => x.id === id)!)
  }
  const apagar = () => { if (confirm(`Apagar a categoria "${e.nome}"?`)) gravar(estilos.filter((x) => x.id !== e.id), () => { setAtivo(PADRAO); setE(estilos.find((x) => x.id === PADRAO)!) }) }
  const tem = (id: string) => e.cenas.find((c) => c.id === id)
  const mudarCena = (id: string, p: Partial<CenaEstilo>) => campo({ cenas: e.cenas.map((c) => (c.id === id ? { ...c, ...p } : c)) })
  const criarCena = () => {
    const nome = nova.trim(); if (!slug(nome)) return
    campo({ cenas: [...e.cenas, { id: livre(slug(nome), [...catalogo, ...e.cenas].map((c) => c.id)), nome, o_que_e: '', no_editor: false }] }); setNova('')
  }
  const fechar = () => { if (podeSair()) onFechar() }
  // as do editor primeiro, na ordem dele; depois as criadas neste estilo
  const linhas = [...catalogo, ...e.cenas.filter((c) => !catalogo.some((d) => d.id === c.id))]
  return createPortal(
    <div className="modal-fundo" onMouseDown={(ev) => ev.target === ev.currentTarget && fechar()}>
      <div className="painel modal-exemplo modal-estilos">
        <nav className="es-lista">
          <small className="rotulo-tags">Categorias</small>
          {estilos.map((x) => <button key={x.id} className={`filtro-tag${ativo === x.id ? ' ativo' : ''}`} onClick={() => abrir(x.id)}><span>{x.nome}</span><i className="conta">{conta(x.id)}</i></button>)}
          <button className={`filtro-tag${ativo === '' ? ' ativo' : ''}`} onClick={() => abrir('')}><span>+ Nova categoria</span></button>
        </nav>
        <section className="es-form">
          <header><h2>{original ? original.nome : 'Nova categoria'}</h2>
            <button className="icone-btn" title="Fechar" onClick={fechar}><Icone nome="fechar" /></button></header>
          <div className="es-campos">
            <label className="ed-campo"><span>Nome</span><input className="campo" value={e.nome} placeholder="Nativo, Voiceover…" onChange={(ev) => campo({ nome: ev.target.value })} /></label>
            <label className="ed-campo"><span>Como é a edição</span>
              <textarea className="campo" rows={4} value={e.descricao ?? ''} placeholder="Onde você fica, o que muda na tela, o ritmo, o fundo, os textos fixos…" onChange={(ev) => campo({ descricao: ev.target.value })} /></label>
            <span className="es-rotulo">Cenas que se decidem nesta categoria</span>
            {linhas.map((d) => { const c = tem(d.id), propria = !catalogo.some((x) => x.id === d.id); return (
              <div key={d.id} className={`es-cena${c ? ' ligada' : ''}`}>
                <label><input type="checkbox" checked={!!c} onChange={() => campo({ cenas: c ? e.cenas.filter((x) => x.id !== d.id) : [...e.cenas, { id: d.id, nome: d.nome, o_que_e: d.o_que_e, no_editor: true }] })} />
                  <b>{c?.nome ?? d.nome}</b>{propria && <i className="tag" title="A Calibragem já usa esta cena; para editar com ela, falta criá-la no editor">Falta no editor</i>}</label>
                {c ? <input className="campo" value={c.o_que_e ?? ''} placeholder="O que é esta cena: onde você fica e onde entra o insert" onChange={(ev) => mudarCena(d.id, { o_que_e: ev.target.value })} /> : <small>{d.o_que_e}</small>}
              </div>) })}
            <div className="es-nova"><input className="campo" value={nova} placeholder="Outra cena, que não está na lista" onChange={(ev) => setNova(ev.target.value)} onKeyDown={(ev) => ev.key === 'Enter' && criarCena()} />
              <button className="btn-claro" disabled={!nova.trim()} onClick={criarCena}>Adicionar</button></div>
          </div>
          <footer>
            {original && !FIXOS.includes(e.id) && <button className="btn-claro" onClick={apagar}>Apagar categoria</button>}
            {erro && <p className="ed-erro">{erro}</p>}{salvo && !mudou && <p className="es-salvo">Salvo</p>}
            <button className="btn-preto" disabled={!mudou || !e.nome.trim() || !e.cenas.length} onClick={salvar}>Salvar</button>
          </footer>
        </section>
      </div>
    </div>, document.body)
}
