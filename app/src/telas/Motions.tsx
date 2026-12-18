import { useMemo, useState } from 'react'
import Icone from '../Icone'
import { useApi } from '../api'
import Biblioteca, { Aviso, Grupo, Previa, casa, useLote, Cod, Modal } from './Biblioteca'

// Motions: as animações em HTML + GSAP, com os campos que o Claude preenche. A prévia toca ao passar o mouse; o clique abre o modal.
type Campo = string | { id?: string; nome?: string; rotulo?: string }
type Motion = { codigo: string; id: string; nome: string; descricao?: string; previa?: string | null; miniatura?: string | null; html?: string | null; campos?: Campo[] | Record<string, unknown> }

const nomesCampos = (c: Motion['campos']) => !c ? [] : Array.isArray(c) ? c.map((x) => typeof x === 'string' ? x : x.rotulo ?? x.nome ?? x.id ?? '') : Object.entries(c).map(([k, v]) => (v as { rotulo?: string })?.rotulo ?? k)
// os campos com o padrão (o que vem escrito se o Claude não preencher)
const camposCompletos = (c: Motion['campos']): [string, string, string][] => !c || Array.isArray(c) ? nomesCampos(c).map((n) => [n, n, '']) : Object.entries(c).map(([k, v]) => { const x = (v ?? {}) as { rotulo?: string; tipo?: string; padrao?: unknown }; return [k, x.rotulo ?? k, [x.tipo, x.padrao != null && x.padrao !== '' ? `“${String(x.padrao)}”` : ''].filter(Boolean).join(' · ')] })

export default function Motions() {
  const api = useApi<Motion[]>('motions')
  const [filtro, setFiltro] = useState('todos')
  const [busca, setBusca] = useState('')
  const [aberto, setAberto] = useState<string | null>(null)
  const todos = useMemo(() => api.dados ?? [], [api.dados])
  const passa = (m: Motion, f: string) => f === 'todos' || (f === 'com' ? !!m.previa : !m.previa)
  const itens = useMemo(() => todos.filter((m) => passa(m, filtro) && casa(busca, m.nome, m.codigo, m.descricao, nomesCampos(m.campos).join(' '))), [todos, filtro, busca])
  const { visiveis, sentinela } = useLote(itens, 60)
  const sel = todos.find((m) => m.codigo === aberto)
  const filtros = <Grupo titulo="Prévia" valor={filtro} onValor={setFiltro} opcoes={[['todos', 'Todos', todos.length], ['com', 'Com prévia', todos.filter((m) => passa(m, 'com')).length], ['sem', 'Sem prévia', todos.filter((m) => passa(m, 'sem')).length]]} />
  return (
    <Biblioteca titulo="Motions" sub={api.dados ? `${itens.length} prontos` : 'prontos'} filtros={filtros} busca={busca} onBusca={setBusca}>
      <Aviso estado={api} total={itens.length} filtrado={todos.length > 0} vazio="As animações em HTML e GSAP aparecem aqui." />
      {itens.length > 0 && (
        <div className="grade retrato oito" data-surge>
          {visiveis.map((m) => {
            const campos = nomesCampos(m.campos)
            return (
              <button key={m.codigo} className="item" title={m.descricao} onClick={() => setAberto(m.codigo)}>
                <Previa imagem={m.miniatura} video={m.previa} />
                <b>{m.nome}</b>
                <span className="linha-meta"><Cod c={m.codigo} nome={m.nome} /><small>{campos.length ? campos.join(', ') : 'sem campos'}</small></span>
              </button>
            )
          })}
          {sentinela}
        </div>
      )}
      {sel && (
        <Modal onFechar={() => setAberto(null)} midia={sel.previa
          ? <video src={sel.previa} controls muted autoPlay loop playsInline />
          : sel.html ? <iframe src={sel.html} title={sel.nome} /> : sel.miniatura && <img src={sel.miniatura} alt="" />}>
          <header>
            <div><Cod c={sel.codigo} nome={sel.nome} /><h2>{sel.nome}</h2></div>
            <button aria-label="Fechar" onClick={() => setAberto(null)}><Icone nome="fechar" /></button>
          </header>
          <dl className="fatos"><dt>Arquivo</dt><dd>{sel.id}.html</dd><dt>Prévia</dt><dd>{sel.previa ? 'gravada' : 'sem prévia (a animação ao vivo)'}</dd></dl>
          {sel.descricao && <p>{sel.descricao}</p>}
          <div>
            <small className="rotulo">Campos que o Claude preenche · {nomesCampos(sel.campos).length}</small>
            {nomesCampos(sel.campos).length === 0 ? <p className="tenue">Nenhum: a animação é fixa.</p>
              : <ul className="lista-campos">{camposCompletos(sel.campos).map(([k, r, d]) => <li key={k}><span>{r}</span><small>{d}</small></li>)}</ul>}
          </div>
        </Modal>
      )}
    </Biblioteca>
  )
}
