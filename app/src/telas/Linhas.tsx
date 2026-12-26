import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import Icone from '../Icone'
import { useApi } from '../api'
import { tempo, type Cena, type Comentario, type Dados, type Palavra, type PalavraBruta } from '../projeto'
import { escala } from '../tema'

// As duas linhas do tempo verticais do Editor, as do 18 (o tempo corre de cima para baixo):
// · LinhaBruto (Pré-processamento): o bruto inteiro, com a régua, a onda, a barra de cada palavra, as palavras e os
//   cortes (compactos numa linha de 34 px, ou abertos no tempo real). "Cortar trecho" arrasta sobre a onda e tira as
//   palavras do trecho; o ✕ de um corte devolve as palavras dele. A agulha é o tempo do bruto.
// · LinhaCenas (Direção): o vídeo editado, com a fala, as cenas (a troca entre duas se arrasta e gruda no começo de uma
//   palavra) e os comentários.

export type Clipe = Dados['clipes'][number]
// antes/depois: os clipes vizinhos (as pontas do corte são o fim de um e o começo do outro)
export type Corte = { n: number; ini: number; fim: number; palavras: PalavraBruta[]; antes?: Clipe; depois?: Clipe }
export type Selecao = { palavra: string } | { corte: number } | null

const ALT_COMPACTO = 34
const ALT_PALAVRA = 17
const X_ONDA = 50, L_ONDA = 80, X_BARRA = 136, X_PALAVRAS = 150
const fmt = (s: number, casas = 1) => s.toFixed(casas).replace('.', ',')

/** Os cortes do bruto: os buracos entre os clipes (antes do 1º e depois do último, só se passam de 50 ms). */
export function cortesDoBruto(clipes: Clipe[], trans: PalavraBruta[], dur: number): Corte[] {
  const cs = [...clipes].sort((a, b) => a.inicio - b.inicio)
  const buracos: [number, number, Clipe?, Clipe?][] = []
  let ant = 0, antC: Clipe | undefined
  cs.forEach((c, i) => {
    if (c.inicio - ant > (i === 0 ? 0.05 : 0.001)) buracos.push([ant, c.inicio, antC, c])
    if (c.fim >= ant) { ant = c.fim; antC = c }
  })
  if (dur - ant > 0.05) buracos.push([ant, dur, antC, undefined])
  // as palavras de cada buraco por dois ponteiros (os buracos e as palavras em ordem): um filter por buraco eram
  // 500 × 13 mil comparações numa VSL, a cada recarga
  const meio = (w: PalavraBruta) => (w.inicio + w.fim) / 2
  const ws = trans.every((w, i) => i === 0 || meio(trans[i - 1]) <= meio(w)) ? trans : [...trans].sort((a, b) => meio(a) - meio(b))
  let j = 0
  return buracos.map(([ini, fim, antes, depois], k) => {
    while (j < ws.length && meio(ws[j]) < ini) j++
    const palavras: PalavraBruta[] = []
    for (let i = j; i < ws.length && meio(ws[i]) <= fim; i++) if (!ws[i].fica) palavras.push(ws[i])
    return { n: k + 1, ini, fim, palavras, antes, depois }
  })
}

/** Do bruto para o vídeo editado (num corte, o começo do trecho seguinte) e de volta. */
export function mapas(clipes: Clipe[]) {
  const cs = [...clipes].sort((a, b) => a.inicio - b.inicio)
  const fator = (c: Clipe) => (c.fim_saida - c.ini) / Math.max(c.fim - c.inicio, 1e-6)
  return {
    naSaida(tb: number) {
      for (const c of cs) {
        if (tb < c.inicio) return c.ini
        if (tb < c.fim) return c.ini + (tb - c.inicio) * fator(c)
      }
      return cs.length ? cs[cs.length - 1].fim_saida : 0
    },
    noBruto(t: number) {
      const c = cs.find((x) => t >= x.ini && t < x.fim_saida) ?? cs[cs.length - 1]
      return c ? c.inicio + Math.min(t - c.ini, c.fim_saida - c.ini) / fator(c) : t
    },
  }
}

type Trecho = { t0: number; t1: number; y0: number; y1: number; compacto: boolean }

function trechos(cortes: Corte[], dur: number, px: number, abertos: Set<number>): Trecho[] {
  const out: Trecho[] = []
  let t = 0, y = 0
  const por = (t1: number, compacto: boolean) => {
    const h = compacto ? ALT_COMPACTO : (t1 - t) * px
    out.push({ t0: t, t1, y0: y, y1: y + h, compacto })
    t = t1; y += h
  }
  for (const c of cortes) {
    if (c.ini > t) por(c.ini, false)
    por(c.fim, !abertos.has(c.n))
  }
  if (dur > t) por(dur, false)
  return out
}

function medidas(tr: Trecho[]) {
  // o 1º trecho com t < t1 (ou yy < y1), por busca binária: chamado para cada palavra a cada render, o find linear sobre
  // ~1.000 trechos de uma VSL pesava
  const achar = (k: 't1' | 'y1', v: number) => {
    let a = 0, b = tr.length
    while (a < b) { const meio = (a + b) >> 1; if (v < tr[meio][k]) b = meio; else a = meio + 1 }
    return tr[a] ?? tr[tr.length - 1]
  }
  const y = (t: number) => {
    const s = achar('t1', t)
    if (!s) return 0
    const f = Math.max(0, Math.min(1, (t - s.t0) / Math.max(s.t1 - s.t0, 1e-6)))
    return s.y0 + f * (s.y1 - s.y0)
  }
  const t = (yy: number) => {
    const s = achar('y1', yy)
    if (!s) return 0
    const f = Math.max(0, Math.min(1, (yy - s.y0) / Math.max(s.y1 - s.y0, 1e-6)))
    return s.t0 + f * (s.t1 - s.t0)
  }
  return { y, t, total: tr.length ? tr[tr.length - 1].y1 : 0 }
}

function passoDaRegua(px: number) {
  return [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60].find((p) => p * px >= 44) ?? 60
}

type PropsBruto = {
  trans: PalavraBruta[]; clipes: Clipe[]; duracao: number; picos: { por_segundo: number; picos: number[] } | null
  t: number; tocando: boolean; sel: Selecao; travado: boolean
  onSel: (s: Selecao) => void; onIr: (t: number) => void; onCortar: (ini: string, fim: string) => void; onDevolver: (c: Corte) => void
  /** Um trecho sem palavra (s do bruto): corta o silêncio. `pausas`: os já cortados à mão (o ✕ do corte os devolve). */
  onCortarPausa: (ini: number, fim: number) => void; pausas: [number, number][]
  cortando: boolean; setCortando: (v: boolean) => void; onRoteiro: () => void
  /** Acerta à mão uma ponta de corte: o começo do clipe que começa na palavra, ou o fim do que termina nela. */
  onBorda: (palavra: string, lado: 'inicio' | 'fim', t: number) => void
  /** Devolve ao vídeo as palavras de `ini` a `fim` (a ponta de um corte arrastada para dentro dele). */
  onManter: (ini: string, fim: string) => void
  onAtalhos: () => void
  bordas?: Record<string, { t: number; auto: number }>
}

