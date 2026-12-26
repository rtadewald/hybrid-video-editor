/** Um preset numa situação de uso (do 18: frontend/src/presets/Simulacao.tsx), para a página Presets: o quadro 9:16
 *  inteiro com o fundo, o ator (um boneco: só para ver onde ele fica e quanto ocupa) e o insert desenhado pela mesma
 *  camada da prévia (`insertNoLugar`), com as mesmas regras do Editor (`simular`: a divisão pela mídia, o card na
 *  proporção dela, a mídia em pé cobrindo a tela sem preset). As mídias são do banco, com a proporção pedida: paradas, a
 *  miniatura; tocando, o vídeo. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { simular } from './adaptar'
import type { Forma } from './divisao'
import { desenhar, FUNDOS, insertNoLugar, MODO, type MidiaPrevia, definirRelogio } from './desenho'
import { janela } from './presets'
import { QUADRO } from './quadro'
import type { PresetApi } from './tipos'
import './previa.css'

/** Uma mídia do banco para simular: o vídeo e a miniatura, com a proporção (largura ÷ altura). */
export type Amostra = { codigo: string; url: string; miniatura: string | null; aspecto: number }
/** As amostras por proporção: em pé (9:16), quadrada (1:1), 4:3 e 16:9. */
export type Amostras = Record<'pe' | 'quadrada' | 'h43' | 'h169', Amostra[]>

/** As proporções que se simulam (do 18): com 1 mídia, uma só; com várias, as combinações que acontecem. */
export type Proporcoes = 'pe' | '1:1' | '4:3' | '16:9' | 'mista' | 'deitada'
export const PROPORCOES = (n: number): { id: Proporcoes; nome: string }[] =>
  n === 1
    ? [{ id: 'pe', nome: '9:16' }, { id: '1:1', nome: '1:1' }, { id: '4:3', nome: '4:3' }, { id: '16:9', nome: '16:9' }]
    : [{ id: 'pe', nome: 'Todas 9:16' }, { id: 'mista', nome: '9:16 + horizontais' }, { id: 'deitada', nome: 'Só horizontais' }]
const ASPECTO: Record<string, number> = { pe: 9 / 16, '1:1': 1, '4:3': 4 / 3, '16:9': 16 / 9 }
export function aspectosSim(n: number, prop: Proporcoes): number[] {
  return Array.from({ length: n }, (_, k) =>
    n === 1 ? (ASPECTO[prop] ?? 16 / 9) : prop === 'pe' ? 9 / 16 : prop === 'deitada' ? (k % 2 ? 4 / 3 : 16 / 9) : k % 2 ? 16 / 9 : 9 / 16)
}

/** As amostras a partir do banco: vídeos originais (não trechos) com as medidas, separados pela proporção. */
export function amostrasDoBanco(banco: { codigo: string; tipo?: string; url?: string; miniatura?: string | null; largura?: number | null; altura?: number | null; pai?: string | null }[]): Amostras {
  const out: Amostras = { pe: [], quadrada: [], h43: [], h169: [] }
  for (const i of banco) {
    if (i.tipo !== 'video' || i.pai || !i.url || !i.largura || !i.altura) continue
    const a = i.largura / i.altura
    const l = a < 0.8 ? out.pe : a <= 1.15 ? out.quadrada : a < 1.5 ? out.h43 : out.h169
    if (l.length < 6) l.push({ codigo: i.codigo, url: i.url, miniatura: i.miniatura ?? null, aspecto: a })
  }
  return out
}
function amostra(a: Amostras | null, aspecto: number, k: number): Amostra | null {
  if (!a) return null
  const l = aspecto < 0.8 ? a.pe : aspecto <= 1.15 ? (a.quadrada.length ? a.quadrada : a.h43) : aspecto < 1.5 ? (a.h43.length ? a.h43 : a.h169) : a.h169.length ? a.h169 : a.h43
  return l.length ? l[k % l.length] : null
}

/** Onde fica o ator em cada disposição (as posições de fábrica de ator.ts, em % do quadro): embaixo da área do insert,
 *  na caixa quase quadrada centrada embaixo, ou no canto. */
function lugarDoAtor(disposicao: string, f: number): React.CSSProperties | null {
  if (disposicao.startsWith('dividida') || disposicao === 'comentario') return { left: 0, right: 0, top: `${f * 100}%`, bottom: 0 }
  if (disposicao === 'caixa') { const h = 41 * (9 / 16); return { left: '29.5%', width: '41%', top: `${82 - h / 2}%`, height: `${h}%`, borderRadius: '9% / 16%' } }
  if (disposicao === 'canto') return { left: '62%', width: '34%', top: '62.5%', height: '34%', borderRadius: '7% / 4%' }
  return null
}

