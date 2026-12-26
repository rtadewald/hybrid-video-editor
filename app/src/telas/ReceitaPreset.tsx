// do 18: frontend/src/presets/EditorPreset.tsx e EditorCurva.tsx — o editor da receita de um preset (tempo, movimento
// contínuo, zoom na mídia, onde fica, entrada e saída com as curvas). Os sliders mudam a simulação na hora e gravam ao
// soltar; vale para todas as cenas e vídeos que usam o preset.
import { useEffect, useRef, useState } from 'react'
import { bezier } from '../previa/curvas'
import { AJUSTES, rapidosDe } from '../previa/ajustes'
import type { CardReceita, Estado, Preset as PresetReceita, Propriedade, Receita } from '../previa/presets'
import type { Curva } from '../previa/tipos'

type Faixa = { rotulo: string; min: number; max: number; passo: number; un: string }
const REPOUSO: Partial<Record<keyof CardReceita['repouso'], Faixa>> = {
  cx: { rotulo: 'Centro (horizontal)', min: -20, max: 120, passo: 0.5, un: '%' },
  cy: { rotulo: 'Centro (vertical)', min: -20, max: 120, passo: 0.5, un: '%' },
  w: { rotulo: 'Largura', min: 10, max: 160, passo: 0.5, un: '%' },
  h: { rotulo: 'Altura', min: 10, max: 160, passo: 0.5, un: '%' },
  rot: { rotulo: 'Inclinação', min: -30, max: 30, passo: 0.5, un: '°' },
  rx: { rotulo: 'Perspectiva (vertical)', min: -60, max: 60, passo: 1, un: '°' },
  ry: { rotulo: 'Perspectiva (horizontal)', min: -60, max: 60, passo: 1, un: '°' },
  raio: { rotulo: 'Cantos', min: 0, max: 15, passo: 0.25, un: '%' },
}
const ESTADO: Record<keyof Estado, Faixa> = {
  dx: { rotulo: 'Deslocamento horizontal', min: -150, max: 150, passo: 1, un: '%' },
  dy: { rotulo: 'Deslocamento vertical', min: -150, max: 150, passo: 1, un: '%' },
  escala: { rotulo: 'Escala', min: 0.3, max: 3, passo: 0.01, un: '×' },
  altura: { rotulo: 'Altura (abre na vertical)', min: 0.2, max: 2, passo: 0.01, un: '×' },
  rot: { rotulo: 'Giro', min: -45, max: 45, passo: 0.5, un: '°' },
  rx: { rotulo: 'Giro 3D (vertical)', min: -80, max: 80, passo: 1, un: '°' },
  ry: { rotulo: 'Giro 3D (horizontal)', min: -80, max: 80, passo: 1, un: '°' },
  opacidade: { rotulo: 'Opacidade', min: 0, max: 1, passo: 0.01, un: '' },
  desfoque: { rotulo: 'Desfoque', min: 0, max: 60, passo: 0.5, un: 'px' },
}
const NOME_PROP: Record<Propriedade, string> = { pos: 'Posição', escala: 'Escala', rot: 'Giro', opacidade: 'Opacidade', desfoque: 'Desfoque' }
export const CURVAS_PRONTAS: { nome: string; curva: Curva }[] = [
  { nome: 'Freia bem devagar', curva: [0, 0.7, 0.3, 0.9] },
  { nome: 'Chega rápido e assenta', curva: [0.16, 1, 0.3, 1] },
  { nome: 'Easy Ease', curva: [0.33, 0, 0.67, 1] },
  { nome: 'Assenta bem suave', curva: [0.22, 1, 0.36, 1] },
  { nome: 'Sai e chega suave', curva: [0.65, 0, 0.35, 1] },
  { nome: 'Sedoso', curva: [0.83, 0, 0.17, 1] },
]
const iguais = (a: Curva, b: Curva) => a.every((v, i) => Math.abs(v - b[i]) < 0.005)
const fmt = (v: number, f: Faixa) => `${f.passo < 0.1 ? v.toFixed(2) : f.passo < 1 ? v.toFixed(1) : Math.round(v)}${f.un ? ' ' + f.un : ''}`.replace('.', ',')

/** `mudar(receita, gravar)`: na hora (a simulação) e, ao soltar, gravada. `parte`: as colunas do modal (o lugar: tempo,
 *  contínuo, zoom, onde fica; o movimento: entrada e saída). */
