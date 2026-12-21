import { useEffect, useRef, useState, type ReactNode } from 'react'
import Icone from '../Icone'
import type { Estado } from '../api'
import './bibliotecas.css'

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
export function Grupo<T extends string>({ titulo, opcoes, valor, onValor }: { titulo: string; opcoes: [T, string, number?][]; valor: T; onValor: (v: T) => void }) {
  return (
    <div className="grupo">
      <small>{titulo}</small>
      {opcoes.map(([v, rotulo, n]) => (
        <button key={v} className={`filtro${valor === v ? ' ativo' : ''}`} onClick={() => onValor(v)}>
          <span>{rotulo}</span>{n !== undefined && <i className="conta">{n}</i>}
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
export function useLote<T>(itens: T[], passo = 120) {
  const [n, setN] = useState(passo)
  const fim = useRef<HTMLDivElement>(null)
  useEffect(() => { setN(passo) }, [itens, passo])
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
export function Modal({ midia, onFechar, children }: { midia?: ReactNode; onFechar: () => void; children: ReactNode }) {
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') onFechar() }
    addEventListener('keydown', tecla); return () => removeEventListener('keydown', tecla)
  }, [onFechar])
  return (
    <div className="modal-fundo" onClick={onFechar}>
      <div className="painel modal-item" onClick={(e) => e.stopPropagation()}>
        {midia && <div className="mi-midia">{midia}</div>}
        <div className="mi-dados p-detalhe">{children}</div>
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
export function ArvoreTags({ itens, tag, onTag, total }: { itens: { tags?: string[] }[]; tag: string; onTag: (t: string) => void; total?: number }) {
  const n = new Map<string, number>()
  for (const m of itens) for (const t of new Set((m.tags ?? []).flatMap((t) => t.split('/').map((_, i, p) => p.slice(0, i + 1).join('/'))))) n.set(t, (n.get(t) ?? 0) + 1)
  const filhos = (pai: string) => [...n].filter(([t]) => (pai ? t.startsWith(pai + '/') && t.split('/').length === pai.split('/').length + 1 : !t.includes('/'))).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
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
      <small className="rotulo-tags">Tags</small>
      <button className={`filtro-tag${tag === '' ? ' ativo' : ''}`} onClick={() => onTag('')}><span>Todas</span><i className="conta">{total ?? itens.length}</i></button>
      {nivel('', 0)}
    </nav>
  )
}

// Uma mídia do banco, como a API devolve (a página Banco e o modal de seleção do Editor usam a mesma).
export type Uso = string | { projeto?: string; slug?: string; nome?: string; cena?: number }
export type MidiaBanco = {
  codigo: string; id?: string; nome?: string; descricao?: string; tipo?: string; formato?: string; duracao?: number | null
  largura?: number; altura?: number; tags?: string[]; miniatura?: string | null; url?: string | null; previa?: string | null
  estado?: string | null; pai?: string | null; criado_em?: string | null; usado_em?: Uso[]
}
const SELOS: Record<string, [string, string]> = { usado: ['★ Usado', 'Entrou num vídeo aprovado'], aprovado: ['✓ Aprovado', 'Aprovado à mão, ou subido por você'], recusado: ['✗ Recusado', 'De fora do vídeo aprovado'] }
export function Selo({ estado }: { estado?: string | null }) {
  const s = estado && SELOS[estado.startsWith('recusad') ? 'recusado' : estado.startsWith('aprovad') ? 'aprovado' : estado]
  return s ? <span className={`selo selo-${estado!.slice(0, 6)}`} title={s[1]}>{s[0]}</span> : null
}

// A capa de uma mídia: toca ao passar o mouse; o formato no canto de cima e o tempo no de baixo, por cima da imagem.
// `children`: o que mais vai por cima (o ✓ de marcado, o botão de abrir).
export function CapaMidia({ m, children }: { m: MidiaBanco; children?: ReactNode }) {
  const video = m.url ?? m.previa
  return (
    <span className="capa capa-midia">
      <Previa imagem={m.miniatura} video={video} className="cm-previa" />
      {(m.formato || m.pai) && <span className="cm-chips">{m.formato && <i className="cm-chip">{m.formato}</i>}{m.pai && <i className="cm-chip" title="Um trecho de um vídeo maior do banco">trecho</i>}</span>}
      {m.duracao ? <i className="cm-chip cm-tempo">{segundos(m.duracao)}</i> : null}
      {children}
    </span>
  )
}

// As tags de uma mídia numa linha (as primeiras; o resto vira "+n"); clicar filtra por ela.
export function TagsMidia({ tags, onTag, max = 3 }: { tags?: string[]; onTag?: (t: string) => void; max?: number }) {
  if (!tags?.length) return null
  return (
    <span className="cm-tags">
      {tags.slice(0, max).map((t) => <i key={t} className="cm-tag" title={`Filtrar por ${t}`} onClick={onTag ? (e) => { e.stopPropagation(); onTag(t) } : undefined}>{t.split('/').pop()}</i>)}
      {tags.length > max && <i className="cm-tag mais" title={tags.slice(max).join(', ')}>+{tags.length - max}</i>}
    </span>
  )
}

// O detalhe de uma mídia (como no 18): o vídeo tocando à esquerda; à direita, os números (formato, duração, tamanho,
// quando entrou, de onde é o trecho, quantos trechos tem, em quantos projetos está), o selo, a descrição, as tags e
// onde foi usada. `todas`: o banco inteiro, para achar o vídeo pai e os trechos. `acao`: um botão de ação (no modal de
// seleção, "Usar"/"Marcar").
export function DetalheMidia({ m, todas, onFechar, onTag, acao }: { m: MidiaBanco; todas: MidiaBanco[]; onFechar: () => void; onTag?: (t: string) => void; acao?: ReactNode }) {
  const pai = m.pai ? todas.find((x) => x.id === m.pai) : null
  const trechos = m.id ? todas.filter((x) => x.pai === m.id).length : 0
  const usos = m.usado_em ?? []
  const quando = m.criado_em ? new Date(m.criado_em).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' }) : null
  const url = m.url ?? m.previa
  const dados: [string, ReactNode][] = [
    ['Formato', [m.tipo === 'imagem' ? 'Imagem' : m.tipo === 'video' ? 'Vídeo' : null, m.formato].filter(Boolean).join(' · ') || '—'],
    ['Duração', m.duracao ? segundos(m.duracao) : '—'],
    ['Tamanho', m.largura ? `${m.largura}×${m.altura}` : '—'],
    ['Entrou em', quando ?? '—'],
    [pai ? 'Trecho de' : 'Trechos', pai ? <Cod c={pai.codigo} nome={pai.nome} /> : trechos || '—'],
    ['Usada em', usos.length ? `${usos.length} cena${usos.length > 1 ? 's' : ''}` : '—'],
  ]
  return (
    <Modal onFechar={onFechar} midia={ehVideo(url)
      ? <video key={url!} src={url!} poster={m.miniatura ?? undefined} controls muted autoPlay loop playsInline />
      : (url || m.miniatura) && <img src={url ?? m.miniatura!} alt="" />}>
      <header>
        <div><span className="dm-topo"><Cod c={m.codigo} nome={m.nome} /><Selo estado={m.estado} /></span><h2>{m.nome}</h2></div>
        <button aria-label="Fechar" onClick={onFechar}><Icone nome="fechar" /></button>
      </header>
      <dl className="dm-dados">{dados.map(([r, v]) => <div key={r}><dt>{r}</dt><dd>{v}</dd></div>)}</dl>
      {acao && <div className="dm-acao">{acao}</div>}
      {m.descricao && <p className="dm-descricao">{m.descricao}</p>}
      {(m.tags?.length ?? 0) > 0 && <div><small className="rotulo">Tags</small><div className="tags">{m.tags!.map((t) => <button key={t} className="tag clara" onClick={() => { onTag?.(t); onFechar() }}>{t}</button>)}</div></div>}
      <div>
        <small className="rotulo">Onde foi usada</small>
        <div className="usos">
          {usos.length === 0 ? <span className="tenue">Ainda em nenhum projeto.</span> : usos.map((u, i) => {
            const slug = typeof u === 'string' ? u : u.projeto ?? u.slug
            const nome = typeof u === 'string' ? u : [u.nome ?? slug, u.cena ? `cena ${u.cena}` : null].filter(Boolean).join(' · ')
            return slug ? <a key={i} href={`#editor/${slug}`}>{nome}</a> : <span key={i}>{nome}</span>
          })}
        </div>
      </div>
    </Modal>
  )
}
