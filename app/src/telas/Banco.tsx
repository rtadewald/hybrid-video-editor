import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useApi, ler } from '../api'
import Icone from '../Icone'
import Biblioteca, { ArvoreTags, useTagLembrada, Aviso, Grupo, casa, useLote, Cod, CapaMidia, TagsMidia, Selo, Estrela, mudarMidia, DetalheMidia, separarMotions, FORMATOS, noFormato, orientacao, useFormatoLembrado, ESTADOS, noEstado, type FiltroEstado, type MidiaBanco } from './Biblioteca'

// Banco: as mídias dos inserts (centenas). Filtros por estado e pela árvore de tags ("ferramentas/claude" mora dentro
// de "ferramentas"); busca por nome, descrição e código; o detalhe num modal ao clicar (num vídeo, com os trechos para
// ver e marcar). "Selecionar" liga a seleção: o clique marca (Shift marca o intervalo), e "Apagar" manda as marcadas
// para a Lixeira (a que alguma cena usa fica; um vídeo leva os trechos junto).
type Midia = MidiaBanco & { id: string; nome: string }

type Filtro = FiltroEstado
// imagem ou vídeo (o filtro Tipo)
type Tipo = 'tudo' | 'video' | 'imagem'
const TIPOS: [Tipo, string][] = [['tudo', 'Tudo'], ['video', 'Vídeo'], ['imagem', 'Imagem']]
const noTipo = (m: Midia, t: Tipo) => t === 'tudo' || (t === 'imagem' ? m.tipo === 'imagem' : m.tipo !== 'imagem')
const temTag = (m: Midia, t: string) => !t || (m.tags ?? []).some((x) => x === t || x.startsWith(t + '/'))

