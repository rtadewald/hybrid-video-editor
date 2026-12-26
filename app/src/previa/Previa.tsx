/** A prévia ao vivo (spec §2.6 e §7): um vídeo só, o proxy do bruto, tocando os clipes em sequência (o tempo da saída
 *  manda), com o ator posto pela disposição da cena sob a agulha e, por cima, a camada que o navegador desenha — o
 *  insert (a mídia do banco encaixada pelo preset) ou o motion, a legenda — e os sons. Só a cena sob a agulha fica
 *  montada. A mesma prévia, em `modo="render"`, é a página que a exportação fotografa (render.tsx): aí cada vídeo para
 *  no quadro exato e nada toca.
 *  O quadro é desenhado numa largura fixa de 540 px (deitado, 960) e ampliado com `zoom` para caber no pai, como a
 *  página de render do 19 (as medidas do desenho são as dela). O player segue o do 18 (frontend/src/player/usePlayer.ts):
 *  perto do fim de um clipe, o salto para o próximo é agendado para o instante exato. */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { BibliotecaPrevia, ProjetoApi } from './tipos'
import { adaptar, efeitoNoTempo, LUZ, midiaPorHost, sonsDoMotion, type CenaMontada, type Montagem, type SomNoTempo } from './adaptar'
import { geometriaDoAtor, rostoDoArquivo, type Aberto, type ArquivoRosto, type Geometria, type Rosto } from './ator'
import { desenhar, insertNoLugar, MODO, definirRelogio, motionNoLugar, sobrepostoNoLugar, videoNoInstante, type V } from './desenho'
import { lerPreset, marcasDe, paginaDoMotion } from './motions'
import { ESTILO } from './legenda'
import { QUADRO } from './quadro'
import './previa.css'


// o rosto de uma cena, guardado por cena (a prévia redesenha 60 vezes por segundo, e cada vez amostrava o rosto da cena
// inteira com medianas); a função `rostoEm` nova (outra fonte) começa outro cache
const rostos = new WeakMap<object, WeakMap<object, unknown>>()
function rostoGuardado<R>(rostoEm: (a: number, b: number) => R, cena: { ini: number; fim: number }): R {
  let porCena = rostos.get(rostoEm)
  if (!porCena) rostos.set(rostoEm, (porCena = new WeakMap()))
  if (!porCena.has(cena)) porCena.set(cena, rostoEm(cena.ini, cena.fim))
  return porCena.get(cena) as R
}

// o bloco da legenda no instante t, por busca binária (os blocos em ordem, sem sobrepor): um find em 13 mil blocos de uma
// VSL a cada quadro
function legendaEm<B extends { ini: number; fim: number }>(blocos: B[], t: number): B | undefined {
  let a = 0, b = blocos.length
  while (a < b) { const meio = (a + b) >> 1; if (t < blocos[meio].fim) b = meio; else a = meio + 1 }
  const x = blocos[a]
  return x && t >= x.ini ? x : undefined
}

export type PreviaProps = {
  /** O projeto como a API entrega (`GET /api/projetos/<slug>`). */
  dados: ProjetoApi
  /** Os presets, os motions e os sons da biblioteca (`/api/presets`, `/api/motions`, `/api/sons`). */
  biblioteca: BibliotecaPrevia
  /** O instante da saída (s). Parado, mudar `t` busca o quadro; tocando, a prévia avisa o tempo por `onTempo`. */
  t: number
  tocando: boolean
  /** A velocidade da prévia (0,25× a 2×); o ator ainda acelera pela `velocidade` do projeto (já nos clipes). */
  velocidade?: number
  onTempo?: (t: number) => void
  /** Chegou ao fim tocando (o `t` fica na duração). */
  onFim?: () => void
  /** `render`: a página da exportação (sem som, cada vídeo no quadro exato). */
  modo?: 'ao-vivo' | 'render'
}

/** A largura do quadro desenhado (px): a do 19 (a prévia de 540 px, ampliada). */
const BASE = { em_pe: [540, 960], deitado: [960, 540] } as const
/** Quanto antes do fim de um clipe o salto é agendado (s de vídeo), e quanto o tempo pedido pode diferir do avisado
 *  tocando sem ser uma busca do criador. */
const ANTES = 0.15
// a reserva começa a tocar (muda e escondida) este tanto antes do corte: no corte ela já está andando, e a troca é só
// mostrar e ligar o som (um play() leva 100–200 ms para arrancar: era a travadinha de cada corte)
const PRE_ROLL = 0.4

