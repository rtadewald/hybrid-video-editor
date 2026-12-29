import { useEffect, useMemo, useRef, useState } from 'react'
import Icone from '../Icone'
import { cache, useApi } from '../api'
import Biblioteca, { Aviso, Cod, EstadoMidia, Estrela, Grupo, Modal, Previa, Selo, casa, segundos, useLote } from './Biblioteca'
import { estiloDe, useEstilos } from './Estilos'
import { DISP, MOSTRA, lerExemplos, type CenaEx, type Exemplo } from './Calibragem'

// Referências (como no 18): cada cena com insert dos vídeos da Calibragem, sozinha, separada pelo que ela mostra (o Claude,
// um app, um site…). O criador favorita e aprova; antes de escolher os inserts de um vídeo novo, o agente assiste às
// favoritas do tipo (`calibragem.py favoritas` e `ver`). Full ator não entra: não há insert.
type Cena = CenaEx & { chave: string; codigo: string; ex: Exemplo }
type Estado = 'favoritas' | 'aprovadas' | 'tudo'
const ESTADOS: [Estado, string][] = [['favoritas', '★ Favoritas'], ['aprovadas', 'Aprovadas'], ['tudo', 'Tudo']]
// uma favorita também vale como aprovada; uma recusada só aparece em Tudo
const no = (c: Cena, e: Estado) => e === 'tudo' || !!c.favorito || (e === 'aprovadas' && c.estado === 'aprovado')
const trecho = (c: Cena) => (c.ex.video ? `${c.ex.video.split('#')[0]}#t=${(c.ini ?? 0).toFixed(2)},${(c.fim ?? 0).toFixed(2)}` : undefined)
const lembrado = (k: string, padrao: string) => localStorage.getItem(`referencias.${k}`) ?? padrao