export default function Simulacao(p: {
  preset: PresetApi
  disposicao: string
  aspectos: number[]
  amostras: Amostras | null
  tocando?: boolean
  forma?: Forma
  fundo?: string
  /** `reinicio` muda para recomeçar do zero. */
  reinicio?: number
  className?: string
}) {
  const { preset, aspectos } = p
  const sim = useMemo(() => simular(preset, p.disposicao, aspectos, p.forma), [preset, p.disposicao, aspectos, p.forma])
  const n = aspectos.length
  // a duração de um insert de verdade (o trecho da referência é de um card só: com várias mídias seria curto demais)
  const dur = Math.max(preset.receita.duracao_ref, n > 1 ? 1.8 * n : 2.5)
  const repouso = useMemo(() => {
    const r = sim.receita
    if (!r) return dur * 0.4
    return Math.min(Math.max(...r.cards.map((c) => janela(c, dur).ini + (c.entrada?.duracao ?? 0))) + 0.1, dur - 0.05)
  }, [sim.receita, dur])
  const [t, setT] = useState(repouso)
  useEffect(() => {
    if (!p.tocando) return void setT(repouso)
    let id = 0
    const ini = performance.now()
    const passo = (agora: number) => {
      setT(Math.min(((agora - ini) / 1000) % (dur + 0.4), dur))
      id = requestAnimationFrame(passo)
    }
    id = requestAnimationFrame(passo)
    return () => cancelAnimationFrame(id)
  }, [p.tocando, dur, repouso, p.reinicio])

  // as mídias: paradas, a miniatura (leve: uma grade inteira de simulações não abre vídeos); tocando, o vídeo
  const midias: MidiaPrevia[] = useMemo(() => aspectos.flatMap((a, k) => {
    const x = amostra(p.amostras, a, k)
    if (!x) return []
    const video = !!p.tocando || !x.miniatura
    return [{ codigo: `${x.codigo}·${k}`, url: video ? x.url : x.miniatura!, video, inicio: 0, fim: null, aspecto: x.aspecto }]
  }), [aspectos, p.amostras, p.tocando])

  const quadro = useRef<HTMLDivElement>(null)
  const camada = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = camada.current, q = quadro.current
    if (!el || !q) return
    QUADRO.deitado = false
    MODO.exato = false
    MODO.tocando = !!p.tocando
    MODO.velocidade = 1
    definirRelogio(t)
    const f = sim.d.divisao?.f ?? 1
    desenhar(el, insertNoLugar({ midias, rel: t, dur, receita: sim.receita, divisao: sim.d.divisao, fundo: p.fundo ?? 'gradiente', caixa: [q.clientWidth, q.clientHeight * (sim.d.divisao?.modo === 'metade' ? f : 1)], ajuste: {} }))
  })
  // ao sair, os vídeos param (a camada guarda os elementos)
  useEffect(() => () => camada.current?.querySelectorAll('video').forEach((v) => v.pause()), [])

  const ator = lugarDoAtor(p.disposicao, sim.d.divisao?.f ?? 0.5)
  const atras = sim.d.ator === 'atras'
  const fundo = FUNDOS.find((x) => x.id === (p.fundo ?? 'gradiente'))?.amostra
  return (
    <div ref={quadro} className={`previa-quadro simulacao ${p.className ?? ''}`} style={{ width: '100%', aspectRatio: '9 / 16' }}>
      {sim.d.ator && <div className="previa-ator" style={{ background: fundo }} />}
      {ator && !atras && <div className="sim-ator" style={ator}><Boneco /></div>}
      <div ref={camada} className="previa-camada" />
      {ator && atras && <div className="sim-ator por-cima" style={ator}><Boneco /></div>}
    </div>
  )
}

/** O ator na simulação: uma silhueta sobre um fundo de sala (do 18). */
function Boneco() {
  return (
    <svg viewBox="0 0 90 160" preserveAspectRatio="xMidYMid slice" width="100%" height="100%" style={{ display: 'block' }}>
      <defs>
        <linearGradient id="sim-sala" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4a5a52" />
          <stop offset="1" stopColor="#24302b" />
        </linearGradient>
      </defs>
      <rect width="90" height="160" fill="url(#sim-sala)" />
      <circle cx="45" cy="52" r="15" fill="#c9a98c" />
      <path d="M12 160 C12 105 30 88 45 88 C60 88 78 105 78 160 Z" fill="#2f3a44" />
    </svg>
  )
}

/** A divisão que a regra calculou, em palavras (o que o Simulador mostra embaixo da simulação). */
export function descreverDivisao(preset: PresetApi, disposicao: string, aspectos: number[], forma?: Forma): string {
  const s = simular(preset, disposicao, aspectos, forma)
  const d = s.d.divisao
  if (s.cheia) return 'Mídia em pé onde o ator não divide a tela: cobre o quadro todo, sem preset (como no Editor, sem escolha).'
  if (!d) return 'Tela cheia: o insert no quadro todo.'
  if (d.modo === 'atras') return `Ator por cima (${disposicao === 'canto' ? 'canto' : 'caixa'}): o insert na tela toda, atrás dele.`
  const pct = (x: number) => `${Math.round(x * 100)}%`
  const tipo = d.tipo === 'area' ? 'Tela toda (a mídia de ponta a ponta)' : 'Card'
  const card = d.card ? ` · card ${Math.round(d.card.w)}% da largura × ${Math.round(d.card.h)}% da área` : n(aspectos) > 1 ? ' · área fixa, cada card na proporção da sua mídia' : ''
  return `${tipo}: insert em cima com ${pct(d.f)} da altura, ator embaixo com ${pct(1 - d.f)}${card}.`
}
const n = (a: number[]) => a.length
