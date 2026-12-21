import { useEffect, useMemo, useRef, useState } from 'react'
import Icone from '../Icone'
import { cache, useApi } from '../api'
import Biblioteca, { Aviso, Previa, casa, segundos, Cod } from './Biblioteca'

// Transições (como a página do 18: frontend/src/paginas/Transicoes.tsx): à esquerda os grupos de onde o corte sai → para
// onde vai (Full ator, Tela dividida, Tela cheia), com quantos cortes assim as referências têm; à direita, as transições
// do par escolhido: as 2 favoritas em cima (os cortes desse par sem transição escolhida alternam entre elas, a 1ª
// primeiro: a automática, `motor/biblioteca.py` transicoes_automaticas) e as outras embaixo; e os cortes do par nas referências (a classe, os sons). "Todas" mostra a biblioteca inteira.
type Transicao = { codigo: string; id: string; nome: string; descricao?: string; duracao?: number; previa?: string | null; miniatura?: string | null; url?: string | null; som?: { som: string | null; opcoes?: string[] } | null; aprovado?: boolean | null }
type Corte = { ref: string; t: number; classe: string; sons: string[] }
type Par = { n: number; classes: Record<string, number>; sons: Record<string, number>; cortes: Corte[] }
type Ordem = Record<string, { ids: string[]; favoritas: number }>
type Pares = { pares: Record<string, Par>; ordem: Ordem; familias: Record<string, string>; refs: Record<string, string> }

const GRUPOS = { ator: 'Full ator', dividida: 'Tela dividida', cheia: 'Tela cheia' } as const
type Grupo = keyof typeof GRUPOS
const LADOS = Object.keys(GRUPOS) as Grupo[]
const TODAS = 'todas'
const chaveGrupo = (de: Grupo, para: Grupo) => `familia:${de}>${para}`
const nomeGrupoPar = (k: string) => { const [de, para] = k.replace(/^familia:/, '').split('>'); return `${GRUPOS[de as Grupo] ?? de} → ${GRUPOS[para as Grupo] ?? para}` }
/** O grupo de uma situação de plano das referências (as categorias do 18), igual a `transicoes.familia` de lá. */
const familia = (c: string): Grupo => (c.startsWith('full_ator') ? 'ator' : c.startsWith('tela_dividida') || c === 'comentario_insert_ator' ? 'dividida' : 'cheia')
/** Os pares das referências de um grupo somados num só: os cortes, as classes e os sons. */
function parDoGrupo(pares: Record<string, Par>, k: string): Par {
  const [de, para] = k.replace(/^familia:/, '').split('>')
  const out: Par = { n: 0, classes: {}, sons: {}, cortes: [] }
  for (const [pk, p] of Object.entries(pares)) {
    const [a, z] = pk.split('>')
    if (familia(a) !== de || familia(z) !== para) continue
    out.n += p.n
    for (const [c, n] of Object.entries(p.classes)) out.classes[c] = (out.classes[c] ?? 0) + n
    for (const [c, n] of Object.entries(p.sons)) out.sons[c] = (out.sons[c] ?? 0) + n
    out.cortes.push(...p.cortes)
  }
  out.cortes.sort((a, b) => a.ref.localeCompare(b.ref) || a.t - b.t)
  return out
}
const video = (t: Transicao) => t.previa ?? (t.url && /\.(mp4|webm|mov)$/i.test(t.url) ? t.url : null)
const contagem = (o: Record<string, number>) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([s, n]) => `${s} ${n}×`).join(', ')

