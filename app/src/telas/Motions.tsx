import { useMemo, useState } from 'react'
import Icone from '../Icone'
import { useApi, ler } from '../api'
import Biblioteca, { Aviso, Grupo, casa, useLote, Cod, Modal, ArvoreTags, useTagLembrada, temTag, CapaMidia, TagsMidia, Selo, Estrela, EstadoMidia, mudarMidia, DetalheMidia, separarMotions, ESTADOS, noEstado, FORMATOS, noFormato, useFormatoLembrado, type FiltroEstado, type MidiaBanco } from './Biblioteca'

// Motions: as animações em HTML + GSAP, com os campos que o Claude preenche. Os filtros são os do Banco (estado, formato,
// a árvore de tags e a busca); a prévia toca ao passar o mouse; o clique abre o modal.
type Campo = string | { id?: string; nome?: string; rotulo?: string }
type Motion = MidiaBanco & { codigo: string; id: string; nome: string; html?: string | null; campos?: Campo[] | Record<string, unknown> }

const nomesCampos = (c: Motion['campos']) => !c ? [] : Array.isArray(c) ? c.map((x) => typeof x === 'string' ? x : x.rotulo ?? x.nome ?? x.id ?? '') : Object.entries(c).map(([k, v]) => (v as { rotulo?: string })?.rotulo ?? k)
// os campos com o padrão (o que vem escrito se o Claude não preencher)
const camposCompletos = (c: Motion['campos']): [string, string, string][] => !c || Array.isArray(c) ? nomesCampos(c).map((n) => [n, n, '']) : Object.entries(c).map(([k, v]) => { const x = (v ?? {}) as { rotulo?: string; tipo?: string; padrao?: unknown }; return [k, x.rotulo ?? k, [x.tipo, x.padrao != null && x.padrao !== '' ? `“${String(x.padrao)}”` : ''].filter(Boolean).join(' · ')] })