export default function Referencias() {
  const api = useApi<Exemplo[]>('calibragem'), fora = useApi<Exemplo[]>('referencias')
  const [relido, setRelido] = useState<Exemplo[] | null>(null)
  const [mudados, setMudados] = useState<Record<string, Partial<CenaEx>>>({})
  const [estado, setEstado] = useState(() => lembrado('estado', 'tudo') as Estado)
  const [mostra, setMostra] = useState(() => lembrado('mostra', 'todas'))
  const [categoria, setCategoria] = useState(() => lembrado('categoria', 'todas'))
  const [estilos] = useEstilos()
  const [estilo, setEstilo] = useState(() => lembrado('estilo', 'todos'))
  const [busca, setBusca] = useState('')
  const [aberta, setAberta] = useState<string | null>(null)
  useEffect(() => { for (const [k, v] of Object.entries({ estado, mostra, categoria, estilo })) localStorage.setItem(`referencias.${k}`, v) }, [estado, mostra, categoria, estilo])
  const videos = useMemo(() => relido ?? [...(api.dados ?? []), ...(fora.dados ?? [])], [relido, api.dados, fora.dados])
  const todas = useMemo(() => videos.flatMap((ex) => ex.cenas.filter((c) => c.disposicao !== 'full-ator' && c.fim != null).map((c): Cena => {
    const chave = `${ex.id}/${c.n}`
    return { ...c, ...mudados[chave], chave, codigo: `${ex.codigo}·p${c.n}`, ex }
  })), [videos, mudados])
  const naBase = (c: Cena) => no(c, estado) && (estilo === 'todos' || estiloDe(c.ex) === estilo) && (categoria === 'todas' || c.ex.categoria === categoria)
  // as favoritas primeiro, sem que a estrela mude a ordem na hora do clique (só ao trocar de filtro)
  const ordem = `${estado}|${mostra}|${categoria}|${estilo}|${busca}|${videos.length}`
  const itens = useMemo(() => todas.filter((c) => naBase(c) && (mostra === 'todas' || c.mostra === mostra)
    && casa(busca, c.insert, c.fala, c.codigo, c.ex.nome, (c.usado ?? []).map((u) => u.nome).join(' ')))
    .sort((a, b) => Number(!!b.favorito) - Number(!!a.favorito)).map((c) => c.chave), [ordem]) // eslint-disable-line react-hooks/exhaustive-deps
  const porChave = useMemo(() => new Map(todas.map((c) => [c.chave, c])), [todas])
  const { visiveis, sentinela } = useLote(itens, 60, ordem)
  // na tela na hora, gravado na cena; se o servidor recusar, volta
  const mudar = (c: Cena, p: Partial<CenaEx>) => {
    const antes = mudados[c.chave]
    setMudados((x) => ({ ...x, [c.chave]: { ...x[c.chave], ...p } }))
    return fetch(`/api/calibragem/${c.ex.id}/cenas/${c.n}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p) })
      .then(async (r) => { if (!r.ok) throw new Error((await r.json().catch(() => ({}))).erro ?? `O servidor respondeu ${r.status}`) })
      .then(() => { for (const k of ['calibragem', 'referencias']) cache.delete(k); return lerExemplos().then(setRelido) })
      .catch((e) => { setMudados((x) => ({ ...x, [c.chave]: antes ?? {} })); alert((e as Error).message) })
  }
  const base = todas.filter(naBase), conta = (f: (c: Cena) => boolean, l = base) => l.filter(f).length
  const sel = aberta ? porChave.get(aberta) : undefined
  const passar = (d: number) => { const i = itens.indexOf(aberta ?? ''); if (i >= 0 && itens[i + d]) setAberta(itens[i + d]) }
  return (
    <Biblioteca titulo="Referências" busca={busca} onBusca={setBusca} filtros={<>
      <Grupo titulo="Estilo" valor={estilo} onValor={setEstilo} opcoes={[['todos', 'Todos'], ...estilos.map((x): [string, string] => [x.id, x.nome])]} />
      <Grupo titulo="Estado" valor={estado} onValor={setEstado} opcoes={ESTADOS.map(([v, r]) => [v, r, conta((c) => no(c, v), todas)])} />
      <Grupo titulo="Vídeo" valor={categoria} onValor={setCategoria} opcoes={[['todas', 'Todos'], ['Reels', 'Reels'], ['Ad', 'Ad'], ['VSL', 'VSL']]} />
    </>} esquerda={<nav className="arvore-tags">
      <div className="cabeca-tags"><small className="rotulo-tags">O que mostra</small></div>
      {[['todas', 'Tudo'], ...Object.entries(MOSTRA)].map(([k, r]) => (
        <button key={k} className={`filtro-tag${mostra === k ? ' ativo' : ''}`} onClick={() => setMostra(k)}><span>{r}</span><i className="conta">{k === 'todas' ? base.length : conta((c) => c.mostra === k)}</i></button>))}
    </nav>}>
      <Aviso estado={api} total={itens.length} filtrado={todas.length > 0} vazio="As cenas dos vídeos da Calibragem aparecem aqui." />
      {itens.length > 0 && (
        <div className="grade retrato oito" data-surge>
          {visiveis.map((k) => { const c = porChave.get(k); return c && (
            <button key={k} className={`item${aberta === k ? ' ativo' : ''}`} title={c.insert} onClick={() => setAberta(k)}>
              <span className="capa capa-midia"><Previa imagem={c.quadro} video={trecho(c)} className="cm-previa" />
                <span className="cm-chips"><i className="cm-chip">{DISP[c.disposicao ?? ''] ?? c.disposicao}</i></span>
                <i className="cm-chip cm-tempo">{segundos(c.duracao)}</i>
                <Estrela m={c} onMudar={(p) => mudar(c, p)} />{c.estado && <Selo estado={c.estado} />}</span>
              <span className="nome-card ref-texto">{c.insert}</span>
              <span className="linha-meta"><Cod c={c.codigo} nome={c.insert} /></span>
            </button>
          ) })}
          {sentinela}
        </div>
      )}
      {sel && <Detalhe key={sel.chave} c={sel} onFechar={() => setAberta(null)} onMudar={(p) => mudar(sel, p)} onPassar={passar} />}
    </Biblioteca>
  )
}

// a cena tocando em laço, com som; ao lado, a descrição, o tipo, a estrela e o estado. ← e → passam para a vizinha.
function Detalhe({ c, onFechar, onMudar, onPassar }: { c: Cena; onFechar: () => void; onMudar: (p: Partial<CenaEx>) => void; onPassar: (d: number) => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [texto, setTexto] = useState(c.insert ?? '')
  const [ini, fim] = [(c.ini ?? 0) + 0.02, (c.fim ?? 0) - 0.04]
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.('textarea, select, input')) return
      if (e.key === 'ArrowRight') onPassar(1); else if (e.key === 'ArrowLeft') onPassar(-1)
    }
    addEventListener('keydown', tecla); return () => removeEventListener('keydown', tecla)
  }, [onPassar])
  // o laço pelo quadro na tela: o timeupdate só avisa 4 vezes por segundo e deixaria vazar a cena seguinte
  useEffect(() => {
    let id = 0
    const olhar = () => { const v = video.current; if (v && !v.seeking && (v.currentTime >= fim || v.currentTime < ini - 0.2)) v.currentTime = ini; id = requestAnimationFrame(olhar) }
    id = requestAnimationFrame(olhar); return () => cancelAnimationFrame(id)
  }, [ini, fim])
  return (
    <Modal onFechar={onFechar} midia={<video ref={video} src={c.ex.video?.split('#')[0]} autoPlay playsInline
      onLoadedMetadata={(e) => { e.currentTarget.currentTime = ini }} onClick={(e) => { const v = e.currentTarget; if (v.paused) void v.play(); else v.pause() }} />}>
      <header>
        <div><span className="dm-topo"><Cod c={c.codigo} nome={c.insert} /></span><h2>{MOSTRA[c.mostra ?? ''] ?? 'Sem tipo'}</h2></div>
        <button aria-label="Fechar" onClick={onFechar}><Icone nome="fechar" /></button>
      </header>
      <EstadoMidia m={c} onMudar={onMudar} />
      <label className="ed-campo"><span>O insert</span>
        <textarea className="campo" rows={5} value={texto} onChange={(e) => setTexto(e.target.value)} onBlur={() => { if (texto.trim() !== (c.insert ?? '')) onMudar({ insert: texto.trim() }) }} /></label>
      <label className="ed-campo"><span>Mostra</span>
        <select className="campo" value={c.mostra ?? ''} onChange={(e) => onMudar({ mostra: e.target.value })}>
          {!c.mostra && <option value="">—</option>}{Object.entries(MOSTRA).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
      <dl className="fatos"><dt>Fala</dt><dd>“{c.fala}”</dd><dt>Tela</dt><dd>{DISP[c.disposicao ?? ''] ?? c.disposicao} · {segundos(c.duracao)}</dd>
        {c.preset && <><dt>Preset</dt><dd><Cod c={c.preset} /></dd></>}
        {!!c.usado?.length && <><dt>Mídia</dt><dd>{c.usado.map((u) => <Cod key={u.codigo} c={u.codigo} nome={u.nome} />)}</dd></>}
        <dt>Vídeo</dt><dd><a href={`#calibragem/${c.ex.id}`}>{c.ex.nome}</a></dd></dl>
    </Modal>
  )
}