export default function Transicoes() {
  const api = useApi<Transicao[]>('transicoes')
  const pa = useApi<Pares>('transicoes/pares')
  const [sel, setSel] = useState<string>(TODAS)
  const [busca, setBusca] = useState('')
  const [ordem, setOrdem] = useState<Ordem>({})
  useEffect(() => { if (pa.dados) setOrdem(pa.dados.ordem) }, [pa.dados])
  const todas = useMemo(() => api.dados ?? [], [api.dados])
  const pares = pa.dados?.pares ?? {}
  const salvar = async (par: string, ids: string[], favoritas: number) => {
    setOrdem((o) => ({ ...o, [par]: { ids, favoritas } }))
    const r = await fetch(`/api/transicoes/ordem/${encodeURIComponent(par)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids, favoritas }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) return void alert(j.erro ?? `O servidor respondeu ${r.status}`)
    setOrdem(j as Ordem)
    cache.delete('transicoes/pares')
  }
  const padraoDe = (k: string) => { const o = ordem[k]; return o && o.favoritas > 0 ? todas.find((t) => t.id === o.ids[0]) : null }
  // de que disposições do 24 é cada grupo (o mapa do servidor, o mesmo que escolhe a transição padrão no Editor)
  const disposDe = (g: Grupo) => Object.entries(pa.dados?.familias ?? {}).filter(([, f]) => f === g).map(([d]) => d)

  const esquerda = (
    <div className="arvore-pares">
      <button className={`filtro${sel === TODAS ? ' ativo' : ''}`} onClick={() => setSel(TODAS)}><span>Todas as transições</span><i className="conta">{todas.length}</i></button>
      <small className="eyebrow-secao">De onde sai → para onde vai</small>
      {LADOS.map((de) => (
        <div key={de} className="grupo-par">
          <b title={disposDe(de).join(', ')}>{GRUPOS[de]} <i className="conta">{LADOS.reduce((t, para) => t + parDoGrupo(pares, chaveGrupo(de, para)).n, 0)}</i></b>
          {LADOS.map((para) => {
            const k = chaveGrupo(de, para)
            return (
              <button key={k} className={`filtro sub-filtro par${sel === k ? ' ativo' : ''}`} onClick={() => setSel(k)} title={nomeGrupoPar(k)}>
                <span>→ {GRUPOS[para]}<small>{padraoDe(k)?.nome ?? 'Corte seco'}</small></span><i className="conta">{parDoGrupo(pares, k).n}</i>
              </button>
            )
          })}
        </div>
      ))}
    </div>
  )

  if (sel === TODAS) {
    const itens = todas.filter((t) => casa(busca, t.nome, t.codigo, t.descricao, t.id))
    return (
      <Biblioteca titulo="Transições" esquerda={esquerda} busca={busca} onBusca={setBusca}>
        <Aviso estado={api} total={itens.length} filtrado={todas.length > 0} vazio="As passagens de uma cena para a outra." />
        {itens.length > 0 && <div className="grade retrato oito" data-surge>{itens.map((t) => <CartaoTransicao key={t.codigo} t={t} />)}</div>}
      </Biblioteca>
    )
  }

  const par = parDoGrupo(pares, sel)
  const o = ordem[sel]
  // a ordem inteira (as transições que ainda não estão nela vão para o fim)
  const ids = [...(o?.ids ?? []), ...todas.map((t) => t.id)].filter((x, i, l) => l.indexOf(x) === i && todas.some((t) => t.id === x))
  const nFav = Math.min(o?.favoritas ?? 0, ids.length)
  const alternar = (id: string) => {
    const i = ids.indexOf(id)
    const resto = ids.filter((x) => x !== id)
    if (i < nFav) void salvar(sel, [...resto.slice(0, nFav - 1), id, ...resto.slice(nFav - 1)], nFav - 1)
    else if (nFav < 2) void salvar(sel, [...resto.slice(0, nFav), id, ...resto.slice(nFav)], nFav + 1)
    else void salvar(sel, [resto[0], id, ...resto.slice(1)], 2) // já são 2: entra no lugar da 2ª, que vai para as outras
  }
  const primeira = (id: string) => void salvar(sel, [id, ...ids.filter((x) => x !== id)], nFav)
  const lista = ids.map((id) => todas.find((t) => t.id === id)!).filter((t) => casa(busca, t.nome, t.codigo, t.descricao, t.id))
  const [de, para] = sel.replace(/^familia:/, '').split('>') as [Grupo, Grupo]
  const cartao = (t: Transicao) => {
    const i = ids.indexOf(t.id)
    return <CartaoTransicao key={t.codigo} t={t} favorita={{ ligada: i < nFav, primeira: i === 0 && nFav > 0, alternar: () => alternar(t.id), tornarPrimeira: () => primeira(t.id) }} />
  }
  return (
    <Biblioteca titulo="Transições" esquerda={esquerda} busca={busca} onBusca={setBusca}>
      <header className="cabeca-par" data-surge>
        <small className="eyebrow-secao">De onde sai → para onde vai</small>
        <h2>{nomeGrupoPar(sel)}</h2>
        <p>{par.n ? `${par.n} ${par.n === 1 ? 'corte' : 'cortes'} nas referências · ${contagem(par.classes)} · ${contagem(par.sons) || 'sem som de corte'}` : 'Nenhum corte assim nas referências.'}</p>
        <p className="tenue">No 24: {disposDe(de).join(', ')} → {disposDe(para).join(', ')}. Os cortes desse par sem transição escolhida recebem a automática: as favoritas alternando (a 1ª primeiro), nunca três efeitos seguidos; sem favorita, corte seco.</p>
      </header>
      <section className="secao-projetos" data-surge>
        <p className="eyebrow-secao">Favoritas do par</p>
        {!nFav && <p className="tenue">Nenhuma favorita: os cortes deste par ficam secos. Marque a estrela de uma transição.</p>}
        {nFav > 0 && <div className="grade retrato oito">{lista.filter((t) => ids.indexOf(t.id) < nFav).map(cartao)}</div>}
      </section>
      <section className="secao-projetos" data-surge>
        <p className="eyebrow-secao">Outras transições</p>
        <div className="grade retrato oito">{lista.filter((t) => ids.indexOf(t.id) >= nFav).map(cartao)}</div>
      </section>
      {par.cortes.length > 0 && <CortesDoPar key={sel} par={par} refs={pa.dados?.refs ?? {}} />}
    </Biblioteca>
  )
}

function CartaoTransicao({ t, favorita }: { t: Transicao; favorita?: { ligada: boolean; primeira: boolean; alternar: () => void; tornarPrimeira: () => void } }) {
  const som = t.som?.som ?? t.som?.opcoes?.[0]
  return (
    <div className={`item transicao${favorita?.ligada ? ' favorita' : ''}`} title={t.descricao}>
      {video(t) || t.miniatura ? <Previa imagem={t.miniatura} video={video(t)} /> : <span className="capa sem-previa">{t.nome}</span>}
      {favorita && (
        <div className="tr-acoes">
          {favorita.primeira && <span className="tr-padrao">padrão</span>}
          {favorita.ligada && !favorita.primeira && <button className="tr-padrao" onClick={favorita.tornarPrimeira} title="Tornar a 1ª (o padrão do par)">tornar padrão</button>}
          <button className={`tr-estrela${favorita.ligada ? ' ligada' : ''}`} onClick={favorita.alternar} title={favorita.ligada ? 'Tirar das favoritas' : 'Favoritar neste par (até 2; a 1ª é o padrão)'}>{favorita.ligada ? '★' : '☆'}</button>
        </div>
      )}
      <b>{t.nome}</b>
      <span className="linha-meta"><Cod c={t.codigo} nome={t.nome} /><small>{[som ? `♪ ${som}` : 'sem som', t.descricao, segundos(t.duracao)].filter(Boolean).join(' · ')}</small></span>
    </div>
  )
}

/** Os cortes do par nas referências (como no 18): cada um toca de 1,5 s antes a 1,5 s depois, com o som. As referências
 *  que não vieram para o 24 só aparecem na lista (sem o vídeo). */
function CortesDoPar({ par, refs }: { par: Par; refs: Record<string, string> }) {
  const [sel, setSel] = useState(() => Math.max(par.cortes.findIndex((c) => refs[c.ref]), 0))
  const [tocando, setTocando] = useState(false)
  const c = par.cortes[Math.min(sel, par.cortes.length - 1)]
  const src = refs[c.ref]
  const v = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const el = v.current
    if (!el) return
    const ini = Math.max(c.t - 1.5, 0)
    el.currentTime = tocando ? ini : Math.max(c.t - 0.3, 0)
    if (!tocando) return void el.pause()
    void el.play().catch(() => {})
    const ver = () => { if (el.currentTime >= c.t + 1.5 || el.currentTime < ini - 0.2) el.currentTime = ini }
    el.addEventListener('timeupdate', ver)
    return () => { el.removeEventListener('timeupdate', ver); el.pause() }
  }, [tocando, c.ref, c.t, src])
  return (
    <section className="secao-projetos cortes-par" data-surge>
      <p className="eyebrow-secao">Os cortes deste par nas referências</p>
      <div className="cr-corpo">
        <button className="cr-video" onClick={() => src && setTocando(!tocando)} title={src ? (tocando ? 'Parar' : 'Tocar o corte (1,5 s antes e depois)') : 'Esta referência não está no 24'}>
          {src ? <video ref={v} src={`${src}#t=${Math.max(c.t - 0.3, 0).toFixed(2)}`} playsInline preload="metadata" /> : <span className="cp-sem">{c.ref}<br />fora do 24</span>}
          {src && !tocando && <span className="cp-play"><Icone nome="tocar" /></span>}
          <span className="cr-legenda">{c.classe}{c.sons.length ? ` · ♪ ${c.sons.join(', ')}` : ''}</span>
        </button>
        <div className="chips">
          {par.cortes.map((x, i) => (
            <button key={`${x.ref}@${x.t}`} className={i === sel ? 'ativo' : ''} disabled={!refs[x.ref]} onClick={() => { setSel(i); setTocando(true) }} title={`${x.classe}${x.sons.length ? ' · ' + x.sons.join(', ') : ''}${refs[x.ref] ? '' : ' · referência fora do 24'}`}>
              {x.ref} · {segundos(x.t)}{x.classe !== 'seco' ? ` · ${x.classe}` : ''}{x.sons.length > 0 && ' ♪'}
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}
