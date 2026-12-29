import { useEffect, useMemo, useRef, useState, type ReactNode, type CSSProperties } from 'react'
import Icone from '../Icone'
import type { Estado } from '../api'
import './bibliotecas.css'
import Trechos, { type UsarTrechos } from './Trechos'

// A casca das telas de biblioteca: em cima, as abas de dentro da página (os filtros) e, à direita delas, a busca; embaixo,
// o conteúdo e, quando a tela tem, o detalhe do que se escolheu à direita. Sem título: a lateral já diz onde se está.
// Cada tela (Projetos, Banco, Presets…) mora no seu arquivo e só monta os filtros e o conteúdo.
type Props = {
  titulo: string; sub?: string   // só para o texto da busca
  filtros?: ReactNode
  busca?: string; onBusca?: (v: string) => void
  topo?: ReactNode            // o que vai ao lado da busca (o seletor 9:16/16:9 dos Presets)
  lado?: ReactNode            // o painel de detalhe à direita
  esquerda?: ReactNode        // a coluna de filtros à esquerda (a árvore de tags, como no 19)
  children: ReactNode
}

export default function Biblioteca({ titulo, filtros, busca, onBusca, topo, lado, esquerda, children }: Props) {
  return (
    <div className={`biblioteca${lado ? ' com-lado' : ''}`}>
      <header className="b-topo" data-surge>
        <div className="b-filtros">{filtros}</div>
        <div className="b-acoes">
          {topo}
          {onBusca && <label className="busca"><Icone nome="busca" /><input value={busca} onChange={(e) => onBusca(e.target.value)} placeholder={`Buscar em ${titulo.toLowerCase()}…`} /></label>}
        </div>
      </header>
      {esquerda
        ? <div className="b-meio"><aside className="b-esquerda" data-surge>{esquerda}</aside><main className="p-conteudo">{children}</main></div>
        : <main className="p-conteudo">{children}</main>}
      {lado}
    </div>
  )
}

// Um grupo de filtros: o rótulo e as opções, com a contagem à direita.
export function Grupo<T extends string>({ titulo, opcoes, valor, onValor }: { titulo: string; opcoes: [T, ReactNode, number?, string?][]; valor: T; onValor: (v: T) => void }) {
  return (
    <div className="grupo">
      <small>{titulo}</small>
      {opcoes.map(([v, rotulo, n, cor]) => (
        <button key={v} className={`filtro${valor === v ? ' ativo' : ''}${typeof rotulo !== 'string' ? ' so-icone' : ''}`} onClick={() => onValor(v)}>
          {cor && <i className="filtro-cor" style={{ background: cor }} />}<span>{rotulo}</span>{n !== undefined && <i className="conta">{n}</i>}
        </button>
      ))}
    </div>
  )
}

// Carregando, erro ou vazio: o mesmo bloco em todas as telas. Não aparece quando há o que mostrar.
export function Aviso({ estado, total, vazio, filtrado }: { estado: Estado<unknown>; total: number; vazio: string; filtrado?: boolean }) {
  if (total > 0) return null
  const [b, s] = estado.carregando ? ['Carregando…', 'Lendo do servidor local.']
    : estado.erro ? ['Servidor fora do ar', 'O servidor local (:8724) ainda não responde.']
    : filtrado ? ['Nada com esse filtro', 'Tente outra busca ou outro filtro.'] : ['Nada aqui ainda', vazio]
  return <div className="vazio" data-surge><b>{b}</b><span>{s}</span></div>
}

// A busca do cliente: tudo minúsculo e sem acento.
export const normal = (s: unknown) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
export const casa = (busca: string, ...campos: unknown[]) => { const b = normal(busca.trim()); return !b || campos.some((c) => normal(c).includes(b)) }

export const segundos = (s?: number | null) => s == null ? '' : s < 60 ? `${s.toFixed(1).replace('.', ',')} s` : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

