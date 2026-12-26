import { useEffect, useRef, useState, type ReactNode } from 'react'
import { segundos, LinkUso, type MidiaBanco } from './Biblioteca'

// O recorte (motor/banco.py): cada trecho pode levar também uma região do quadro, escolhida por proporção (Livre, 9:16,
// 4:5, 1:1, 16:9) numa caixa por cima do vídeo (arrastar move; o canto ajusta o tamanho). Sem arquivo novo: a prévia e a
// exportação aplicam a região. "Vídeo inteiro" cria um trecho do começo ao fim, para só recortar; numa imagem, só o
// recorte. "Aparar" regrava o original só com o trecho escolhido (o antigo vai para a Lixeira; os trechos se rebaseiam).

// Os trechos de um vídeo do banco, no modal (do 18/19: inserts/EditorVideo.tsx e app/trechos.js): o vídeo, a linha do
// tempo com a tira de quadros e os trechos por cima, e a lista. Arrastar no vazio cria um trecho; arrastar o trecho o
// move; as alças ajustam as pontas. I / O marcam entrada e saída, espaço toca (com um trecho escolhido e o vídeo parado,
// toca só ele), ← → um quadro (Shift: 1 s), Delete tira. Nada vai para o disco até "Salvar trechos": cada trecho salvo
// vira um item do banco com o código do vídeo e um sufixo (BAN-074.15); o que se tira vai para a Lixeira.

const QUADRO = 1 / 30
const MIN = 0.2 // como o MIN_TRECHO do servidor
const q = (t: number) => Math.round(t / QUADRO) * QUADRO
type R = { x: number; y: number; w: number; h: number }
type T = { codigo: string | null; nome: string; inicio: number; fim: number; recorte: R | null; proporcao: string | null; orig?: string; usar?: boolean }
type Item = MidiaBanco & { recorte?: R | null; proporcao?: string | null }
const PROPS: [string, number | null][] = [['livre', null], ['9:16', 9 / 16], ['4:5', 4 / 5], ['1:1', 1], ['16:9', 16 / 9]]
const intervalo = (url?: string | null, dur = 0): [number, number] => { const t = /#t=([\d.]+),([\d.]+)/.exec(url ?? ''); return t ? [Number(t[1]), Number(t[2])] : [0, dur] }
const assinatura = (t: T) => `${t.nome}|${t.inicio.toFixed(3)}|${t.fim.toFixed(3)}|${t.recorte ? Object.values(t.recorte).map((v) => v.toFixed(4)).join(',') : '-'}`
const limitar = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
/** O maior retângulo na proporção `a` (largura ÷ altura, em px) dentro do quadro `fonte` (W ÷ H), centrado. */
function maior(a: number, fonte: number): R {
  const [w, h] = a < fonte ? [a / fonte, 1] : [1, fonte / a]
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h }
}

