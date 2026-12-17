import { useMemo, useState } from 'react'
import Icone from '../Icone'
import { useApi } from '../api'
import Biblioteca, { Aviso, Grupo, Previa, casa, ehVideo, segundos, useLote } from './Biblioteca'

// Banco: as mídias dos inserts (centenas). Filtros por estado e pela árvore de tags ("ferramentas/claude" mora dentro
// de "ferramentas"); busca por nome, descrição e código; o detalhe à direita ao clicar.
type Uso = string | { projeto?: string; slug?: string; nome?: string; cena?: number }
type Midia = { codigo: string; id: string; nome: string; descricao?: string; tipo?: string; formato?: string; duracao?: number | null; largura?: number; altura?: number; tags?: string[]; miniatura?: string | null; url?: string | null; estado?: string | null; usado_em?: Uso[] }

const ESTADOS = [['tudo', 'Tudo'], ['usados', 'Usados'], ['aprovados', 'Aprovados'], ['recusados', 'Recusados']] as const
type Filtro = (typeof ESTADOS)[number][0]
const noEstado = (m: Midia, e: Filtro) => e === 'tudo' ? true : e === 'usados' ? (m.usado_em?.length ?? 0) > 0 || m.estado === 'usado' : (m.estado ?? '').startsWith(e === 'aprovados' ? 'aprovad' : 'recusad')
const temTag = (m: Midia, t: string) => !t || (m.tags ?? []).some((x) => x === t || x.startsWith(t + '/'))

export default function Banco() {
  const api = useApi<Midia[]>('banco')
  const [estado, setEstado] = useState<Filtro>('tudo')
  const [tag, setTag] = useState('')
  const [busca, setBusca] = useState('')
  const [aberta, setAberta] = useState<string | null>(null)
  const todas = useMemo(() => api.dados ?? [], [api.dados])

  // A árvore: as raízes (antes da primeira barra) e, da raiz escolhida, os filhos.
  const arvore = useMemo(() => {
    const n = new Map<string, number>()
    for (const m of todas) for (const t of new Set((m.tags ?? []).flatMap((t) => t.split('/').map((_, i, p) => p.slice(0, i + 1).join('/'))))) n.set(t, (n.get(t) ?? 0) + 1)
    return n
  }, [todas])
  const raizes = [...arvore].filter(([t]) => !t.includes('/')).sort((a, b) => b[1] - a[1])
  const raiz = tag.split('/')[0]
  const filhos = raiz ? [...arvore].filter(([t]) => t.startsWith(raiz + '/') && t.split('/').length === 2).sort((a, b) => b[1] - a[1]) : []

  const itens = useMemo(() => todas.filter((m) => noEstado(m, estado) && temTag(m, tag) && casa(busca, m.nome, m.descricao, m.codigo, (m.tags ?? []).join(' '))), [todas, estado, tag, busca])
  const { visiveis, sentinela } = useLote(itens)
  const sel = todas.find((m) => m.codigo === aberta)

  const filtros = <>
    <Grupo titulo="Estado" valor={estado} onValor={setEstado} opcoes={ESTADOS.map(([v, r]) => [v, r, todas.filter((m) => noEstado(m, v)).length])} />
    {raizes.length > 0 && (
      <div className="grupo">
        <small>Tags</small>
        <button className={`filtro${tag === '' ? ' ativo' : ''}`} onClick={() => setTag('')}><span>Todas</span></button>
        {raizes.map(([t, n]) => (
          <div key={t} style={{ display: 'contents' }}>
            <button className={`filtro${tag === t ? ' ativo' : ''}`} onClick={() => setTag(tag === t ? '' : t)}><span>{t}</span><i className="conta">{n}</i></button>
            {raiz === t && filhos.map(([f, k]) => (
              <button key={f} className={`filtro sub-filtro${tag === f ? ' ativo' : ''}`} onClick={() => setTag(f)}><span>{f.slice(t.length + 1)}</span><i className="conta">{k}</i></button>
            ))}
          </div>
        ))}
      </div>
    )}
  </>

  const lado = sel && (
    <aside className="painel p-detalhe" key={sel.codigo}>
      {ehVideo(sel.url)
        ? <video className="midia" src={sel.url!} poster={sel.miniatura ?? undefined} controls muted loop playsInline onMouseEnter={(e) => e.currentTarget.play().catch(() => {})} />
        : (sel.url || sel.miniatura) && <img className="midia" src={sel.url ?? sel.miniatura!} alt="" />}
      <header>
        <div><span className="cod">{sel.codigo}</span><h2>{sel.nome}</h2></div>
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
    </aside>
  )

  return (
    <Biblioteca titulo="Banco" sub={api.dados ? `${itens.length} mídias` : 'de inserts'} filtros={filtros} busca={busca} onBusca={setBusca} lado={lado}>
      <Aviso estado={api} total={itens.length} filtrado={todas.length > 0} vazio="As mídias dos inserts aparecem aqui." />
      {itens.length > 0 && (
        <div className="grade paisagem" data-surge>
          {visiveis.map((m) => (
            <button key={m.codigo} className={`item${aberta === m.codigo ? ' ativo' : ''}`} onClick={() => setAberta(aberta === m.codigo ? null : m.codigo)} title={m.descricao}>
              <Previa imagem={m.miniatura} video={m.url} />
              <b>{m.nome}</b>
              <span className="linha-meta"><span className="cod">{m.codigo}</span><small>{[m.formato, segundos(m.duracao)].filter(Boolean).join(' · ')}</small></span>
            </button>
          ))}
          {sentinela}
        </div>
      )}
    </Biblioteca>
  )
}