export function ReceitaPreset({ r, mudar, parte, card, escolherCard }: { r: Receita; mudar: (r: Receita, gravar: boolean) => void; parte: 'lugar' | 'movimento'; card: number; escolherCard: (k: number) => void }) {
  const k = Math.min(card, r.cards.length - 1)
  const c = r.cards[k]
  const mudarCard = (f: (c: CardReceita) => CardReceita, gravar = true) => mudar({ ...r, cards: r.cards.map((x, j) => (j === k ? f(x) : x)) }, gravar)
  const cards = r.cards.length > 1 && (
    <div className="chips">{r.cards.map((_, j) => <button key={j} className={j === k ? 'ativo' : ''} onClick={() => escolherCard(j)}>{j + 1}º card</button>)}</div>
  )
  if (parte === 'lugar') return (
    <>
      {cards}
      <Secao titulo="Tempo">
        <Slider f={{ rotulo: 'Começa em (fração do insert)', min: 0, max: 0.9, passo: 0.01, un: '' }} v={c.inicio_frac} mudar={(v, s) => mudarCard((x) => ({ ...x, inicio_frac: v }), s)} />
        <Slider f={{ rotulo: 'Sai antes do fim', min: 0, max: 5, passo: 0.05, un: 's' }} v={c.sai_antes_do_fim} mudar={(v, s) => mudarCard((x) => ({ ...x, sai_antes_do_fim: v }), s)} />
      </Secao>
      <Secao titulo="Movimento contínuo">
        <Slider f={{ rotulo: 'Zoom por segundo', min: -20, max: 20, passo: 0.25, un: '%' }} v={(c.continuo?.escala ?? 0) * 100} mudar={(v, s) => mudarCard((x) => ({ ...x, continuo: { dx: 0, dy: 0, ...x.continuo, escala: v / 100 } }), s)} />
        <Slider f={{ rotulo: 'Deslocamento horizontal por segundo', min: -30, max: 30, passo: 0.25, un: '%' }} v={c.continuo?.dx ?? 0} mudar={(v, s) => mudarCard((x) => ({ ...x, continuo: { escala: 0, dy: 0, ...x.continuo, dx: v } }), s)} />
        <Slider f={{ rotulo: 'Deslocamento vertical por segundo', min: -30, max: 30, passo: 0.25, un: '%' }} v={c.continuo?.dy ?? 0} mudar={(v, s) => mudarCard((x) => ({ ...x, continuo: { escala: 0, dx: 0, ...x.continuo, dy: v } }), s)} />
        <Slider f={{ rotulo: 'Giro por segundo', min: -20, max: 20, passo: 0.25, un: '°' }} v={c.continuo?.rot ?? 0} mudar={(v, s) => mudarCard((x) => ({ ...x, continuo: { escala: 0, dx: 0, dy: 0, ...x.continuo, rot: v } }), s)} />
      </Secao>
      <Secao titulo="Zoom na mídia">
        <label className="rc-check"><input type="checkbox" checked={!!c.zoom} onChange={(e) => mudarCard((x) => ({ ...x, zoom: e.target.checked ? { inicio: 0.8, duracao: 0.8, escala: 1.5, ox: 50, oy: 50, curva: [0.65, 0, 0.35, 1] } : null }))} /> O conteúdo dá zoom dentro do card</label>
        {c.zoom && (
          <>
            <Slider f={{ rotulo: 'Começa (s depois de aparecer)', min: 0, max: 5, passo: 0.05, un: 's' }} v={c.zoom.inicio} mudar={(v, s) => mudarCard((x) => ({ ...x, zoom: { ...x.zoom!, inicio: v } }), s)} />
            <Slider f={{ rotulo: 'Duração', min: 0.1, max: 4, passo: 0.05, un: 's' }} v={c.zoom.duracao} mudar={(v, s) => mudarCard((x) => ({ ...x, zoom: { ...x.zoom!, duracao: v } }), s)} />
            <Slider f={{ rotulo: 'Quanto', min: 0.5, max: 4, passo: 0.05, un: '×' }} v={c.zoom.escala} mudar={(v, s) => mudarCard((x) => ({ ...x, zoom: { ...x.zoom!, escala: v } }), s)} />
            <Slider f={{ rotulo: 'Para onde (horizontal)', min: 0, max: 100, passo: 1, un: '%' }} v={c.zoom.ox} mudar={(v, s) => mudarCard((x) => ({ ...x, zoom: { ...x.zoom!, ox: v } }), s)} />
            <Slider f={{ rotulo: 'Para onde (vertical)', min: 0, max: 100, passo: 1, un: '%' }} v={c.zoom.oy} mudar={(v, s) => mudarCard((x) => ({ ...x, zoom: { ...x.zoom!, oy: v } }), s)} />
          </>
        )}
      </Secao>
      <Secao titulo="Onde fica">
        {(Object.keys(REPOUSO) as (keyof CardReceita['repouso'])[]).map((key) => (
          <Slider key={key} f={REPOUSO[key]!} v={c.repouso[key] as number} mudar={(v, s) => mudarCard((x) => ({ ...x, repouso: { ...x.repouso, [key]: v } }), s)} />
        ))}
        <label className="rc-check"><input type="checkbox" checked={c.repouso.sombra} onChange={(e) => mudarCard((x) => ({ ...x, repouso: { ...x.repouso, sombra: e.target.checked } }))} /> Sombra</label>
        <div className="chips">
          {(['cover', 'topo', 'contain'] as const).map((a) => (
            <button key={a} className={c.ajuste === a ? 'ativo' : ''} onClick={() => mudarCard((x) => ({ ...x, ajuste: a }))}>{a === 'cover' ? 'Preenche' : a === 'topo' ? 'Preenche pelo topo' : 'Inteira'}</button>
          ))}
        </div>
      </Secao>
    </>
  )
  return (
    <>
      {cards}
      {(['entrada', 'saida'] as const).map((lado) => {
        const m = c[lado]
        const chave = lado === 'entrada' ? 'de' : 'para'
        return (
          <Secao key={lado} titulo={lado === 'entrada' ? 'Entrada' : 'Saída'}>
            <label className="rc-check">
              <input type="checkbox" checked={!m} onChange={(e) => mudarCard((x) => ({
                ...x,
                [lado]: e.target.checked ? null
                  : { duracao: 0.5, [chave]: { dx: 0, dy: lado === 'entrada' ? 30 : -30, escala: 1, rot: 0, rx: 0, ry: 0, opacidade: 0, desfoque: 0 }, curvas: { pos: [0.16, 1, 0.3, 1] }, atraso: {}, dur: {} },
              }))} /> {lado === 'entrada' ? 'Seca (aparece de uma vez)' : 'Seca (some de uma vez)'}
            </label>
            {m && (
              <>
                <Slider f={{ rotulo: 'Duração', min: 0.1, max: 3, passo: 0.02, un: 's' }} v={m.duracao} mudar={(v, s) => mudarCard((x) => ({ ...x, [lado]: { ...x[lado]!, duracao: v } }), s)} />
                <small className="rotulo rc-sub">{lado === 'entrada' ? 'Começa assim (em relação ao repouso)' : 'Termina assim (em relação ao repouso)'}</small>
                {(Object.keys(ESTADO) as (keyof Estado)[]).map((key) => (
                  <Slider key={key} f={ESTADO[key]} v={(m as unknown as Record<string, Estado>)[chave][key] ?? 1}
                    mudar={(v, s) => mudarCard((x) => ({ ...x, [lado]: { ...x[lado]!, [chave]: { ...(x[lado] as unknown as Record<string, Estado>)[chave], [key]: v } } }), s)} />
                ))}
                <small className="rotulo rc-sub">Curvas</small>
                {(Object.keys(m.curvas) as Propriedade[]).map((prop) => (
                  <div key={prop} className="rc-curva">
                    <span>{NOME_PROP[prop]}</span>
                    <EditorCurva curva={m.curvas[prop]!} mudar={(curva, s) => mudarCard((y) => ({ ...y, [lado]: { ...y[lado]!, curvas: { ...y[lado]!.curvas, [prop]: curva } } }), s)} />
                  </div>
                ))}
              </>
            )}
          </Secao>
        )
      })}
    </>
  )
}