async function enviar(metodo: string, caminho: string, corpo: unknown) {
  const r = await fetch(`/api/${caminho}`, { method: metodo, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.erro ?? `O servidor respondeu ${r.status}`)
  return j
}

/** `usar` (dentro de um insert, como no 18): cada trecho ganha uma caixa para marcar (vêm marcados os `marcados`, e os
 *  novos), e o botão vira "Usar N trechos": salva o que mudou e devolve os códigos marcados, na ordem do vídeo. */
export type UsarTrechos = { marcados: string[]; onUsar: (codigos: string[]) => void }

/** `cabeca` e `info` (o modal do Banco, no desenho do 18): o vídeo à esquerda, com os controles; à direita o nome, os
 *  trechos e os dados; a faixa embaixo, na largura toda. `destaque`: o código do trecho clicado no Banco, que já abre
 *  escolhido (em amarelo) e com o vídeo no começo dele. */
export default function Trechos({ m, todas, onSalvo, usar, destaque, cabeca, info }: { m: MidiaBanco; todas: MidiaBanco[]; onSalvo: () => void; usar?: UsarTrechos; destaque?: string; cabeca?: ReactNode; info?: ReactNode }) {
  const imagem = m.tipo === 'imagem'
  const dur = imagem ? 0 : m.duracao ?? 0
  const fonte = (m.largura ?? 16) / (m.altura ?? 9)
  const v = useRef<HTMLVideoElement>(null)
  const faixa = useRef<HTMLDivElement>(null)
  const quadro = useRef<HTMLDivElement>(null)
  const inicial = () => (todas as Item[]).filter((x) => x.pai === m.id).map((x) => { const [a, b] = intervalo(x.url, dur); const t: T = { codigo: x.codigo, nome: x.nome ?? x.codigo, inicio: a, fim: b, recorte: x.recorte ?? null, proporcao: x.proporcao ?? null, usar: !!usar?.marcados.includes(x.codigo) }; return { ...t, orig: assinatura(t) } }).sort((a, b) => a.inicio - b.inicio)
  const [lista, setLista] = useState<T[]>(inicial)
  const [tirados, setTirados] = useState<T[]>([])
  const [sel, setSel] = useState(() => destaque ? inicial().findIndex((t) => t.codigo === destaque) : -1)
  const primeira = useRef(true)
  const raiz = useRef<HTMLDivElement>(null)
  useEffect(() => { raiz.current?.querySelector('.tr-item.sel')?.scrollIntoView({ block: 'nearest' }) }, [])
  const [agora, setAgora] = useState(0)
  const [tocando, setTocando] = useState(false)
  const [entrada, setEntrada] = useState<number | null>(null)
  const [novo, setNovo] = useState<[number, number] | null>(null)
  const [tira, setTira] = useState<string | null>(null)
  const [salvando, setSalvando] = useState(false)
  const [erro, setErro] = useState('')
  const parar = useRef<number | null>(null)
  const mudou = tirados.length > 0 || lista.some((t) => !t.codigo || assinatura(t) !== t.orig)
  const [aviso, setAviso] = useState('')
  // o banco relido (depois de salvar ou aparar): a lista volta a ser a do servidor, se não há nada por salvar
  const salvo = useRef(false)
  const montado = useRef(false)
  const selRef = useRef(sel); selRef.current = sel
  useEffect(() => { if (!montado.current) { montado.current = true; return } if (!mudou || salvo.current) { salvo.current = false; setLista((l) => { const marc = new Set(l.filter((t) => t.usar && t.codigo).map((t) => t.codigo)); const cod = l[selRef.current]?.codigo; const n = inicial().map((t) => (marc.has(t.codigo) ? { ...t, usar: true } : t)); setSel(cod ? n.findIndex((t) => t.codigo === cod) : -1); return n }) } }, [todas]) // eslint-disable-line react-hooks/exhaustive-deps
  const versao = `v=${m.duracao ?? 0}` // o original aparado muda a duração: o navegador não reaproveita o vídeo velho

  useEffect(() => { if (imagem) return; fetch(`/api/banco/${m.codigo}/tira`).then((r) => (r.ok ? r.json() : null)).then((j) => j?.url && setTira(j.url)).catch(() => {}) }, [m.codigo, m.duracao, imagem])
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
    setLista((l) => { const n = [...l, { codigo: null, nome: `${m.nome ?? m.codigo} · trecho ${l.length + 1}`, inicio: ini, fim, recorte: null, proporcao: null, usar: !!usar }]; setSel(n.length - 1); return n })
  }
  // uma saída nova do quadro inteiro (o vídeo do começo ao fim, ou a imagem), já com o recorte 1:1 para ajustar
  const inteiro = () => setLista((l) => { const n = [...l, { codigo: null, nome: `${m.nome ?? m.codigo} · recorte ${l.length + 1}`, inicio: 0, fim: dur, recorte: maior(1, fonte), proporcao: '1:1', usar: !!usar }]; setSel(n.length - 1); return n })
  const proporcao = (k: number, p: string | null) => mudar(k, (x) => {
    if (!p) return { ...x, recorte: null, proporcao: null }
    const a = PROPS.find(([n]) => n === p)?.[1]
    return { ...x, proporcao: p, recorte: a ? maior(a, fonte) : x.recorte ?? { x: 0.1, y: 0.1, w: 0.8, h: 0.8 } }
  })
  // arrastar a caixa do recorte: no meio move; no canto de baixo à direita, o tamanho (na proporção, se não for Livre)
  const naCaixa = (e: React.PointerEvent) => {
    if (sel < 0 || !lista[sel]?.recorte) return
    e.preventDefault(); e.stopPropagation()
    const caixa = quadro.current!.getBoundingClientRect()
    const r0 = lista[sel].recorte!, x0 = e.clientX, y0 = e.clientY, canto = (e.target as HTMLElement).dataset.canto
    const a = PROPS.find(([n]) => n === lista[sel].proporcao)?.[1] ?? null
    const k = sel
    segue((ev) => {
      const dx = (ev.clientX - x0) / caixa.width, dy = (ev.clientY - y0) / caixa.height
      mudar(k, (t) => {
        if (!canto) return { ...t, recorte: { ...r0, x: limitar(r0.x + dx, 0, 1 - r0.w), y: limitar(r0.y + dy, 0, 1 - r0.h) } }
        let w = limitar(r0.w + dx, 0.05, 1 - r0.x), h = limitar(r0.h + dy, 0.05, 1 - r0.y)
        if (a) { h = (w * fonte) / a; if (r0.y + h > 1) { h = 1 - r0.y; w = (h * a) / fonte } }
        return { ...t, recorte: { ...r0, w, h } }
      })
    })
  }
  // aparar: o original só com o trecho escolhido; primeiro pergunta ao servidor o que mudaria (recusa se algo cai fora)
  const aparar = async () => {
    const t = lista[sel]
    if (!t) return
    setErro(''); setAviso('')
    try {
      const prev = await enviar('POST', `banco/${m.codigo}/aparar`, { inicio: +t.inicio.toFixed(3), fim: +t.fim.toFixed(3) })
      if (!confirm(`Aparar ${m.codigo} em ${segundos(t.inicio)} → ${segundos(t.fim)}?\nO original é regravado só com esse intervalo (o de hoje vai para a Lixeira) e ${prev.trechos_rebaseados} trecho(s) se ajustam.`)) return
      setSalvando(true)
      const r = await enviar('POST', `banco/${m.codigo}/aparar`, { inicio: +t.inicio.toFixed(3), fim: +t.fim.toFixed(3), executar: true })
      setLista((l) => l.filter((_, i) => i !== sel || l[i].codigo)); setSel(-1)
      setAviso(`Aparado: ${(r.antes / 1e6).toFixed(0)} MB → ${(r.depois / 1e6).toFixed(0)} MB`)
      salvo.current = true
      onSalvo()
    } catch (x) { setErro((x as Error).message) }
    setSalvando(false)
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

  // salva e devolve os códigos dos trechos marcados (os novos ganham o código no salvar), na ordem do vídeo
  const salvar = async (eUsar = false) => {
    setSalvando(true); setErro('')
    const erros: string[] = []
    const usados: string[] = []
    try {
      if (tirados.length) {
        const r = await enviar('POST', 'banco/apagar', { codigos: tirados.map((t) => t.codigo) })
        for (const x of r.recusados ?? []) erros.push(`${x.codigo}: ${x.motivo}`)
      }
      // na ordem da linha do tempo: os códigos novos seguem a ordem dos trechos no vídeo
      for (const t of [...lista].sort((a, b) => a.inicio - b.inicio)) {
        const recorte = t.recorte ? { x: +t.recorte.x.toFixed(4), y: +t.recorte.y.toFixed(4), w: +t.recorte.w.toFixed(4), h: +t.recorte.h.toFixed(4), proporcao: t.proporcao ?? 'livre' } : null
        const corpo = imagem ? { nome: t.nome.trim() || undefined, recorte } : { nome: t.nome.trim() || undefined, inicio: +t.inicio.toFixed(3), fim: +t.fim.toFixed(3), recorte }
        try {
          let cod = t.codigo
          if (!t.codigo) cod = (await enviar('POST', `banco/${m.codigo}/trechos`, corpo)).codigo
          else if (assinatura(t) !== t.orig) await enviar('PATCH', `banco/${t.codigo}`, corpo)
          if (t.usar && cod) usados.push(cod)
        } catch (x) { erros.push(`${t.nome}: ${(x as Error).message}`) }
      }
    } catch (x) { erros.push((x as Error).message) }
    setSalvando(false)
    if (erros.length) setErro(erros.join(' · '))
    else { setTirados([]); salvo.current = true; onSalvo(); if (eUsar && usados.length) usar?.onUsar(usados) }
  }
  const nUsar = lista.filter((t) => t.usar).length

  const passo = [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300].find((p) => dur / p <= 12) ?? 600
  const atual = sel >= 0 ? lista[sel] : null
  const rc = atual?.recorte
  const pPalco = (
      <div className="tr-palco">
        <div className="tr-quadro" ref={quadro} style={{ ['--a' as string]: fonte }}>
          {imagem
            ? <img src={m.url ?? m.miniatura ?? ''} alt="" />
            : <video ref={v} src={`${(m.url ?? '').split('#')[0]}?${versao}`} poster={m.miniatura ?? undefined} playsInline preload="auto" muted controls={!!cabeca && !rc} onClick={cabeca ? undefined : alternar}
                onLoadedMetadata={() => { if (primeira.current && sel >= 0 && lista[sel]) buscar(lista[sel].inicio); primeira.current = false }} />}
          {rc && (
            <div className="tr-recorte" onPointerDown={naCaixa} style={{ left: `${rc.x * 100}%`, top: `${rc.y * 100}%`, width: `${rc.w * 100}%`, height: `${rc.h * 100}%` }}>
              <i className="tr-canto" data-canto="1" />
              <small>{atual!.proporcao === 'livre' || !atual!.proporcao ? 'livre' : atual!.proporcao} · {Math.round(rc.w * (m.largura ?? 0))}×{Math.round(rc.h * (m.altura ?? 0))}</small>
            </div>
          )}
        </div>
      </div>
  )
  const pProps = (
      atual && (
        <div className="tr-props">
          <span className="tr-dica">Recorte do trecho {sel + 1}:</span>
          {!imagem && <button className={!atual.recorte ? 'sel' : ''} onClick={() => proporcao(sel, null)}>Sem recorte</button>}
          {PROPS.map(([p]) => <button key={p} className={atual.recorte && (atual.proporcao ?? 'livre') === p ? 'sel' : ''} onClick={() => proporcao(sel, p)}>{p === 'livre' ? 'Livre' : p}</button>)}
          {!imagem && <button className="tr-aparar" disabled={salvando} onClick={aparar} title="Regrava o original só com este intervalo (libera disco); o original de hoje vai para a Lixeira">Aparar o original aqui</button>}
        </div>
      )
  )
  const pCtrl = (
      !imagem && <div className="tr-controles">
        <button className="tr-tocar" onClick={alternar} title="Tocar / pausar (Espaço)">{tocando ? '❚❚' : '▶'}</button>
        <span className="tr-tempo"><b>{segundos(agora)}</b> / {segundos(dur)}</span>
        <span className="tr-dica">{entrada != null ? `entrada em ${segundos(entrada)} · O fecha` : 'arraste na faixa para criar · I / O · ← → um quadro'}</span>
      </div>
  )
  const pLinha = (
      !imagem && <div className="tr-linha">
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
  )
  const pLista = (
      <div className="tr-lista">
        {lista.length === 0 && <span className="tr-dica">{imagem ? 'Nenhum recorte ainda.' : 'Nenhum trecho ainda: arraste na faixa para marcar um.'}</span>}
        {lista.map((t, k) => (
          <div key={k} className={`tr-item${k === sel ? ' sel' : ''}`} onClick={() => { setSel(k); buscar(t.inicio) }}>
            {usar && <input type="checkbox" className="tr-usar" checked={!!t.usar} title="Usar este trecho no insert" onClick={(e) => e.stopPropagation()}
              onChange={(e) => mudar(k, (x) => ({ ...x, usar: e.target.checked }))} />}
            <b>{k + 1}</b>
            <input value={t.nome} onChange={(e) => mudar(k, (x) => ({ ...x, nome: e.target.value }))} aria-label={`Nome do trecho ${k + 1}`} />
            <small>{t.codigo ?? 'novo'}{imagem ? '' : ` · ${segundos(t.fim - t.inicio)}`}{t.recorte ? ` · recorte ${t.proporcao ?? 'livre'}` : ''}</small>
            {!imagem && <button onClick={(e) => { e.stopPropagation(); tocarTrecho(k) }} title="Tocar só o trecho">▶</button>}
            <button onClick={(e) => { e.stopPropagation(); tirar(k) }} title="Tirar o trecho (vai para a Lixeira ao salvar)">✕</button>
            {(() => { const us = t.codigo ? todas.find((x) => x.codigo === t.codigo)?.usado_em ?? [] : []
              return us.length > 0 && <span className="tr-usos">Usado em {us.map((u, i) => <LinkUso key={i} u={u} />)}</span> })()}
          </div>
        ))}
      </div>
  )
  const pPe = (
      <div className="tr-pe">
        {erro && <span className="tr-erro">{erro}</span>}
        {aviso && <span className="tr-dica">{aviso}</span>}
        <button className="tr-inteiro" onClick={inteiro} title="Uma saída do quadro inteiro (o vídeo todo), só para recortar">{imagem ? '+ Recorte' : '+ Vídeo inteiro (recorte)'}</button>
        {usar
          ? <>
              {mudou && <button className="tr-inteiro" disabled={salvando} onClick={() => salvar()}>Salvar trechos</button>}
              <button className="tr-salvar" disabled={!nUsar || salvando} onClick={() => salvar(true)} title="Salva os trechos e usa os marcados no insert, na ordem do vídeo">
                {salvando ? 'Salvando…' : nUsar ? `Usar ${nUsar} trecho${nUsar > 1 ? 's' : ''}` : 'Marque os trechos para usar'}</button>
            </>
          : <button className="tr-salvar" disabled={!mudou || salvando} onClick={() => salvar()}>{salvando ? 'Salvando…' : 'Salvar trechos'}</button>}
      </div>
  )
  if (cabeca) return (
    <div className="tr tr-grande" ref={raiz}>
      <div className="tr-esq">{pPalco}{pProps}</div>
      <div className="tr-lado">
        {cabeca}
        <small className="rotulo">{imagem ? 'Recortes' : 'Trechos'} · {lista.length}</small>
        {pLista}
        {info}
      </div>
      <div className="tr-baixo">{pCtrl}{pLinha}{pPe}</div>
    </div>
  )
  return (
    <div className="tr">
      {pPalco}{pProps}{pCtrl}{pLinha}{pLista}{pPe}
    </div>
  )
}