export default function Banco() {
  const api = useApi<Midia[]>('banco')
  const [estado, setEstado] = useState<Filtro>('tudo')
  const [tag, setTag] = useTagLembrada('banco')
  const [busca, setBusca] = useState('')
  const [formato, setFormato] = useFormatoLembrado()
  const [tipo, setTipo] = useState<Tipo>('tudo')
  const [aberta, setAberta] = useState<string | null>(null)
  const [relido, setRelido] = useState<Midia[] | null>(null)
  const todas = useMemo(() => separarMotions(relido ?? api.dados ?? [])[0], [relido, api.dados])
  // relido a cada 10 s: só troca a lista quando o servidor mandou algo diferente (uma lista nova a cada leitura refazia
  // a grade inteira, e ela piscava e voltava ao começo)
  const ultimoLido = useRef('')
  const reler = () => ler<Midia[]>('banco').then((d) => {
    const j = JSON.stringify(d)
    if (j !== ultimoLido.current) { ultimoLido.current = j; setRelido(d) }
  }).catch(() => {})
  // os usos são lidos dos projetos a cada pedido: relê a cada 10 s e ao voltar para a janela
  useEffect(() => {
    const t = setInterval(() => { if (!document.hidden) void reler() }, 10000)
    const f = () => void reler()
    window.addEventListener('focus', f)
    return () => { clearInterval(t); window.removeEventListener('focus', f) }
  }, [])
  // favoritar e aprovar/revisar/recusar: muda na tela na hora e grava no servidor
  const mudar = (m: Midia, p: { estado?: string; favorito?: boolean }) => {
    setRelido((relido ?? api.dados ?? []).map((x) => x.codigo === m.codigo ? { ...x, ...p } : x))
    mudarMidia('banco', m.codigo, p).catch((e) => { setAviso((e as Error).message); void reler() })
  }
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
  // os cartões que passam num filtro: o pai que não passa mas tem um trecho que passa vira o trecho (no filtro 9:16, o
  // recorte em pé de um vídeo deitado). As contagens (Estado, Tipo, tags) contam cartões, como a grade, não trechos.
  const cartoes = useCallback((passa: (m: Midia) => boolean) => todas.filter((m) => !(m.pai && filhos.has(m.pai)))
    .map((m) => (passa(m) ? m : (filhos.get(m.id) ?? []).find(passa)))
    .filter((m): m is Midia => !!m), [todas, filhos])
  const itens = useMemo(() => cartoes((m) => noEstado(m, estado) && noTipo(m, tipo) && noFormato(m, formato) && temTag(m, tag)
    && casa(busca, m.nome, m.descricao, m.codigo, (m.tags ?? []).join(' '))), [cartoes, estado, tipo, formato, tag, busca])
  const { visiveis, sentinela } = useLote(itens, 120, [estado, tipo, formato, tag, busca].join('|'))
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
  // aprovar as marcadas: muda na tela na hora e grava uma a uma (20 por vez); as que falharem ficam marcadas
  const [aprovando, setAprovando] = useState(false)
  const aprovar = async () => {
    const lista = [...marcadas]
    if (!lista.length) return
    setAprovando(true); setAviso('')
    setRelido((relido ?? api.dados ?? []).map((x) => marcadas.has(x.codigo) ? { ...x, estado: 'aprovado' } : x))
    const falhas: string[] = []
    for (let i = 0; i < lista.length; i += 20)
      await Promise.all(lista.slice(i, i + 20).map((c) => mudarMidia('banco', c, { estado: 'aprovado' }).catch(() => { falhas.push(c) })))
    setAviso(`${lista.length - falhas.length} aprovada${lista.length - falhas.length === 1 ? '' : 's'}${falhas.length ? ` · ${falhas.length} falharam e ficaram marcadas` : ''}`)
    setMarcadas(new Set(falhas))
    await reler()
    setAprovando(false)
  }
  const topo = selecionando
    ? <span className="selecao">
        <button className="btn-claro" onClick={() => setMarcadas(new Set([...marcadas, ...itens.map((m) => m.codigo)]))}>Marcar as {itens.length} visíveis</button>
        <button className="btn-claro" disabled={!marcadas.size} onClick={() => setMarcadas(new Set())}>Desmarcar</button>
        <button className="btn-claro aprovar" disabled={!marcadas.size || aprovando} onClick={aprovar}>{aprovando ? 'Aprovando…' : `✓ Aprovar ${marcadas.size || ''}`}</button>
        <button className="btn-preto apagar" disabled={!marcadas.size || apagando} onClick={apagar}>{apagando ? 'Apagando…' : `Apagar ${marcadas.size || ''}`}</button>
        <button className="btn-claro sair-x" onClick={sair} title="Sair da seleção" aria-label="Sair da seleção"><Icone nome="fechar" /></button>
      </span>
    : <button className="btn-claro" onClick={() => { setSelecionando(true); setAviso('') }}>Selecionar</button>

  const filtros = <>
    <Grupo titulo="Estado" valor={estado} onValor={setEstado} opcoes={ESTADOS.map(([v, r]) => [v, r, cartoes((m) => noEstado(m, v)).length])} />
    <Grupo titulo="Formato" valor={formato} onValor={setFormato} opcoes={FORMATOS.map(([v, r]) => [v, r])} />
    <Grupo titulo="Tipo" valor={tipo} onValor={setTipo} opcoes={TIPOS.map(([v, r]) => [v, v === 'tudo' ? r : <span className="filtro-icone" title={r}><Icone nome={v === 'video' ? 'filme' : 'imagem'} /></span>, cartoes((m) => noTipo(m, v)).length])} />
  </>

  // o detalhe abre num modal, como no 18/19: a mídia grande tocando à esquerda, os números à direita (Esc ou fora fecha)
  // um trecho abre o vídeo de onde saiu, com ele escolhido (em amarelo) na lista de trechos
  const paiSel = sel?.pai ? todas.find((x) => x.id === sel.pai) : undefined
  const alvo = paiSel ?? sel
  const modal = alvo && <DetalheMidia m={alvo} todas={todas} destaque={paiSel ? sel!.codigo : undefined} onFechar={() => setAberta(null)} onTag={setTag} onTrechos={reler} onEstado={(p) => mudar(alvo, p)} />

  return (
    <Biblioteca titulo="Banco" sub={api.dados ? `${itens.length} mídias` : 'de inserts'} filtros={filtros} busca={busca} onBusca={setBusca} topo={topo}
      esquerda={<ArvoreTags base={cartoes(() => true)} itens={cartoes((m) => noEstado(m, estado) && noTipo(m, tipo) && noFormato(m, formato))} tag={tag} onTag={setTag} />}>
      {aviso && <div className="barra-salvar"><span>{aviso}</span></div>}
      <Aviso estado={api} total={itens.length} filtrado={todas.length > 0} vazio="As mídias dos inserts aparecem aqui." />
      {itens.length > 0 && (
        <div className={`grade ${formato === 'em-pe' ? 'retrato oito' : 'paisagem'}${selecionando ? ' selecionando' : ''}`} data-surge>
          {visiveis.map((m) => (
            <button key={m.codigo} className={`item${orientacao(m) === 'em-pe' ? ' em-pe' : ''}${aberta === m.codigo ? ' ativo' : ''}${marcadas.has(m.codigo) ? ' marcada' : ''}`} onClick={(e) => clicar(m, e)} title={m.descricao}>
              <CapaMidia m={m} trechos={filhos.get(m.id)?.length}>{selecionando && <i className="marca">{marcadas.has(m.codigo) ? '✓' : ''}</i>}
                <Estrela m={m} onMudar={(p) => mudar(m, p)} />
                <Selo estado={m.estado} /></CapaMidia>
              <b className="nome-card">{m.nome}</b>
              <span className="linha-meta"><Cod c={m.codigo} nome={m.nome} />
                {(() => { const n = [m, ...(filhos.get(m.id) ?? [])].reduce((t, x) => t + usosDe(x), 0); return n > 0 && <span className="usado-n" title={`Usado ${n}× nos projetos (contando os trechos)`}>{n}×</span> })()}</span>
              <TagsMidia tags={m.tags} onTag={setTag} completa />
              <Derivacoes filhos={filhos.get(m.id) ?? []} abrir={(c) => setAberta(c)} />
            </button>
          ))}
          {sentinela}
        </div>
      )}
      {modal}
    </Biblioteca>
  )
}

// os trechos de cada vídeo no rodapé do card, uma linha cada (como no 19): o nome, o código, a duração e quantas cenas
// usam o trecho agora (só quando usa); o clique abre o trecho. Tirou da cena, a contagem cai (relido a cada 10 s).
const usosDe = (x: Midia) => x.usado_em?.length ?? 0
function Derivacoes({ filhos, abrir }: { filhos: Midia[]; abrir: (codigo: string) => void }) {
  if (!filhos.length) return null
  const lista = [...filhos].sort((a, b) => a.codigo.localeCompare(b.codigo, undefined, { numeric: true }))
  return (
    <span className="derivacoes">
      {lista.map((x) => (
        <span key={x.codigo} role="button" className="derivacao" title={x.nome} onClick={(e) => { e.stopPropagation(); abrir(x.codigo) }}>
          <em className={usosDe(x) ? '' : 'zero'}>{usosDe(x)}×</em>
          <span className="dv-cod">{x.codigo}</span>
          <span className="dv-dur">{x.duracao ? `${x.duracao.toFixed(1).replace('.', ',')} s` : ''}</span>
        </span>
      ))}
    </span>
  )
}
