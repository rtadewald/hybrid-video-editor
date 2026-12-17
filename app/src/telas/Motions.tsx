import { useMemo, useState } from 'react'
import { useApi } from '../api'
import Biblioteca, { Aviso, Grupo, Previa, casa, useLote } from './Biblioteca'

// Motions: as animações em HTML + GSAP, com os campos que o Claude preenche. A prévia toca ao passar o mouse.
type Campo = string | { id?: string; nome?: string; rotulo?: string }
type Motion = { codigo: string; id: string; nome: string; descricao?: string; previa?: string | null; miniatura?: string | null; campos?: Campo[] | Record<string, unknown> }

const nomesCampos = (c: Motion['campos']) => !c ? [] : Array.isArray(c) ? c.map((x) => typeof x === 'string' ? x : x.rotulo ?? x.nome ?? x.id ?? '') : Object.keys(c)

export default function Motions() {
  const api = useApi<Motion[]>('motions')
  const [filtro, setFiltro] = useState('todos')
  const [busca, setBusca] = useState('')
  const todos = useMemo(() => api.dados ?? [], [api.dados])
  const passa = (m: Motion, f: string) => f === 'todos' || (f === 'com' ? !!m.previa : !m.previa)
  const itens = useMemo(() => todos.filter((m) => passa(m, filtro) && casa(busca, m.nome, m.codigo, m.descricao, nomesCampos(m.campos).join(' '))), [todos, filtro, busca])
  const { visiveis, sentinela } = useLote(itens, 60)
  const filtros = <Grupo titulo="Prévia" valor={filtro} onValor={setFiltro} opcoes={[['todos', 'Todos', todos.length], ['com', 'Com prévia', todos.filter((m) => passa(m, 'com')).length], ['sem', 'Sem prévia', todos.filter((m) => passa(m, 'sem')).length]]} />
  return (
    <Biblioteca titulo="Motions" sub={api.dados ? `${itens.length} prontos` : 'prontos'} filtros={filtros} busca={busca} onBusca={setBusca}>
      <Aviso estado={api} total={itens.length} filtrado={todos.length > 0} vazio="As animações em HTML e GSAP aparecem aqui." />
      {itens.length > 0 && (
        <div className="grade retrato" data-surge>
          {visiveis.map((m) => {
            const campos = nomesCampos(m.campos)
            return (
              <div key={m.codigo} className="item" title={m.descricao}>
                <Previa imagem={m.miniatura} video={m.previa} />
                <b>{m.nome}</b>
                <span className="linha-meta"><span className="cod">{m.codigo}</span><small>{campos.length ? campos.join(', ') : 'sem campos'}</small></span>
              </div>
            )
          })}
          {sentinela}
        </div>
      )}
    </Biblioteca>
  )
}
