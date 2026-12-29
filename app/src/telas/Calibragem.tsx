import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Icone from '../Icone'
import { cache, ler, useApi } from '../api'
import { tempo } from '../projeto'
import Biblioteca, { Aviso, Cod, Estrela, Grupo, Previa, casa, Onda, type Picos } from './Biblioteca'
import { CartaoPreset, type Preset } from './Presets'
import { ModalEstilos, estiloDe, useEstilos, type Estilo } from './Estilos'

// Calibragem (spec §5): os vídeos que ensinam a editar, numa página só (28/12; antes, os de fora ficavam em Referências).
// Cada um leva a origem num chip: "Projeto" (editado no app e aprovado, REF) ou "Externo" (enviado aqui e decupado, VID).
// As duas coleções seguem em pastas e códigos separados; a página junta. Na lateral se escolhe
// a vista (tudo ou um estilo); os filtros são os favoritos, a origem e as categorias; os vídeos, cartões com a capa 9:16 (como os projetos). O clique abre o vídeo num modal: o vídeo à esquerda, o trecho sob
// a agulha decomposto no meio (a fala, o que inserir, o insert usado, a disposição, as mídias, o preset), a direção em
// texto corrido à direita (o roteiro.md, com o trecho atual marcado) e, embaixo, a linha do tempo com as cenas na cor
// da disposição, os elementos e a fala. Só leitura: o exemplo é o que foi aprovado. Cada exemplo tem o seu código
// (REF-47) e cada cena também (REF-47·p3), copiáveis para citar no chat.
export type CenaEx = {
  n: number; fala?: string; disposicao?: string; tipo?: string | null; aparece?: string; insert?: string; midias?: string[]
  motion?: string; preset?: string | null; ini?: number; fim?: number; duracao?: number; quadro?: string; texto_na_tela?: string[]
  zoom_ator?: string; camera?: string; usado?: { codigo: string; nome: string }[]; destaque?: string; entrada?: string; sons?: string[] | string
  mostra?: string; favorito?: boolean; estado?: string  // a página Referências: o que o insert mostra, a estrela e o estado
  transicao?: Transicao  // a transição especial que entra nesta cena (a aba Transições); sem ela, corte seco
}
type Transicao = { codigo: string; motivo: string | null }
type Motivo = { id: string; nome: string }
type Elemento = { ini: number; fim: number; texto: string }
export type Exemplo = {
  id: string; codigo?: string; nome: string; categoria?: string; estilo?: string; favorito?: boolean; formato?: string; origem?: string; duracao?: number; miniatura?: string
  video?: string; palavras?: string; roteiro?: string | null; externo?: boolean; cenas: CenaEx[]; elementos?: Elemento[]
  analise?: { estado: 'na_fila' | 'analisando' | 'pronto' | 'erro'; passo?: string | null; feitos?: number; total?: number; erro?: string | null }
}
const PASSOS: Record<string, string> = { proxy: 'Preparando o vídeo', transcricao: 'Transcrevendo', cortes: 'Achando os cortes',
  trechos: 'Analisando os trechos', inserts: 'Vendo os inserts', inserir: 'Escrevendo a direção', quadros: 'Quadros e roteiro' }
const CATEGORIAS = ['Reels', 'Ad', 'VSL']
const ROTULO: Record<string, string> = { Reels: '📱 Reels', Ad: '💰 Ad', VSL: '📺 VSL' }
const rotulo = (c?: string) => ROTULO[c ?? 'Reels'] ?? c ?? ''
const ORIGEM = (e: Exemplo) => (e.externo ? 'Externo' : 'Projeto')
// as duas coleções juntas, os projetos primeiro
export const lerExemplos = () => Promise.all([ler<Exemplo[]>('calibragem'), ler<Exemplo[]>('referencias')])
  .then(([p, x]) => [...p, ...x.map((e) => ({ ...e, externo: true }))])
const decupando = (e: Exemplo) => e.analise?.estado === 'na_fila' || e.analise?.estado === 'analisando'
type Palavra = { id: string; texto: string; inicio: number; fim: number }

export const DISP: Record<string, string> = {
  'full-ator': 'Full ator', 'dividida-50-50': 'Dividida 50/50', 'dividida-70-30': 'Dividida 70/30', caixa: 'Caixa', canto: 'Canto',
  'insert-tela-cheia': 'Insert tela cheia', comentario: 'Caixinha', peca: 'Peça pronta',
}

// o que o insert de uma cena mostra: os grupos da página Referências (os TIPOS de ferramentas/calibragem.py)
export const MOSTRA: Record<string, string> = {
  claude: 'Claude', ia: 'Outras IAs', app: 'Apps', site: 'Sites', github: 'GitHub', codigo: 'Código e terminal', posts: 'Posts e notícias',
  pessoas: 'Pessoas e filmagens', texto: 'Textos e números', motion: 'Motions', curso: 'Curso e aulas', outro: 'Outros',
}

// os dados de uma cena ao lado do texto do insert: o que de fato entrou (o nome e o código), o preset, o que mostra e a ref
function extras(c: CenaEx, ref?: string): [string, string][] {
  const out: [string, string][] = []
  if (c.usado?.length) out.push([c.motion && !c.midias?.length ? 'Motion usado' : 'Mídia usada', c.usado.map((x) => (x.nome ? `${x.nome} (${x.codigo})` : x.codigo)).join(', ')])
  if (c.preset) out.push(['Preset', c.preset])
  if (c.mostra) out.push(['Mostra', MOSTRA[c.mostra] ?? c.mostra])
  if (ref) out.push(['Ref', ref])
  return out
}