// a ponta de um corte sendo movida (arrasto ou setas): `t` é onde vai cair, `orig` de onde saiu
type Ponta = { chave: string; palavra: string; lado: 'inicio' | 'fim'; t: number; orig: number; min: number; max: number; linear: boolean; corte: [number, number]; solta?: boolean }

export function LinhaBruto(p: PropsBruto) {
  const { trans, clipes, duracao } = p
  const cortes = useMemo(() => cortesDoBruto(clipes, trans, duracao), [clipes, trans, duracao])
  const mapa = useMemo(() => mapas(clipes), [clipes])
  const [px, setPx] = useState(110)
  const [abertos, setAbertos] = useState<Set<number>>(new Set())
  const [faixa, setFaixa] = useState<[number, number] | null>(null)
  const rolagem = useRef<HTMLDivElement>(null)
  const tela = useRef<HTMLCanvasElement>(null)
  const [vista, setVista] = useState({ topo: 0, alto: 600 })
  const tr = useMemo(() => trechos(cortes, duracao, px, abertos), [cortes, duracao, px, abertos])
  const m = useMemo(() => medidas(tr), [tr])
  // as palavras que caem num corte fechado, de uma vez (cada uma testava todos os cortes, duas vezes por render)
  const compactos = useMemo(() => {
    const s = new Set<string>(), cs = cortes.filter((c) => !abertos.has(c.n)).sort((a, b) => a.ini - b.ini)
    let k = 0
    for (const w of trans) {
      const meio = (w.inicio + w.fim) / 2
      while (k < cs.length && cs[k].fim < meio) k++
      if (k < cs.length && meio >= cs[k].ini) s.add(w.id)
    }
    return s
  }, [cortes, abertos, trans])
  const tb = mapa.noBruto(p.t)
  // a agulha presa ao ponto do bruto: tirar ou devolver palavras antes dela muda o instante da saída daquele ponto, e ela
  // pulava para outra palavra (o “criar” virava “sistemas”). Quando os cortes mudam, ela volta ao mesmo ponto do bruto
  const antes = useRef({ clipes, tb })
  useEffect(() => {
    if (antes.current.clipes !== clipes && !p.tocando) {
      const novo = mapa.naSaida(antes.current.tb)
      if (Math.abs(novo - p.t) > 0.0005) p.onIr(novo)
    }
    antes.current = { clipes, tb }
  })
  const final = clipes.reduce((s, c) => s + (c.fim_saida - c.ini), 0)

  // a seleção de fora (a palavra cortada dentro de um corte compacto) abre o corte
  const selPalavra = p.sel && 'palavra' in p.sel ? trans.find((w) => w.id === (p.sel as { palavra: string }).palavra) : undefined
  useEffect(() => {
    if (!selPalavra || selPalavra.fica) return
    const c = cortes.find((x) => x.palavras.some((w) => w.id === selPalavra.id))
    if (c && !abertos.has(c.n)) setAbertos((a) => new Set(a).add(c.n))
  }, [selPalavra, cortes, abertos])

  // a agulha fica à vista, a ~30% do topo: ao abrir (vindo de outra etapa, no tempo em que estava) e sempre que ela sai da
  // vista, tocando ou não (antes só tocando: a linha abria no começo do bruto). O zoom não chama isto: ele guarda o que
  // está sob o cursor
  const mVivo = useRef(m)
  mVivo.current = m
  useLayoutEffect(() => {
    const el = rolagem.current
    if (!el) return
    const y = mVivo.current.y(tb)
    if (y < el.scrollTop + 20 || y > el.scrollTop + el.clientHeight * 0.8) el.scrollTop = y - el.clientHeight * 0.3
  }, [tb, p.tocando])

  // a vista (para desenhar só a onda visível)
  useLayoutEffect(() => {
    const el = rolagem.current
    if (!el) return
    const ler = () => setVista({ topo: el.scrollTop, alto: el.clientHeight })
    ler()
    el.addEventListener('scroll', ler)
    const ro = new ResizeObserver(ler)
    ro.observe(el)
    return () => { el.removeEventListener('scroll', ler); ro.disconnect() }
  }, [])

  // ⌘ + roda: zoom ancorado no cursor
  useEffect(() => {
    const el = rolagem.current
    if (!el) return
    const roda = (e: WheelEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return
      e.preventDefault()
      const r = el.getBoundingClientRect()
      const yCursor = (e.clientY - r.top) / escala()
      const tCursor = m.t(el.scrollTop + yCursor)
      const novo = Math.max(pxCaber(), Math.min(2000, px * Math.exp(-e.deltaY * 0.004)))
      setPx(novo)
      requestAnimationFrame(() => { el.scrollTop = medidas(trechos(cortes, duracao, novo, abertos)).y(tCursor) - yCursor })
    }
    el.addEventListener('wheel', roda, { passive: false })
    return () => el.removeEventListener('wheel', roda)
  })

  const pxCaber = () => {
    const alto = (rolagem.current?.clientHeight ?? 600) - 30
    const fixo = cortes.filter((c) => !abertos.has(c.n)).length * ALT_COMPACTO
    const prop = duracao - cortes.filter((c) => !abertos.has(c.n)).reduce((s, c) => s + c.fim - c.ini, 0)
    return Math.max(4, (alto - fixo) / Math.max(prop, 0.1))
  }

  // a onda: só as linhas visíveis, espelhada a partir do centro; escura onde fica, clara onde sai
  useEffect(() => {
    const cv = tela.current
    if (!cv) return
    const dpr = window.devicePixelRatio || 1
    cv.width = L_ONDA * dpr; cv.height = vista.alto * dpr
    const g = cv.getContext('2d')!
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.clearRect(0, 0, L_ONDA, vista.alto)
    if (!p.picos) return
    const { por_segundo: ps, picos } = p.picos
    const meio = L_ONDA / 2
    for (let y = 0; y < vista.alto; y++) {
      const yy = vista.topo + y
      const s = tr.find((x) => yy < x.y1)
      if (!s || s.compacto) continue
      const t0 = m.t(yy), t1 = m.t(yy + 1)
      let pico = 0
      for (let k = Math.floor(t0 * ps); k <= Math.max(Math.floor(t0 * ps), Math.floor(t1 * ps) - 1) && k < picos.length; k++) pico = Math.max(pico, picos[k] ?? 0)
      const cortado = cortes.some((c) => t0 >= c.ini && t0 < c.fim)
      g.fillStyle = cortado ? 'rgba(0,0,0,.16)' : '#3b3b3e'
      const w = (pico / 255) * (meio - 2)
      g.fillRect(meio - w, y, Math.max(1, w * 2), 1)
    }
  }, [vista, tr, m, p.picos, cortes])

  // clicar ou arrastar na faixa da régua e da onda: busca; com "Cortar trecho", escolhe o trecho
  const arrastar = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = rolagem.current!
    const r = el.getBoundingClientRect()
    const tDe = (ev: { clientY: number }) => m.t((ev.clientY - r.top) / escala() + el.scrollTop)
    const a = tDe(e)
    if (p.cortando) {
      setFaixa([a, a])
      const mover = (ev: PointerEvent) => setFaixa([a, tDe(ev)])
      const soltar = (ev: PointerEvent) => {
        removeEventListener('pointermove', mover); removeEventListener('pointerup', soltar)
        setFaixa(null)
        const [x, y] = [a, tDe(ev)].sort((u, v) => u - v)
        if (y - x < 0.02) return
        const ws = trans.filter((w) => w.fica && (w.inicio + w.fim) / 2 >= x && (w.inicio + w.fim) / 2 <= y)
        if (ws.length) p.onCortar(ws[0].id, ws[ws.length - 1].id)
        else p.onCortarPausa(x, y) // só silêncio: corta ele (no meio de um clipe, o clipe parte em dois)
      }
      addEventListener('pointermove', mover); addEventListener('pointerup', soltar)
      return
    }
    p.onIr(mapa.naSaida(a))
    const mover = (ev: PointerEvent) => p.onIr(mapa.naSaida(tDe(ev)))
    const soltar = () => { removeEventListener('pointermove', mover); removeEventListener('pointerup', soltar) }
    addEventListener('pointermove', mover); addEventListener('pointerup', soltar)
  }

  // as alças nas pontas de cada corte, como no 18: arrastar move a ponta (no corte compacto, no tempo real); focada,
  // ↑ ↓ andam 10 ms (⇧ 1 ms, ⌥ 50 ms) e o ajuste vai ao motor ~0,35 s depois do último toque
  const [ponta, setPonta] = useState<Ponta | null>(null)
  const envio = useRef<number | undefined>(undefined)
  // a ponta solta some quando os cortes mudam (o motor respondeu) ou, se ele recusou, em 4 s
  useEffect(() => { setPonta((x) => (x?.solta ? null : x)) }, [p.clipes])
  useEffect(() => {
    if (!ponta?.solta) return
    const k = window.setTimeout(() => setPonta(null), 4000)
    return () => clearTimeout(k)
  }, [ponta])
  // a ponta anda livre: passar do meio de uma palavra corta a palavra (ou, para dentro do corte, devolve); chegar a outro
  // corte junta os dois. Sem palavra atravessada, é o ajuste fino da ponta no silêncio (a borda)
  const pontasDo = (c: Corte, compacto: boolean) => [
    c.antes && { chave: `${c.antes.palavra_fim}:fim`, palavra: c.antes.palavra_fim, lado: 'fim' as const, t: c.ini, min: 0, max: c.fim, linear: compacto, corte: [c.ini, c.fim] },
    c.depois && { chave: `${c.depois.palavra_ini}:inicio`, palavra: c.depois.palavra_ini, lado: 'inicio' as const, t: c.fim, min: c.ini, max: p.duracao, linear: compacto, corte: [c.ini, c.fim] },
  ].filter(Boolean) as Omit<Ponta, 'orig'>[]
  // as palavras que a ponta atravessou: as que entram no corte (o meio delas passou a estar dentro) e as que saem dele
  const atravessadas = (x: Ponta) => {
    const [ini, fim] = x.corte
    const [a, b] = x.lado === 'fim' ? [x.t, fim] : [ini, x.t]
    const dentro = (w: PalavraBruta, i: number, f: number) => { const meio = (w.inicio + w.fim) / 2; return meio > i && meio < f }
    return { cortar: trans.filter((w) => dentro(w, a, b) && !dentro(w, ini, fim)), devolver: trans.filter((w) => dentro(w, ini, fim) && !dentro(w, a, b)) }
  }
  const enviar = (x: Ponta) => {
    if (Math.abs(x.t - x.orig) <= 0.0005) return
    const { cortar, devolver } = atravessadas(x)
    if (cortar.length) p.onCortar(cortar[0].id, cortar[cortar.length - 1].id)
    else if (devolver.length) p.onManter(devolver[0].id, devolver[devolver.length - 1].id)
    else p.onBorda(x.palavra, x.lado, x.t)
  }
  const pegar = (e: React.PointerEvent<HTMLElement>, a: Omit<Ponta, 'orig'>) => {
    e.stopPropagation(); e.preventDefault()
    const y0 = e.clientY
    let atual: Ponta = { ...a, orig: a.t }, moveu = false
    const mover = (ev: PointerEvent) => {
      const dy = (ev.clientY - y0) / escala()
      if (!moveu && Math.abs(dy) < 3) return
      moveu = true
      const t = a.linear ? a.t + dy / px : m.t(m.y(a.t) + dy)
      atual = { ...atual, t: Math.min(a.max, Math.max(a.min, t)) }
      setPonta(atual)
    }
    const soltar = () => {
      removeEventListener('pointermove', mover); removeEventListener('pointerup', soltar)
      // a ponta fica onde foi solta até os cortes novos chegarem (sem voltar ao lugar antigo e pular de novo)
      if (moveu) { setPonta({ ...atual, solta: true }); enviar(atual) } else setPonta(null)
    }
    addEventListener('pointermove', mover); addEventListener('pointerup', soltar)
  }
  const setas = (e: React.KeyboardEvent, a: Omit<Ponta, 'orig'>) => {
    const lado = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0
    if (!lado) return
    e.preventDefault(); e.stopPropagation()
    const base = ponta?.chave === a.chave ? ponta : { ...a, orig: a.t }
    const novo = { ...base, t: Math.min(a.max, Math.max(a.min, base.t + lado * (e.altKey ? 0.05 : e.shiftKey ? 0.001 : 0.01))) }
    setPonta(novo)
    clearTimeout(envio.current)
    envio.current = window.setTimeout(() => { setPonta({ ...novo, solta: true }); enviar(novo) }, 350)
  }
  // onde a ponta cai: dentro de uma palavra (o corte a atravessaria) ou entre palavras
  const ondeCai = (x: Ponta) => {
    const { cortar, devolver } = atravessadas(x)
    const lista = (ws: PalavraBruta[]) => `${ws.length} palavra${ws.length > 1 ? 's' : ''}: “${ws.map((w) => w.texto).join(' ').slice(0, 40)}”`
    if (cortar.length) return { texto: `corta ${lista(cortar)}`, aviso: false }
    if (devolver.length) return { texto: `devolve ${lista(devolver)}`, aviso: false }
    const w = trans.find((v) => x.t > v.inicio + 0.002 && x.t < v.fim - 0.002)
    return w ? { texto: `dentro de “${w.texto}”`, aviso: true } : { texto: 'entre palavras', aviso: false }
  }
  const bordas = p.bordas ?? {}

  const zoom = (f: number) => {
    const el = rolagem.current
    const tMeio = el ? m.t(el.scrollTop + el.clientHeight / 2) : 0
    const novo = Math.max(pxCaber(), Math.min(2000, px * f))
    setPx(novo)
    requestAnimationFrame(() => { if (el) el.scrollTop = medidas(trechos(cortes, duracao, novo, abertos)).y(tMeio) - el.clientHeight / 2 })
  }
  const alternar = (n: number) => setAbertos((a) => { const b = new Set(a); if (b.has(n)) b.delete(n); else b.add(n); return b })

  // a régua, as barras e as palavras (só as visíveis, com folga)
  const passo = passoDaRegua(px)
  const marcas: number[] = []
  for (let s = 0; s <= duracao; s += passo) marcas.push(+s.toFixed(3))
  const naVista = (y: number) => y > vista.topo - 200 && y < vista.topo + vista.alto + 200
  const emCompacto = (w: PalavraBruta) => compactos.has(w.id)
  const rotulos: { w: PalavraBruta; y: number }[] = []
  if (px >= 60) {
    let ultimo = -Infinity
    for (const w of trans) {
      if (emCompacto(w)) continue
      const y = Math.max(m.y(w.inicio) - 2, ultimo + ALT_PALAVRA)
      ultimo = y
      if (naVista(y)) rotulos.push({ w, y })
    }
  }
  const selCorte = p.sel && 'corte' in p.sel ? p.sel.corte : null
  const pausaManual = (c: Corte) => p.pausas.some(([a, b]) => a < c.fim + 0.005 && b > c.ini - 0.005)
  const tirarTodos = (c: Corte) => c.palavras.length > 0 || pausaManual(c)

  return (
    <section className="painel lv" data-surge>
      <header className="lv-topo">
        <div className="lv-linha">
          <span className="lv-resumo">Bruto {tempo(duracao)} → <b>{tempo(final)}</b> · {cortes.length} cortes</span>
          <span className="lv-zoom">
            <button title="Afastar" onClick={() => zoom(1 / 1.6)}>−</button>
            <button title="Aproximar" onClick={() => zoom(1.6)}>+</button>
            <button title="Caber o bruto todo" onClick={() => setPx(pxCaber())}><Icone nome="cheia" /></button>
            <button title="Atalhos" onClick={p.onAtalhos}>?</button>
          </span>
        </div>
        <div className="lv-linha">
          <button className={`btn-claro${p.cortando ? ' ligado' : ''}`} disabled={p.travado} onClick={() => p.setCortando(!p.cortando)}><Icone nome="corte" />Cortar trecho</button>
          <button className="btn-claro" onClick={p.onRoteiro}><Icone nome="texto" />Roteiro</button>
          <button className="btn-claro" disabled={!cortes.length} onClick={() => setAbertos(abertos.size ? new Set() : new Set(cortes.map((c) => c.n)))}>{abertos.size ? 'Compactar tudo' : 'Abrir tudo'}</button>
        </div>
        {p.cortando && <p className="lv-dica">Arraste sobre a onda para escolher o trecho a cortar. Esc sai.</p>}
        {px < 60 && <p className="lv-dica fraca">Aproxime (+ ou ⌘ + roda) para ver as palavras.</p>}
      </header>
      <div className="lv-corpo">
        <canvas ref={tela} className="lv-onda" style={{ left: X_ONDA, width: L_ONDA, height: vista.alto }} />
        <div className="lv-rolagem" ref={rolagem}>
          <div className="lv-conteudo" style={{ height: m.total + 40 }}>
            <div className={`lv-faixa${p.cortando ? ' cortando' : ''}`} style={{ width: X_BARRA + 8 }} onPointerDown={arrastar} />
            {marcas.filter((s) => naVista(m.y(s)) && !tr.find((x) => x.compacto && s > x.t0 && s < x.t1)).map((s) => (
              <span key={s} className="lv-marca" style={{ top: m.y(s) }}>{passo < 1 ? `${tempo(s)}${(s % 1).toFixed(2).slice(1).replace('.', ',')}` : tempo(s)}</span>
            ))}
            {trans.filter((w) => !emCompacto(w) && naVista(m.y(w.inicio))).map((w) => (
              <i key={w.id} className={`lv-barra${w.fica ? '' : ' fora'}`} style={{ top: m.y(w.inicio), height: Math.max(2, m.y(w.fim) - m.y(w.inicio)) }} />
            ))}
            {rotulos.map(({ w, y }) => (
              <button key={w.id} style={{ top: y, left: X_PALAVRAS }}
                className={`lv-palavra${w.fica ? '' : ' fora'}${tb >= w.inicio && tb < w.fim ? ' agora' : ''}${selPalavra?.id === w.id ? ' sel' : ''}`}
                title={`${w.id} · ${fmt(w.inicio, 3)} → ${fmt(w.fim, 3)} s (${Math.round((w.fim - w.inicio) * 1000)} ms)`}
                onClick={() => { p.onSel({ palavra: w.id }); p.onIr(mapa.naSaida(w.inicio)) }}>{w.texto}</button>
            ))}
            {cortes.map((c) => {
              const y0 = m.y(c.ini), y1 = m.y(c.fim)
              if (!naVista(y0) && !naVista(y1) && !(y0 < vista.topo && y1 > vista.topo)) return null
              const texto = c.palavras.map((w) => w.texto).join(' ')
              const acoes = (
                <span className="lv-acoes">
                  {tirarTodos(c) && <button title={c.palavras.length ? 'Devolver as palavras deste corte ao vídeo' : 'Devolver o silêncio cortado à mão'} disabled={p.travado} onClick={(e) => { e.stopPropagation(); p.onDevolver(c) }}><Icone nome="fechar" /></button>}
                  <button title={abertos.has(c.n) ? 'Compactar' : 'Abrir no tempo real'} onClick={(e) => { e.stopPropagation(); alternar(c.n) }}><Icone nome="seta" className={abertos.has(c.n) ? 'cima' : ''} /></button>
                </span>
              )
              return abertos.has(c.n)
                ? <div key={c.n} className={`lv-corte aberto${selCorte === c.n ? ' sel' : ''}`} style={{ top: y0, height: Math.max(2, y1 - y0) }}
                    onClick={() => { p.onSel({ corte: c.n }); p.onIr(mapa.naSaida(c.ini)) }}>
                    <span className="lv-chip"><Icone nome="corte" />{c.n} · −{fmt(c.fim - c.ini)} s{acoes}</span>
                  </div>
                : <div key={c.n} className={`lv-corte${selCorte === c.n ? ' sel' : ''}`} style={{ top: y0, height: ALT_COMPACTO }}
                    onClick={() => { p.onSel({ corte: c.n }); p.onIr(mapa.naSaida(c.ini)) }} onDoubleClick={() => alternar(c.n)}>
                    <Icone nome="corte" /><b>{c.n}</b><small>−{fmt(c.fim - c.ini)} s · {c.palavras.length ? `${c.palavras.length} pal.` : 'pausa'}</small>
                    {texto && <s>{texto}</s>}
                    {acoes}
                  </div>
            })}
            {cortes.flatMap((c) => {
              const compacto = !abertos.has(c.n)
              const y0 = m.y(c.ini), y1 = compacto ? y0 + ALT_COMPACTO : m.y(c.fim)
              if (!naVista(y0) && !naVista(y1)) return []
              return pontasDo(c, compacto).map((a) => {
                const mao = bordas[a.chave]
                return (
                  <span key={a.chave} className={`lv-alca${mao ? ' mao' : ''}`} style={{ top: a.lado === 'fim' ? y0 : y1 }} tabIndex={0} data-alca
                    title={`Arraste (ou ↑ ↓ com ela focada) para mover a ${a.lado === 'fim' ? 'entrada' : 'saída'} do corte ${c.n}: ${fmt(a.t, 3)} s${mao ? ` · o automático era ${fmt(mao.auto, 3)} s` : ''}`}
                    onPointerDown={(e) => !p.travado && pegar(e, a)} onKeyDown={(e) => !p.travado && setas(e, a)} onClick={(e) => e.stopPropagation()}><i /></span>
                )
              })
            })}
            {ponta && (() => {
              const onde = ondeCai(ponta)
              // no corte compacto, m.y(fim do corte) já é a borda de baixo da faixa (o trecho seguinte começa ali): somar a
              // altura da faixa de novo desenhava a linha 34 px abaixo de onde a ponta estava, e o corte caía antes da fala
              const y = ponta.linear ? m.y(ponta.orig) + (ponta.t - ponta.orig) * px : m.y(ponta.t)
              return <>
                <div className="lv-ponta-orig" style={{ top: m.y(ponta.orig) }} />
                <div className={`lv-ponta${onde.aviso ? ' aviso' : ''}`} style={{ top: y }}>
                  <span>{fmt(ponta.t, 3)} s · {ponta.t >= ponta.orig ? '+' : '−'}{Math.round(Math.abs(ponta.t - ponta.orig) * 1000)} ms · {onde.texto}</span>
                </div>
              </>
            })()}
            {faixa && <div className="lv-sel-faixa" style={{ top: m.y(Math.min(...faixa)), height: Math.abs(m.y(faixa[1]) - m.y(faixa[0])) }}><span>✂ −{fmt(Math.abs(faixa[1] - faixa[0]), 3)} s</span></div>}
            <div className="lv-agulha" style={{ top: m.y(tb) }}><span>{fmt(tb, 3)}</span></div>
          </div>
        </div>
        {!p.picos && <span className="lv-carregando">Carregando a onda…</span>}
      </div>
    </section>
  )
}

