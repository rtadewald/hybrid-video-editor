import { useMemo, useState } from 'react'
import Icone from '../Icone'
import { useApi } from '../api'
import Biblioteca, { ArvoreTags, useTagLembrada, Aviso, Grupo, Previa, casa, ehVideo, segundos, useLote, Cod, Modal } from './Biblioteca'

// Banco: as mídias dos inserts (centenas). Filtros por estado e pela árvore de tags ("ferramentas/claude" mora dentro
// de "ferramentas"); busca por nome, descrição e código; o detalhe num modal ao clicar.
type Uso = string | { projeto?: string; slug?: string; nome?: string; cena?: number }
type Midia = { codigo: string; id: string; nome: string; descricao?: string; tipo?: string; formato?: string; duracao?: number | null; largura?: number; altura?: number; tags?: string[]; miniatura?: string | null; url?: string | null; estado?: string | null; usado_em?: Uso[] }

const ESTADOS = [['tudo', 'Tudo'], ['usados', 'Usados'], ['aprovados', 'Aprovados'], ['recusados', 'Recusados']] as const
type Filtro = (typeof ESTADOS)[number][0]
const noEstado = (m: Midia, e: Filtro) => e === 'tudo' ? true : e === 'usados' ? (m.usado_em?.length ?? 0) > 0 || m.estado === 'usado' : (m.estado ?? '').startsWith(e === 'aprovados' ? 'aprovad' : 'recusad')
const temTag = (m: Midia, t: string) => !t || (m.tags ?? []).some((x) => x === t || x.startsWith(t + '/'))

export default function Banco() {
  const api = useApi<Midia[]>('banco')
  const [estado, setEstado] = useState<Filtro>('tudo')
  const [tag, setTag] = useTagLembrada('banco')
  const [busca, setBusca] = useState('')
  const [aberta, setAberta] = useState<string | null>(null)
  const todas = useMemo(() => api.dados ?? [], [api.dados])

  const itens = useMemo(() => todas.filter((m) => noEstado(m, estado) && temTag(m, tag) && casa(busca, m.nome, m.descricao, m.codigo, (m.tags ?? []).join(' '))), [todas, estado, tag, busca])
  const { visiveis, sentinela } = useLote(itens)
  const sel = todas.find((m) => m.codigo === aberta)

  const filtros = <>
    <Grupo titulo="Estado" valor={estado} onValor={setEstado} opcoes={ESTADOS.map(([v, r]) => [v, r, todas.filter((m) => noEstado(m, v)).length])} />
  </>

  // o detalhe abre num modal, como no 18/19: a mídia grande tocando à esquerda, os dados à direita (Esc ou fora fecha)
  const modal = sel && (
    <Modal onFechar={() => setAberta(null)} midia={ehVideo(sel.url)
      ? <video src={sel.url!} poster={sel.miniatura ?? undefined} controls muted autoPlay loop playsInline />
      : (sel.url || sel.miniatura) && <img src={sel.url ?? sel.miniatura!} alt="" />}>
      <header>
        <div><Cod c={sel.codigo} nome={sel.nome} /><h2>{sel.nome}</h2></div>
        <button aria-label="Fechar" onClick={() => setAberta(null)}><Icone nome="fechar" /></button>
      </header>
      <dl className="fatos">
        {sel.tipo && <><dt>Tipo</dt><dd>{sel.tipo}</dd></>}
        {sel.formato && <><dt>Formato</dt><dd>{sel.formato}</dd></>}
        {sel.duracao ? <><dt>Duração</dt><dd>{segundos(sel.duracao)}</dd></> : null}
        {sel.largura ? <><dt>Tamanho</dt><dd>{sel.largura}×{sel.altura}</dd></> : null}
        {sel.estado && <><dt>Estado</dt><dd>{sel.estado}</dd></>}
      </dl>
      {sel.descricao && <p>{sel.descricao}</p>}
      {(sel.tags?.length ?? 0) > 0 && <div><small className="rotulo">Tags</small><div className="tags">{sel.tags!.map((t) => <button key={t} className="tag clara" onClick={() => setTag(t)}>{t}</button>)}</div></div>}
      <div>
        <small className="rotulo">Onde foi usada</small>
        <div className="usos">
          {(sel.usado_em ?? []).length === 0 ? <span className="tenue">Ainda em nenhum projeto.</span> : sel.usado_em!.map((u, i) => {
            const slug = typeof u === 'string' ? u : u.projeto ?? u.slug
            const nome = typeof u === 'string' ? u : [u.nome ?? slug, u.cena ? `cena ${u.cena}` : null].filter(Boolean).join(' · ')
            return slug ? <a key={i} href={`#editor/${slug}`}>{nome}</a> : <span key={i}>{nome}</span>
          })}
        </div>
      </div>
    </Modal>
  )

  return (
    <Biblioteca titulo="Banco" sub={api.dados ? `${itens.length} mídias` : 'de inserts'} filtros={filtros} busca={busca} onBusca={setBusca}
      esquerda={<ArvoreTags itens={todas.filter((m) => noEstado(m, estado))} tag={tag} onTag={setTag} />}>
      <Aviso estado={api} total={itens.length} filtrado={todas.length > 0} vazio="As mídias dos inserts aparecem aqui." />
      {itens.length > 0 && (
        <div className="grade paisagem" data-surge>
          {visiveis.map((m) => (
            <button key={m.codigo} className={`item${aberta === m.codigo ? ' ativo' : ''}`} onClick={() => setAberta(m.codigo)} title={m.descricao}>
              <Previa imagem={m.miniatura} video={m.url} />
              <b>{m.nome}</b>
              <span className="linha-meta"><Cod c={m.codigo} nome={m.nome} /><small>{[m.formato, segundos(m.duracao)].filter(Boolean).join(' · ')}</small></span>
            </button>
          ))}
          {sentinela}
        </div>
      )}
      {modal}
    </Biblioteca>
  )
}