const VIDEO = /\.(mp4|webm|mov|m4v)(\?|#|$)/i
export const ehVideo = (url?: string | null) => !!url && VIDEO.test(url)

// A miniatura que toca o vídeo ao passar o mouse (Banco, Motions, Transições). Sem vídeo, fica a imagem.
export function Previa({ imagem, video, className = 'capa' }: { imagem?: string | null; video?: string | null; className?: string }) {
  const [sobre, setSobre] = useState(false)
  const ref = useRef<HTMLVideoElement>(null)
  const v = ehVideo(video) ? video! : null
  const img = imagem ?? (!v ? video : null)
  useEffect(() => { const el = ref.current; if (!el) return; if (sobre) el.play().catch(() => {}); else el.pause() }, [sobre])
  // sem imagem, a capa é um quadro do próprio vídeo: o do meio, não o primeiro (a animação de um motion começa vazia)
  const meio = (e: React.SyntheticEvent<HTMLVideoElement>) => { const el = e.currentTarget; if (!sobre && el.duration > 0) el.currentTime = el.duration * 0.5 }
  if (!img && !v) return <span className={`${className} sem-previa`}>sem prévia</span>
  return (
    <span className={`${className} previa-hover`} onMouseEnter={() => setSobre(true)} onMouseLeave={() => setSobre(false)}>
      {img && <img src={img} alt="" loading="lazy" />}
      {v && (sobre || !img) && <video ref={ref} src={v} muted loop playsInline preload={img ? 'auto' : 'metadata'} className={img ? 'por-cima' : ''} onLoadedMetadata={img ? undefined : meio} />}
    </span>
  )
}

// Paginação simples: mostra de 120 em 120; quando o fim da lista aparece, entra mais um lote.
// `chave`: o que, mudando, volta ao começo (os filtros); sem ela, qualquer lista nova volta
export function useLote<T>(itens: T[], passo = 120, chave?: string) {
  const [n, setN] = useState(passo)
  const fim = useRef<HTMLDivElement>(null)
  useEffect(() => { setN(passo) }, [chave ?? itens, passo])
  useEffect(() => {
    const el = fim.current
    if (!el) return
    const obs = new IntersectionObserver((e) => { if (e[0].isIntersecting) setN((v) => v + passo) }, { rootMargin: '400px' })
    obs.observe(el)
    return () => obs.disconnect()
  }, [n, itens.length, passo])
  return { visiveis: itens.slice(0, n), sentinela: n < itens.length ? <div ref={fim} className="sentinela" /> : null }
}

// Um código da biblioteca (BAN-080, MOT-12, PRE-07, REF-47·p3…), copiável em qualquer tela: o clique copia
// "código · nome" para citar no chat com o Claude (o App ouve na captura, antes do clique do cartão).
export function Cod({ c, nome, className = '' }: { c?: string | null; nome?: string | null; className?: string }) {
  if (!c) return null
  return <span className={`cod copiavel ${className}`} data-copiar={nome ? `${c} · ${nome}` : c} title={`Copiar “${nome ? `${c} · ${nome}` : c}” para citar no chat`}>{c}</span>
}

// O modal de um item da biblioteca (Banco, Motions), como no 18/19: a mídia grande à esquerda, os dados à direita.
// Esc ou o clique fora fecha.
export function Modal({ midia, onFechar, children, classe }: { midia?: ReactNode; onFechar: () => void; children: ReactNode; classe?: string }) {
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') onFechar() }
    addEventListener('keydown', tecla); return () => removeEventListener('keydown', tecla)
  }, [onFechar])
  return (
    <div className="modal-fundo" onClick={onFechar}>
      <div className={`painel modal-item${classe ? ` ${classe}` : ''}`} onClick={(e) => e.stopPropagation()}>
        {classe ? children : <>{midia && <div className="mi-midia">{midia}</div>}
        <div className="mi-dados p-detalhe">{children}</div></>}
      </div>
    </div>
  )
}