// O som do ator passa por um ganho do Web Audio (um por vídeo): na troca do corte muda só o ganho. Mexer no volume ou no
// mudo de um vídeo que toca faz o Chrome reacertar o relógio dele (~85–100 ms parado); o ganho não toca no vídeo.
let audio: AudioContext | null = null
const ganhos = new WeakMap<HTMLVideoElement, GainNode>()
function ganho(v: HTMLVideoElement, x: number) {
  try {
    audio ??= new AudioContext()
    let g = ganhos.get(v)
    if (!g) {
      g = audio.createGain()
      audio.createMediaElementSource(v).connect(g).connect(audio.destination)
      ganhos.set(v, g)
    }
    g.gain.value = x
  } catch {
    v.volume = x // sem Web Audio: o volume do próprio vídeo
  }
}
const acordarAudio = () => void audio?.resume().catch(() => {})
const FOLGA_BUSCA = 0.3

export function Previa({ dados, biblioteca, t: tPedido, tocando, velocidade = 1, onTempo, onFim, modo = 'ao-vivo' }: PreviaProps) {
  // tocando, a prévia anda no próprio relógio (redesenha só ela, a cada quadro) e avisa o pai umas 12 vezes por segundo:
  // o Editor e a linha do tempo não se redesenham a 60 Hz (era o que pesava ao tocar)
  const [tProprio, setTProprio] = useState(tPedido)
  const t = tocando && modo !== 'render' ? tProprio : tPedido
  const avisoPai = useRef(0)
  const m = useMemo(() => adaptar(dados, biblioteca), [dados, biblioteca])
  QUADRO.deitado = m.deitado
  const render = modo === 'render'
  const [lw, lh] = m.deitado ? BASE.deitado : BASE.em_pe

  // ---- o tamanho: o quadro cabendo no pai
  const caixaRef = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState(1)
  useLayoutEffect(() => {
    const el = caixaRef.current
    if (!el) return
    const medir = () => setZoom(Math.max(Math.min(el.clientWidth / lw, el.clientHeight / lh), 0.05))
    medir()
    const ro = new ResizeObserver(medir)
    ro.observe(el)
    return () => ro.disconnect()
  }, [lw, lh])

  // ---- o rosto medido do bruto (o ator nas divididas e na caixa é enquadrado por ele)
  const [rosto, setRosto] = useState<ArquivoRosto | null>(null)
  const urlRosto = m.fontes[m.clipes[0]?.fonte ?? '']?.rosto ?? null
  useEffect(() => {
    let vivo = true
    setRosto(null)
    if (urlRosto) fetch(urlRosto).then((r) => (r.ok ? r.json() : null)).then((r) => vivo && setRosto(r)).catch(() => {})
    return () => { vivo = false }
  }, [urlRosto])
  const rostoEm = useMemo(() => rostoDoArquivo(rosto, { saidaParaFonte: (s) => m.noBruto(s).t }, m.enquadramentoX), [rosto, m])

  // ---- as páginas dos motions: montadas só para a cena sob a agulha e a seguinte
  const [paginas, setPaginas] = useState<Record<string, { doc: string; fundo?: string }>>({})
  const pedidas = useRef(new Set<string>())
  const cena = m.cenaEm(t)
  const chaveMotion = (c: CenaMontada) => (c.insert?.tipo === 'motion' ? `${c.n}|${c.insert.id}|${c.insert.formato}|${(c.fim - c.ini).toFixed(3)}|${JSON.stringify(c.insert.campos)}|${render ? 'x' : ''}` : null)
  useEffect(() => {
    const i = cena ? m.cenas.indexOf(cena) : -1
    for (const c of [cena, m.cenas[i + 1]]) {
      const k = c && chaveMotion(c)
      if (!c || !k || c.insert?.tipo !== 'motion' || pedidas.current.has(k)) continue
      pedidas.current.add(k)
      const ins = c.insert
      void Promise.all([paginaDoMotion({ id: ins.id, valores: ins.campos, formato: ins.formato, duracao: c.fim - c.ini, fala: c.fala, exportacao: render }), lerPreset(ins.id)]).then(([doc, p]) =>
        setPaginas((x) => ({ ...x, [k]: { doc, fundo: p.info.fundo } })),
      )
    }
  })

  // ---- os sons dos motions (as marcas da página, lidas quando ela abre na tela)
  const [sonsMotion, setSonsMotion] = useState<Record<string, SomNoTempo[]>>({})

  // ---- o ator: dois <video> do proxy, seguindo os clipes. Um toca; o outro (a reserva) espera parado no começo do
  // próximo clipe que salta no bruto, e no corte os dois trocam de lugar: o salto não espera a busca (era o que travava)
  const refA = useRef<HTMLVideoElement>(null)
  const refB = useRef<HTMLVideoElement>(null)
  const estado = useRef({ k: 0, avisado: -1, timer: 0, a: 0, pronto: -1, rolando: -1 })
  const videoRef = { get current() { return (estado.current.a ? refB : refA).current } }
  const reservaDe = () => (estado.current.a ? refA : refB).current
  const fonteDo = (k: number) => m.fontes[m.clipes[k]?.fonte ?? '']
  const fps = (() => {
    const f = fonteDo(0)?.fps?.split('/').map(Number)
    return f && f[0] && f[1] ? f[0] / f[1] : 30
  })()
  // na exportação, o ator sai do bruto (o proxy de 720p é só para a prévia ao vivo)
  // (o ator num endereço só dele: as duas cópias e a reserva não disputam conexão com os inserts)
  const arquivoDo = (k: number) => midiaPorHost((render ? fonteDo(k)?.original : null) ?? fonteDo(k)?.proxy ?? '', 'ator')
  // a pessoa recortada: o arquivo da fonte do clipe (na exportação, o de 1080 px, se já existe)
  const refP = useRef<HTMLVideoElement>(null)
  const recorteDo = (k: number) => midiaPorHost((render ? fonteDo(k)?.recorte_hd : null) ?? fonteDo(k)?.recorte ?? '', 'recorte')
  // o bruto deitado (a tela dividida aberta): o proxy ao vivo, o original na exportação; segue o ator como a pessoa recortada
  const refL = useRef<HTMLVideoElement>(null)
  const abertoDo = (k: number) => { const a = fonteDo(k)?.aberto; return a ? midiaPorHost((render ? a.original : a.proxy) ?? '', 'aberto') : '' }
  /** Leva o vídeo ao ponto do bruto do instante `s` da saída (trocando o arquivo se o clipe é de outra fonte). */
  const buscar = (s: number) => {
    const v = videoRef.current
    if (!v || !m.clipes.length) return
    const { k, t: tb } = m.noBruto(s)
    estado.current.k = k
    estado.current.pronto = -1
    estado.current.rolando = -1
    reservaDe()?.pause()
    const src = arquivoDo(k)
    if (src && v.getAttribute('src') !== src) {
      v.setAttribute('src', src)
      v.addEventListener('loadedmetadata', () => buscar(s), { once: true })
      return
    }
    MODO.exato = render
    videoNoInstante(v, tb, null, fps, 0)
    // na exportação, a pessoa recortada vai ao mesmo quadro já aqui (a página espera todos os vídeos antes da foto)
    const p = refP.current, rs = recorteDo(k)
    if (render && p && rs) {
      if (p.getAttribute('src') !== rs) {
        p.setAttribute('src', rs)
        p.addEventListener('loadedmetadata', () => videoNoInstante(p, tb, null, fps, 0), { once: true })
      } else videoNoInstante(p, tb, null, fps, 0)
    }
    // (na exportação, o bruto deitado de 4K só é buscado nas cenas divididas: nas outras ele não aparece)
    const l = refL.current, ls = abertoDo(k)
    if (render && l && ls && m.cenaEm(s)?.d.divisao?.modo === 'metade') {
      if (l.getAttribute('src') !== ls) {
        l.setAttribute('src', ls)
        l.addEventListener('loadedmetadata', () => videoNoInstante(l, tb, null, fps, 0), { once: true })
      } else videoNoInstante(l, tb, null, fps, 0)
    }
  }

  // ao vivo, a pessoa recortada segue o vídeo do ator que está à vista (do 18: ator/AtorRecortado.tsx): parado, no mesmo
  // quadro; tocando, salta um pouco à frente (o que o ator anda enquanto ela busca) e só corrige se sair mais de um quadro
  useEffect(() => {
    if (render) return
    let raf = 0
    // cada vídeo que segue o ator tem o seu ajuste (quanto saltar à frente) e o seu último salto
    const estados = new Map<HTMLVideoElement, { adianta: number; salto: { em: number; vezes: number } | null }>()
    const seguir = (b: HTMLVideoElement | null, src: string) => {
      const a = videoRef.current
      if (!a || !b) return
      if (!src) return
      if (b.getAttribute('src') !== src) { b.setAttribute('src', src); return }
      if (b.readyState < 1 || a.readyState < 1) return
      if (!estados.has(b)) estados.set(b, { adianta: 0.04, salto: null })
      const e = estados.get(b)!
      const dif = a.currentTime - b.currentTime
      const saltar = (vezes: number) => { b.currentTime = a.currentTime + e.adianta * a.playbackRate; e.salto = { em: performance.now(), vezes } }
      if (a.paused) {
        e.salto = null
        if (!b.paused) b.pause()
        if (Math.abs(dif) > 0.001 && !b.seeking) b.currentTime = a.currentTime
        return
      }
      if (b.playbackRate !== a.playbackRate) b.playbackRate = a.playbackRate
      if (!b.seeking) {
        if (b.paused || Math.abs(dif) > 0.08) saltar(0)
        else if (e.salto && performance.now() - e.salto.em > 300) {
          if (Math.abs(dif) > 0.02 && e.salto.vezes < 3) { e.adianta = Math.min(Math.max(e.adianta + dif / a.playbackRate, 0), 0.25); saltar(e.salto.vezes + 1) }
          else e.salto = null
        }
      }
      if (b.paused) void b.play().catch(() => {})
    }
    const passo = () => {
      raf = requestAnimationFrame(passo)
      seguir(refP.current, recorteDo(estado.current.k))
      seguir(refL.current, abertoDo(estado.current.k))
    }
    raf = requestAnimationFrame(passo)
    return () => cancelAnimationFrame(raf)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m, render])

  // parado (ou uma busca do criador no meio da reprodução): o vídeo vai ao instante pedido
  useLayoutEffect(() => {
    if (!tocando || Math.abs(tPedido - estado.current.avisado) > FOLGA_BUSCA) { buscar(tPedido); setTProprio(tPedido) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tPedido, tocando, m])

  // tocando: o vídeo manda no relógio; no fim de cada clipe, salta para o próximo
  useEffect(() => {
    if (!videoRef.current || render) return
    for (const x of [refA.current, refB.current]) if (x) x.playbackRate = velocidade
    if (!tocando) {
      videoRef.current.pause()
      reservaDe()?.pause()
      estado.current.rolando = -1
      return
    }
    let raf = 0
    const est = estado.current
    /** A reserva vai ao começo do clipe `k` (se ele salta no bruto): parada, pronta para o corte. */
    const preparar = (k: number) => {
      const c = m.clipes[k], antes = m.clipes[k - 1], r = reservaDe()
      est.pronto = k
      if (!c || !r || (antes && antes.fonte === c.fonte && Math.abs(c.inicio - antes.fim) < 0.0005)) return
      const src = arquivoDo(k)
      const alvo = Math.max(0, c.inicio - PRE_ROLL)
      r.pause()
      if (!render) ganho(r, 0)
      est.rolando = -1
      if (r.getAttribute('src') !== src) {
        r.setAttribute('src', src)
        r.addEventListener('loadedmetadata', () => { if (est.pronto === k) r.currentTime = alvo }, { once: true })
      } else if (Math.abs(r.currentTime - alvo) > 0.01) r.currentTime = alvo
    }
    const proximo = () => {
      const v = videoRef.current!
      clearTimeout(est.timer)
      est.timer = 0
      const k = est.k + 1
      const c = m.clipes[k]
      if (!c) {
        v.pause()
        est.avisado = m.duracao
        onTempo?.(m.duracao)
        onFim?.()
        return
      }
      const antes = m.clipes[est.k]
      est.k = k
      // clipes colados no bruto (mesma fonte): segue tocando, sem salto
      if (antes && antes.fonte === c.fonte && Math.abs(c.inicio - antes.fim) < 0.0005) return
      // a reserva já está no ponto: troca de lugar e segue tocando dali
      const r = reservaDe()
      // (uma reserva que nunca tocou pode ainda não ter o quadro pronto: toca, e a troca de lugar espera o 1º quadro dela;
      // até lá fica o último quadro do que saiu, já parado)
      const rolando = est.rolando === k && r && !r.paused
      if (est.pronto === k && r && r.getAttribute('src') === arquivoDo(k) && r.readyState >= 1 && !r.seeking && (rolando || Math.abs(r.currentTime - c.inicio) < PRE_ROLL + 0.05)) {
        if (!rolando) r.currentTime = c.inicio
        r.playbackRate = v.playbackRate
        if (!render) ganho(r, m.volumeAtor)
        v.pause()
        if (!render) ganho(v, 0)
        est.rolando = -1
        // opacidade, não visibility: o Chrome para de decodificar um vídeo com visibility:hidden e, ao mostrá-lo, ressincroniza (~150 ms parado)
        const trocar = () => { r.style.opacity = '1'; v.style.opacity = '0' }
        if (r.readyState >= 2) trocar()
        else if (r.requestVideoFrameCallback) r.requestVideoFrameCallback(trocar)
        else r.addEventListener('playing', trocar, { once: true })
        void r.play().catch(() => {})
        est.a = 1 - est.a
        est.pronto = -1
        return
      }
      if (arquivoDo(k) !== v.getAttribute('src')) {
        buscar(c.ini)
        v.addEventListener('loadedmetadata', () => void v.play().catch(() => {}), { once: true })
        return
      }
      v.currentTime = c.inicio
    }
    const passo = () => {
      raf = requestAnimationFrame(passo)
      const v = videoRef.current!
      if (v.readyState < 1 || v.seeking) return
      const c = m.clipes[est.k]
      if (!c) return
      if (est.pronto !== est.k + 1) preparar(est.k + 1)
      const ct = v.currentTime
      const r = reservaDe(), nc = m.clipes[est.k + 1]
      if (!render && r && nc && est.pronto === est.k + 1 && est.rolando !== est.k + 1 && r.paused && r.readyState >= 1
        && (c.fim - ct) / Math.max(v.playbackRate, 0.01) <= Math.min(PRE_ROLL, nc.inicio - r.currentTime + 0.02)) {
        if (!render) ganho(r, 0)
        r.playbackRate = v.playbackRate
        void r.play().catch(() => {})
        est.rolando = est.k + 1
      }
      if (ct >= c.fim - 0.001) return proximo()
      if (!est.timer && (c.fim - ct) / Math.max(v.playbackRate, 0.01) < ANTES)
        est.timer = window.setTimeout(proximo, Math.max(0, ((c.fim - ct) / v.playbackRate) * 1000))
      const s = m.naSaida(est.k, ct)
      est.avisado = s
      setTProprio(s)
      const agora = performance.now()
      if (agora - avisoPai.current > 80) { avisoPai.current = agora; onTempo?.(s) }
    }
    if (est.avisado >= m.duracao - 0.05) buscar(0)
    acordarAudio()
    void videoRef.current.play().catch(() => {})
    raf = requestAnimationFrame(passo)
    return () => {
      cancelAnimationFrame(raf)
      clearTimeout(est.timer)
      est.timer = 0
      videoRef.current?.pause()
      reservaDe()?.pause()
      // ao parar, o pai fica com o instante exato (o aviso andava a ~12 Hz)
      if (est.avisado >= 0) onTempo?.(est.avisado)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tocando, velocidade, m, render])

  // ---- os sons de apoio: decodificados de antemão (o primeiro toque já sai pelo ganho do Web Audio) e, tocando, cada
  // som cujo instante a agulha acabou de passar
  useEffect(() => { if (!render) for (const u of new Set(m.sons.map((e) => e.url))) bufferDe(u) }, [m, render])
  // o que sobrou de motions que saíram das cenas é descartado (os sons e as páginas pedidas)
  useEffect(() => {
    const chaves = new Set(m.cenas.map(chaveMotion).filter(Boolean) as string[])
    setSonsMotion((x) => (Object.keys(x).every((k) => chaves.has(k)) ? x : Object.fromEntries(Object.entries(x).filter(([k]) => chaves.has(k)))))
  }, [m])
  const ultimoT = useRef(t)
  useEffect(() => {
    const antes = ultimoT.current
    ultimoT.current = t
    if (render || !tocando || t <= antes || t - antes > 0.5) return
    // só os sons dos motions que ainda estão nas cenas, e dentro da cena deles: uma cena que deixou de ser motion (ou
    // mudou de tempo, de campos ou de número) não deixa som para trás
    const vivos = m.cenas.flatMap((c) => { const k = chaveMotion(c); return k ? (sonsMotion[k] ?? []).filter((e) => e.t >= c.ini - 0.05 && e.t <= c.fim + 0.05) : [] })
    const todos = [...m.sons, ...vivos]
    for (const e of todos) if (e.t > antes && e.t <= t) tocarSom(e, velocidade)
  }, [t, tocando, render, m, sonsMotion, velocidade])

  // ---- a camada (o insert ou o motion da cena), redesenhada a cada instante
  const camadaDa = (c: CenaMontada, rel: number, caixa: [number, number] | null): V[] => {
    const ins = c.insert
    const dur = c.fim - c.ini
    if (!ins) {
      // a disposição pede um insert e a mídia não veio: a área fica marcada (na exportação, vazia)
      if (!c.d.divisao && c.d.ator) return []
      const area = c.d.divisao?.modo === 'metade' ? { left: 0, right: 0, top: 0, height: `${c.d.divisao.f * 100}%` } : { inset: 0 }
      return [{ chave: 'vazia', classe: `absolute previa-vazia${c.d.divisao?.modo === 'atras' ? ' inset-0' : ''}`, estilo: area, texto: render ? '' : 'sem mídia' }]
    }
    if (ins.tipo === 'midia' && c.d.sobreposto) return sobrepostoNoLugar({ midias: ins.midias, rel, dur, ajuste: c.ajuste })
    if (ins.tipo === 'midia') return insertNoLugar({ midias: ins.midias, rel, dur, receita: ins.receita, divisao: c.d.divisao, fundo: m.fundo, caixa, ajuste: c.ajuste })
    const k = chaveMotion(c)!
    const pg = paginas[k]
    const v = motionNoLugar({ chave: k, doc: pg?.doc ?? null, formato: ins.formato, area: ins.area, recorte: ins.recorte, rel, fundo: pg?.fundo, escala: lw / 1080 })
    // na tela: lê as marcas de som da página quando ela abre (só ao vivo; a exportação lê todas, exportacao.ts)
    const iframe = v.filhos?.find((f): f is V => !!f && f.tag === 'iframe')
    if (iframe && !render && !sonsMotion[k]) {
      const criar = iframe.criar
      iframe.criar = (el) => {
        criar?.(el)
        el.addEventListener('load', () => {
          void Promise.all([marcasDe((el as HTMLIFrameElement).contentWindow), lerPreset(ins.id)]).then(([marcas, p]) =>
            setSonsMotion((x) => ({ ...x, [k]: sonsDoMotion(m, biblioteca, c, marcas, p.info.sons ?? {}) })),
          )
        }, { once: true })
      }
    }
    return [pg ? v : { ...v, atributos: { 'data-pendente': '1' } }]
  }

  // duas camadas, pela paridade da cena: a da vez, visível, e a da cena seguinte, já montada e parada no começo (a mídia
  // carregada e buscada, o motion aberto), escondida. No corte a seguinte vira a da vez sem esperar carregar.
  const camadaA = useRef<HTMLDivElement>(null)
  const camadaB = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const i = cena ? m.cenas.indexOf(cena) : 1
    const [raiz, outra] = i % 2 ? [camadaB.current, camadaA.current] : [camadaA.current, camadaB.current]
    if (!raiz || !outra) return
    raiz.style.visibility = 'visible'
    outra.style.visibility = 'hidden'
    MODO.exato = render
    MODO.velocidade = velocidade
    definirRelogio(t)
    const prox = !render && cena ? m.cenas[i + 1] : undefined
    MODO.tocando = false
    desenhar(outra, prox ? camadaDa(prox, 0, null) : [])
    MODO.tocando = tocando && !render
    const vs = (caixa: [number, number] | null): V[] => (cena ? camadaDa(cena, t - cena.ini, caixa) : [])
    desenhar(raiz, vs(null))
    // os cards guiados pelos cantos precisam do tamanho da área em px
    if (cena?.insert?.tipo === 'midia' && cena.insert.receita?.cards.some((c) => c.quadros?.length)) {
      const area = raiz.querySelector<HTMLElement>('[data-k="cena"]')
      if (area) desenhar(raiz, vs([area.clientWidth, area.clientHeight]))
    }
  })
  // ---- o ator na disposição da cena
  const rostoDaCena = cena && rostoEm ? rostoGuardado(rostoEm, cena) : null
  const abertoFonte = m.fontes[m.clipes[0]?.fonte ?? '']?.aberto ?? null
  const ator = cena ? estiloDoAtor(cena, rostoDaCena, m, lw, abertoFonte) : { mostrar: true, por_cima: false, recorte: undefined, quadro: { left: 0, top: 0, width: '100%', height: '100%' } }
  const legenda = legendaEm(m.legenda, t)

  // ---- as transições entre cenas (do 18: EfeitoNoPalco): o quadro montado (o ator, os inserts, os motions) recebe a
  // escala e o desfoque do zoom; por cima, o véu branco do brilho e o vídeo da luz colorida; a legenda fica por cima de
  // tudo, como no MP4 do 18. O desfoque cresce com a curva até altura/120 (o blur() vale antes da escala: dividido por ela)
  const ef = efeitoNoTempo(m.efeitos, t)
  const zoomTr = ef.escala !== 1 || ef.desfoque > 0
  const temLuz = m.efeitos.some((x) => x.efeito.tipo === 'luz')
  const refLuz = useRef<HTMLVideoElement>(null)
  useLayoutEffect(() => {
    const v = refLuz.current
    if (!v) return
    if (ef.luz == null) { if (!v.paused) v.pause(); return }
    if (render) { MODO.exato = true; videoNoInstante(v, ef.luz, null, 30, 0); return }
    if (Math.abs(v.currentTime - ef.luz) > (tocando ? 0.12 : 0.02)) v.currentTime = ef.luz
    if (tocando && v.paused) void v.play().catch(() => {})
    if (!tocando && !v.paused) v.pause()
  })

  return (
    <div ref={caixaRef} className={`previa${render ? ' previa-render' : ''}`}>
      <div className="previa-quadro" style={{ width: lw, height: lh, zoom }}>
        <div className="previa-palco" style={zoomTr ? { transform: `scale(${ef.escala})`, filter: ef.desfoque > 0.01 ? `blur(${((ef.desfoque * lh) / 120 / ef.escala).toFixed(2)}px)` : undefined } : undefined}>
        <div className="previa-ator" style={{ zIndex: ator.por_cima ? 2 : 0, opacity: ator.mostrar ? 1 : 0, clipPath: ator.recorte }}>
          <div className="previa-ator-quadro" style={ator.quadro}>
            {[refA, refB].map((r, i) => (
              <video
                key={i}
                ref={r}
                className="previa-ator-video"
                // a visibilidade inicial (o A à vista); depois quem troca é o laço, direto no elemento
                style={{ objectPosition: `${m.enquadramentoX * 100}% 50%`, opacity: i ? 0 : 1 }}
                muted={render}
                playsInline
                preload="auto"
                data-reserva={i}
                crossOrigin="anonymous"
                onLoadedMetadata={(e) => { if (!render) ganho(e.currentTarget, e.currentTarget.style.opacity === '0' ? 0 : m.volumeAtor) }}
              />
            ))}
            {m.vinheta && m.vinheta !== 'nenhuma' && <div className={`previa-vinheta previa-vinheta-${m.vinheta}`} />}
          </div>
        </div>
        {/* o bruto deitado (a tela dividida aberta), no relógio do ator */}
        {abertoFonte && (
          <div className="previa-ator" style={{ zIndex: 0, opacity: ator.aberto ? 1 : 0, clipPath: ator.aberto?.recorte }}>
            <div className="previa-ator-quadro" style={ator.aberto?.quadro ?? { left: 0, top: 0, width: '100%', height: '100%' }}>
              <video ref={refL} className="previa-ator-video" muted playsInline preload="auto" crossOrigin="anonymous" />
            </div>
          </div>
        )}
        {/* a pessoa recortada (motor/recorte.py: VP9 com transparência), no mesmo quadro do ator e no relógio dele */}
        {m.fontes[m.clipes[0]?.fonte ?? '']?.recorte && (
          <div className="previa-ator" style={{ zIndex: 2, opacity: ator.pessoa ? 1 : 0, clipPath: ator.pessoa?.recorte }}>
            <div className="previa-ator-quadro" style={{ ...ator.quadro, ...(ator.pessoa?.mascara ? { maskImage: ator.pessoa.mascara, WebkitMaskImage: ator.pessoa.mascara, maskComposite: 'intersect', WebkitMaskComposite: 'source-in' } : {}) }}>
              <video ref={refP} className="previa-ator-video" style={{ objectPosition: `${m.enquadramentoX * 100}% 50%` }} muted playsInline preload="auto" crossOrigin="anonymous" />
            </div>
          </div>
        )}
        <div ref={camadaA} className="previa-camada" />
        <div ref={camadaB} className="previa-camada" style={{ visibility: 'hidden' }} />
        </div>
        {ef.branco > 0.005 && <div className="previa-transicao" style={{ background: '#fff', opacity: ef.branco }} />}
        {ef.preto > 0.005 && <div className="previa-transicao" style={{ background: '#000', opacity: ef.preto }} />}
        {temLuz && <video ref={refLuz} className="previa-transicao" src={LUZ.src} muted playsInline preload="auto" style={{ objectFit: 'cover', width: '100%', height: '100%', opacity: ef.luz != null ? 1 : 0 }} />}
        {legenda && (
          <div className="previa-legenda" style={{ top: `${legenda.y * 100}%`, fontFamily: ESTILO.fonte, fontWeight: ESTILO.peso, fontSize: ESTILO.tamanho * lh, textShadow: `0 ${ESTILO.sombra.y * lh}px ${ESTILO.sombra.blur * lh}px ${ESTILO.sombra.cor}` }}>
            {legenda.texto}
          </div>
        )}
      </div>
    </div>
  )
}