/** "Ajustes na edição do insert": quais ajustes rápidos aparecem na cena para este preset (`rapidos`; sem a marca, os
 *  deduzidos da receita). */
export function RapidosDoPreset({ p, gravar }: { p: PresetReceita & { rapidos?: string[] }; gravar: (ids: string[]) => void }) {
  const atuais = rapidosDe(p)
  return (
    <section className="mp-bloco">
      <small className="rotulo">Ajustes na edição do insert <span className="tenue">· o que aparece na cena</span></small>
      <div className="chips">
        {AJUSTES.map((a) => {
          const ligado = atuais.includes(a.id)
          return <button key={a.id} className={ligado ? 'ativo' : ''} onClick={() => gravar(ligado ? atuais.filter((x) => x !== a.id) : [...atuais, a.id])}>{a.nome}</button>
        })}
      </div>
    </section>
  )
}

function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <details open className="mp-bloco rc-secao">
      <summary className="rotulo">{titulo}</summary>
      <div className="rc-itens">{children}</div>
    </details>
  )
}

function Slider(p: { f: Faixa; v: number; mudar: (v: number, gravar: boolean) => void }) {
  const [v, setV] = useState(p.v)
  useEffect(() => setV(p.v), [p.v])
  const mexeu = useRef(false)
  const soltar = () => { if (mexeu.current) { mexeu.current = false; p.mudar(v, true) } }
  return (
    <label className="rc-slider">
      <span><span>{p.f.rotulo}</span><b>{fmt(v, p.f)}</b></span>
      <input type="range" min={p.f.min} max={p.f.max} step={p.f.passo} value={v}
        onChange={(e) => { const n = Number(e.target.value); setV(n); mexeu.current = true; p.mudar(n, false) }}
        onPointerUp={soltar} onKeyUp={soltar} onBlur={soltar} />
    </label>
  )
}