/** O roteiro dos cortes (o modal do 18): a transcrição em frases, com o que saiu riscado; clicar leva o vídeo à frase. */
export function Roteiro({ trans, onIr, onFechar }: { trans: PalavraBruta[]; onIr: (t: number) => void; onFechar: () => void }) {
  const frases: PalavraBruta[][] = []
  trans.forEach((w, i) => {
    const ant = trans[i - 1], f = frases[frases.length - 1]
    const quebra = !ant || /[.?!…]$/.test(ant.texto) || w.inicio - ant.fim >= 0.7 || (f.length > 18 && /,$/.test(ant.texto)) || f.length >= 35
    if (quebra) frases.push([])
    frases[frases.length - 1].push(w)
  })
  const ficam = trans.filter((w) => w.fica).length
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onFechar() } }
    addEventListener('keydown', esc, true)
    return () => removeEventListener('keydown', esc, true)
  }, [onFechar])
  return (
    <div className="modal-fundo" onClick={onFechar}>
      <div className="modal painel" onClick={(e) => e.stopPropagation()}>
        <header><h2>Roteiro dos cortes</h2><span className="sub">{ficam} palavras ficam · {trans.length - ficam} saíram</span><button className="icone-btn sem-fundo" onClick={onFechar}><Icone nome="fechar" /></button></header>
        <ul className="roteiro">
          {frases.map((f, i) => {
            const alvo = f.find((w) => w.t != null)?.t
            return (
              <li key={i} className={f.every((w) => !w.fica) ? 'toda-fora' : ''} onClick={() => { if (alvo != null) onIr(alvo); onFechar() }}>
                <span className="quando">{tempo(f[0].inicio)}</span>
                <span>{f.map((w) => <span key={w.id} className={w.fica ? '' : 'fora'}>{w.texto} </span>)}</span>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- a Direção

const X_FALA = 50, X_CENAS = 190, L_COMS = 30

type PropsCenas = {
  cenas: Cena[]; palavras: Palavra[]; comentarios: Comentario[]; duracao: number; t: number; tocando: boolean; atual?: Cena
  nomeDisp: (id: string) => string; travado: boolean
  onIr: (t: number) => void; onInicio: (n: number, palavra: string) => void
  /** Corta a cena `n` antes da palavra (o botão direito numa palavra da Direção): a de depois nasce na mesma disposição. */
  onDividir?: (n: number, palavra: string) => void
  /** Tira do vídeo as palavras de `a` a `b` (o trecho selecionado no roteiro da Direção). */
  onCortar?: (a: string, b: string) => void
  /** O nome de um código (mídia, motion, preset, transição, som), para o modo Completo. */
  nome?: (codigo: string) => string | undefined
}

// O roteiro da direção, no formato do criador: cada cena é "[Disposição: o que aparece]" e, embaixo, "0.1s: “a fala”"
// (o tempo é o começo da fala no vídeo cortado). No modo Completo, dentro dos colchetes entram também a mídia (ou o
// motion), o preset, a transição de entrada e os sons. Enquanto toca, a palavra que o ator diz marca-se uma a uma; só o
// bloco da cena atual recebe o tempo (os outros ficam parados).
const BlocoRoteiro = memo(function BlocoRoteiro({ c, ws, t, ativa, completo, nomeDisp, onIr, refAtiva, nome, onDividir }: {
  c: Cena; ws: Palavra[]; t: number; ativa: boolean; completo: boolean; nomeDisp: (id: string) => string
  onIr: (t: number) => void; refAtiva?: React.Ref<HTMLDivElement>; nome?: (codigo: string) => string | undefined
  onDividir?: (n: number, palavra: string) => void
}) {
  const ef = c.efetiva ?? c
  const op = c.opcoes?.[c.escolhida ?? 0]
  const texto = (id: string) => ws.find((w) => w.id === id)?.texto ?? id
  const extras: [string, string][] = []
  if (completo) {
    const nm = (cod: string) => { const n = nome?.(cod); return n ? `${n} (${cod})` : cod }
    const aj = ((c.encaixe as { ajustes?: Record<string, unknown> } | undefined)?.ajustes ?? {})
    if (op?.midias?.length) extras.push(['Mídia usada', op.midias.map(nm).join(', ')])
    else if (op?.motion) extras.push(['Motion usado', nm(op.motion) + (op.campos && Object.keys(op.campos).length ? ` (${Object.entries(op.campos).map(([k, v]) => `${k}: ${v}`).join(', ')})` : '')])
    else if (ef.disposicao !== 'full-ator') extras.push(['Mídia usada', 'nenhuma'])
    if (typeof aj.cheio === 'boolean') extras.push(['Mostrar', aj.cheio ? 'tela cheia' : 'em card'])
    if (typeof aj.proporcao === 'number') extras.push(['O insert ocupa', `${Math.round(aj.proporcao * 100)}%`])
    const pad = (c as { encaixe_linha?: { padrao?: string } }).encaixe_linha?.padrao
    if (op?.midias?.length && aj.cheio !== true && (c.encaixe?.preset || pad)) extras.push(['Preset', c.encaixe?.preset ? nm(c.encaixe.preset) : `${nm(pad!)}, o padrão`])
    if (c.enriquecimento?.entrada) extras.push(['Transição de entrada', nm(c.enriquecimento.entrada)])
    for (const s of c.enriquecimento?.sons ?? []) extras.push(['Som', `${nm(s.som)} em “${texto(s.palavra)}”`])
    extras.push(['Duração', `${(c.fim - c.ini).toFixed(1).replace('.', ',')} s`])
  }
  return (
    <div ref={refAtiva} className={`rd-bloco${ativa ? ' ativa' : ''}${t >= c.fim ? ' passou' : ''}`} onClick={() => { if (getSelection()?.isCollapsed !== false) onIr(c.ini + 0.001) }}>
      <p className="rd-dir">[<b>{nomeDisp(ef.disposicao)}</b>{ef.aparece ? `: ${ef.aparece}` : ''}
        {extras.map(([k, v]) => <span key={k + v} className="rd-extra"><br />{k}: <code>{v}</code></span>)}]
        {c.autor === 'criador' && <i className="sua" title="Mudada por você" />}
      </p>
      <p className="rd-fala"><span className="rd-tempo">{(ws[0]?.ini ?? c.ini).toFixed(1)}s:</span> “{ws.map((w, i) => (
        <Fragment key={w.id}>{i > 0 && ' '}<span data-w={w.id} className={`${t >= w.ini && t < w.fim ? 'agora' : t >= w.fim ? 'dita' : ''}${onDividir && i > 0 ? ' cortavel' : ''}`}
          title={onDividir && i > 0 ? `Botão direito: cortar a cena antes de “${w.texto}”` : undefined}
          onClick={(e) => { e.stopPropagation(); if (getSelection()?.isCollapsed !== false) onIr(w.ini + 0.001) }}
          onContextMenu={onDividir && i > 0 ? (e) => { e.preventDefault(); e.stopPropagation(); onDividir(c.n, w.id) } : undefined}>{w.texto}</span></Fragment>
      ))}”</p>
    </div>
  )
})

// a transição especial que entra numa cena (o seco, o padrão, não leva chip): o código e o motivo, na troca entre cenas
function useChipEntrada() {
  const motivos = useApi<{ motivos: { id: string; nome: string }[] }>('transicoes/motivos').dados?.motivos ?? []
  return (c: Cena, style?: React.CSSProperties) => {
    const cod = c.efetiva?.entrada
    if (!cod) return null
    const m = (c.enriquecimento as { entrada_motivo?: string }).entrada_motivo
    const nome = m ? motivos.find((x) => x.id === m)?.nome ?? m : null
    return <span className="ld-tra" style={style} title={`Entrada da cena ${c.n}: ${cod}${nome ? ` · ${nome}` : ' (sem motivo)'}`}><b>{cod}</b>{nome && ` · ${nome}`}</span>
  }
}

function RoteiroCenas(p: PropsCenas & { completo: boolean }) {
  const chip = useChipEntrada()
  const lista = useRef<HTMLDivElement>(null)
  const ativa = useRef<HTMLDivElement>(null)
  const porCena = useMemo(() => p.cenas.map((c) => p.palavras.filter((w) => w.ini >= c.ini - 1e-4 && w.ini < c.fim - 1e-4)), [p.cenas, p.palavras])
  // o dividir sempre a mesma função: o do Editor nasce a cada render, e um prop novo tira o memo dos 500 blocos (tocando,
  // a lista toda se redesenhava ~12 vezes por segundo)
  const dividirRef = useRef(p.onDividir)
  dividirRef.current = p.onDividir
  const dividir = useCallback((n: number, w: string) => dividirRef.current?.(n, w), [])
  const n = p.atual?.n
  // cortar um trecho: selecione as palavras com o mouse (pode passar de uma cena para outra); aparece o botão Cortar em
  // cima da seleção, e Delete ou Backspace também corta. As palavras saem do vídeo (o ↶ do topo desfaz)
  const [trecho, setTrecho] = useState<{ a: string; b: string; n: number; x: number; y: number } | null>(null)
  const marcar = () => {
    const s = getSelection(), box = lista.current
    if (!p.onCortar || p.travado || !s || s.isCollapsed || !s.rangeCount || !box) { setTrecho(null); return }
    const r = s.getRangeAt(0)
    const ws = [...box.querySelectorAll<HTMLElement>('[data-w]')].filter((el) => r.intersectsNode(el.firstChild ?? el))
    if (!ws.length) { setTrecho(null); return }
    const q = r.getBoundingClientRect(), b = box.getBoundingClientRect(), k = escala()
    setTrecho({ a: ws[0].dataset.w!, b: ws[ws.length - 1].dataset.w!, n: ws.length, x: (q.left + q.width / 2 - b.left) / k, y: (q.top - b.top) / k + box.scrollTop })
  }
  const cortar = useCallback(() => {
    if (!trecho) return
    p.onCortar?.(trecho.a, trecho.b); getSelection()?.removeAllRanges(); setTrecho(null)
  }, [trecho, p])
  useEffect(() => {
    if (!trecho) return
    const tecla = (e: KeyboardEvent) => {
      if ((e.key === 'Delete' || e.key === 'Backspace') && !(e.target as HTMLElement).closest('input, textarea, [contenteditable]')) { e.preventDefault(); e.stopPropagation(); cortar() }
      if (e.key === 'Escape') { getSelection()?.removeAllRanges(); setTrecho(null) }
    }
    const mudou = () => { if (getSelection()?.isCollapsed !== false) setTrecho(null) }
    addEventListener('keydown', tecla, true); document.addEventListener('selectionchange', mudou)
    return () => { removeEventListener('keydown', tecla, true); document.removeEventListener('selectionchange', mudou) }
  }, [trecho, cortar])
  // a cena atual fica à vista (um quarto abaixo do topo), rolando suave quando a cena troca; ao abrir a lista, vai direto
  // (rolar desde o topo até a cena atual, a cada troca de aba, era só espera)
  const abriu = useRef(false)
  useEffect(() => {
    const el = ativa.current, box = lista.current
    if (!el || !box) return
    const r = el.getBoundingClientRect(), b = box.getBoundingClientRect()
    const direto = !abriu.current
    abriu.current = true
    if (direto || r.top < b.top + 8 || r.bottom > b.bottom - 8 || p.tocando) box.scrollTo({ top: box.scrollTop + (r.top - b.top - b.height * 0.25) / escala(), behavior: direto ? 'instant' : 'smooth' })
  }, [n, p.tocando])
  return (
    <div className="rd-lista" ref={lista} onMouseUp={() => setTimeout(marcar, 0)}>
      {trecho && <button className="rd-cortar" style={{ left: trecho.x, top: trecho.y }} onMouseDown={(e) => e.preventDefault()} onClick={cortar}
        title="Tirar estas palavras do vídeo (Delete)"><Icone nome="corte" />Cortar {trecho.n} {trecho.n === 1 ? 'palavra' : 'palavras'}</button>}
      {p.cenas.map((c, i) => {
        const at = c.n === n
        const tc = at ? p.t : p.t >= c.fim ? Infinity : -1
        return <Fragment key={c.n}>{i > 0 && chip(c)}
          <BlocoRoteiro c={c} ws={porCena[i]} t={tc} ativa={at} completo={p.completo} nomeDisp={p.nomeDisp} onIr={p.onIr} refAtiva={at ? ativa : undefined} nome={p.nome} onDividir={p.travado || !p.onDividir ? undefined : dividir} /></Fragment>
      })}
    </div>
  )
}

/** A direção do vídeo numa janela (o botão "Ver direção" do Inserts): só a direção, ou completa (a mídia, o preset, os
 *  sons, a entrada e quanto dura cada cena). Clicar numa cena leva a agulha para ela. */
export function JanelaDirecao(p: Pick<PropsCenas, 'cenas' | 'palavras' | 't' | 'tocando' | 'atual' | 'nomeDisp' | 'onIr' | 'nome'> & { onFechar: () => void }) {
  const [completo, setCompleto] = useState(() => localStorage.getItem('direcao.janela') !== 'roteiro')
  const [copiado, setCopiado] = useState(false)
  const { onFechar } = p
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onFechar() } }
    addEventListener('keydown', esc, true)
    return () => removeEventListener('keydown', esc, true)
  }, [onFechar])
  const modo = (c: boolean) => { setCompleto(c); localStorage.setItem('direcao.janela', c ? 'completo' : 'roteiro') }
  // o texto no formato do criador, para colar no chat
  const copiar = () => {
    const txt = p.cenas.map((c) => {
      const ef = c.efetiva ?? c
      const ws = p.palavras.filter((w) => w.ini >= c.ini - 1e-4 && w.ini < c.fim - 1e-4)
      return `[${p.nomeDisp(ef.disposicao)}${ef.aparece ? `: ${ef.aparece}` : ''}]\n${(ws[0]?.ini ?? c.ini).toFixed(1)}s: “${ws.map((w) => w.texto).join(' ')}”`
    }).join('\n\n')
    navigator.clipboard?.writeText(txt); setCopiado(true); setTimeout(() => setCopiado(false), 1400)
  }
  return (
    <div className="modal-fundo" onClick={onFechar}>
      <div className="modal painel janela-direcao" onClick={(e) => e.stopPropagation()}>
        <header>
          <h2>Direção</h2>
          <span className="seg-abas">
            <button className={completo ? '' : 'ativo'} onClick={() => modo(false)}>Só a direção</button>
            <button className={completo ? 'ativo' : ''} onClick={() => modo(true)}>Completa</button>
          </span>
          <span className="estica" />
          <button className="btn-claro" onClick={copiar}>{copiado ? 'Copiado ✓' : 'Copiar'}</button>
          <button className="icone-btn sem-fundo" title="Fechar (Esc)" onClick={onFechar}><Icone nome="fechar" /></button>
        </header>
        <RoteiroCenas {...p} comentarios={[]} duracao={0} travado onInicio={() => {}} completo={completo} onIr={p.onIr} />
      </div>
    </div>
  )
}

export function LinhaCenas(p: PropsCenas) {
  const chip = useChipEntrada()
  const [modo, setModo] = useState<'roteiro' | 'completo' | 'linha'>(() => { const m = localStorage.getItem('direcao.modo'); return m === 'linha' || m === 'completo' ? m : 'roteiro' })
  useEffect(() => { localStorage.setItem('direcao.modo', modo) }, [modo])
  const [px, setPx] = useState(60)
  const rolagem = useRef<HTMLDivElement>(null)
  const [arrasto, setArrasto] = useState<{ n: number; t: number } | null>(null)
  const y = (s: number) => s * px
  const total = y(p.duracao)

  // a agulha à vista: ao abrir e sempre que ela sai da vista, tocando ou não (como na linha do bruto)
  useLayoutEffect(() => {
    const el = rolagem.current
    if (!el) return
    const yy = y(p.t)
    if (yy < el.scrollTop + 20 || yy > el.scrollTop + el.clientHeight * 0.8) el.scrollTop = yy - el.clientHeight * 0.3
  }, [p.t, p.tocando]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const el = rolagem.current
    if (!el) return
    const roda = (e: WheelEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return
      e.preventDefault()
      const r = el.getBoundingClientRect()
      const yc = (e.clientY - r.top) / escala(), tc = (el.scrollTop + yc) / px
      const novo = Math.max(8, Math.min(600, px * Math.exp(-e.deltaY * 0.004)))
      setPx(novo)
      requestAnimationFrame(() => { el.scrollTop = tc * novo - yc })
    }
    el.addEventListener('wheel', roda, { passive: false })
    return () => el.removeEventListener('wheel', roda)
  })

  const tDe = (ev: { clientY: number }) => {
    const el = rolagem.current!
    return Math.max(0, Math.min(p.duracao, ((ev.clientY - el.getBoundingClientRect().top) / escala() + el.scrollTop) / px))
  }
  // a troca entre duas cenas: arrasta e gruda no começo da palavra mais perto (entre o começo da anterior e o fim desta)
  const pegarBorda = (e: React.PointerEvent, c: Cena) => {
    e.stopPropagation()
    if (p.travado) return
    const ant = p.cenas[c.n - 2]
    const validas = p.palavras.filter((w) => w.ini > ant.ini + 0.01 && w.ini < c.fim - 0.01)
    const perto = (t: number) => validas.reduce((a, w) => (Math.abs(w.ini - t) < Math.abs(a.ini - t) ? w : a), validas[0])
    let alvo: Palavra | undefined
    const mover = (ev: PointerEvent) => { alvo = perto(tDe(ev)); if (alvo) setArrasto({ n: c.n, t: alvo.ini }) }
    const soltar = () => {
      removeEventListener('pointermove', mover); removeEventListener('pointerup', soltar)
      setArrasto(null)
      if (alvo && alvo.id !== c.palavras[0]) p.onInicio(c.n, alvo.id)
    }
    addEventListener('pointermove', mover); addEventListener('pointerup', soltar)
  }

  const passo = passoDaRegua(px)
  const marcas: number[] = []
  for (let s = 0; s <= p.duracao; s += passo) marcas.push(+s.toFixed(3))
  // a fala corre em linhas: uma palavra entra na linha de cima enquanto cabe e começa antes da linha seguinte
  const linhas: { y: number; ws: Palavra[]; larg: number }[] = []
  if (px >= 30) {
    const LARG = X_CENAS - X_FALA - 22
    for (const w of p.palavras) {
      const lw = w.texto.length * 6.3 + 4
      const ult = linhas[linhas.length - 1]
      if (ult && y(w.ini) - 2 < ult.y + ALT_PALAVRA && ult.larg + lw <= LARG) { ult.ws.push(w); ult.larg += lw }
      else linhas.push({ y: Math.max(y(w.ini) - 2, ult ? ult.y + ALT_PALAVRA : -Infinity), ws: [w], larg: lw })
    }
  }
  const palavraArrasto = arrasto && p.palavras.find((w) => Math.abs(w.ini - arrasto.t) < 1e-4)

  return (
    <section className="painel lv" data-surge>
      <header className="lv-topo">
        <div className="lv-linha">
          <span className="lv-resumo">{p.cenas.length} cenas · <b>{tempo(p.duracao)}</b></span>
          <span className="rd-modo">
            <button className={modo === 'roteiro' ? 'ativo' : ''} onClick={() => setModo('roteiro')} title="Só a disposição, o que aparece e a fala">Direção</button>
            <button className={modo === 'completo' ? 'ativo' : ''} onClick={() => setModo('completo')} title="Com a mídia, o preset, a entrada e os sons">Completo</button>
            <button className={modo === 'linha' ? 'ativo' : ''} onClick={() => setModo('linha')}>Linha</button>
          </span>
          {modo === 'linha' && <span className="lv-zoom">
            <button title="Afastar" onClick={() => setPx((x) => Math.max(8, x / 1.4))}>−</button>
            <button title="Aproximar" onClick={() => setPx((x) => Math.min(600, x * 1.4))}>+</button>
            <button title="Caber o vídeo todo" onClick={() => setPx(Math.max(8, ((rolagem.current?.clientHeight ?? 600) - 30) / Math.max(p.duracao, 1)))}><Icone nome="cheia" /></button>
          </span>}
        </div>
        {modo === 'linha' && <div className="lv-colunas"><span style={{ left: X_FALA }}>Fala</span><span style={{ left: X_CENAS }}>Cenas</span><span style={{ right: 8 }}><Icone nome="comentario" /></span></div>}
      </header>
      {modo !== 'linha' ? <RoteiroCenas {...p} completo={modo === 'completo'} /> : <div className="lv-corpo">
        <div className="lv-rolagem" ref={rolagem}>
          <div className="lv-conteudo" style={{ height: total + 40 }} onPointerDown={(e) => { p.onIr(tDe(e)) }}>
            {marcas.map((s) => <span key={s} className="lv-marca" style={{ top: y(s) }}>{tempo(s)}</span>)}
            {linhas.map((l) => (
              <span key={l.ws[0].id} className="ld-fala" style={{ top: l.y, left: X_FALA, width: X_CENAS - X_FALA - 18 }}>
                {l.ws.map((w) => <span key={w.id} className={p.t >= w.ini && p.t < w.fim ? 'agora' : ''}>{w.texto} </span>)}
              </span>
            ))}
            {p.palavras.map((w) => <i key={w.id} className="lv-barra" style={{ top: y(w.ini), height: Math.max(2, y(w.fim) - y(w.ini)), left: X_CENAS - 12 }} />)}
            {p.cenas.map((c) => {
              const h = y(c.fim) - y(c.ini)
              const ef = c.efetiva ?? c
              return (
                <div key={c.n} className={`ld-cena d-${ef.disposicao}${c.n === p.atual?.n ? ' ativa' : ''}`} style={{ top: y(c.ini) + 1, height: Math.max(3, h - 2), left: X_CENAS, right: L_COMS + 8 }}
                  onPointerDown={(e) => { e.stopPropagation(); p.onIr(c.ini) }} title={`${c.n} · ${p.nomeDisp(ef.disposicao)}${ef.aparece ? ` · ${ef.aparece}` : ''}\n${c.fala}`}>
                  {h >= 16 && <b><span className="ld-num">{c.n}</span>{p.nomeDisp(ef.disposicao)}{c.autor === 'criador' && <i className="sua" title="Mudada por você" />}</b>}
                  {h >= 34 && ef.aparece && <small>{ef.aparece}</small>}
                  {h >= 52 && ef.aparece && <em>{ef.aparece}</em>}
                </div>
              )
            })}
            {p.cenas.slice(1).map((c) => (
              <span key={c.n} className="ld-borda" style={{ top: y(c.ini) - 5, left: X_CENAS, right: L_COMS + 8 }} onPointerDown={(e) => pegarBorda(e, c)} title="Arraste para mover a troca de cena" />
            ))}
            {p.cenas.slice(1).map((c) => <Fragment key={`t${c.n}`}>{chip(c, { position: 'absolute', top: y(c.ini) - 9, right: L_COMS + 14 })}</Fragment>)}
            {p.comentarios.map((k) => (
              <button key={k.id} className={`ld-com${k.resolvido ? ' feito' : ''}${k.andamento && !k.resolvido ? ' editando' : ''}`} style={{ top: y(k.t) - 8, right: 8 }}
                title={k.andamento && !k.resolvido ? `Claude editando · ${k.texto}` : k.texto}
                onPointerDown={(e) => { e.stopPropagation(); p.onIr(k.t) }}>{k.andamento && !k.resolvido ? <i className="girando" /> : <Icone nome="comentario" />}</button>
            ))}
            {arrasto && <div className="ld-guia" style={{ top: y(arrasto.t) }}><span>{fmt(arrasto.t, 2)} s · “{palavraArrasto?.texto ?? ''}”</span></div>}
            <div className="lv-agulha" style={{ top: y(p.t) }}><span>{fmt(p.t, 2)}</span></div>
          </div>
        </div>
      </div>}
    </section>
  )
}