/** Onde o ator fica e o que aparece dele (estilos em % do quadro): `quadro` é o quadro do ator (do tamanho do vídeo,
 *  com o canto em `tx`, `ty` e a escala `s` da geometria do 19); `recorte`, o clip-path da área dele (a parte de baixo
 *  da dividida, a caixa ou o canto de cantos redondos); `por_cima`, o ator na frente do insert (caixa e canto); `pessoa`,
 *  a pessoa recortada por cima (o recortado inteiro, ou a cabeça saindo da caixa), com o seu clip-path. */
/** As bordas do quadro do ator que caem dentro da tela, no recortado, somem num degradê: o 9:16 já corta o que passa da
 *  borda dele (a mão que sai do quadro na gravação), e encolhido no canto esse corte virava uma linha reta no meio da tela.
 *  As bordas que coincidem com a da tela ficam como estão. */
function bordasQueSomem(g: Geometria): string | undefined {
  const F = 7  // % do quadro em que a borda some
  const esq = g.tx > 0.002, dir = g.tx + g.s < 0.998, baixo = g.ty + g.s < 0.998
  if (!esq && !dir && !baixo) return undefined
  const lados = `linear-gradient(to right, ${esq ? `transparent 0, #000 ${F}%` : '#000 0'}, ${dir ? `#000 ${100 - F}%, transparent 100%` : '#000 100%'})`
  return baixo ? `${lados}, linear-gradient(to bottom, #000 ${100 - F}%, transparent 100%)` : lados
}

