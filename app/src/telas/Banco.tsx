import { useMemo, useState } from 'react'
import { useApi, ler } from '../api'
import Biblioteca, { ArvoreTags, useTagLembrada, Aviso, Grupo, casa, useLote, Cod, CapaMidia, TagsMidia, Selo, DetalheMidia, FORMATOS, noFormato, orientacao, useFormatoLembrado, ESTADOS, noEstado, type FiltroEstado, type MidiaBanco } from './Biblioteca'

// Banco: as mídias dos inserts (centenas). Filtros por estado e pela árvore de tags ("ferramentas/claude" mora dentro
// de "ferramentas"); busca por nome, descrição e código; o detalhe num modal ao clicar (num vídeo, com os trechos para
// ver e marcar). "Selecionar" liga a seleção: o clique marca (Shift marca o intervalo), e "Apagar" manda as marcadas
// para a Lixeira (a que alguma cena usa fica; um vídeo leva os trechos junto).
type Midia = MidiaBanco & { id: string; nome: string }

type Filtro = FiltroEstado
const temTag = (m: Midia, t: string) => !t || (m.tags ?? []).some((x) => x === t || x.startsWith(t + '/'))

export default function Banco() {
  const api = useApi<Midia[]>('banco')
  const [estado, setEstado] = useState<Filtro>('tudo')
  const [tag, setTag] = useTagLembrada('banco')
  const [busca, setBusca] = useState('')
  const [formato, setFormato] = useFormatoLembrado()
  const [aberta, setAberta] = useState<string | null>(null)
  const [relido, setRelido] = useState<Midia[] | null>(null)
  const todas = useMemo(() => relido ?? api.dados ?? [], [relido, api.dados])
  const reler = () => ler<Midia[]>('banco').then(setRelido).catch(() => {})
  const [selecionando, setSelecionando] = useState(false)
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set())
  const [ultima, setUltima] = useState<string | null>(null)
  const [apagando, setApagando] = useState(false)
  const [aviso, setAviso] = useState('')

  // a grade mostra só os vídeos pai (como no 18): os trechos ficam no modal do pai, e o card diz quantos são; um pai
  // aparece quando ele ou um trecho dele passa nos filtros e na busca (buscar "BAN-2268.6" acha o BAN-2268)
  const filhos = useMemo(() => {
    const ids = new Set(todas.map((m) => m.id)), f = new Map<string, Midia[]>()
    for (const m of todas) if (m.pai && ids.has(m.pai)) f.set(m.pai, [...(f.get(m.pai) ?? []), m])
    return f
  }, [todas])
  const itens = useMemo(() => {
    const passa = (m: Midia) => noEstado(m, estado) && noFormato(m, formato) && temTag(m, tag) && casa(busca, m.nome, m.descricao, m.codigo, (m.tags ?? []).join(' '))
    // o pai que não passa mas tem um trecho que passa vira o trecho (no filtro 9:16, o recorte em pé de um vídeo deitado)
    return todas.filter((m) => !(m.pai && filhos.has(m.pai)))
      .map((m) => (passa(m) ? m : (filhos.get(m.id) ?? []).find(passa)))
      .filter((m): m is Midia => !!m)
  }, [todas, filhos, estado, formato, tag, busca])
  const { visiveis, sentinela } = useLote(itens)
  const sel = todas.find((m) => m.codigo === aberta)

  const clicar = (m: Midia, e: React.MouseEvent) => {
    if (!selecionando) return setAberta(m.codigo)
    const n = new Set(marcadas)
    const i = itens.findIndex((x) => x.codigo === m.codigo), j = ultima ? itens.findIndex((x) => x.codigo === ultima) : -1
    if (e.shiftKey && j >= 0) { const liga = !marcadas.has(m.codigo); for (const x of itens.slice(Math.min(i, j), Math.max(i, j) + 1)) { if (liga) n.add(x.codigo); else n.delete(x.codigo) } }
    else if (n.has(m.codigo)) n.delete(m.codigo)
    else n.add(m.codigo)
    setMarcadas(n); setUltima(m.codigo)
  }
  const sair = () => { setSelecionando(false); setMarcadas(new Set()); setUltima(null) }
  const apagar = async () => {
    const lista = [...marcadas]
    const emUso = todas.filter((m) => marcadas.has(m.codigo) && (m.usado_em?.length ?? 0) > 0).length
    if (!lista.length || !confirm(`Mandar ${lista.length} mídia${lista.length > 1 ? 's' : ''} para a Lixeira?${emUso ? `\n${emUso} está${emUso > 1 ? 'ão' : ''} em uso numa cena e fica${emUso > 1 ? 'm' : ''}.` : ''}\nDá para restaurar pela Lixeira.`)) return
    setApagando(true); setAviso('')
    try {
      const r = await fetch('/api/banco/apagar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ codigos: lista }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j.erro ?? `O servidor respondeu ${r.status}`)
      const rec: { codigo: string; motivo: string }[] = j.recusados ?? []
      setAviso(`${j.apagados.length} na Lixeira${rec.length ? ` · ${rec.length} ficaram: ${rec.slice(0, 4).map((x) => `${x.codigo} (${x.motivo})`).join('; ')}${rec.length > 4 ? '…' : ''}` : ''}`)
      setMarcadas(new Set(rec.map((x) => x.codigo)))
      await reler()
    } catch (x) { setAviso((x as Error).message) }
    setApagando(false)
  }
  const topo = selecionando
    ? <span className="selecao">
        <b>{marcadas.size} marcada{marcadas.size === 1 ? '' : 's'}</b>
        <button className="btn-claro" onClick={() => setMarcadas(new Set([...marcadas, ...itens.map((m) => m.codigo)]))}>Marcar as {itens.length} visíveis</button>
        <button className="btn-claro" disabled={!marcadas.size} onClick={() => setMarcadas(new Set())}>Desmarcar</button>
        <button className="btn-preto apagar" disabled={!marcadas.size || apagando} onClick={apagar}>{apagando ? 'Apagando…' : `Apagar ${marcadas.size || ''}`}</button>
        <button className="btn-claro" onClick={sair}>Sair</button>
      </span>
    : <button className="btn-claro" onClick={() => { setSelecionando(true); setAviso('') }}>Selecionar</button>

  const filtros = <>
    <Grupo titulo="Estado" valor={estado} onValor={setEstado} opcoes={ESTADOS.map(([v, r]) => [v, r, todas.filter((m) => noEstado(m, v)).length])} />
    <Grupo titulo="Formato" valor={formato} onValor={setFormato} opcoes={FORMATOS.map(([v, r]) => [v, r])} />
  </>

  // o detalhe abre num modal, como no 18/19: a mídia grande tocando à esquerda, os números à direita (Esc ou fora fecha)
  const modal = sel && <DetalheMidia m={sel} todas={todas} onFechar={() => setAberta(null)} onTag={setTag} onTrechos={reler} />

  return (
    <Biblioteca titulo="Banco" sub={api.dados ? `${itens.length} mídias` : 'de inserts'} filtros={filtros} busca={busca} onBusca={setBusca} topo={topo}
      esquerda={<ArvoreTags itens={todas.filter((m) => noEstado(m, estado) && noFormato(m, formato))} tag={tag} onTag={setTag} />}>
      {aviso && <div className="barra-salvar"><span>{aviso}</span></div>}
      <Aviso estado={api} total={itens.length} filtrado={todas.length > 0} vazio="As mídias dos inserts aparecem aqui." />
      {itens.length > 0 && (
        <div className={`grade ${formato === 'em-pe' ? 'retrato oito' : 'paisagem'}${selecionando ? ' selecionando' : ''}`} data-surge>
          {visiveis.map((m) => (
            <button key={m.codigo} className={`item${orientacao(m) === 'em-pe' ? ' em-pe' : ''}${aberta === m.codigo ? ' ativo' : ''}${marcadas.has(m.codigo) ? ' marcada' : ''}`} onClick={(e) => clicar(m, e)} title={m.descricao}>
              <CapaMidia m={m} trechos={filhos.get(m.id)?.length}>{selecionando && <i className="marca">{marcadas.has(m.codigo) ? '✓' : ''}</i>}</CapaMidia>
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