// A árvore de tags (como no 19): as raízes com a contagem e, abaixo da escolhida, os filhos, em todos os níveis
// ("ferramentas" › "ferramentas/claude" › "ferramentas/claude/code"). Clicar escolhe e abre; clicar de novo fecha.
/** A tag escolhida, lembrada por lugar (`banco`: a página Banco e a aba Banco do modal; `motions`: a aba Motions). */
export function useTagLembrada(lugar: string): [string, (t: string) => void] {
  const [t, setT] = useState(() => localStorage.getItem(`tag.${lugar}`) ?? '')
  return [t, (v: string) => { localStorage.setItem(`tag.${lugar}`, v); setT(v) }]
}
export const temTag = (tags: string[] | undefined, t: string) => !t || (tags ?? []).some((x) => x === t || x.startsWith(t + '/'))
const contarTags = (itens: { tags?: string[] }[]) => {
  const n = new Map<string, number>()
  for (const m of itens) for (const t of new Set((m.tags ?? []).flatMap((t) => t.split('/').map((_, i, p) => p.slice(0, i + 1).join('/'))))) n.set(t, (n.get(t) ?? 0) + 1)
  return n
}
// `base`: os itens sem os filtros, que dão a ordem (a maior tag do banco primeiro); assim a ordem não pula quando o
// filtro muda, só os números (que são os de `itens`)
export function ArvoreTags({ itens, base, tag, onTag, total }: { itens: { tags?: string[] }[]; base?: { tags?: string[] }[]; tag: string; onTag: (t: string) => void; total?: number }) {
  const n = contarTags(itens), ordem = base ? contarTags(base) : n
  const filhos = (pai: string) => [...n].filter(([t]) => (pai ? t.startsWith(pai + '/') && t.split('/').length === pai.split('/').length + 1 : !t.includes('/'))).sort((a, b) => (ordem.get(b[0]) ?? 0) - (ordem.get(a[0]) ?? 0) || a[0].localeCompare(b[0]))
  // as abertas ficam lembradas (o modal e a página Banco dividem): abrir uma não fecha a outra; a seta abre e fecha, o
  // nome escolhe (e abre); o caminho até a escolhida fica sempre aberto
  const [abertas, setAbertas] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem('tags.abertas') ?? '[]') } catch { return [] } })
  const mudarAbertas = (f: (a: string[]) => string[]) => setAbertas((a) => { const n = f(a); localStorage.setItem('tags.abertas', JSON.stringify(n)); return n })
  const aberto = (t: string) => abertas.includes(t) || tag.startsWith(t + '/')
  const alternar = (t: string) => mudarAbertas((a) => (a.includes(t) ? a.filter((x) => x !== t && !x.startsWith(t + '/')) : [...a, t]))
  const nivel = (pai: string, prof: number): ReactNode => filhos(pai).map(([t, k]) => (
    <div key={t} className="no-tag">
      <button className={`filtro-tag${tag === t ? ' ativo' : ''}`} style={{ paddingLeft: 12 + prof * 14 }}
        onClick={() => { if (tag !== t && filhos(t).length) mudarAbertas((a) => (a.includes(t) ? a : [...a, t])); onTag(tag === t ? pai : t) }}>
        {filhos(t).length > 0 && <i className={`seta-tag${aberto(t) ? ' aberta' : ''}`} onClick={(e) => { e.stopPropagation(); alternar(t) }}>›</i>}
        <span>{t.slice(pai ? pai.length + 1 : 0)}</span><i className="conta">{k}</i>
      </button>
      {aberto(t) && nivel(t, prof + 1)}
    </div>
  ))
  return (
    <nav className="arvore-tags">
      <div className="cabeca-tags"><small className="rotulo-tags">Tags</small>
        <span><button title="Expandir todas" onClick={() => mudarAbertas(() => [...n.keys()].filter((t) => filhos(t).length))}><svg viewBox="0 0 16 16"><path d="M4 6l4 4 4-4M4 2l4 4 4-4" transform="translate(0 2)"/></svg></button>
        <button title="Recolher todas" onClick={() => mudarAbertas(() => [])}><svg viewBox="0 0 16 16"><path d="M4 10l4-4 4 4M4 14l4-4 4 4" transform="translate(0 -2)"/></svg></button></span></div>
      <button className={`filtro-tag${tag === '' ? ' ativo' : ''}`} onClick={() => onTag('')}><span>Todas</span><i className="conta">{total ?? itens.length}</i></button>
      {nivel('', 0)}
    </nav>
  )
}

// os vídeos de motion do banco (tag motion/…, ou trecho de um) moram na página Motions, não no Banco
export function separarMotions<T extends MidiaBanco>(todas: T[]): [T[], T[]] {
  const motion = new Set(todas.filter((m) => (m.tags ?? []).some((t) => t === 'motion' || t.startsWith('motion/'))).map((m) => m.id))
  const eh = (m: T) => motion.has(m.id) || (!!m.pai && motion.has(m.pai))
  return [todas.filter((m) => !eh(m)), todas.filter(eh)]
}