function estiloDoAtor(c: CenaMontada, rosto: Rosto | null, m: Montagem, lw: number, ab?: Aberto | null): { mostrar: boolean; por_cima: boolean; recorte: string | undefined; quadro: Record<string, string | number>; pessoa?: { recorte?: string; mascara?: string }; aberto?: { recorte: string; quadro: Record<string, string | number> } } {
  const cheio = { left: 0, top: 0, width: '100%', height: '100%' }
  if (!c.d.ator) return { mostrar: false, por_cima: false, recorte: undefined, quadro: cheio }
  // sem insert, a disposição dividida não tem o que mostrar em cima: o ator fica como na Full ator (a área marcada cobre)
  if (c.d.ator === 'cheio') {
    // o zoom no ator (o punch-in de uma cena só dele): o quadro cresce preso ao rosto, que fica no mesmo lugar
    const z = Math.min(Math.max(c.ajusteAtor?.zoom ?? 1, 1), 2)
    if (z < 1.001) return { mostrar: true, por_cima: false, recorte: undefined, quadro: cheio }
    const [ax, ay] = rosto ? [rosto.cx, rosto.cy] : [0.5, 0.4]
    const p = (x: number) => `${(x * 100).toFixed(3)}%`
    return { mostrar: true, por_cima: false, recorte: undefined, quadro: { left: p(-(z - 1) * ax), top: p(-(z - 1) * ay), width: p(z), height: p(z) } }
  }
  const g: Geometria | null = geometriaDoAtor(c.d.divisao, c.ajusteAtor, rosto, m.deitado ? null : ab)
  if (!g) return { mostrar: true, por_cima: false, recorte: undefined, quadro: cheio }
  const pct = (x: number) => `${(x * 100).toFixed(3)}%`
  const quadro = { left: pct(g.tx), top: pct(g.ty), width: pct(g.s), height: pct(g.s) }
  if (g.modo === 'metade') {
    const f = c.d.divisao!.f
    // o ator só na área dele, abaixo (ou, deitado, à direita) do limite
    const area = m.deitado ? `inset(0 0 0 ${pct(f)})` : `inset(${pct(f)} 0 0 0)`
    // aberto: o bruto deitado inteiro atrás do recorte, que fica escondido (segue tocando: é o relógio e a voz)
    if (g.aberto) {
      const { R, x } = g.aberto
      return { mostrar: false, por_cima: false, recorte: area, quadro, aberto: { recorte: area, quadro: { left: pct(g.tx - (R - 1) * x * g.s), top: pct(g.ty), width: pct(R * g.s), height: pct(g.s) } } }
    }
    return { mostrar: true, por_cima: false, recorte: m.deitado ? `inset(0 0 0 ${pct(f)})` : `inset(${pct(f)} 0 0 0)`, quadro }
  }
  // recortado (o canto com a máscara): só a pessoa, sem o cenário; o ator inteiro some (segue tocando: é o relógio e a voz)
  if (g.modo === 'recortado') return { mostrar: false, por_cima: true, recorte: undefined, quadro, pessoa: { mascara: bordasQueSomem(g) } }
  // caixa: a caixa da geometria; canto: o próprio quadro encolhido. O raio em px do quadro desenhado
  const r = g.caixa ?? { x: g.tx, y: g.ty, w: g.s, h: g.s }
  const raio = (g.raio ?? 0) * (g.caixa ? r.w : g.s) * lw
  // a cabeça saindo da caixa: a pessoa recortada só acima da borda de cima (com uma folga dos lados, para o cabelo e as mãos)
  const folga = 0.12 * r.w
  const pessoa = c.ajusteAtor?.cabeca ? { recorte: `inset(0 ${pct(Math.max(0, 1 - r.x - r.w - folga))} ${pct(1 - r.y)} ${pct(Math.max(0, r.x - folga))})` } : undefined
  return { mostrar: true, por_cima: true, recorte: `inset(${pct(r.y)} ${pct(1 - r.x - r.w)} ${pct(1 - r.y - r.h)} ${pct(r.x)} round ${raio.toFixed(1)}px)`, quadro, pessoa }
}

