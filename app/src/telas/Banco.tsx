import { useMemo, useState } from 'react'
import { useApi } from '../api'
import Biblioteca, { ArvoreTags, useTagLembrada, Aviso, Grupo, casa, useLote, Cod, CapaMidia, TagsMidia, Selo, DetalheMidia, FORMATOS, noFormato, useFormatoLembrado, type MidiaBanco } from './Biblioteca'

// Banco: as mídias dos inserts (centenas). Filtros por estado e pela árvore de tags ("ferramentas/claude" mora dentro
// de "ferramentas"); busca por nome, descrição e código; o detalhe num modal ao clicar.
type Midia = MidiaBanco & { id: string; nome: string }

const ESTADOS = [['tudo', 'Tudo'], ['usados', 'Usados'], ['nao-usados', 'Não usados'], ['aprovados', 'Aprovados'], ['recusados', 'Recusados']] as const
type Filtro = (typeof ESTADOS)[number][0]
const usada = (m: Midia) => (m.usado_em?.length ?? 0) > 0 || m.estado === 'usado'
// "Não usados": o que nenhuma cena usa nem foi aprovado (os candidatos a lixo)
const noEstado = (m: Midia, e: Filtro) => e === 'tudo' ? true : e === 'usados' ? usada(m)
  : e === 'nao-usados' ? !usada(m) && !(m.estado ?? '').startsWith('aprovad')
  : (m.estado ?? '').startsWith(e === 'aprovados' ? 'aprovad' : 'recusad')
const temTag = (m: Midia, t: string) => !t || (m.tags ?? []).some((x) => x === t || x.startsWith(t + '/'))

export default function Banco() {
  const api = useApi<Midia[]>('banco')
  const [estado, setEstado] = useState<Filtro>('tudo')
  const [tag, setTag] = useTagLembrada('banco')
  const [busca, setBusca] = useState('')
  const [formato, setFormato] = useFormatoLembrado()
  const [aberta, setAberta] = useState<string | null>(null)
  const todas = useMemo(() => api.dados ?? [], [api.dados])

  const itens = useMemo(() => todas.filter((m) => noEstado(m, estado) && noFormato(m, formato) && temTag(m, tag) && casa(busca, m.nome, m.descricao, m.codigo, (m.tags ?? []).join(' '))), [todas, estado, formato, tag, busca])
  const { visiveis, sentinela } = useLote(itens)
  const sel = todas.find((m) => m.codigo === aberta)

  const filtros = <>
    <Grupo titulo="Estado" valor={estado} onValor={setEstado} opcoes={ESTADOS.map(([v, r]) => [v, r, todas.filter((m) => noEstado(m, v)).length])} />
    <Grupo titulo="Formato" valor={formato} onValor={setFormato} opcoes={FORMATOS.map(([v, r]) => [v, r, todas.filter((m) => noEstado(m, estado) && noFormato(m, v)).length])} />
  </>

  // o detalhe abre num modal, como no 18/19: a mídia grande tocando à esquerda, os números à direita (Esc ou fora fecha)
  const modal = sel && <DetalheMidia m={sel} todas={todas} onFechar={() => setAberta(null)} onTag={setTag} />

  return (
    <Biblioteca titulo="Banco" sub={api.dados ? `${itens.length} mídias` : 'de inserts'} filtros={filtros} busca={busca} onBusca={setBusca}
      esquerda={<ArvoreTags itens={todas.filter((m) => noEstado(m, estado) && noFormato(m, formato))} tag={tag} onTag={setTag} />}>
      <Aviso estado={api} total={itens.length} filtrado={todas.length > 0} vazio="As mídias dos inserts aparecem aqui." />
      {itens.length > 0 && (
        <div className="grade paisagem" data-surge>
          {visiveis.map((m) => (
            <button key={m.codigo} className={`item${aberta === m.codigo ? ' ativo' : ''}`} onClick={() => setAberta(m.codigo)} title={m.descricao}>
              <CapaMidia m={m} />
              <b>{m.nome}</b>
              <span className="linha-meta"><Cod c={m.codigo} nome={m.nome} /><Selo estado={m.estado} /><TagsMidia tags={m.tags} onTag={setTag} max={2} /></span>
            </button>
          ))}
          {sentinela}
        </div>
      )}
      {modal}
    </Biblioteca>
  )
}