const W = 220, H = 150, M = 18, Y0 = 0.25
const util = H - 2 * M
const px = (x: number) => M + x * (W - 2 * M)
const py = (y: number) => M + util * Y0 + (1 - y) * util * (1 - 2 * Y0)
const deX = (v: number) => (v - M) / (W - 2 * M)
const deY = (v: number) => 1 - (v - M - util * Y0) / (util * (1 - 2 * Y0))
const r2 = (v: number) => Math.round(v * 100) / 100

/** Uma curva cubic-bezier: arrastar os dois pontos muda na hora e grava ao soltar; as prontas por um clique; a bolinha
 *  amarela anda no ritmo da curva. */
function EditorCurva(p: { curva: Curva; mudar: (c: Curva, gravar: boolean) => void }) {
  const [c, setC] = useState<Curva>(p.curva)
  useEffect(() => setC(p.curva), [p.curva])
  const svg = useRef<SVGSVGElement>(null)
  const arrastar = (k: 0 | 1) => (e: React.PointerEvent) => {
    e.preventDefault()
    const r = svg.current!.getBoundingClientRect()
    let atual = c
    const mover = (ev: PointerEvent) => {
      const x = Math.min(1, Math.max(0, deX(((ev.clientX - r.left) / r.width) * W)))
      const y = Math.min(1.5, Math.max(-0.5, deY(((ev.clientY - r.top) / r.height) * H)))
      atual = (k === 0 ? [r2(x), r2(y), atual[2], atual[3]] : [atual[0], atual[1], r2(x), r2(y)]) as Curva
      setC(atual)
      p.mudar(atual, false)
    }
    const soltar = () => { removeEventListener('pointermove', mover); removeEventListener('pointerup', soltar); p.mudar(atual, true) }
    addEventListener('pointermove', mover)
    addEventListener('pointerup', soltar)
  }
  const f = bezier(...c)
  const linha = Array.from({ length: 49 }, (_, i) => `${px(i / 48)},${py(f(i / 48))}`).join(' ')
  const [t, setT] = useState(0)
  useEffect(() => {
    let id = 0
    const ini = performance.now()
    const passo = (agora: number) => { setT(Math.min((((agora - ini) / 1000) % 1.6) / 1.2, 1)); id = requestAnimationFrame(passo) }
    id = requestAnimationFrame(passo)
    return () => cancelAnimationFrame(id)
  }, [])
  return (
    <div className="ec">
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`}>
        <line x1={px(0)} y1={py(0)} x2={px(1)} y2={py(0)} className="ec-guia" />
        <line x1={px(0)} y1={py(1)} x2={px(1)} y2={py(1)} className="ec-guia" />
        <line x1={px(0)} y1={py(0)} x2={px(c[0])} y2={py(c[1])} className="ec-alca" />
        <line x1={px(1)} y1={py(1)} x2={px(c[2])} y2={py(c[3])} className="ec-alca" />
        <polyline points={linha} className="ec-linha" />
        <circle cx={px(t)} cy={py(f(t))} r={3.5} className="ec-ritmo" />
        {([0, 1] as const).map((k) => <circle key={k} cx={px(c[k * 2])} cy={py(c[k * 2 + 1])} r={7} onPointerDown={arrastar(k)} className="ec-ponto" />)}
      </svg>
      <code>cubic-bezier({c.join(', ')})</code>
      <div className="chips">{CURVAS_PRONTAS.map((x) => <button key={x.nome} className={iguais(x.curva, c) ? 'ativo' : ''} onClick={() => p.mudar(x.curva, true)}>{x.nome}</button>)}</div>
    </div>
  )
}