// Uma mídia do banco, como a API devolve (a página Banco e o modal de seleção do Editor usam a mesma).
export type Uso = string | { projeto?: string; slug?: string; nome?: string; cena?: number }
export type MidiaBanco = {
  codigo: string; id?: string; nome?: string; descricao?: string; tipo?: string; formato?: string; duracao?: number | null
  largura?: number; altura?: number; tags?: string[]; miniatura?: string | null; url?: string | null; previa?: string | null
  estado?: string | null; favorito?: boolean; trecho_usado?: boolean; pai?: string | null; criado_em?: string | null; usado_em?: Uso[]
}
// o estado de cada mídia e motion: aprovado, revisar (o padrão) ou recusado
const SELOS: Record<string, [string, string]> = { aprovado: ['✓ Aprovado', 'Aprovado por você, ou usado num vídeo aprovado'], revisar: ['◐ Revisar', 'Ainda não aprovado'], recusado: ['✗ Recusado', 'Recusado: não usar'] }
const estadoDe = (e?: string | null) => !e ? 'revisar' : e.startsWith('recusad') ? 'recusado' : e.startsWith('aprovad') || e === 'usado' ? 'aprovado' : 'revisar'
export function Selo({ estado }: { estado?: string | null }) {
  const k = estadoDe(estado), s = SELOS[k]
  return <span className={`selo selo-${k.slice(0, 6)}`} title={s[1]}>{s[0]}</span>
}

// a estrela de favorito no card (o card é um botão: um span que não abre o card)
export type Marcavel = Pick<MidiaBanco, 'favorito' | 'estado'>  // uma mídia, um motion ou uma cena das Referências
export function Estrela({ m, onMudar }: { m: Marcavel; onMudar: (p: { favorito: boolean }) => void }) {
  return <span role="button" className={`estrela${m.favorito ? ' ligada' : ''}`} title={m.favorito ? 'Favorito (clique para tirar)' : 'Favoritar'}
    onClick={(e) => { e.stopPropagation(); onMudar({ favorito: !m.favorito }) }}>{m.favorito ? '★' : '☆'}</span>
}

// favoritar e, num menu, aprovar, revisar ou recusar (no detalhe da mídia e do motion)
export function EstadoMidia({ m, onMudar }: { m: Marcavel; onMudar: (p: { estado?: string; favorito?: boolean }) => void }) {
  const k = estadoDe(m.estado)
  const [aberto, setAberto] = useState(false)
  const raiz = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!aberto) return
    const fora = (e: MouseEvent) => { if (!raiz.current?.contains(e.target as Node)) setAberto(false) }
    addEventListener('mousedown', fora)
    return () => removeEventListener('mousedown', fora)
  }, [aberto])
  return (
    <div className="estado-midia">
      <button className={`btn-claro${m.favorito ? ' fav' : ''}`} onClick={() => onMudar({ favorito: !m.favorito })}>{m.favorito ? '★ Favorito' : '☆ Favoritar'}</button>
      <div className="estado-menu" ref={raiz}>
        <button className={`btn-claro estado-${k} ativo`} onClick={() => setAberto(!aberto)} aria-expanded={aberto} title={SELOS[k][1]}>{SELOS[k][0]} <svg className="seta" viewBox="0 0 10 6" width="10" height="6" aria-hidden><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg></button>
        {aberto && <div className="estado-opcoes">
          {(['aprovado', 'revisar', 'recusado'] as const).map((e) => (
            <button key={e} className={`estado-${e}${k === e ? ' atual' : ''}`} onClick={() => { setAberto(false); if (e !== k) onMudar({ estado: e }) }}>{SELOS[e][0]}<small>{SELOS[e][1]}</small></button>
          ))}
        </div>}
      </div>
    </div>
  )
}

// um uso no banco (projeto · cena), como link para a cena no Editor
export function LinkUso({ u, extra }: { u: Uso; extra?: string }) {
  const slug = typeof u === 'string' ? u : u.projeto ?? u.slug
  const nome = (typeof u === 'string' ? u : [u.nome ?? slug, u.cena ? `cena ${u.cena}` : null].filter(Boolean).join(' · ')) + (extra ? ` · ${extra}` : '')
  return slug ? <a href={`#editor/${encodeURIComponent(slug)}${typeof u !== 'string' && u.cena ? `/cena/${u.cena}` : ''}`} onClick={(e) => e.stopPropagation()}>{nome}</a> : <span>{nome}</span>
}

