import { useEffect, useRef, useState } from 'react'
import { segundos, type MidiaBanco } from './Biblioteca'

// Os trechos de um vídeo do banco, no modal (do 18/19: inserts/EditorVideo.tsx e app/trechos.js): o vídeo, a linha do
// tempo com a tira de quadros e os trechos por cima, e a lista. Arrastar no vazio cria um trecho; arrastar o trecho o
// move; as alças ajustam as pontas. I / O marcam entrada e saída, espaço toca (com um trecho escolhido e o vídeo parado,
// toca só ele), ← → um quadro (Shift: 1 s), Delete tira. Nada vai para o disco até "Salvar trechos": cada trecho salvo
// vira um item do banco com o código do vídeo e um sufixo (BAN-074.15); o que se tira vai para a Lixeira.

const QUADRO = 1 / 30
const MIN = 0.2 // como o MIN_TRECHO do servidor
const q = (t: number) => Math.round(t / QUADRO) * QUADRO
type T = { codigo: string | null; nome: string; inicio: number; fim: number; orig?: string }
const intervalo = (url?: string | null): [number, number] => { const t = /#t=([\d.]+),([\d.]+)/.exec(url ?? ''); return t ? [Number(t[1]), Number(t[2])] : [0, 0] }
const assinatura = (t: T) => `${t.nome}|${t.inicio.toFixed(3)}|${t.fim.toFixed(3)}`

async function enviar(metodo: string, caminho: string, corpo: unknown) {
  const r = await fetch(`/api/${caminho}`, { method: metodo, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.erro ?? `O servidor respondeu ${r.status}`)
  return j
}

export default function Trechos({ m, todas, onSalvo }: { m: MidiaBanco; todas: MidiaBanco[]; onSalvo: () => void }) {
  const dur = m.duracao ?? 0
  const v = useRef<HTMLVideoElement>(null)
  const faixa = useRef<HTMLDivElement>(null)
  const inicial = () => todas.filter((x) => x.pai === m.id).map((x) => { const [a, b] = intervalo(x.url); const t = { codigo: x.codigo, nome: x.nome ?? x.codigo, inicio: a, fim: b }; return { ...t, orig: assinatura(t) } }).sort((a, b) => a.inicio - b.inicio)
  const [lista, setLista] = useState<T[]>(inicial)
  const [tirados, setTirados] = useState<T[]>([])
  const [sel, setSel] = useState(-1)
  const [agora, setAgora] = useState(0)
  const [tocando, setTocando] = useState(false)
  const [entrada, setEntrada] = useState<number | null>(null)
  const [novo, setNovo] = useState<[number, number] | null>(null)
  const [tira, setTira] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const parar = useRef<number | null>(null)
  const mudou = tirados.length > 0 || lista.some((t) => !t.codigo || assinatura(t) !== t.orig)

  useEffect(() => { fetch(`/api/banco/${m.codigo}/tira`).then((r) => (r.ok ? r.json() : null)).then((j) => j?.url && setTira(j.url)).catch(() => {}) }, [m.codigo])
  useEffect(() => {
    let id = 0
    const tique = () => {
      const x = v.current
      if (x) {
        setAgora(x.currentTime); setTocando(!x.paused)
        if (parar.current != null && x.currentTime >= parar.current) { x.pause(); parar.current = null }
      }
      id = requestAnimationFrame(tique)
    }
    id = requestAnimationFrame(tique)
    return () => cancelAnimationFrame(id)
  }, [])

  const pc = (t: number) => `${(Math.max(0, Math.min(1, t / Math.max(dur, 0.001))) * 100).toFixed(3)}%`
  const emT = (x: number) => { const r = faixa.current!.getBoundingClientRect(); return q(Math.max(0, Math.min(1, (x - r.left) / r.width)) * dur) }
  const buscar = (t: number) => { if (v.current) v.current.currentTime = t }
  const criar = (a: number, b: number) => {
    const ini = q(Math.max(0, Math.min(a, b))), fim = q(Math.min(dur, Math.max(a, b)))
    if (fim - ini < MIN) return
    setLista((l) => { const n = [...l, { codigo: null, nome: `${m.nome ?? m.codigo} · trecho ${l.length + 1}`, inicio: ini, fim }]; setSel(n.length - 1); return n })
  }
  const tocarTrecho = (k: number) => { const t = lista[k]; setSel(k); buscar(t.inicio); parar.current = t.fim; void v.current?.play() }
  const tirar = (k: number) => { const t = lista[k]; if (t.codigo) setTirados((x) => [...x, t]); setLista((l) => l.filter((_, i) => i !== k)); setSel(-1) }
  const alternar = () => { const x = v.current; if (!x) return; if (!x.paused) return x.pause(); if (sel >= 0 && parar.current == null) return tocarTrecho(sel); void x.play() }
  const mudar = (k: number, f: (t: T) => T) => setLista((l) => l.map((t, i) => (i === k ? f(t) : t)))

  // arrastar: no vazio cria; no trecho move; na alça ajusta a ponta (os movimentos seguem a janela inteira)
  const segue = (mover: (e: PointerEvent) => void, soltar?: () => void) => {
    const s = () => { removeEventListener('pointermove', mover); removeEventListener('pointerup', s); soltar?.() }
    addEventListener('pointermove', mover); addEventListener('pointerup', s)
  }
  const naFaixa = (e: React.PointerEvent) => {
    e.preventDefault()
    const x0 = e.clientX
    const caixa = (e.target as HTMLElement).closest<HTMLElement>('.tr-trecho')
    if (caixa) {
      const k = Number(caixa.dataset.k), lado = (e.target as HTMLElement).dataset.alca
      const { inicio: i0, fim: f0 } = lista[k]
      setSel(k)
      segue((ev) => {
        const t = emT(ev.clientX)
        mudar(k, (x) => lado === 'a' ? { ...x, inicio: Math.min(t, x.fim - MIN) } : lado === 'b' ? { ...x, fim: Math.max(t, x.inicio + MIN) }
          : (() => { const d = f0 - i0, ini = q(Math.max(0, Math.min(i0 + t - emT(x0), dur - d))); return { ...x, inicio: ini, fim: ini + d } })())
        buscar(lado === 'b' ? t : lado === 'a' ? t : q(Math.max(0, Math.min(i0 + t - emT(x0), dur))))
      })
      return
    }
    const a = emT(x0)
    let b = a, criando = false
    buscar(a); setSel(-1)
    segue((ev) => { criando ||= Math.abs(ev.clientX - x0) >= 6; b = emT(ev.clientX); if (criando) setNovo([Math.min(a, b), Math.max(a, b)]); buscar(b) },
      () => { setNovo(null); if (criando) criar(a, b) })
  }

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.('input, textarea')) return
      const x = v.current
      if (!x) return
      if (e.key === ' ') alternar()
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { x.pause(); buscar(q(Math.max(0, Math.min(dur, x.currentTime + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 : QUADRO))))) }
      else if (e.key === 'i' || e.key === 'I') setEntrada(q(x.currentTime))
      else if ((e.key === 'o' || e.key === 'O') && entrada != null) { criar(entrada, x.currentTime); setEntrada(null) }
      else if ((e.key === 'Delete' || e.key === 'Backspace') && sel >= 0) tirar(sel)
      else return
      e.preventDefault(); e.stopPropagation()
    }
    addEventListener('keydown', tecla, true)
    return () => removeEventListener('keydown', tecla, true)
  })

  const salvar = async () => {
    setSalvando(true); setErro('')
    const erros: string[] = []
    try {
      if (tirados.length) {
        const r = await enviar('POST', 'banco/apagar', { codigos: tirados.map((t) => t.codigo) })
        for (const x of r.recusados ?? []) erros.push(`${x.codigo}: ${x.motivo}`)
      }
      // na ordem da linha do tempo: os códigos novos seguem a ordem dos trechos no vídeo
      for (const t of [...lista].sort((a, b) => a.inicio - b.inicio)) {
        const corpo = { nome: t.nome.trim() || undefined, inicio: +t.inicio.toFixed(3), fim: +t.fim.toFixed(3) }
        try {
          if (!t.codigo) await enviar('POST', `banco/${m.codigo}/trechos`, corpo)
          else if (assinatura(t) !== t.orig) await enviar('PATCH', `banco/${t.codigo}`, corpo)
        } catch (x) { erros.push(`${t.nome}: ${(x as Error).message}`) }
      }
    } catch (x) { erros.push((x as Error).message) }
    setSalvando(false)
    if (erros.length) setErro(erros.join(' · '))
    else { setTirados([]); onSalvo() }
  }

  const passo = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300].find((p) => dur / p <= 12) ?? 600
  return (
    <div className="tr">
      <video ref={v} src={(m.url ?? '').split('#')[0]} poster={m.miniatura ?? undefined} playsInline preload="auto" muted onClick={alternar} />
      <div className="tr-controles">
        <button className="tr-tocar" onClick={alternar} title="Tocar / pausar (Espaço)">{tocando ? '❚❚' : '▶'}</button>
        <span className="tr-tempo"><b>{segundos(agora)}</b> / {segundos(dur)}</span>
        <span className="tr-dica">{entrada != null ? `entrada em ${segundos(entrada)} · O fecha` : 'arraste na faixa para criar · I / O · ← → um quadro'}</span>
      </div>
      <div className="tr-linha">
        <div className="tr-regua" onPointerDown={(e) => { buscar(emT(e.clientX)); segue((ev) => buscar(emT(ev.clientX))) }}>
          {Array.from({ length: Math.floor(dur / passo) + 1 }, (_, k) => <span key={k} style={{ left: pc(k * passo) }}>{segundos(k * passo)}</span>)}
        </div>
        <div className="tr-faixa" ref={faixa} onPointerDown={naFaixa} style={tira ? { backgroundImage: `url('${tira}')` } : undefined}>
          {novo && <i className="tr-novo" style={{ left: pc(novo[0]), width: `calc(${pc(novo[1])} - ${pc(novo[0])})` }} />}
          {lista.map((t, k) => (
            <div key={k} data-k={k} className={`tr-trecho${k === sel ? ' sel' : ''}`} style={{ left: pc(t.inicio), width: `calc(${pc(t.fim)} - ${pc(t.inicio)})` }}>
              <i className="tr-alca" data-alca="a" /><span>{k + 1}</span><i className="tr-alca" data-alca="b" />
            </div>
          ))}
          <i className="tr-agulha" style={{ left: pc(agora) }} />
        </div>
      </div>
      <div className="tr-lista">
        {lista.length === 0 && <span className="tr-dica">Nenhum trecho ainda: arraste na faixa para marcar um.</span>}
        {lista.map((t, k) => (
          <div key={k} className={`tr-item${k === sel ? ' sel' : ''}`} onClick={() => { setSel(k); buscar(t.inicio) }}>
            <b>{k + 1}</b>
            <input value={t.nome} onChange={(e) => mudar(k, (x) => ({ ...x, nome: e.target.value }))} aria-label={`Nome do trecho ${k + 1}`} />
            <small>{t.codigo ?? 'novo'} · {segundos(t.fim - t.inicio)}</small>
            <button onClick={(e) => { e.stopPropagation(); tocarTrecho(k) }} title="Tocar só o trecho">▶</button>
            <button onClick={(e) => { e.stopPropagation(); tirar(k) }} title="Tirar o trecho (vai para a Lixeira ao salvar)">✕</button>
          </div>
        ))}
      </div>
      <div className="tr-pe">
        {erro && <span className="tr-erro">{erro}</span>}
        <button className="tr-salvar" disabled={!mudou || salvando} onClick={salvar}>{salvando ? 'Salvando…' : 'Salvar trechos'}</button>
      </div>
    </div>
  )
}