/** Toca um som de apoio agora: o arquivo a partir de `desde`, no ganho, por no máximo `dur` s. Pelo Web Audio (o som
 *  decodificado uma vez e guardado), para o ganho passar de 1: o fader de Sons e Transições acima de 0 dB e o fator da
 *  voz sobem de verdade (o `volume` de um <audio> para em 1). Enquanto o arquivo decodifica, o <audio> de antes. */
const buffers = new Map<string, AudioBuffer | Promise<AudioBuffer | null>>()
function bufferDe(url: string): AudioBuffer | null {
  const b = buffers.get(url)
  if (b instanceof AudioBuffer) return b
  if (!b) {
    try {
      audio ??= new AudioContext()
      const ctx = audio
      buffers.set(url, fetch(url).then((r) => r.arrayBuffer()).then((x) => ctx.decodeAudioData(x))
        .then((buf) => { buffers.set(url, buf); return buf }).catch(() => null))
    } catch { /* sem Web Audio */ }
  }
  return null
}
function tocarSom(e: SomNoTempo, velocidade: number) {
  const vel = (e.vel ?? 1) * velocidade
  const buf = bufferDe(e.url)
  if (buf && audio) {
    if (audio.state === 'suspended') void audio.resume()
    const fonte = audio.createBufferSource()
    fonte.buffer = buf
    fonte.playbackRate.value = vel
    const g = audio.createGain()
    g.gain.value = Math.max(e.ganho, 0)
    fonte.connect(g).connect(audio.destination)
    fonte.start(0, Math.min(e.desde, buf.duration), e.dur ? e.dur * (e.vel ?? 1) : undefined)
    return
  }
  const a = new Audio(e.desde > 0 ? `${e.url}#t=${e.desde.toFixed(3)}` : e.url)
  a.volume = Math.min(Math.max(e.ganho, 0), 1)
  a.playbackRate = vel
  void a.play().catch(() => {})
  if (e.dur) window.setTimeout(() => a.pause(), (e.dur / velocidade) * 1000)
}