export default function Calibragem() {
  const api = useApi<Exemplo[]>('calibragem'), fora = useApi<Exemplo[]>('referencias')
  const [novos, setNovos] = useState<Exemplo[] | null>(null)
  const exemplos = useMemo(() => novos ?? [...(api.dados ?? []), ...(fora.dados ?? []).map((e) => ({ ...e, externo: true }))], [novos, api.dados, fora.dados])
  const recarregar = () => lerExemplos().then(setNovos).catch(() => {})
  const [enviar, setEnviar] = useState<File | null>(null)
  const algumDecupando = exemplos.some(decupando)
  useEffect(() => {
    if (!algumDecupando) return
    const id = setInterval(recarregar, 3000)
    return () => clearInterval(id)
  }, [algumDecupando])
  // uma categoria por vez (sem "Todas"), lembrada por tela
  const [cat, setCat] = useState(() => (c => (c && CATEGORIAS.includes(c) ? c : 'Reels'))(localStorage.getItem('calibragem.categoria')))
  useEffect(() => { localStorage.setItem('calibragem.categoria', cat) }, [cat])
  // o estilo de edição (facecam, Rourke Heath…): cada um é uma calibragem à parte
  const [estilos, setEstilos] = useEstilos()
  const vista = useVista()
  const estilo = estilos.some((x) => x.id === vista) ? vista : undefined  // em tudo, os estilos vêm juntos
  const [soFav, setSoFav] = useState(() => localStorage.getItem('calibragem.favoritos') === '1')
  useEffect(() => { localStorage.setItem('calibragem.favoritos', soFav ? '1' : '0') }, [soFav])
  const [gerir, setGerir] = useState(false)
  const nomeEstilo = (id: string) => estilos.find((x) => x.id === id)?.nome ?? id
  const [origem, setOrigem] = useState('Todos')
  const [busca, setBusca] = useState('')
  const [tocando, setTocando] = useState<string | null>(null)
  // o exemplo aberto é a rota (#calibragem/<id>): abre num modal por cima da lista; fechar volta para a vista
  const [aberto, setAberto] = useState<string | null>(exemploDaRota)
  useEffect(() => { const ouvir = () => setAberto(exemploDaRota()); addEventListener('hashchange', ouvir); return () => removeEventListener('hashchange', ouvir) }, [])
  const abrir = (id: string | null) => {
    if (id) { setTocando(null); (document.activeElement as HTMLElement | null)?.blur() }  // o espaço no modal não é do cartão
    location.hash = id ? `calibragem/${encodeURIComponent(id)}` : rotaVista(vista)
  }
  const doEstilo = exemplos.filter((e) => !estilo || estiloDe(e) === estilo)
  const noEstilo = doEstilo.filter((e) => !soFav || e.favorito)
  const daOrigem = noEstilo.filter((e) => origem === 'Todos' || ORIGEM(e) === origem)
  const itens = daOrigem
    .filter((e) => (e.categoria ?? 'Reels') === cat)
    .filter((e) => casa(busca, e.nome, e.codigo, e.categoria, ...e.cenas.map((c) => c.fala)))
  const sel = exemplos.find((e) => e.id === aberto)
  // o menu do botão direito (como o dos Projetos): abrir, renomear, trocar a categoria, Finder, código, lixeira
  const [menu, setMenu] = useState<{ x: number; y: number; e: Exemplo } | null>(null)
  const [erro, setErro] = useState('')
  const pedir = async (url: string, init: RequestInit) => {
    setErro('')
    const r = await fetch(`/api/calibragem/${url}`, { headers: { 'Content-Type': 'application/json' }, ...init })
    if (!r.ok) setErro((await r.json().catch(() => ({}))).erro ?? `Erro ${r.status}`)
    recarregar()
  }
  const mudar = (e: Exemplo, campos: Partial<Exemplo>) => pedir(e.id, { method: 'PATCH', body: JSON.stringify(campos) })
  // na tela na hora; o recarregar do pedir confirma (ou desfaz, se o servidor recusar)
  const favoritar = (e: Exemplo, p: { favorito: boolean }) => { setNovos(exemplos.map((x) => (x.id === e.id ? { ...x, ...p } : x))); mudar(e, p) }
  const itensMenu = (e: Exemplo): [string, () => void, string?][] => {
    const pronto = !e.analise || e.analise.estado === 'pronto'
    const rota = `#calibragem/${encodeURIComponent(e.id)}`
    return [
      ...(pronto ? [['Abrir', () => abrir(e.id)], ['Abrir em outra aba', () => window.open(rota, '_blank')]] as [string, () => void][] : []),
      ['Renomear', () => { const n = prompt('Novo nome', e.nome); if (n?.trim() && n.trim() !== e.nome) mudar(e, { nome: n.trim() }) }],
      ...CATEGORIAS.filter((c) => c !== (e.categoria ?? 'Reels')).map((c): [string, () => void, string] => [`Mover para ${rotulo(c)}`, () => mudar(e, { categoria: c }), 'sub']),
      ...estilos.filter((x) => x.id !== estiloDe(e)).map((x): [string, () => void, string] => [`Estilo: ${x.nome}`, () => mudar(e, { estilo: x.id }), 'sub']),
      ...(pronto ? [['Decupar de novo', () => { if (confirm(`Decupar "${e.nome}" de novo, com as cenas do estilo ${nomeEstilo(estiloDe(e))}?\n\nAs cenas são refeitas pelo Gemini (gasta crédito do OpenRouter): as correções, as estrelas e as aprovações deste vídeo saem.`)) pedir(`${e.id}/tentar`, { method: 'POST' }) }] as [string, () => void]] : []),
      ...(e.analise?.estado === 'erro' ? [['Tentar decupar de novo', () => pedir(`${e.id}/tentar`, { method: 'POST' })] as [string, () => void]] : []),
      ...(e.codigo ? [['Copiar o código', () => navigator.clipboard?.writeText(e.codigo!)] as [string, () => void]] : []),
      ['Abrir no Finder', () => pedir(`${e.id}/finder`, { method: 'POST' })],
      ['Apagar (lixeira)', () => { if (confirm(`Mandar "${e.nome}" para a lixeira? (dá para restaurar na página Lixeira)`)) pedir(e.id, { method: 'DELETE' }) }, 'perigo'],
    ]
  }

  const filtros = (<>
    <Grupo titulo="Mostrar" valor={soFav ? 'favoritos' : 'todos'} onValor={(v) => setSoFav(v === 'favoritos')}
      opcoes={[['todos', 'Todos', doEstilo.length], ['favoritos', '★ Favoritos', doEstilo.filter((e) => e.favorito).length]]} />
    <Grupo titulo="Origem" valor={origem} onValor={setOrigem}
      opcoes={['Todos', 'Projeto', 'Externo'].map((o): [string, string, number] => [o, { Todos: 'Todos', Projeto: 'Projetos do app', Externo: 'Externos' }[o]!, noEstilo.filter((e) => o === 'Todos' || ORIGEM(e) === o).length])} />
    <Grupo titulo="Categoria" valor={cat} onValor={setCat}
      opcoes={CATEGORIAS.map((c): [string, string, number] => [c, rotulo(c), daOrigem.filter((e) => (e.categoria ?? 'Reels') === c).length])} />
  </>)
  return (
    <Biblioteca titulo="Calibragem" filtros={filtros} busca={busca} onBusca={setBusca}
      topo={<><button className="btn-claro enviar-video" onClick={() => setGerir(true)}><Icone nome="presets" />Estilos</button><label className="btn-claro enviar-video"><Icone nome="mais" />Enviar vídeo
        <input type="file" accept="video/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) setEnviar(f); e.target.value = '' }} /></label></>}>
      {erro && <p className="aviso" onClick={() => setErro('')}>{erro}</p>}
      <Aviso estado={api} total={itens.length} filtrado={exemplos.length > 0}
        vazio="Os projetos aprovados e os vídeos de fora que você envia viram exemplos, cena por cena, com um código para citar." />
      {itens.length > 0 && (
        <div className="grade retrato" data-surge>
          {itens.map((e) => {
            const a = e.analise
            const pronto = !a || a.estado === 'pronto'
            return (
              <button key={e.id} className={`item projeto${pronto ? '' : ' em-analise'}`} onClick={() => pronto && abrir(e.id)}
                onContextMenu={(ev) => { ev.preventDefault(); setMenu({ x: Math.min(ev.clientX, innerWidth - 230), y: Math.min(ev.clientY, innerHeight - 340), e }) }}>
                <span className="capa">
                  {e.miniatura && <img src={e.miniatura} alt="" loading="lazy" />}
                  {pronto && e.video && <TocarNaCapa src={e.video} ativo={tocando === e.id} onAtivo={(v) => setTocando(v ? e.id : null)} />}
                  <span className="tag categoria">{rotulo(e.categoria)}</span>
                  {pronto && <Estrela m={e} onMudar={(p) => favoritar(e, p)} />}
                  {e.duracao && !decupando(e) && a?.estado !== 'erro' ? <span className="duracao">{tempo(e.duracao)}</span> : null}
                  {decupando(e) && <span className="decupando"><i style={{ width: `${a?.total ? Math.round(((a.feitos ?? 0) / a.total) * 100) : 8}%` }} />
                    <small>{PASSOS[a?.passo ?? ''] ?? 'Na fila'}{a?.total ? ` ${a.feitos}/${a.total}` : '…'}</small></span>}
                  {a?.estado === 'erro' && <span className="decupando erro"><small>{a.erro}</small>
                    <span className="btn-claro" onClick={(ev) => { ev.stopPropagation(); fetch(`/api/calibragem/${e.id}/tentar`, { method: 'POST' }).then(recarregar) }}>Tentar de novo</span></span>}
                </span>
                <b>{e.nome}</b>
                <span className="linha-meta">{!estilo && <span className="tag origem" title="Estilo de edição">{nomeEstilo(estiloDe(e))}</span>}<span className={`tag origem${e.externo ? ' externo' : ''}`} title={e.externo ? 'Vídeo de fora, enviado aqui' : 'Projeto editado no app e aprovado'}>{ORIGEM(e)}</span><Cod c={e.codigo} nome={e.nome} /></span>
              </button>
            )
          })}
        </div>
      )}
      {sel && createPortal(<ModalExemplo key={sel.id} ex={sel} estilos={estilos} onFechar={() => abrir(null)} onMudou={recarregar} onFavoritar={(p) => favoritar(sel, p)} />, document.body)}
      {menu && createPortal(<div className="menu-midia-fundo" onClick={() => setMenu(null)} onContextMenu={(ev) => { ev.preventDefault(); setMenu(null) }}>
        <div className="menu-midia menu-projeto" style={{ left: menu.x, top: menu.y }}>
          <small className="mp-nome">{menu.e.nome}</small>
          {itensMenu(menu.e).map(([rot, f, tipo]) => <button key={rot} className={tipo} onClick={(ev) => { ev.stopPropagation(); setMenu(null); f() }}>{rot}</button>)}
        </div>
      </div>, document.body)}
      {gerir && <ModalEstilos estilos={estilos} inicial={estilo} conta={(id) => exemplos.filter((e) => estiloDe(e) === id).length} onMudou={setEstilos} onFechar={() => setGerir(false)} />}
      {enviar && <ModalEnviar arquivo={enviar} categoria={cat} estilos={estilos} estilo={estilo} onFechar={() => setEnviar(null)} onEnviado={() => { setEnviar(null); [1500, 4000, 8000].forEach((ms) => setTimeout(recarregar, ms)) }} />}
    </Biblioteca>
  )
}

// o play no próprio cartão: toca ali (um por vez), sem abrir o exemplo; a barra embaixo mostra e muda o ponto
function TocarNaCapa({ src, ativo, onAtivo }: { src: string; ativo: boolean; onAtivo: (v: boolean) => void }) {
  const v = useRef<HTMLVideoElement>(null)
  const [pausado, setPausado] = useState(false)
  const [p, setP] = useState(0)
  useEffect(() => { if (!ativo) { setPausado(false); setP(0) } }, [ativo])
  const alternar = (ev: React.MouseEvent) => {
    ev.stopPropagation()
    if (!ativo) return onAtivo(true)
    const el = v.current
    if (el) el.paused ? el.play() : el.pause()
  }
  const buscar = (ev: React.MouseEvent<HTMLSpanElement>) => {
    ev.stopPropagation()
    const el = v.current, r = ev.currentTarget.getBoundingClientRect()
    if (el && el.duration) el.currentTime = ((ev.clientX - r.left) / r.width) * el.duration
  }
  return <>
    {ativo && <video ref={v} src={src} autoPlay playsInline onPlay={() => setPausado(false)} onPause={() => setPausado(true)}
      onTimeUpdate={(e) => setP(e.currentTarget.currentTime / (e.currentTarget.duration || 1))} onEnded={() => onAtivo(false)} />}
    {ativo && <span className="barra-capa" onClick={buscar}><i style={{ width: `${p * 100}%` }} /></span>}
    <span className={`tocar-capa${ativo ? ' ativo' : ''}`} role="button" title={ativo && !pausado ? 'Pausar' : 'Tocar aqui'} onClick={alternar}>
      {ativo && !pausado ? <span className="pausa"><i /><i /></span> : <Icone nome="tocar" />}</span>
  </>
}

const daRota = () => { const [r, id] = location.hash.slice(1).split('/'); return r === 'calibragem' ? decodeURIComponent(id ?? '') : null }
const exemploDaRota = () => { const id = daRota(); return id && !id.startsWith('~') ? id : null }

// A vista da lista (tudo ou um estilo) é a rota #calibragem ou #calibragem/~<vista>, escolhida na lateral;
// com um vídeo aberto por cima, vale a última
export const TODOS = 'todos'
export const rotaVista = (v: string) => (v === TODOS ? '#calibragem' : `#calibragem/~${encodeURIComponent(v)}`)
export function useVista() {
  const ler = (antes: string) => { const id = daRota(); return id == null || exemploDaRota() ? antes : id.slice(1) || TODOS }
  const [vista, setVista] = useState(() => ler(sessionStorage.getItem('calibragem.vista') ?? TODOS))
  useEffect(() => { const ouvir = () => setVista(ler); addEventListener('hashchange', ouvir); return () => removeEventListener('hashchange', ouvir) }, [])
  useEffect(() => { sessionStorage.setItem('calibragem.vista', vista) }, [vista])
  return vista
}

function ModalExemplo({ ex, estilos, onFechar, onMudou, onFavoritar }: { ex: Exemplo; estilos: Estilo[]; onFechar: () => void; onMudou: () => Promise<void> | void; onFavoritar: (p: { favorito: boolean }) => void }) {
  // editar uma cena: a direção (duplo clique no bloco) ou o enriquecimento (Editar); grava no exemplo e refaz o roteiro
  const [editando, setEditando] = useState<{ n: number; parte: 'direcao' | 'enriquecimento' } | null>(null)
  // a seção da direção mostra a direção (o roteiro) ou as transições (a fala corrida com os cortes); lembrada
  const [aba, setAba] = useState<'direcao' | 'transicoes'>(() => (localStorage.getItem('calibragem.aba') === 'transicoes' ? 'transicoes' : 'direcao'))
  useEffect(() => { localStorage.setItem('calibragem.aba', aba) }, [aba])
  const [corte, setCorte] = useState<number | null>(null)  // o corte aberto no popover (o n da cena que entra)
  const [erroEd, setErroEd] = useState('')
  const salvar = (n: number, campos: Record<string, unknown>) =>
    fetch(`/api/calibragem/${ex.id}/cenas/${n}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(campos) })
      .then(async (r) => { if (!r.ok) throw new Error((await r.json().catch(() => ({}))).erro ?? `erro ${r.status}`) })
      .then(() => onMudou()).then(() => { setEditando(null); setErroEd('') }).catch((e) => setErroEd(String(e.message ?? e)))
  const video = useRef<HTMLVideoElement>(null)
  const roteiroRef = useRef<HTMLDivElement>(null)
  const pista = useRef<HTMLDivElement>(null)
  const [t, setT] = useState(0)
  const [tocando, setTocando] = useState(false)
  const [palavras, setPalavras] = useState<Palavra[]>([])
  const [deitado, setDeitado] = useState(false)  // vídeo 16:9: o quadro deita e a coluna dele cresce
  const banco = useApi<{ codigo: string; nome: string; miniatura?: string; url?: string; largura?: number; altura?: number }[]>('banco').dados
  const motions = useApi<{ codigo: string; nome: string; previa?: string }[]>('motions').dados
  const presets = useApi<Preset[]>('presets').dados
  const midia = useMemo(() => new Map<string, { nome: string; imagem?: string; video?: string; proporcao?: number }>([
    ...(banco ?? []).map((b) => [b.codigo, { nome: b.nome, imagem: b.miniatura, video: b.url, proporcao: b.largura && b.altura ? b.largura / b.altura : undefined }] as const),
    ...(motions ?? []).map((m) => [m.codigo, { nome: m.nome, video: m.previa }] as const)]), [banco, motions])
  const dur = ex.duracao || ex.cenas[ex.cenas.length - 1]?.fim || 1
  // a linha do tempo abre mostrando ~40 s por tela (os rótulos das cenas legíveis); ⌘+roda aproxima ou afasta
  const [zoom, setZoom] = useState(() => Math.max(1, dur / 40))
  useEffect(() => {
    if (!ex.palavras) return
    fetch(ex.palavras).then((r) => r.json()).then((d) => setPalavras(d.palavras ?? [])).catch(() => {})
  }, [ex.palavras])
  // a fala como forma de onda (servidor/api: /api/picos, calculada uma vez e guardada ao lado do vídeo)
  const [picosEx, setPicosEx] = useState<Picos | null>(null)
  useEffect(() => {
    if (!ex.video) return
    fetch(`/api/picos?midia=${encodeURIComponent(ex.video.split('#')[0])}`).then((r) => (r.ok ? r.json() : null)).then(setPicosEx).catch(() => {})
  }, [ex.video])
  const atual = ex.cenas.find((c) => t >= (c.ini ?? 0) && t < (c.fim ?? 0)) ?? ex.cenas[0]
  const idx = atual ? ex.cenas.indexOf(atual) : 0
  const ir = (s: number) => { const v = video.current; if (v) v.currentTime = Math.max(0, s) + 0.01; setT(s) }
  const irCena = (i: number) => { const c = ex.cenas[Math.max(0, Math.min(ex.cenas.length - 1, i))]; if (c?.ini != null) ir(c.ini) }
  const alternar = () => { const v = video.current; if (!v) return; if (v.paused) v.play().catch(() => {}); else v.pause() }
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('input, textarea, select')) return
      if (editando) { if (e.key === 'Escape') setEditando(null); return }
      if (corte != null && e.key === 'Escape') { setCorte(null); return }
      if (e.key === 'Escape') onFechar()
      else if (e.key === ' ') { e.preventDefault(); alternar() }
      else if (e.key === 'ArrowRight') { e.preventDefault(); irCena(idx + 1) }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); irCena(idx - 1) }
    }
    addEventListener('keydown', tecla)
    return () => removeEventListener('keydown', tecla)
  })
  // o bloco do roteiro e a cena da linha do tempo acompanham a agulha
  useEffect(() => {
    roteiroRef.current?.querySelector('.md-agora')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    pista.current?.querySelector('.ex-cena.ativo')?.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' })
  }, [atual?.n])
  const pct = (s: number) => `${(s / dur) * 100}%`
  const buscar = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    ir(((e.clientX - r.left) / r.width) * dur)
  }
  const passo = dur / zoom > 300 ? 60 : dur / zoom > 100 ? 15 : dur / zoom > 20 ? 5 : 1
  const marcas = Array.from({ length: Math.floor(dur / passo) + 1 }, (_, i) => i * passo).filter((m) => m < dur - passo / 3)
  const codCena = (c: CenaEx) => ex.codigo ? `${ex.codigo}·p${c.n}` : undefined

  return (
    // o clique fora fecha; no meio de uma edição (ou com um corte aberto), só sai dela
    <div className="modal-fundo" onMouseDown={(e) => e.target === e.currentTarget && !editando && corte == null && onFechar()}>
      <div className="painel modal-exemplo">
        <header className="ex-topo">
          <span className="tag categoria">{rotulo(ex.categoria)}</span>
          <h2>{ex.nome}</h2>
          <span className="tag origem" title="Estilo de edição">{estilos.find((x) => x.id === estiloDe(ex))?.nome ?? estiloDe(ex)}</span>
          <span className={`tag origem${ex.externo ? ' externo' : ''}`}>{ORIGEM(ex)}</span>
          <Cod c={ex.codigo} nome={ex.nome} />
          <Estrela m={ex} onMudar={onFavoritar} />
          <button className="icone-btn" title="Fechar (Esc)" onClick={onFechar}><Icone nome="fechar" /></button>
        </header>
        <div className={`ex-corpo${deitado ? ' deitado' : ''}`}>
          <div className="ex-video">
            <div className="quadro" onClick={alternar}>
              <video ref={video} src={ex.video} playsInline onTimeUpdate={(e) => setT(e.currentTarget.currentTime)} onPlay={() => setTocando(true)} onPause={() => setTocando(false)}
                onLoadedMetadata={(e) => setDeitado(e.currentTarget.videoWidth > e.currentTarget.videoHeight)} />
              {!tocando && <span className="ex-play"><Icone nome="tocar" /></span>}
            </div>
            <div className="ex-controle">
              <button title="Trecho anterior (←)" onClick={() => irCena(idx - 1)}><Icone nome="seta" className="esq" /></button>
              <button className="tocar" title="Tocar (espaço)" onClick={alternar}>{tocando ? <span className="pausa"><i /><i /></span> : <Icone nome="tocar" />}</button>
              <button title="Próximo trecho (→)" onClick={() => irCena(idx + 1)}><Icone nome="seta" className="dir" /></button>
              <span className="relogio">{tempo(t)} <small>/ {tempo(dur)}</small></span>
            </div>
          </div>
          <section className="ex-roteiro">
            <header>
              <div className="pilulas abas-secao">
                <button className={aba === 'direcao' ? 'ativa' : ''} onClick={() => setAba('direcao')}>Direção</button>
                <button className={aba === 'transicoes' ? 'ativa' : ''} onClick={() => setAba('transicoes')}>Transições</button>
              </div>
            </header>
            {aba === 'transicoes' ? <AbaTransicoes ex={ex} t={t} atual={atual} aberto={corte} onAbrir={(n) => {
              const c = ex.cenas.find((x) => x.n === n)
              if (n != null && c?.ini != null) { video.current?.pause(); ir(Math.max(0, c.ini - 1)) }
              setCorte(n); setErroEd('')
            }} onIr={ir} erro={erroEd} onSalvar={(n, tr) => salvar(n, { transicao: tr ?? {} })} /> :
            <div className="md" ref={roteiroRef}>
              {ex.cenas.map((c) => editando?.n === c.n && editando.parte === 'direcao' ? (
                <EditarDirecao key={c.n} c={c} cenas={estilos.find((x) => x.id === estiloDe(ex))?.cenas.map((x): [string, string] => [x.id, x.nome])} erro={erroEd} onSalvar={(campos) => salvar(c.n, campos)} onCancelar={() => { setEditando(null); setErroEd('') }} />
              ) : (
                <div key={c.n} className={`md-bloco${c === atual ? ' md-agora' : ''}`} title="Duplo clique para editar"
                  onClick={() => c.ini != null && ir(c.ini)} onDoubleClick={() => { video.current?.pause(); setEditando({ n: c.n, parte: 'direcao' }) }}>
                  <p className="md-dir">[<b>{DISP[c.disposicao ?? ''] ?? c.disposicao}</b>{c.aparece ? `: ${c.aparece}` : ''}]</p>
                  <p className="md-fala"><span className="md-tempo">{(c.ini ?? 0).toFixed(1)}s:</span> “{c.fala}”</p>
                </div>
              ))}
            </div>}
          </section>
          {atual && (
            <section className="ex-trecho">
              <header>
                <h3>{atual.disposicao === 'full-ator' ? 'Full ator' : 'O insert'}</h3>
                <span className="quando">Trecho {atual.n}</span>
                {!(editando?.n === atual.n && editando.parte === 'enriquecimento') &&
                  <button className="btn-claro editar" onClick={() => { video.current?.pause(); setEditando({ n: atual.n, parte: 'enriquecimento' }) }}>Editar</button>}
              </header>
              {editando?.n === atual.n && editando.parte === 'enriquecimento' ? (
                <EditarEnriquecimento c={atual} erro={erroEd} onSalvar={(campos) => salvar(atual.n, campos)} onCancelar={() => { setEditando(null); setErroEd('') }} />
              ) : <>
              {atual.insert && atual.disposicao !== 'full-ator' && <p className="ex-edicao">{atual.insert}</p>}
              {extras(atual).length
                ? <dl className="ex-campos">{extras(atual, codCena(atual)).filter(([k]) => !(['Mídia usada', 'Motion usado', 'Preset'] as string[]).includes(k)).map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd>{k === 'Ref' ? <Cod c={v} nome={`trecho ${atual.n} de ${ex.nome}`} /> : v}</dd></Fragment>)}</dl>
                : <p className="ex-vazio">Só ele na câmera: nada entrou na tela.</p>}
              {!!atual.usado?.length && <div className="ex-usados">{atual.usado.map((u) => { const m = midia.get(u.codigo); return (
                <figure key={u.codigo} className={(m?.proporcao ?? 16 / 9) < 1 ? 'em-pe' : ''} style={{ ['--prop' as string]: m?.proporcao ?? 16 / 9 }}><Previa className="ex-midia" imagem={m?.imagem} video={m?.video} />
                  <figcaption>{m?.nome ?? u.nome ?? u.codigo} <Cod c={u.codigo} nome={m?.nome ?? u.nome} /></figcaption></figure>) })}</div>}
              {atual.preset && <div className="ex-preset"><CartaoPreset p={presets?.find((p) => p.codigo === atual.preset)} codigo={atual.preset}
                ator={atual.disposicao === 'dividida-50-50' ? 0.5 : atual.disposicao === 'dividida-70-30' ? 0.3 : 0} /></div>}
              </>}
            </section>
          )}
        </div>
        <div className="ex-linha">
          <div className="ex-rotulos"><span /><span>Cenas</span><span>Elementos</span><span>Fala</span></div>
          <div className="ex-rolagem" onWheel={(e) => { if (e.metaKey || e.ctrlKey) { e.preventDefault(); setZoom((z) => Math.min(40, Math.max(1, z * (e.deltaY < 0 ? 1.25 : 0.8)))) } }}>
            <div className="ex-pista" ref={pista} style={{ width: `${zoom * 100}%` }} onClick={buscar}>
              <div className="regua">{marcas.map((m) => <span key={m} style={{ left: pct(m) }}>{tempo(m)}</span>)}</div>
              <div className="faixa">
                {ex.cenas.map((c) => (
                  <span key={c.n} className={`ex-cena d-${c.disposicao}${c === atual ? ' ativo' : ''}`} style={{ left: pct(c.ini ?? 0), width: `calc(${pct((c.fim ?? 0) - (c.ini ?? 0))} - 2px)` }}
                    title={`${c.n} · ${DISP[c.disposicao ?? ''] ?? c.disposicao}${c.aparece ? ` · ${c.aparece}` : ''}`}>
                    {DISP[c.disposicao ?? ''] ?? c.disposicao}
                  </span>
                ))}
              </div>
              <div className="faixa">
                {(ex.elementos ?? []).map((e, i) => <span key={i} className="ex-el" style={{ left: pct(e.ini), width: `calc(${pct(e.fim - e.ini)} - 2px)` }} title={e.texto}>{e.texto}</span>)}
              </div>
              <div className="faixa ex-onda" title={palavras.find((w) => t >= w.inicio && t < w.fim)?.texto}>
                <Onda picos={picosEx} duracao={dur} n={Math.min(dur * 40, 1600) * zoom} />
              </div>
              <div className="agulha" style={{ left: pct(t) }} />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

// A aba Transições: a fala inteira em texto corrido, com uma marca em cada corte entre cenas. O seco (o padrão) é um
// traço discreto; a especial, um chip com o código, o nome e o motivo ("?" sem motivo). O clique numa marca leva o vídeo
// a ~1 s antes do corte e abre a escolha (Seco, as transições, o motivo), com a entrada que a análise escreveu como dica.
// O corte mais perto da agulha fica destacado. No pé, a lista dos motivos (adicionar, renomear, tirar).
function AbaTransicoes({ ex, t, atual, aberto, onAbrir, onIr, onSalvar, erro }: {
  ex: Exemplo; t: number; atual?: CenaEx; aberto: number | null; onAbrir: (n: number | null) => void; onIr: (s: number) => void
  onSalvar: (n: number, tr: Transicao | null) => Promise<void> | void; erro: string
}) {
  const tras = (useApi<{ codigo: string | null; id: string; nome?: string }[]>('transicoes').dados ?? []).filter((x) => x.codigo && x.id !== 'corte-seco')
  const [motivos, setMotivos] = useState<Motivo[]>(() => (cache.get('transicoes/motivos') as { motivos?: Motivo[] } | undefined)?.motivos ?? [])
  useEffect(() => { ler<{ motivos: Motivo[] }>('transicoes/motivos').then((d) => setMotivos(d.motivos)).catch(() => {}) }, [])
  const nomeTra = (c: string) => tras.find((x) => x.codigo === c)?.nome ?? c
  const nomeMot = (m: string | null) => (m ? motivos.find((x) => x.id === m)?.nome ?? m : '?')
  const caixa = useRef<HTMLDivElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null)
  // o corte da agulha: o que vem logo à frente (até ~1,2 s, como depois do clique numa marca), senão o mais perto dela
  const cortes = ex.cenas.slice(1)
  const proximo = cortes.find((c) => (c.ini ?? 0) >= t - 0.15)
  const agulha = proximo && (proximo.ini ?? 0) - t <= 1.2 ? proximo
    : cortes.reduce<CenaEx | undefined>((m, c) => (!m || Math.abs((c.ini ?? 0) - t) < Math.abs((m.ini ?? 0) - t) ? c : m), undefined)
  useEffect(() => { if (aberto == null) caixa.current?.querySelector('.tr-corte.agora')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }) }, [agulha?.n, aberto])
  // o clique fora fecha o popover
  useEffect(() => {
    if (aberto == null) return
    const fora = (e: MouseEvent) => { const el = e.target as HTMLElement; if (!pop.current?.contains(el) && !el.closest?.('.tr-corte')) onAbrir(null) }
    addEventListener('mousedown', fora); return () => removeEventListener('mousedown', fora)
  }, [aberto])
  const abrir = (c: CenaEx, el: HTMLElement) => {
    if (aberto === c.n) return onAbrir(null)
    const largura = caixa.current?.clientWidth ?? 400
    setPos({ x: Math.max(0, Math.min(el.offsetLeft, largura - 300)), y: el.offsetTop + el.offsetHeight + 6 })
    onAbrir(c.n)
  }
  const sel = aberto != null ? ex.cenas.find((c) => c.n === aberto) : undefined
  const especiais = cortes.filter((c) => c.transicao).length
  return (
    <div className="tr-aba" ref={caixa}>
      <p className="tr-densidade">{cortes.length} cortes · {especiais} {especiais === 1 ? 'especial' : 'especiais'}</p>
      <p className="tr-fala">
        {ex.cenas.map((c, i) => <Fragment key={c.n}>
          {i > 0 && <button className={`tr-corte${c.transicao ? ' especial' : ''}${c === agulha ? ' agora' : ''}${aberto === c.n ? ' aberto' : ''}`}
            title={c.transicao ? `${c.transicao.codigo} ${nomeTra(c.transicao.codigo)} · ${nomeMot(c.transicao.motivo)}` : `Corte seco (cena ${c.n})`}
            onClick={(e) => abrir(c, e.currentTarget)}>
            {c.transicao && <><b>{c.transicao.codigo}</b> {nomeTra(c.transicao.codigo)} <i>· {nomeMot(c.transicao.motivo)}</i></>}
          </button>}
          <span className={c === atual ? 'tr-agora' : undefined} onClick={() => c.ini != null && onIr(c.ini)}>{c.fala} </span>
        </Fragment>)}
      </p>
      {sel && pos && (
        <div className="tr-pop" ref={pop} style={{ left: pos.x, top: pos.y }}>
          <span className="tr-pop-topo">Entrada da cena {sel.n} <Cod c={ex.codigo ? `${ex.codigo}·p${sel.n}` : undefined} nome={`corte ${sel.n} de ${ex.nome}`} /></span>
          {sel.entrada && <p className="tr-dica">A análise viu: {sel.entrada}</p>}
          <ul className="tr-lista">
            <li className={!sel.transicao ? 'ativo' : ''} onClick={() => onSalvar(sel.n, null)}>Seco</li>
            {tras.map((x) => <li key={x.codigo} className={sel.transicao?.codigo === x.codigo ? 'ativo' : ''}
              onClick={() => onSalvar(sel.n, { codigo: x.codigo!, motivo: sel.transicao?.motivo ?? null })}><b>{x.codigo}</b> {x.nome}</li>)}
          </ul>
          {sel.transicao && <>
            <span className="tr-rotulo">Motivo</span>
            <div className="pilulas tr-motivos">{motivos.map((m) => <button key={m.id} className={sel.transicao?.motivo === m.id ? 'ativa' : ''}
              onClick={() => onSalvar(sel.n, { codigo: sel.transicao!.codigo, motivo: sel.transicao?.motivo === m.id ? null : m.id })}>{m.nome}</button>)}</div>
          </>}
          {erro && <p className="ed-erro">{erro}</p>}
        </div>
      )}
      <EditarMotivos motivos={motivos} onMotivos={setMotivos} />
    </div>
  )
}

const slug = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

// A lista dos motivos, num cantinho da aba: renomear (sai do campo e grava), tirar (×) e adicionar (Enter).
function EditarMotivos({ motivos, onMotivos }: { motivos: Motivo[]; onMotivos: (m: Motivo[]) => void }) {
  const [aberto, setAberto] = useState(false)
  const [novo, setNovo] = useState('')
  const [erro, setErro] = useState('')
  const gravar = (lista: Motivo[]) => fetch('/api/transicoes/motivos', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ motivos: lista }) })
    .then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.erro ?? `erro ${r.status}`); cache.set('transicoes/motivos', d); onMotivos(d.motivos); setErro('') })
    .catch((e) => setErro(String(e.message ?? e)))
  const adicionar = () => {
    const nome = novo.trim(), base = slug(nome)
    if (!nome || !base) return
    let id = base
    for (let k = 2; motivos.some((m) => m.id === id); k++) id = `${base}-${k}`
    gravar([...motivos, { id, nome }]).then(() => setNovo(''))
  }
  if (!aberto) return <button className="tr-motivos-btn" onClick={() => setAberto(true)}>Motivos ({motivos.length})</button>
  return (
    <div className="tr-motivos-ed">
      <span className="tr-rotulo">Motivos <button className="tr-motivos-btn" onClick={() => setAberto(false)}>Fechar</button></span>
      {motivos.map((m) => (
        <div key={m.id} className="tr-motivo">
          <input className="campo" defaultValue={m.nome} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== m.nome) gravar(motivos.map((x) => (x.id === m.id ? { ...x, nome: v } : x))) }}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
          <small className="cod">{m.id}</small>
          <button className="icone-btn" title="Tirar o motivo (os cortes marcados com ele guardam o id)" onClick={() => gravar(motivos.filter((x) => x.id !== m.id))}><Icone nome="fechar" /></button>
        </div>
      ))}
      <div className="tr-motivo">
        <input className="campo" value={novo} placeholder="Novo motivo" onChange={(e) => setNovo(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && adicionar()} />
        <button className="btn-claro" disabled={!novo.trim()} onClick={adicionar}>Adicionar</button>
      </div>
      {erro && <p className="ed-erro">{erro}</p>}
    </div>
  )
}

// Mandar um vídeo para as Referências: o nome e a categoria; o servidor grava e decupa em segundo plano (o cartão mostra o andamento).
function ModalEnviar({ arquivo, categoria, estilos, estilo, onFechar, onEnviado }: { arquivo: File; categoria: string; estilos: Estilo[]; estilo?: string; onFechar: () => void; onEnviado: () => void }) {
  const [nome, setNome] = useState(arquivo.name.replace(/\.[^.]+$/, ''))
  const [cat, setCat] = useState(CATEGORIAS.includes(categoria) ? categoria : 'Reels')
  const [est, setEst] = useState(estilo ?? 'facecam')
  const [progresso, setProgresso] = useState<number | null>(null)
  const [erro, setErro] = useState('')
  const mandar = () => {
    const x = new XMLHttpRequest()
    x.open('POST', `/api/referencias/enviar?${new URLSearchParams({ nome, categoria: cat, estilo: est, arquivo: arquivo.name })}`)
    x.setRequestHeader('Content-Type', 'application/octet-stream')
    x.upload.onprogress = (e) => e.lengthComputable && setProgresso(e.loaded / e.total)
    x.onload = () => { if (x.status < 300) onEnviado(); else { setProgresso(null); setErro(JSON.parse(x.responseText || '{}').erro ?? `erro ${x.status}`) } }
    x.onerror = () => { setProgresso(null); setErro('O servidor não respondeu.') }
    setProgresso(0)
    x.send(arquivo)
  }
  return (
    <div className="modal-fundo" onClick={progresso === null ? onFechar : undefined}>
      <div className="painel modal-enviar" onClick={(e) => e.stopPropagation()}>
        <h2>Decupar um vídeo</h2>
        <p className="sub">{arquivo.name} · {(arquivo.size / 1e6).toFixed(0)} MB</p>
        <label className="rotulo">Nome</label>
        <input className="campo" value={nome} onChange={(e) => setNome(e.target.value)} autoFocus />
        <label className="rotulo">Categoria</label>
        <div className="pilulas">{CATEGORIAS.map((c) => <button key={c} className={`pilula${c === cat ? ' ativa' : ''}`} onClick={() => setCat(c)}>{rotulo(c)}</button>)}</div>
        <label className="rotulo">Estilo</label>
        <div className="pilulas">{estilos.map((x) => <button key={x.id} className={x.id === est ? 'ativa' : ''} onClick={() => setEst(x.id)}>{x.nome}</button>)}</div>
        {erro && <p className="erro">{erro}</p>}
        <div className="botoes">
          <button className="btn-claro" disabled={progresso !== null} onClick={onFechar}>Cancelar</button>
          <button className="btn-preto" disabled={progresso !== null || !nome.trim()} onClick={mandar}>
            {progresso === null ? 'Decupar' : `Enviando ${Math.round(progresso * 100)}%`}</button>
        </div>
      </div>
    </div>
  )
}

// Clicar fora de uma edição salva (se nada mudou, só fecha); o Esc cancela.
function useForaSalva(salvar: () => void, cancelar: () => void) {
  const ref = useRef<HTMLDivElement>(null)
  const atual = useRef({ salvar, cancelar })
  atual.current = { salvar, cancelar }
  useEffect(() => {
    const fora = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) atual.current.salvar() }
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); atual.current.cancelar() } }
    addEventListener('mousedown', fora); addEventListener('keydown', tecla, true)
    return () => { removeEventListener('mousedown', fora); removeEventListener('keydown', tecla, true) }
  }, [])
  return ref
}

// A direção de uma cena, editável: a disposição e o "o que inserir".
function EditarDirecao({ c, cenas, erro, onSalvar, onCancelar }: { c: CenaEx; cenas?: [string, string][]; erro: string; onSalvar: (campos: Record<string, unknown>) => void; onCancelar: () => void }) {
  const [disp, setDisp] = useState(c.disposicao ?? 'full-ator')
  const [aparece, setAparece] = useState(c.aparece ?? '')
  const mandar = () => (disp === (c.disposicao ?? 'full-ator') && aparece === (c.aparece ?? '') ? onCancelar() : onSalvar({ disposicao: disp, aparece }))
  const ref = useForaSalva(mandar, onCancelar)
  return (
    <div className="md-bloco md-editando" ref={ref}>
      <select className="campo" value={disp} onChange={(e) => setDisp(e.target.value)}>
        {(cenas ?? Object.entries(DISP)).concat(!cenas || cenas.some(([id]) => id === disp) ? [] : [[disp, DISP[disp] ?? disp]]).map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}
      </select>
      <textarea className="campo" rows={4} value={aparece} onChange={(e) => setAparece(e.target.value)} placeholder="O que inserir: o tipo de insert que cabe aqui e por quê" autoFocus />
      <p className="md-fala"><span className="md-tempo">{(c.ini ?? 0).toFixed(1)}s:</span> “{c.fala}”</p>
      {erro && <p className="ed-erro">{erro}</p>}
      <div className="ed-botoes"><button className="btn-claro" onClick={onCancelar}>Cancelar</button>
        <button className="btn-preto" onClick={mandar}>Salvar</button></div>
    </div>
  )
}

// O enriquecimento de uma cena, editável: a mídia ou o motion (códigos), o que aparece, o preset, a entrada, o destaque,
// os sons e o texto na tela (um por linha).
function EditarEnriquecimento({ c, erro, onSalvar, onCancelar }: { c: CenaEx; erro: string; onSalvar: (campos: Record<string, unknown>) => void; onCancelar: () => void }) {
  const [v, setV] = useState({
    midia: [...(c.midias ?? []), ...(c.motion ? [c.motion] : [])].join(', '), insert: c.insert ?? '', preset: c.preset ?? '',
    mostra: c.mostra ?? '',
  })
  const campo = (k: keyof typeof v, rotulo: string, longo?: boolean, dica?: string) => (
    <label className="ed-campo"><span>{rotulo}</span>
      {longo ? <textarea className="campo" rows={k === 'insert' ? 6 : 3} value={v[k]} placeholder={dica} onChange={(e) => setV({ ...v, [k]: e.target.value })} />
        : <input className="campo" value={v[k]} placeholder={dica} onChange={(e) => setV({ ...v, [k]: e.target.value })} />}
    </label>
  )
  const inicial = useRef(v)
  const mandar = () => {
    if (JSON.stringify(v) === JSON.stringify(inicial.current)) return onCancelar()
    const cods = v.midia.split(/[,\s]+/).map((x) => x.trim().toUpperCase()).filter(Boolean)
    const motion = cods.find((x) => x.startsWith('MOT-'))
    onSalvar({ midias: cods.filter((x) => !x.startsWith('MOT-')), motion: motion ?? '', insert: v.insert, preset: v.preset.trim().toUpperCase(),
      ...(v.mostra !== (c.mostra ?? '') ? { mostra: v.mostra } : {}) })
  }
  const ref = useForaSalva(mandar, onCancelar)
  return (
    <div className="ed-enriquecimento" ref={ref}>
      {campo('midia', 'Mídia usada', false, 'BAN-733, MOT-01…')}
      {campo('insert', 'O insert', true)}
      {campo('preset', 'Preset', false, 'PRE-11')}
      <label className="ed-campo"><span>Mostra</span><select className="campo" value={v.mostra} onChange={(e) => setV({ ...v, mostra: e.target.value })}>
        <option value="">—</option>{Object.entries(MOSTRA).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
      {erro && <p className="ed-erro">{erro}</p>}
      <div className="ed-botoes"><button className="btn-claro" onClick={onCancelar}>Cancelar</button>
        <button className="btn-preto" onClick={mandar}>Salvar</button></div>
    </div>
  )
}