// grava o estado ou o favorito no servidor (banco ou motions) e devolve a resposta
export async function mudarMidia(onde: 'banco' | 'motions', codigo: string, p: { estado?: string; favorito?: boolean }) {
  const r = await fetch(`/api/${onde}/${encodeURIComponent(codigo)}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p) })
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).erro ?? `O servidor respondeu ${r.status}`)
}

// A capa de uma mídia: toca ao passar o mouse; o formato no canto de cima e o tempo no de baixo, por cima da imagem.
// `children`: o que mais vai por cima (o ✓ de marcado, o botão de abrir).
export function CapaMidia({ m, trechos = 0, estilo, children }: { m: MidiaBanco; trechos?: number; estilo?: CSSProperties; children?: ReactNode }) {
  const video = m.url ?? m.previa
  return (
    <span className="capa capa-midia" style={estilo}>
      <Previa imagem={m.miniatura} video={video} className="cm-previa" />
      {(m.formato || m.pai || m.tipo === 'imagem') && <span className="cm-chips">{m.tipo === 'imagem' && <i className="cm-chip cm-imagem" title="Imagem (sem movimento)"><Icone nome="imagem" /></i>}{m.formato && <i className="cm-chip">{m.formato}</i>}{m.pai && <i className="cm-chip" title="Um trecho de um vídeo maior do banco">trecho</i>}{trechos > 0 && <i className="cm-chip" title="Os trechos marcados neste vídeo: abra para ver">{trechos} trecho{trechos > 1 ? 's' : ''}</i>}</span>}
      {m.duracao ? <i className="cm-chip cm-tempo">{segundos(m.duracao)}</i> : null}
      {children}
    </span>
  )
}

// As tags de uma mídia numa linha (as primeiras; o resto vira "+n"); clicar filtra por ela. `completa`: como no Obsidian,
// `#grupo/subgrupo` inteiro, na cor do grupo, quebrando linha em vez de cortar (os cards do Banco e dos Motions).
export function TagsMidia({ tags, onTag, max = 3, completa }: { tags?: string[]; onTag?: (t: string) => void; max?: number; completa?: boolean }) {
  if (!tags?.length) return null
  const lista = completa ? tags : tags.slice(0, max)
  return (
    <span className={`cm-tags${completa ? ' completa' : ''}`}>
      {lista.map((t) => <i key={t} className={`cm-tag${completa ? ` g-${t.split('/')[0]}` : ''}`} title={`Filtrar por ${t}`} onClick={onTag ? (e) => { e.stopPropagation(); onTag(t) } : undefined}>{completa ? `#${t}` : t.split('/').pop()}</i>)}
      {!completa && tags.length > max && <i className="cm-tag mais" title={tags.slice(max).join(', ')}>+{tags.length - max}</i>}
    </span>
  )
}

// O detalhe de uma mídia (como no 18): o vídeo tocando à esquerda; à direita, os números (formato, duração, tamanho,
// quando entrou, de onde é o trecho, quantos trechos tem, em quantos projetos está), o selo, a descrição, as tags e
// onde foi usada. `todas`: o banco inteiro, para achar o vídeo pai e os trechos. `acao`: um botão de ação (no modal de
// seleção, "Usar"/"Marcar").
// O trecho da mídia que uma cena usa (s, contados do começo da mídia): o vídeo toca só ele, em laço, e a faixa mostra
// onde ele cai na mídia inteira. `parada`: quanto a cena segue depois que a mídia acaba (fica no último quadro).
export type UsoNaCena = { de: number; ate: number; titulo: string; parada?: number }
const fragmento = (url?: string | null) => { const t = /#t=([\d.]+)(?:,([\d.]+))?/.exec(url ?? ''); return t ? Number(t[1]) : 0 }

function VideoNoTrecho({ url, poster, base, total, uso }: { url: string; poster?: string; base: number; total: number; uso: UsoNaCena }) {
  const ref = useRef<HTMLVideoElement>(null)
  const [agora, setAgora] = useState(uso.de)
  const [a, b] = [base + uso.de, base + Math.max(uso.ate, uso.de + 0.05)]
  const tique = () => { const v = ref.current; if (!v) return; if (v.currentTime >= b - 0.03 || v.currentTime < a - 0.3) v.currentTime = a; setAgora(v.currentTime - base) }
  const ir = (e: React.MouseEvent<HTMLDivElement>) => { const r = e.currentTarget.getBoundingClientRect(); const v = ref.current; if (v) v.currentTime = base + Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * total }
  const pc = (x: number) => `${(Math.max(0, Math.min(x / Math.max(total, 0.01), 1)) * 100).toFixed(2)}%`
  return (
    <div className="vt">
      <video ref={ref} src={url.split('#')[0]} poster={poster} muted autoPlay playsInline onLoadedMetadata={(e) => { e.currentTarget.currentTime = a }} onTimeUpdate={tique} onClick={(e) => { const v = e.currentTarget; if (v.paused) void v.play(); else v.pause() }} />
      <div className="vt-faixa" onClick={ir} title="Clique para ir a esse ponto">
        <i className="vt-usado" style={{ left: pc(uso.de), width: pc(uso.ate - uso.de) }} />
        <i className="vt-agulha" style={{ left: pc(agora) }} />
      </div>
      <div className="vt-tempos"><span>0 s</span><b>{uso.titulo}: {segundos(uso.de)} → {segundos(uso.ate)}</b><span>{segundos(total)}</span></div>
    </div>
  )
}

// `onTrechos`: no Banco, um vídeo original abre com os trechos dele para ver e marcar (Trechos.tsx); salvar chama
// `onTrechos` (a página relê o banco). Um trecho aberto mostra o vídeo pai com o intervalo dele marcado na faixa.
export function DetalheMidia({ m, todas, onFechar, onTag, acao, uso, onTrechos, usar, onEstado, destaque }: { m: MidiaBanco; todas: MidiaBanco[]; onFechar: () => void; onTag?: (t: string) => void; acao?: ReactNode; uso?: UsoNaCena; onTrechos?: () => void; usar?: UsarTrechos; onEstado?: (p: { estado?: string; favorito?: boolean }) => void; destaque?: string }) {
  const pai = m.pai ? todas.find((x) => x.id === m.pai) : null
  const filhos = m.id ? todas.filter((x) => x.pai === m.id) : []
  const trechos = filhos.length
  const usos = m.usado_em ?? []
  // um vídeo conta os usos dele e os dos trechos dele (cada cena uma vez)
  const familia: { u: Uso; de?: string }[] = [...usos.map((u) => ({ u })), ...filhos.flatMap((f) => (f.usado_em ?? []).map((u) => ({ u, de: f.codigo ?? undefined })))]
  const cenasUsadas = new Set(familia.map(({ u }) => typeof u === 'string' ? u : `${u.projeto ?? u.slug}/${u.cena}`)).size
  const quando = m.criado_em ? new Date(m.criado_em).toLocaleDateString('pt-BR') : null
  const url = m.url ?? m.previa
  const dados: [string, ReactNode][] = [
    ['Formato', [m.tipo === 'imagem' ? 'Imagem' : m.tipo === 'video' ? 'Vídeo' : null, m.formato].filter(Boolean).join(' · ') || '—'],
    ['Duração', m.duracao ? segundos(m.duracao) : '—'],
    ['Tamanho', m.largura ? `${m.largura}×${m.altura}` : '—'],
    ['Entrou em', quando ?? '—'],
    [pai ? 'Trecho de' : 'Trechos', pai ? <Cod c={pai.codigo} nome={pai.nome} /> : trechos || '—'],
    ['Usada em', cenasUsadas ? `${cenasUsadas} cena${cenasUsadas > 1 ? 's' : ''}` : '—'],
  ]
  const tabela = <dl className="dm-dados">{dados.map(([r, v]) => <div key={r}><dt>{r}</dt><dd>{v}</dd></div>)}</dl>
  const grande = !uso && onTrechos && !m.pai && ((m.tipo === 'video' && ehVideo(url)) || (m.tipo === 'imagem' && !!url))
  const cabeca = (
    <>
      <header>
        <div><span className="dm-topo"><Cod c={m.codigo} nome={m.nome} />{!onEstado && <Selo estado={m.estado} />}</span><h2>{m.nome}</h2></div>
        <button aria-label="Fechar" onClick={onFechar}><Icone nome="fechar" /></button>
      </header>
      {grande && tabela}
      {onEstado && <EstadoMidia m={m} onMudar={onEstado} />}
    </>
  )
  const info = (
    <>
      {!grande && tabela}
      {acao && <div className="dm-acao">{acao}</div>}
      {uso && <p className="dm-uso"><b>{uso.titulo}</b> usa de {segundos(uso.de)} a {segundos(uso.ate)} desta mídia{m.duracao ? `, que tem ${segundos(m.duracao)}` : ''}.{uso.parada ? ` A mídia acaba antes da cena: o último quadro fica parado por ${segundos(uso.parada)}.` : ''}</p>}
      {m.descricao && <p className="dm-descricao">{m.descricao}</p>}
      {(m.tags?.length ?? 0) > 0 && <div><small className="rotulo">Tags</small><div className="tags">{m.tags!.map((t) => <button key={t} className="tag clara" onClick={() => { onTag?.(t); onFechar() }}>{t}</button>)}</div></div>}
      <div>
        <small className="rotulo">Onde foi usada</small>
        <div className="usos">
          {familia.length === 0 ? <span className="tenue">Ainda em nenhum projeto.</span> : familia.map(({ u, de }, i) => <LinkUso key={i} u={u} extra={de} />)}
        </div>
      </div>
    </>
  )
  // os trechos de um vídeo (ou os recortes de uma imagem) do banco: o modal inteiro no desenho do 18
  if (grande)
    return <Modal onFechar={onFechar} classe="modal-trechos"><Trechos key={m.codigo} m={m} todas={todas} onSalvo={onTrechos} usar={usar} destaque={destaque} cabeca={cabeca} info={info} /></Modal>
  return (
    <Modal onFechar={onFechar} midia={ehVideo(url) && uso
      ? <VideoNoTrecho url={url!} poster={m.miniatura ?? undefined} base={fragmento(url)} total={m.duracao ?? 0} uso={uso} />
      : onTrechos && !m.pai && ((m.tipo === 'video' && ehVideo(url)) || (m.tipo === 'imagem' && !!url))
      ? <Trechos key={m.codigo} m={m} todas={todas} onSalvo={onTrechos} usar={usar} />
      : pai && ehVideo(pai.url) && /#t=[\d.]+,[\d.]+/.test(url ?? '')
      ? <VideoNoTrecho key={m.codigo} url={pai.url!} poster={m.miniatura ?? undefined} base={0} total={pai.duracao ?? 0}
          uso={{ de: fragmento(url), ate: Number(/#t=[\d.]+,([\d.]+)/.exec(url!)![1]), titulo: 'Este trecho' }} />
      : ehVideo(url)
      ? <video key={url!} src={url!} poster={m.miniatura ?? undefined} controls muted autoPlay loop playsInline />
      : (url || m.miniatura) && <img src={(m.pai ? m.miniatura : null) ?? url ?? m.miniatura!} alt="" />}>
      {cabeca}
      {info}
    </Modal>
  )
}

// O estado das mídias e dos motions (o mesmo filtro no Banco e nos Motions), decidido pelo criador em 25/12:
// Aprovados junta os aprovados e os usados em alguma cena; Não usados é o que não tem link com vídeo nem cena nenhuma.
export const ESTADOS = [['favoritos', '★ Favoritos'], ['tudo', 'Tudo'], ['aprovados', 'Aprovados'], ['nao-usados', 'Não usados']] as const
export type FiltroEstado = (typeof ESTADOS)[number][0]
const usada = (m: MidiaBanco) => (m.usado_em?.length ?? 0) > 0 || !!m.trecho_usado
export const noEstado = (m: MidiaBanco, e: FiltroEstado) => e === 'tudo' ? true : e === 'favoritos' ? !!m.favorito
  : e === 'nao-usados' ? !usada(m) && estadoDe(m.estado) !== 'aprovado' : usada(m) || estadoDe(m.estado) === 'aprovado'

// O formato das mídias (o chip Todos · 16:9 · 9:16, no Banco e no modal de seleção, lembrado entre os dois): pela
// largura e altura; sem elas, pelo nome do formato. 16:9 junta as deitadas (16:10, 4:3); 9:16, as em pé (4:5, 3:4).
export type FiltroFormato = 'todos' | 'deitado' | 'em-pe' | 'outros'
export const FORMATOS: [FiltroFormato, string, string][] = [['todos', 'Todos', 'Todas as proporções'], ['deitado', '16:9', 'As deitadas: 16:9, 16:10, 4:3'], ['em-pe', '9:16', 'As em pé: 9:16, 4:5, 3:4'], ['outros', 'Outros', 'As quadradas e as sem medida']]
export const orientacao = (m: MidiaBanco): FiltroFormato | null => {
  const [w, h] = m.largura && m.altura ? [m.largura, m.altura] : (/^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(m.formato ?? '') ?? []).slice(1).map(Number)
  if (w && h) return w > h * 1.05 ? 'deitado' : h > w * 1.05 ? 'em-pe' : null
  return m.formato === 'alto' || m.formato === 'vertical' ? 'em-pe' : null
}
export const noFormato = (m: MidiaBanco, f: FiltroFormato) => f === 'todos' || (orientacao(m) ?? 'outros') === f
export function useFormatoLembrado(): [FiltroFormato, (f: FiltroFormato) => void] {
  const [f, setF] = useState<FiltroFormato>(() => { const v = localStorage.getItem('banco.formato'); return v === 'deitado' || v === 'em-pe' || v === 'outros' ? v : 'todos' })
  return [f, (v) => { localStorage.setItem('banco.formato', v); setF(v) }]
}

// A forma de onda numa faixa da linha do tempo (o Editor e o exemplo aberto da Calibragem/Referências): um contorno
// espelhado em volta do meio, com `n` colunas. `picos`: a amplitude a cada 1/`por_segundo` s, em 0–255. `mapa`: os
// clipes da saída (o tempo da faixa) no tempo do arquivo; sem ele, a faixa é o próprio arquivo.
export type Picos = { por_segundo: number; picos: number[] }
type ClipeOnda = { inicio: number; fim: number; ini: number; fim_saida: number }
export function Onda({ picos, duracao, n, mapa }: { picos: Picos | null | undefined; duracao: number; n: number; mapa?: ClipeOnda[] }) {
  const d = useMemo(() => {
    if (!picos?.picos.length || duracao <= 0) return ''
    const ps = picos.por_segundo, p = picos.picos
    const maxEntre = (a: number, b: number) => { let m = 0; for (let i = Math.max(0, Math.floor(a * ps)), f = Math.min(p.length, Math.ceil(b * ps)); i < f; i++) if (p[i] > m) m = p[i]; return m }
    const cols = Math.max(Math.min(Math.round(n), 40000), 1), passo = duracao / cols
    const cl = mapa ? [...mapa].sort((x, y) => x.ini - y.ini) : null
    let k = 0
    const ys: number[] = []
    for (let i = 0; i < cols; i++) {
      const a = i * passo, b = a + passo
      let v = 0
      if (!cl) v = maxEntre(a, b)
      else {
        while (k < cl.length && cl[k].fim_saida <= a) k++
        for (let j = k; j < cl.length && cl[j].ini < b; j++) {
          const c = cl[j], r = (c.fim - c.inicio) / Math.max(c.fim_saida - c.ini, 1e-6)
          v = Math.max(v, maxEntre(c.inicio + (Math.max(a, c.ini) - c.ini) * r, c.inicio + (Math.min(b, c.fim_saida) - c.ini) * r))
        }
      }
      ys.push((v / 255) * 9.5)
    }
    const x = (i: number) => (i * passo + passo / 2).toFixed(3)
    return `M0,10${ys.map((y, i) => `L${x(i)},${(10 - y).toFixed(2)}`).join('')}L${duracao},10${ys.map((_, i) => `L${x(ys.length - 1 - i)},${(10 + ys[ys.length - 1 - i]).toFixed(2)}`).join('')}Z`
  }, [picos, duracao, n, mapa])
  return <svg className="onda" viewBox={`0 0 ${duracao || 1} 20`} preserveAspectRatio="none">{d && <path d={d} />}</svg>
}