export default function Motions() {
  const api = useApi<Motion[]>('motions')
  const [estado, setEstado] = useState<FiltroEstado>('tudo')
  const [formato, setFormato] = useFormatoLembrado()
  const [tag, setTag] = useTagLembrada('motions')
  const [busca, setBusca] = useState('')
  const [aberto, setAberto] = useState<string | null>(null)
  const [mudados, setMudados] = useState<Record<string, { estado?: string; favorito?: boolean }>>({})
  // os vídeos de motion do banco (tag motion/…) também moram aqui; os trechos deles ficam no modal do vídeo
  const banco = useApi<MidiaBanco[]>('banco')
  const [bancoRelido, setBancoRelido] = useState<MidiaBanco[] | null>(null)
  const doBanco = useMemo(() => separarMotions(bancoRelido ?? banco.dados ?? [])[1].map((m) => mudados[m.codigo] ? { ...m, ...mudados[m.codigo] } : m), [bancoRelido, banco.dados, mudados])
  const ehBanco = (m: { codigo: string }) => m.codigo.startsWith('BAN-')
  const todos = useMemo(() => [...(api.dados ?? []), ...(doBanco.filter((m) => !m.pai) as Motion[])].map((m) => mudados[m.codigo] ? { ...m, ...mudados[m.codigo] } : m), [api.dados, doBanco, mudados])
  // favoritar e aprovar/revisar/recusar: na tela na hora, gravado em biblioteca/motions/_estados.json (ou no item do banco)
  const mudar = (m: { codigo: string }, p: { estado?: string; favorito?: boolean }) => {
    setMudados((x) => ({ ...x, [m.codigo]: { ...x[m.codigo], ...p } }))
    mudarMidia(ehBanco(m) ? 'banco' : 'motions', m.codigo, p).catch((e) => alert((e as Error).message))
  }
  const base = (m: Motion) => noEstado(m, estado) && noFormato(m, formato)
  const itens = useMemo(() => todos.filter((m) => noEstado(m, estado) && noFormato(m, formato) && temTag(m.tags, tag) && casa(busca, m.nome, m.codigo, m.descricao, (m.tags ?? []).join(' '), nomesCampos(m.campos).join(' '))), [todos, estado, formato, tag, busca])
  const { visiveis, sentinela } = useLote(itens, 60)
  const sel = todos.find((m) => m.codigo === aberto) ?? doBanco.find((m) => m.codigo === aberto) as Motion | undefined
  const filtros = <>
    <Grupo titulo="Estado" valor={estado} onValor={setEstado} opcoes={ESTADOS.map(([v, r]) => [v, r, todos.filter((m) => noEstado(m, v)).length])} />
    <Grupo titulo="Formato" valor={formato} onValor={setFormato} opcoes={FORMATOS.map(([v, r]) => [v, r])} />
  </>
  return (
    <Biblioteca titulo="Motions" sub={api.dados ? `${itens.length} prontos` : 'prontos'} filtros={filtros} busca={busca} onBusca={setBusca}
      esquerda={<ArvoreTags base={todos} itens={todos.filter(base)} tag={tag} onTag={setTag} />}>
      <Aviso estado={api} total={itens.length} filtrado={todos.length > 0} vazio="As animações em HTML e GSAP aparecem aqui." />
      {itens.length > 0 && (
        <div className="grade retrato oito" data-surge>
          {visiveis.map((m) => (
            <button key={m.codigo} className={`item${aberto === m.codigo ? ' ativo' : ''}`} title={m.descricao} onClick={() => setAberto(m.codigo)}>
              <CapaMidia m={m}><Estrela m={m} onMudar={(p) => mudar(m, p)} /><Selo estado={m.estado} /></CapaMidia>
              <b className="nome-card">{m.nome}</b>
              <span className="linha-meta"><Cod c={m.codigo} nome={m.nome} /></span>
              <TagsMidia tags={m.tags} onTag={setTag} completa />
            </button>
          ))}
          {sentinela}
        </div>
      )}
      {sel && ehBanco(sel) && <DetalheMidia m={sel} todas={doBanco} onFechar={() => setAberto(null)} onTag={setTag}
        onTrechos={() => { ler<MidiaBanco[]>('banco').then(setBancoRelido).catch(() => {}) }} onEstado={(p) => mudar(sel, p)} />}
      {sel && !ehBanco(sel) && (
        <Modal onFechar={() => setAberto(null)} midia={sel.previa
          ? <video src={sel.previa} controls muted autoPlay loop playsInline />
          : sel.html ? <iframe src={sel.html} title={sel.nome} /> : sel.miniatura && <img src={sel.miniatura} alt="" />}>
          <header>
            <div><span className="dm-topo"><Cod c={sel.codigo} nome={sel.nome} /><Selo estado={sel.estado} /></span><h2>{sel.nome}</h2></div>
            <button aria-label="Fechar" onClick={() => setAberto(null)}><Icone nome="fechar" /></button>
          </header>
          <EstadoMidia m={sel} onMudar={(p) => mudar(sel, p)} />
          <dl className="fatos"><dt>Arquivo</dt><dd>{sel.id}.html</dd><dt>Prévia</dt><dd>{sel.previa ? 'gravada' : 'sem prévia (a animação ao vivo)'}</dd>
            <dt>Usado em</dt><dd>{sel.usado_em?.length ? sel.usado_em.map((u) => typeof u === "string" ? u : `${u.projeto ?? u.nome} · cena ${u.cena}`).join(', ') : 'nenhum projeto'}</dd></dl>
          {sel.descricao && <p>{sel.descricao}</p>}
          {!!sel.tags?.length && <div><small className="rotulo">Tags</small><div className="tags">{sel.tags.map((t) => <button key={t} className="tag clara" onClick={() => { setTag(t); setAberto(null) }}>{t}</button>)}</div></div>}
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
