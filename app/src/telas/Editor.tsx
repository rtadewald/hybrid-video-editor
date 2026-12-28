import { ArvoreTags, casa, temTag, useTagLembrada, CapaMidia, TagsMidia, DetalheMidia, Onda, FORMATOS, noFormato, useFormatoLembrado, type MidiaBanco } from './Biblioteca'
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Icone from '../Icone'
import { cache, ler, useApi } from '../api'
import { AJUSTES, comAjustes, padraoDe, rapidosDe } from '../previa/ajustes'
import { emCampo, palavraEm, tempo, useProjeto, useVivo, type Cena, type Comentario, type PalavraBruta } from '../projeto'
import { Previa } from '../previa/Previa'
import { ALTURA_PADRAO, blocosDaLegenda } from '../previa/legenda'
import type { BibliotecaPrevia, CenaApi, ProjetoApi } from '../previa/tipos'
import { aspecto, telaCheia as ehTelaCheia, proporcaoFixa } from '../previa/adaptar'
import { formaSemEscolha } from '../previa/divisao'
import { ENTRADAS_SOBREPOSTO, FUNDOS, SOBREPOSTO_PADRAO, type Sobreposto } from '../previa/desenho'
import { JanelaDirecao, LinhaBruto, LinhaCenas, Roteiro, cortesDoBruto, mapas, type Corte, type Selecao } from './Linhas'
import { CartaoPreset, type Preset } from './Presets'
import './editor.css'

// os 4 estados de um comentário (sem versões): aberto (o criador acabou de fazer, ou recusou: `refazer`), revisão (o
// Claude corrigiu e respondeu; falta o veredito), aprovado (✓) e recusado (♻️: volta para o Claude refazer)
type EstadoCom = 'aberto' | 'revisao' | 'aprovado' | 'recusado'
const ROTULO_COM: Record<EstadoCom, string> = { aberto: 'Aberto', revisao: 'Revisão', aprovado: 'Aprovado', recusado: 'Recusado' }
const estadoCom = (c: Comentario): EstadoCom => (c.aprovado ? 'aprovado' : c.refazer ? 'recusado' : c.resolvido ? 'revisao' : 'aberto')

// A tela do Editor (spec §4) sobre o projeto aberto (servidor/api.md). Em cima, as etapas em abas (as do 18), o
// desfazer, as versões e o Exportar. Cada etapa tem a sua disposição, a do 18:
// · Pré-processamento: a linha vertical do bruto (onda, palavras, cortes) | o vídeo e o detalhe | velocidade, look e
//   enquadramento. Sem linha do tempo horizontal.
// · Direção: a linha vertical das cenas | o vídeo | a cena (disposição, insert, o que aparece) e os comentários.
// · Inserts (o desenho do Rodrigo): o vídeo | o painel da cena (Opções · Encaixe · Comentários); a linha do tempo.
// · Transições: o corte (a transição dele, as favoritas do par e as outras, o som) | o vídeo | os comentários; a linha
//   do tempo com a transição de cada corte.
// · Áudio: a voz e a trilha | o vídeo | o mixer e os comentários; a linha do tempo com a voz, os sons e a trilha.
// · Legenda: a legenda | o vídeo | os comentários; a linha do tempo com os blocos.
// Tudo o que o criador muda vira um comando do motor (o mesmo `ed` do Claude, com autor "criador"). Laranja = onde se
// está (a etapa, a cena, a palavra, a agulha); verde = o que está escolhido ou feito.
const ETAPAS = [
  ['pre', 'Pré-processamento', 'corte'], ['direcao', 'Direção', 'cenas-v'], ['inserts', 'Inserts', 'camadas'],
  ['transicoes', 'Transições', 'transicoes'], ['audio', 'Áudio', 'musica'], ['legenda', 'Legenda', 'legenda'],
] as const
type Etapa = (typeof ETAPAS)[number][0]
// (a etapa Transições saiu para o pé do Inserts em 21/12/2026 e voltou no mesmo dia, como a do 18: o corte e a
// transição dele, com a automática das favoritas do par)
const ANTIGAS: Record<string, Etapa> = { transcricao: 'pre', cortes: 'pre', ajuste: 'pre' }
const QUADRO = 1 / 30
// o tempo como no 19: m:ss,d
const decimos = (s: number) => { const d = Math.floor(Math.max(0, s) * 10 + 1e-6); return `${Math.floor(d / 600)}:${String(Math.floor(d / 10) % 60).padStart(2, '0')},${d % 10}` }
const BASE = [['Espaço', 'tocar'], ['C', 'comentar / geral'], ['I O', 'trecho'], ['F', 'tela cheia'], ['⌘Z', 'desfazer'], ['⌘+ ⌘−', 'zoom'], ['⌘1…⌘6', 'etapas']]
const ATALHOS: Record<Etapa, string[][]> = {
  pre: [['Espaço', 'tocar'], ['↑ ↓', 'palavra'], ['⇧ ↑ ↓', 'frase'], ['← →', '0,5 s'], ['⇧ ← →', '5 s'], ['⌥ ← →', '10 ms'], ['E', 'ouvir a emenda'],
    ['arrastar a alça', 'mover a ponta do corte'], ['↑ ↓ na alça', '10 ms'], ['⇧ ↑ ↓ na alça', '1 ms'], ['⌥ ↑ ↓ na alça', '50 ms'], ['Esc', 'sair do corte'], ['⌘ roda', 'zoom']],
  direcao: [...BASE, ['← →', 'quadro'], ['⇧ ← →', 'cena'], ['S', 'dividir'], ['⌫', 'juntar'], ['R', 'começo da cena / anterior'], ['T', 'próxima cena']],
  inserts: [...BASE, ['← →', 'quadro'], ['⇧ ← →', 'cena'], ['R', 'começo da cena / anterior'], ['T', 'próxima cena']],
  transicoes: [...BASE, ['← →', 'quadro'], ['⇧ ← →', 'corte'], ['R', 'ver o corte']],
  audio: [...BASE, ['← →', 'quadro'], ['⇧ ← →', 'cena'], ['R', 'começo da cena / anterior'], ['T', 'próxima cena']],
  legenda: [...BASE, ['← →', 'quadro'], ['⇧ ← →', 'cena'], ['R', 'começo da cena / anterior'], ['T', 'próxima cena']],
}
const DIAGRAMA: Record<string, string> = {
  'full-ator': 'dfull', 'dividida-50-50': 'd5050', 'dividida-70-30': 'd7030', caixa: 'dcaixa', canto: 'dcanto',
  'insert-tela-cheia': 'dcheia', comentario: 'dcaixa', peca: 'dcheia', sobreposto: 'dfull',
}
const VINHETAS: [string, string][] = [['nenhuma', 'Nenhuma'], ['leve', 'Leve'], ['media', 'Média'], ['forte', 'Forte']]
const LIMPEZAS: [string, string][] = [['sem', 'Sem'], ['leve', 'Leve'], ['media', 'Média'], ['forte', 'Forte']]
const CANAIS: [string, string][] = [['ator', 'Ator'], ['presets', 'Sons'], ['transicoes', 'Transições'], ['fundo', 'Trilha']]
const NOME_MOMENTO: Record<string, string> = { entrada: 'Entrada', troca: 'Troca', saida: 'Saída', mergulho: 'Mergulho', zoom: 'Zoom' }
type Disposicao = { id: string; nome: string; aceita: string[]; personalizado?: boolean; sem_preset?: boolean }
type Catalogo = { formatos: Record<string, { disposicoes: Disposicao[] }> }
type Midia = { codigo: string; nome: string; miniatura?: string | null; descricao?: string; tags?: string[]; tipo?: string }
type Item = { codigo: string; nome: string }
type Transicao = Item & { id?: string; descricao?: string; url?: string; som?: { som: string | null; opcoes?: string[] } | null; efeito?: { tipo: string } }
/** A ordem e as favoritas de cada grupo de par (`/api/transicoes/pares`: `familia:de>para` → os ids, as N primeiras são as favoritas). */
type OrdemTransicoes = { ordem: Record<string, { ids: string[]; favoritas: number }> }
const GRUPO: Record<string, string> = { ator: 'Full ator', dividida: 'Tela dividida', cheia: 'Tela cheia' }
const nomeGrupoPar = (k?: string) => { const [de, para] = (k ?? '').replace(/^familia:/, '').split('>'); return de && para ? `${GRUPO[de] ?? de} → ${GRUPO[para] ?? para}` : '' }
type Trilha = { codigo: string; id: string; nome: string; clima?: string; bpm?: number; duracao?: number; url: string }
type Lut = { id: string; nome: string }
type Exportacao = { estado: 'parada' | 'rodando' | 'pronta' | 'erro'; progresso?: number; arquivo?: string; erro?: string }
type Ator = { x?: number; y?: number; escala?: number; dx?: number; dy?: number; zoom?: number; cabeca?: boolean }
type Faixa = [string, React.ReactNode, string?]
/** `vivo`: o que o valor arrastado muda nos ajustes da cena (`encaixe.ajustes`), para a prévia acompanhar o arrasto sem
 *  esperar o comando e a volta do projeto. */
type AjusteVivo = { n: number; ajustes: Record<string, unknown>; cena?: Record<string, unknown> } // cena: campos da própria cena (a altura da legenda)
/** Os fundos atrás do card (os do 18). */
const NOMES_FUNDO: Record<string, string> = { verde_claro: 'Verde claro', papel: 'Papel', nevoa: 'Névoa azul', chuva: 'Chuva', gradiente: 'Gradiente escuro', quente: 'Quente (Claude)' }

type CfgSlider = { min: number; max: number; passo?: number; de: number; gravar: (v: number) => void; mostrar?: (v: number) => string; vivo?: (v: number) => AjusteVivo }

/** O ajuste arrastado, fora do estado do Editor: só a prévia o ouve. Arrastar redesenhava o Editor inteiro a cada passo
 *  (numa VSL de 500 cenas, ~60 ms cada); agora mexe só o controle e, no máximo uma vez por quadro, a prévia. */
type CanalVivo = ReturnType<typeof canalVivo>
function canalVivo() {
  let atual: AjusteVivo | null = null
  let prox: AjusteVivo | null = null
  let pedido = false
  const ouvintes = new Set<(x: AjusteVivo | null) => void>()
  const avisar = () => ouvintes.forEach((f) => f(atual))
  return {
    atual: () => atual,
    /** arrastando: vale no próximo quadro */
    por(x: AjusteVivo) { prox = x; if (pedido) return; pedido = true; requestAnimationFrame(() => { pedido = false; atual = prox; avisar() }) },
    /** agora (soltar, desfazer) */
    agora(x: AjusteVivo | null) { prox = x; atual = x; avisar() },
    ouvir(f: (x: AjusteVivo | null) => void) { ouvintes.add(f); return () => { ouvintes.delete(f) } },
  }
}

/** A prévia com o ajuste arrastado já aplicado na cena (só ela muda; o resto do projeto é o mesmo objeto). */
function PreviaViva({ canal, dados, ...resto }: { canal: CanalVivo } & React.ComponentProps<typeof Previa>) {
  const [aj, setAj] = useState(canal.atual)
  useEffect(() => canal.ouvir(setAj), [canal])
  const d = useMemo(() => {
    if (!aj) return dados
    const cenas = dados.cenas.map((c) => {
      if (c.n !== aj.n) return c
      const enc = (c.encaixe ?? {}) as { ajustes?: Record<string, unknown> }
      return { ...c, ...aj.cena, encaixe: { ...enc, ajustes: { ...(enc.ajustes ?? {}), ...aj.ajustes } } }
    })
    return { ...dados, cenas } as typeof dados
  }, [dados, aj])
  return <Previa dados={d} {...resto} />
}

/** Um slider que mexe solto e grava ao soltar (um comando só). Solto, o valor novo fica (no controle e na prévia) até o
 *  projeto voltar com ele: uma leitura que chega antes da do comando não o desfaz (era o "vai, volta e depois de 1 s
 *  avança"); recusado (erro na tela) ou sem volta em 5 s, vale o gravado. */
function Deslizador({ rotulo, c, pontas, desligado, erro, canal }: { rotulo: string; c: CfgSlider; pontas?: [string, string]; desligado?: boolean; erro?: string | null; canal: CanalVivo }) {
  const [arr, setArr] = useState<{ v: number; solto?: boolean } | null>(null)
  const igual = (a: number, b: number) => Math.abs(a - b) <= (c.max - c.min) / 400
  useEffect(() => {
    if (arr?.solto && igual(c.de, arr.v)) { setArr(null); canal.agora(null) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c.de, arr])
  useEffect(() => {
    if (erro) setArr((a) => { if (a?.solto) { canal.agora(null); return null } return a })
  }, [erro, canal])
  const v = arr ? arr.v : c.de
  const gravar = () => {
    if (!arr || arr.solto) return
    if (igual(arr.v, c.de)) { setArr(null); canal.agora(null); return }
    setArr({ v: arr.v, solto: true })
    const vivo = c.vivo?.(arr.v) ?? null
    canal.agora(vivo)
    c.gravar(arr.v)
    window.setTimeout(() => { setArr((a) => (a?.solto ? null : a)); if (vivo && canal.atual() === vivo) canal.agora(null) }, 5000)
  }
  return (
    <div className="bloco">
      <label className="rotulo">{rotulo}{c.mostrar && <b>{c.mostrar(v)}</b>}</label>
      <input type="range" className="slider" min={c.min} max={c.max} step={c.passo ?? 0.005} value={v} disabled={desligado}
        style={{ '--p': `${((v - c.min) / (c.max - c.min)) * 100}%` } as React.CSSProperties}
        onChange={(e) => { const x = Number(e.target.value); setArr({ v: x }); if (c.vivo) canal.por(c.vivo(x)) }}
        onPointerUp={gravar} onKeyUp={gravar} onBlur={gravar} />
      {pontas && <div className="pontas"><small>{pontas[0]}</small><small>{pontas[1]}</small></div>}
    </div>
  )
}

const num = (x: number, casas = 2) => x.toFixed(casas).replace('.', ',')

// Os dois controles do ator, conforme a disposição (os mesmos números que a prévia lê em `encaixe.ajustes.ator`): na
// tela dividida, o deslocamento e o zoom sobre o enquadramento automático; no canto e na caixa, a altura e o tamanho.
// O valor do slider cresce para a direita = mais alto / maior.
/** O Encaixe por conceito: cada um junta as disposições do catálogo que são variações dele (a proporção, a forma do ator). */
const CONCEITOS = [
  { id: 'ator', nome: 'Só o ator', curto: 'Ator', disps: ['full-ator'], padrao: 'full-ator' },
  { id: 'dividida', nome: 'Tela dividida', curto: 'Dividida', disps: ['dividida-50-50', 'dividida-70-30'], padrao: 'dividida-50-50' },
  { id: 'sobre', nome: 'Ator sobre o insert', curto: 'Sobre', disps: ['caixa', 'canto'], padrao: 'canto' },
  { id: 'insert', nome: 'Só o insert', curto: 'Insert', disps: ['insert-tela-cheia'], padrao: 'insert-tela-cheia' },
  // o insert sobreposto: o ator inteiro e a mídia por cima dele (uma imagem, um vídeo, uma tarja), onde e como o criador quer
  { id: 'sobreposto', nome: 'Insert sobreposto', curto: 'Sobreposto', disps: ['sobreposto'], padrao: 'sobreposto' },
  // o Personalizado: o que o criador pede e o Claude cria por fora (um motion novo, um insert diferente); cada um vira
  // uma variação dele (as disposições do catálogo com `personalizado`), a primeira a Caixinha do comentário
  { id: 'personalizado', nome: 'Personalizado', curto: 'Personal.', disps: ['comentario'], padrao: 'comentario' },
]
const numero = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)

/** Uma grade de cartões em pé (9:16 e o nome embaixo) que cabe inteira na área dela: mede a área e escolhe o número de
 *  colunas que deixa os cartões maiores sem passar da altura (todos à vista, sem rolar). */
function GradeQueCabe({ n, children, max = 170, nome = 44, className = 'presets-cena presets-faixa grade-cabe' }: { n: number; children: React.ReactNode; max?: number; nome?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [cols, setCols] = useState<[number, number] | null>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const medir = () => {
      const W = el.clientWidth, H = el.clientHeight, g = 8
      if (!W || !H || !n) return
      // pela largura: de 4 a 6 por linha (menos, se não há tantos), cada cartão com no máximo `max` px e pelo menos
      // MIN (o nome tem de caber); o que não cabe na altura rola. Pela altura, com o painel baixo, tudo caía numa linha só
      const MIN = 84
      let c = Math.min(n, Math.max(4, Math.ceil((W + g) / (max + g))), 6)
      while (c > 1 && (W - (c - 1) * g) / c < MIN) c--
      const melhor: [number, number] = [c, Math.min((W - (c - 1) * g) / c, max)]
      void H
      setCols((x) => (x && x[0] === melhor[0] && Math.abs(x[1] - melhor[1]) < 1 ? x : melhor))
    }
    medir()
    const ro = new ResizeObserver(medir)
    ro.observe(el)
    return () => ro.disconnect()
  }, [n, max, nome])
  return (
    <div ref={ref} className={className} style={cols ? { gridTemplateColumns: `repeat(${cols[0]}, ${Math.floor(cols[1])}px)` } : undefined}>
      {children}
    </div>
  )
}

function controlesDoAtor(disp: string) {
  if (disp.startsWith('dividida')) return {
    pos: { min: -0.15, max: 0.15, de: (a: Ator) => -(a.dy ?? 0), para: (v: number) => ({ dy: +(-v).toFixed(3) }) },
    tam: { min: 1, max: 1.6, de: (a: Ator) => Math.max(a.zoom ?? 1, 1), para: (v: number) => ({ zoom: +v.toFixed(3) }) },
  }
  if (disp === 'canto' || disp === 'caixa') {
    const padrao = disp === 'canto' ? { y: 1 - 0.34 / 2 - 0.035, escala: 0.34 } : { y: 0.82, escala: 0.41 }
    return {
      pos: { min: 0.05, max: 0.7, de: (a: Ator) => 1 - (a.y ?? padrao.y), para: (v: number) => ({ y: +(1 - v).toFixed(3) }) },
      tam: { min: 0.2, max: 0.7, de: (a: Ator) => a.escala ?? padrao.escala, para: (v: number) => ({ escala: +v.toFixed(3) }) },
    }
  }
  return null
}

// a velocidade da prévia: o botão abre a escolha (0,5× a 2×) logo acima dele; fecha ao escolher, fora ou no Esc
const VELOCIDADES = [0.5, 1, 1.25, 1.5, 2]
function EscolherVel({ vel, onVel }: { vel: number; onVel: (v: number) => void }) {
  const [aberta, setAberta] = useState(false)
  useEffect(() => {
    if (!aberta) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setAberta(false) } }
    addEventListener('keydown', esc, true)
    return () => removeEventListener('keydown', esc, true)
  }, [aberta])
  const rotulo = (v: number) => `${String(v).replace('.', ',')}×`
  return (
    <span className="vel-escolha">
      <button className={`vel-ciclo${aberta ? ' aberta' : ''}`} title="Velocidade" onClick={() => setAberta(!aberta)}>{rotulo(vel)}</button>
      {aberta && <>
        <span className="vel-fora" onClick={() => setAberta(false)} />
        <span className="vel-opcoes" role="menu">
          <small>Velocidade</small>
          {VELOCIDADES.map((v) => <button key={v} role="menuitemradio" aria-checked={v === vel} className={v === vel ? 'ativa' : ''}
            onClick={() => { onVel(v); setAberta(false) }}>{rotulo(v)}</button>)}
        </span>
      </>}
    </span>
  )
}

export default function Editor({ slug, ativo = true }: { slug?: string | null; ativo?: boolean }) {
  const pj = useProjeto(slug ?? null)
  const catalogo = useApi<Catalogo>('catalogo').dados
  const banco = useApi<Midia[]>('banco').dados
  // os presets da biblioteca; um "Salvar como padrão do preset" troca o dele aqui mesmo, sem reler a lista
  const presetsBase = useApi<Item[]>('presets').dados
  const [presetsMudados, setPresetsMudados] = useState<Record<string, Item>>({})
  const presets = useMemo(() => presetsBase?.map((x) => presetsMudados[(x as unknown as { codigo: string }).codigo] ?? x) ?? null, [presetsBase, presetsMudados])
  const transicoes = useApi<Transicao[]>('transicoes').dados
  const paresTra = useApi<OrdemTransicoes>('transicoes/pares').dados
  const motions = useApi<BibliotecaPrevia['motions']>('motions').dados
  // as mídias e os motions pelo código: os chips das marcas do @ nos comentários
  const porCodigo = useMemo(() => new Map<string, Midia>([...(banco ?? []), ...((motions ?? []) as unknown as Midia[])].map((x) => [x.codigo, x])), [banco, motions])
  const sonsBib = useApi<BibliotecaPrevia['sons']>('sons').dados
  // a biblioteca da prévia num objeto estável: um objeto novo a cada render (12x/s tocando) fazia a prévia remontar o
  // projeto e reiniciar o laço de reprodução (pausa e play no ator) a cada aviso de tempo: as travadinhas
  const bibPrevia = useMemo(() => (presets && motions && sonsBib ? { presets, motions, sons: sonsBib, transicoes: transicoes ?? [] } as unknown as BibliotecaPrevia : null), [presets, motions, sonsBib, transicoes])
  const trilhas = useApi<Trilha[]>('trilhas').dados
  const luts = useApi<Lut[]>('luts').dados
  const picos = useApi<{ por_segundo: number; picos: number[] }>(slug ? `projetos/${encodeURIComponent(slug)}/picos` : 'nada').dados
  const exportacao = useVivo<Exportacao>(slug ? `projetos/${encodeURIComponent(slug)}/exportacao` : null, 2000).dados
  // a agulha lembrada por vídeo: ao trocar de tela e voltar, ele volta onde estava
  const [t, setT] = useState(() => Number(localStorage.getItem(`agulha.${slug}`)) || 0)
  const agulhaSalva = useRef(t)
  useEffect(() => { if (slug && Math.abs(t - agulhaSalva.current) >= 0.25) { agulhaSalva.current = t; localStorage.setItem(`agulha.${slug}`, t.toFixed(2)) } }, [t, slug])
  const [tocando, setTocando] = useState(false)
  // escondido (outra página à vista): para de tocar e não ouve o teclado
  const ativoVivo = useRef(ativo)
  ativoVivo.current = ativo
  useEffect(() => { if (!ativo) setTocando(false) }, [ativo])
  const [vel, setVel] = useState(1)
  // a linha do tempo com zoom: em vídeo longo, ajustar à largura apertava 500 cenas em 1.800 px; o padrão é no mínimo
  // 8 px por segundo, com rolagem lateral que acompanha a agulha (− e + mudam, ⤢ ajusta à largura)
  const [zoom, setZoom] = useState<number | null>(null)
  const [largPista, setLargPista] = useState(0)
  const rolo = useRef<HTMLDivElement | null>(null)
  // estável (useCallback): uma ref nova a cada render religava o observador e somava um ouvinte de roda por render (12
  // por segundo tocando), e a pinça depois de um minuto multiplicava o zoom centenas de vezes
  const refRolo = useCallback((el: HTMLDivElement | null) => {
    rolo.current = el
    if (!el) return
    const ro = new ResizeObserver(() => setLargPista(el.clientWidth))
    ro.observe(el)
    setLargPista(el.clientWidth)
    // a pinça do trackpad chega como roda com ctrl: vira zoom da linha, não da página
    const roda = (e: WheelEvent) => { if (!e.ctrlKey) return; e.preventDefault(); vivo.current.zoom(Math.exp(-e.deltaY * 0.01)) }
    el.addEventListener('wheel', roda, { passive: false })
    return () => { ro.disconnect(); el.removeEventListener('wheel', roda); rolo.current = null }
  }, [])
  const [etapa, setEtapaBruta] = useState<Etapa>(() => {
    const e = localStorage.getItem(`etapa.${slug}`) ?? ''
    return ETAPAS.some(([id]) => id === e) ? (e as Etapa) : ANTIGAS[e] ?? 'inserts'
  })
  const [, setMenu] = useState<string | null>(null)
  // o menu do botão direito numa mídia da cena: usar no vídeo ou deixar como alternativa
  const [menuMidia, setMenuMidia] = useState<{ x: number; y: number; itens: [string, () => Promise<unknown> | void][] } | null>(null)
  // a caixa do comentário novo, como no 19: acompanha a agulha até começar a escrever (aí pausa e prende o instante);
  // I e O marcam um trecho; C desliga o tempo (comentário geral); o rascunho fica guardado ao sair
  type Nova = { preso: boolean; geral: boolean; t: number; fim: number | null }
  const rascunhoSalvo = (() => { try { return JSON.parse(localStorage.getItem(`rascunho.${slug}`) ?? 'null') as { texto: string; nova: Nova } | null } catch { return null } })()
  const [texto, setTexto] = useState(rascunhoSalvo?.texto ?? '')
  const [nova, setNova] = useState<Nova>(rascunhoSalvo?.nova ?? { preso: false, geral: false, t: 0, fim: null })
  const [entrada, setEntrada] = useState<number | null>(null)
  const [anexos, setAnexos] = useState<{ nome: string; dados: string; tipo: string }[]>([])
  const [editando, setEditando] = useState<{ id: string; texto: string } | null>(null)
  const [ampliado, setAmpliado] = useState<string | null>(null) // o print (ou vídeo) aberto grande
  const [soltando, setSoltando] = useState(false)
  const [verAtalhos, setVerAtalhos] = useState(false)
  const [cheia, setCheia] = useState(false)
  const [layoutIns, setLayoutIns] = useState<'alto' | 'atual' | 'solto' | 'embaixo'>(() => { const v = localStorage.getItem('inserts.layout'); return v === 'alto' || v === 'solto' || v === 'embaixo' ? v : 'atual' })
  // nos arranjos sem a coluna de comentários, eles moram na gaveta da borda direita
  const comGaveta = layoutIns === 'solto' || layoutIns === 'embaixo'
  // no arranjo "solto", os comentários moram numa gaveta escondida na borda direita: sai ao chegar o mouse, ao apertar C ou
  // ao clicar no + que surge na linha do tempo; fica aberta enquanto há um comentário sendo escrito
  const [gaveta, setGaveta] = useState(false)
  const [balao, setBalao] = useState<number | null>(null)
  // tocando, a lista de comentários acompanha a agulha: o último comentário que já passou fica à vista (a não ser que o
  // mouse esteja na lista: aí ela é do criador)
  const comVisto = useRef<Element | null>(null)
  useEffect(() => {
    if (!tocando) return
    document.querySelectorAll('.coms').forEach((ul) => {
      if (ul.matches(':hover')) return
      const itens = [...ul.querySelectorAll<HTMLElement>('li[data-t]')]
      const alvo = itens.filter((li) => Number(li.dataset.t) <= t + 0.3).at(-1) ?? itens[0]
      if (!alvo || alvo === comVisto.current) return
      comVisto.current = alvo
      alvo.scrollIntoView({ block: 'center', behavior: 'smooth' })
    })
  }, [t, tocando])
  const sobreGaveta = useRef(false)
  // o clique no encaixe aparece na hora: o valor escolhido vale até o projeto recarregar (numa VSL longa, ~0,5 s)
  const [otimista, setOtimista] = useState<Record<string, string>>({})
  // o Personalizado aberto numa cena (sem mudar a disposição) e o rascunho do pedido de cada cena
  const [persAberto, setPersAberto] = useState<number | null>(null)
  const [pedidoTxt, setPedidoTxt] = useState<Record<number, string>>({})
  const [verMidia, setVerMidia] = useState<string | null>(null)
  const [verDirecao, setVerDirecao] = useState(false)
  // a recarga limpa o otimista; sem nada nele, o mesmo objeto (um {} novo era um render a mais por recarga)
  useEffect(() => {
    setOtimista((o) => (Object.keys(o).length ? {} : o))
  }, [pj.dados, pj.lido])
  const [canal] = useState(canalVivo)
  useEffect(() => {
    if (!verAtalhos) return
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setVerAtalhos(false) } }
    addEventListener('keydown', esc, true)
    return () => removeEventListener('keydown', esc, true)
  }, [verAtalhos])
  const [arrobaEm, setArrobaEm] = useState<number | null>(null) // onde o @ foi digitado (o Marcar do banco aberto)
  const arrobaEdicao = useRef<{ id: string; texto: string } | null>(null) // o @ digitado editando um comentário (o texto de então)
  // os comentários: o filtro por estado, os aprovados e recusados abertos à mão (fecham numa linha), e o comentário da
  // agulha (o último que ela passou), para a lista ir até um comentário recém-feito
  const [verAprovados, setVerAprovados] = useState(false)
  // aprovado agora: o check, a animação de saída e só então some da lista (o pedido vai ao fim da animação)
  const [saindo, setSaindo] = useState<string[]>([])
  const [abertosAprov, setAbertosAprov] = useState<string[]>([])
  // recusado agora: a caixinha do porquê abre em cima do comentário (vai junto do texto, para o Claude ler ao refazer)
  const [motivo, setMotivo] = useState<{ id: string; v: string } | null>(null)
  const salvarMotivo = (c: Comentario) => {
    const v = motivo?.id === c.id ? motivo.v.trim() : ''
    if (v) pj.mudarComentario(c.id, { texto: `${c.texto.trim()}\n♻️ ${v}` })
    setMotivo(null)
  }
  const atualCom = useRef('')
  const rolarAoChegar = useRef(false)
  const [rascunho, setRascunho] = useState<{ chave: string; v: string } | null>(null)
  // o valor arrastado (e, solto, gravado) vale no controle e na prévia até o projeto voltar com ele: antes o controle
  // voltava ao valor velho e a prévia só mudava ~0,5 s depois de soltar
  const [arrasto, setArrasto] = useState<{ chave: string; v: number; solto?: boolean } | null>(null)
  const [sel, setSel] = useState<Selecao>(null)
  const [cortando, setCortando] = useState(false)
  const [roteiro, setRoteiro] = useState(false)
  const [amostra, setAmostra] = useState<string | null>(null)
  // na etapa Áudio, o trecho da trilha que a lista muda (null: o trecho sob a agulha)
  const [trechoSel, setTrechoSel] = useState<number | null>(null)
  const [copiado, setCopiado] = useState(false)
  // o seletor do banco trocando uma mídia da opção escolhida: qual (a posição) e o código dela, que abre marcado
  const [trocar, setTrocar] = useState<{ k: number; codigo?: string } | false>(false)
  const [somar, setSomar] = useState(false) // o seletor do banco somando mídias à opção escolhida (presets de várias)
  const [doBanco, setDoBanco] = useState<string | null>(null) // a busca do seletor do banco (Inserts); null = fechado
  const [cenaDoBanco, setCenaDoBanco] = useState<number | undefined>()
  const setEtapa = (e: Etapa) => { setEtapaBruta(e); localStorage.setItem(`etapa.${slug}`, e); setMenu(null); setCortando(false) }
  const campo = useRef<HTMLTextAreaElement>(null)
  const quadro = useRef<HTMLDivElement>(null)
  const ateFim = useRef<number | null>(null)
  const tVivo = useRef(0)
  tVivo.current = t
  useEffect(() => { // o rascunho da caixa de comentário fica guardado ao sair; a caixa cresce com o texto
    localStorage.setItem(`rascunho.${slug}`, JSON.stringify(texto.trim() ? { texto, nova } : null))
    const el = campo.current
    if (el) { el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 160)}px` }
  }, [texto, nova, slug])

  const d = pj.dados
  // o aviso quando o Claude resolve um comentário: um cartão no canto (some sozinho) e, com a janela escondida, a
  // notificação do sistema (a permissão é pedida no 1º clique do criador no editor)
  const [avisosRes, setAvisosRes] = useState<{ id: string; n: number; quando: number; geral?: boolean; texto: string; resposta: string }[]>([])
  const resAntes = useRef<{ slug: string; abertos: Set<string> } | null>(null)
  useEffect(() => {
    if (typeof Notification === 'undefined' || Notification.permission !== 'default') return
    const pedir = () => { Notification.requestPermission().catch(() => {}) }
    window.addEventListener('pointerdown', pedir, { once: true })
    return () => window.removeEventListener('pointerdown', pedir)
  }, [])
  useEffect(() => {
    const lista = d?.comentarios
    if (!lista || !slug) return
    const abertos = new Set(lista.filter((c) => !c.resolvido).map((c) => c.id))
    const antes = resAntes.current
    resAntes.current = { slug, abertos }
    if (!antes || antes.slug !== slug) return
    const ordem = [...lista].sort((a, b) => (a.geral ? -1 : a.t) - (b.geral ? -1 : b.t)).map((c) => c.id)
    const novos = lista.filter((c) => c.resolvido && c.resolvido_por === 'claude' && antes.abertos.has(c.id))
      .map((c) => ({ id: c.id, n: ordem.indexOf(c.id) + 1, quando: c.t, geral: c.geral, texto: c.texto, resposta: c.resposta ?? '' }))
    if (!novos.length) return
    setAvisosRes((v) => [...v.filter((x) => !novos.some((y) => y.id === x.id)), ...novos])
    novos.forEach((x) => setTimeout(() => setAvisosRes((v) => v.filter((y) => y.id !== x.id)), 9000))
    if (document.hidden && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      const um = novos[0]
      const nt = new Notification(novos.length > 1 ? `Claude resolveu ${novos.length} comentários` : `Claude resolveu o #${um.n} (${um.geral ? 'geral' : tempo(um.quando)})`,
        { body: novos.length > 1 ? novos.map((x) => `#${x.n} ${x.texto}`).join(' · ') : um.resposta || um.texto, tag: `res-${slug}` })
      nt.onclick = () => { window.focus(); nt.close() }
    }
  }, [d?.comentarios, slug])
  const duracao = d?.duracao ?? 0
  const cenas = d?.cenas ?? []
  const atual: Cena | undefined = cenas.find((c) => t >= c.ini && t < c.fim) ?? cenas[cenas.length - 1]
  // a etapa Transições (do 18): o corte selecionado é sempre o próximo a partir da agulha (a cena que entra nele);
  // tocando, fica o que estava (o R toca o corte e passa dele)
  const corteFixo = useRef<number | null>(null)
  const corteSel: Cena | undefined = (() => {
    const fixo = tocando ? cenas.find((c) => c.n === corteFixo.current) : undefined
    return fixo ?? cenas.find((c) => c.n > 1 && c.ini >= t - 0.05) ?? (cenas.length > 1 ? cenas[cenas.length - 1] : undefined)
  })()
  corteFixo.current = corteSel?.n ?? null
  // o seletor do banco fecha quando a cena muda (a escolha é sempre para a cena que está na tela)
  if (atual?.n !== cenaDoBanco) { setCenaDoBanco(atual?.n); if (doBanco != null) setDoBanco(null); setSomar(false); setTrocar(false) }
  const travado = !!d?.trava
  const trans: PalavraBruta[] = useMemo(() => d?.transcricao ?? [], [d?.transcricao])
  // os clipes do bruto (os intercalados, vídeos de fora entre duas falas, não estão no bruto)
  const clipes = useMemo(() => (d?.clipes ?? []).filter((c) => !c.intercalado), [d?.clipes])
  const duracaoBruto = useMemo(() => Math.max(trans[trans.length - 1]?.fim ?? 0, ...clipes.map((c) => c.fim), picos ? picos.picos.length / picos.por_segundo : 0), [trans, clipes, picos])
  const cortes = useMemo(() => cortesDoBruto(clipes, trans, duracaoBruto), [clipes, trans, duracaoBruto])
  const mapa = useMemo(() => mapas(clipes), [clipes])
  const agora = d?.palavras.length ? palavraEm(d.palavras, t) : null
  // os derivados do projeto e da biblioteca, refeitos só quando eles mudam (o Editor redesenha ~12 vezes por segundo
  // tocando), e as funções que vão para as listas longas (as 530 cenas, as 13 mil palavras) estáveis, para o memo delas valer
  const disps = useMemo(() => Object.fromEntries((catalogo?.formatos[d?.projeto.formato ?? '9:16']?.disposicoes ?? []).map((x) => [x.id, x])), [catalogo, d?.projeto.formato])
  const nomeSom = useMemo(() => Object.fromEntries(((sonsBib ?? []) as unknown as Item[]).map((x) => [x.codigo, x.nome])), [sonsBib])
  // o nome de qualquer código da biblioteca (a direção completa mostra os nomes, não só os códigos)
  const nomesBib = useMemo(() => new Map<string, string>(([banco, motions, presets, transicoes, sonsBib] as unknown as (Item[] | undefined)[]).flatMap((l) => (l ?? []).map((x): [string, string] => [x.codigo, x.nome]))), [banco, motions, presets, transicoes, sonsBib])
  const nomeDe = useCallback((cod: string) => nomesBib.get(cod) ?? nomesBib.get(cod.split('.')[0]), [nomesBib])
  const nomeDisp = useCallback((id?: string | null) => (id ? disps[id]?.nome ?? id : ''), [disps])
  const iniDe = useMemo(() => Object.fromEntries((d?.palavras ?? []).map((w) => [w.id, w.ini])), [d?.palavras])
  // os blocos da legenda (só na etapa Legenda), com a disposição de cada instante por busca binária nas cenas: refeitos a
  // cada render, com um find nas cenas para cada bloco, custavam dezenas de ms por tique numa VSL
  const blocosLeg = useMemo(() => {
    if (!d || etapa !== 'legenda') return []
    const cs = d.cenas
    const dispEm = (s: number) => {
      let a = 0, b = cs.length
      while (a < b) { const m = (a + b) >> 1; if (s < cs[m].fim) b = m; else a = m + 1 }
      const c = cs[a]
      return c && s >= c.ini ? c.efetiva?.disposicao ?? c.disposicao : 'full-ator'
    }
    return blocosDaLegenda(d.palavras, d.projeto.legenda?.modo ?? 'palavra', d.legenda?.ajustes ?? {}, dispEm)
  }, [d, etapa])
  const irVivo = useRef<(s: number | null | undefined) => void>(() => {})
  const irE = useCallback((s: number | null | undefined) => irVivo.current(s), [])
  const ajustado = largPista / (duracao || 1)
  const pps = zoom ?? Math.max(ajustado, 8) // pixels por segundo
  const largura = Math.max(largPista, duracao * pps)
  useEffect(() => {
    const el = rolo.current
    if (!el || largura <= el.clientWidth) return
    const x = (t / (duracao || 1)) * largura
    if (x < el.scrollLeft + 20 || x > el.scrollLeft + el.clientWidth - 20) el.scrollLeft = Math.max(0, x - el.clientWidth * 0.3)
  }, [t, largura, duracao])

  // a trilha de fundo na prévia (fora do Pré-processamento, como no 18): em laço, −20 dB + o fader, como na exportação
  // a trilha em trechos: a do projeto desde o 0 e as trocas (`audio troca <palavra> <TRI>`), cada uma do começo no seu trecho
  const trechosTrilha = useMemo(() => {
    const au = d?.projeto.audio as { fundo?: string | null; trocas?: { palavra: string; trilha: string }[] } | undefined
    const ini = new Map((d?.palavras ?? []).map((w) => [w.id, w.ini]))
    return [{ ini: 0, codigo: au?.fundo ?? null, palavra: null as string | null }, ...(au?.trocas ?? []).flatMap((x) => { const s = ini.get(x.palavra); return s == null ? [] : [{ ini: s, codigo: x.trilha, palavra: x.palavra }] })].sort((a, b) => a.ini - b.ini)
  }, [d?.projeto.audio, d?.palavras])
  const kTrecho = Math.max(0, trechosTrilha.findLastIndex((x) => t >= x.ini))
  const trechoTrilha = trechosTrilha[kTrecho]
  const trilha = trilhas?.find((x) => x.codigo === trechoTrilha?.codigo)
  const somTrilha = useRef<HTMLAudioElement | null>(null)
  useEffect(() => {
    if (!trilha?.url) { somTrilha.current = null; return }
    const a = new Audio(trilha.url)
    a.loop = true
    somTrilha.current = a
    return () => { a.pause() }
  }, [trilha?.url, kTrecho])
  const mudo = !!d?.projeto.audio?.fundo_mudo
  const nivelFundo = d?.projeto.audio?.niveis?.fundo ?? 0
  useEffect(() => {
    const a = somTrilha.current
    if (!a) return
    a.volume = Math.min(1, 10 ** ((-20 + nivelFundo) / 20))
    a.playbackRate = vel
    if (tocando && etapa !== 'pre' && !mudo) {
      if (a.paused) { const r = Math.max(0, tVivo.current - (trechoTrilha?.ini ?? 0)); a.currentTime = a.duration ? r % a.duration : 0; a.play().catch(() => {}) }
    } else a.pause()
  }, [tocando, etapa, mudo, nivelFundo, vel, trilha?.url, kTrecho])
  // ouvir uma trilha sozinha (pausa a prévia)
  useEffect(() => {
    if (!amostra) return
    const a = new Audio(amostra)
    a.onended = () => setAmostra(null)
    a.play().catch(() => setAmostra(null))
    return () => a.pause()
  }, [amostra])

  function cmd(args: (string | number)[]) { setMenu(null); if (!travado) pj.comando(args) }
  function ir(s: number | null | undefined) { if (s != null) { ateFim.current = null; setT(Math.max(0, Math.min(duracao, s)) + 0.001) } }
  irVivo.current = ir
  // #editor/<slug>/cena/<n> (o "Onde foi usada" do Banco): leva a agulha ao começo da cena n e limpa a rota
  useEffect(() => {
    if (!ativo || !d) return
    const pular = () => {
      const m = /^#editor\/([^/]+)\/cena\/(\d+)/.exec(location.hash)
      if (!m || decodeURIComponent(m[1]) !== slug) return
      const c = d.cenas.find((x) => x.n === Number(m[2]))
      if (c) { setTocando(false); irVivo.current(c.ini) }
      history.replaceState(null, '', `#editor/${m[1]}`)
    }
    pular()
    addEventListener('hashchange', pular)
    return () => removeEventListener('hashchange', pular)
  }, [ativo, d, slug])
  const tocarTrecho = (ini: number, fim: number) => { ateFim.current = fim; setT(Math.max(0, ini) + 0.001); setTocando(true) }

  // os atalhos leem sempre o estado desta renderização
  const vivo = useRef<Record<string, (lado?: number, extra?: boolean) => void>>({})
  const etapaViva = useRef(etapa)
  etapaViva.current = etapa
  vivo.current = {
    alternar: () => { if (t >= duracao) setT(0); ateFim.current = null; setAmostra(null); setTocando((v) => !v) },
    passo: (lado = 1, cena = false) => {
      setTocando(false)
      if (etapa === 'pre') { ir(mapa.naSaida(Math.max(0, mapa.noBruto(t) + lado * (cena === null ? 0.01 : cena ? 5 : 0.5)))); return }
      if (cena) {
        const inis = cenas.map((c) => c.ini)
        const alvo = lado > 0 ? inis.find((x) => x > t + 0.05) : [...inis].reverse().find((x) => x < t - 0.05)
        setT(alvo != null ? alvo + 0.001 : lado < 0 ? 0 : t)
      } else setT(Math.max(0, Math.min(duracao, (Math.round(t / QUADRO) + lado) * QUADRO + 0.001)))
    },
    // ↑ ↓ no Pré-processamento: a agulha anda de palavra em palavra (as que ficam), ou de frase em frase com ⇧
    palavra: (lado = 1, frase = false) => {
      if (etapa !== 'pre') return
      setTocando(false)
      const ws = trans.filter((w, i) => w.t != null && (!frase || i === 0 || /[.?!…]$/.test(trans[i - 1].texto)))
      const alvo = lado > 0 ? ws.find((w) => w.t! > t + 0.02) : [...ws].reverse().find((w) => w.t! < t - 0.02)
      ir(alvo ? alvo.t! : lado < 0 ? 0 : t)
    },
    repetir: () => {
      if (etapa === 'transicoes') { if (corteSel) tocarTrecho(Math.max(0, corteSel.ini - 1.5), Math.min(duracao, corteSel.ini + 1.5)); return }
      if (!atual) return
      tocarTrecho(atual.ini, atual.fim - 0.03)
    },
    // R: volta ao começo da cena; se já está nele, à cena anterior. T: a próxima. Tocam a partir dali.
    cena: (lado = 1) => {
      if (etapa === 'pre' || !cenas.length) return
      if (etapa === 'transicoes' && lado < 0) { vivo.current.repetir(); return }
      const i = atual ? cenas.indexOf(atual) : -1
      const j = lado > 0 ? i + 1 : atual && t - atual.ini > 0.4 ? i : i - 1
      const alvo = cenas[Math.max(0, Math.min(cenas.length - 1, j))]
      if (lado > 0 && j >= cenas.length) return
      // tocando, a prévia, ao parar, devolve o relógio dela e desfaz a busca: para primeiro, e busca e toca depois
      if (tocando) { setTocando(false); setTimeout(() => { ir(alvo.ini); setTocando(true) }, 60) } else { ir(alvo.ini); setTocando(true) }
    },
    emenda: () => {
      if (etapa !== 'pre') return
      const tb = mapa.noBruto(t)
      const c = cortes.find((x) => x.ini >= tb - 0.05) ?? cortes[cortes.length - 1]
      if (!c) return
      setSel({ corte: c.n })
      const x = mapa.naSaida(c.ini)
      tocarTrecho(x - 2, x + 2)
    },
    dividir: () => { if (etapa === 'direcao' && atual && agora && agora.id !== atual.palavras[0] && agora.ini > atual.ini) cmd(['cena', atual.n, 'dividir', agora.id]) },
    juntar: () => { if (etapa === 'direcao' && atual && atual.n < cenas.length) cmd(['cena', atual.n, 'juntar']) },
    desfazer: () => { if (!travado && d?.historico) pj.desfazer() },
    // tela cheia do próprio app (o vídeo cobre a janela; F ou Esc sai): o fullscreen do navegador não vale em toda janela
    telaCheia: () => setCheia((v) => !v),
    esc: () => { if (cheia) { setCheia(false); return } setBalao(null); if (gaveta) setGaveta(false); setMenu(null); setCortando(false); if (ampliado) setAmpliado(null); else if (entrada != null || nova.preso) soltar() },
    // a caixa de comentário: C desliga/religa o tempo (e foca); I marca o começo de um trecho; O o fim (e foca)
    tempoCom: () => {
      if (etapa === 'inserts' && comGaveta && !gaveta) { setGaveta(true); setTimeout(() => campo.current?.focus(), 320); return }
      alternarTempo()
    },
    entrada: () => { setNova((n) => ({ ...n, preso: false, geral: false, fim: null })); setEntrada(tVivo.current) },
    saida: () => {
      if (entrada == null) return
      const [a, b] = [Math.min(entrada, tVivo.current), Math.max(entrada, tVivo.current)]
      setTocando(false); setNova({ preso: true, geral: false, t: a, fim: b - a < 0.05 ? null : b }); setEntrada(null); setTimeout(() => campo.current?.focus())
    },
    // o zoom da linha do tempo horizontal (⌘+ ⌘− ⌘0 e a pinça do trackpad): f > 1 aproxima, 0 ajusta à largura
    // ⌘1…⌘6: as etapas, na ordem das abas
    etapa: (i = 0) => { if (ETAPAS[i]) setEtapa(ETAPAS[i][0]) },
    zoom: (f = 0) => setZoom((z) => (f === 0 ? ajustado : Math.min(200, Math.max(ajustado, (z ?? Math.max(ajustado, 8)) * f)))),
  }
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (!ativoVivo.current) return
      if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && /^[1-9]$/.test(e.key)) { e.preventDefault(); vivo.current.etapa(+e.key - 1); return }
      if (emCampo(e.target, e.key)) { if (e.key === 'Escape') (e.target as HTMLElement).blur(); return }
      if (e.key === 'Escape') { vivo.current.esc(); return }
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') { e.preventDefault(); vivo.current.desfazer(); return }
      if ((e.metaKey || e.ctrlKey) && !e.altKey && rolo.current && ['=', '+', '-', '_', '0'].includes(e.key)) {
        e.preventDefault(); vivo.current.zoom(e.key === '0' ? 0 : e.key === '-' || e.key === '_' ? 1 / 1.6 : 1.6); return
      }
      // ⌥ ← → no Pré-processamento: 10 ms no bruto (o ajuste fino do 18)
      if (e.altKey && !e.metaKey && !e.ctrlKey && etapaViva.current === 'pre' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault(); vivo.current.passo(e.key === 'ArrowLeft' ? -1 : 1, null as unknown as boolean); return
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key
      const f = ({
        ' ': () => vivo.current.alternar(),
        ArrowLeft: () => vivo.current.passo(-1, e.shiftKey),
        ArrowRight: () => vivo.current.passo(1, e.shiftKey),
        ArrowDown: () => vivo.current.palavra(1, e.shiftKey),
        ArrowUp: () => vivo.current.palavra(-1, e.shiftKey),
        r: () => vivo.current.cena(-1),
        t: () => vivo.current.cena(1),
        e: () => vivo.current.emenda(),
        s: () => vivo.current.dividir(),
        Delete: () => vivo.current.juntar(),
        Backspace: () => vivo.current.juntar(),
        c: () => vivo.current.tempoCom(),
        i: () => vivo.current.entrada(),
        o: () => vivo.current.saida(),
        f: () => vivo.current.telaCheia(),
      } as Record<string, () => void>)[k]
      // ↑ ↓ só no Pré-processamento; nas outras etapas as setas verticais continuam rolando as listas
      if (!f || ((k === 'ArrowDown' || k === 'ArrowUp') && etapaViva.current !== 'pre')) return
      e.preventDefault()
      if (e.target instanceof HTMLElement && e.target !== document.body) e.target.blur() // o botão focado não age junto
      f()
    }
    addEventListener('keydown', tecla)
    return () => removeEventListener('keydown', tecla)
  }, [])

  const exportar = () => slug && fetch(`/api/projetos/${encodeURIComponent(slug)}/exportar`, { method: 'POST' })
  const rodando = exportacao?.estado === 'rodando'
  const versao = d?.versoes.length ? `v${d.versoes[d.versoes.length - 1]}` : 'sem versão'
  const topo = (
    <header className="e-topo" data-surge>
      <nav className="abas">
        {ETAPAS.map(([id, rotulo, ic], i) => (
          <button key={id} className={etapa === id ? "ativa" : ""} title={`⌘${i + 1}`} onClick={() => setEtapa(id)}><span className="n">{String(i + 1).padStart(2, '0')}</span><Icone nome={ic} />{rotulo}</button>
        ))}
      </nav>
      {d && (
        <div className="e-acoes">
          {etapa === 'inserts' && (
            // dois arranjos da aba Inserts: o vídeo alto à esquerda, de cima a baixo (o resto ao lado), ou o atual
            <span className="seg-layout" role="group" aria-label="Arranjo">
              {([['alto', 'Vídeo alto à esquerda'], ['atual', 'Linha do tempo embaixo de tudo'], ['solto', 'Vídeo alto, comentários na borda direita'], ['embaixo', 'Linha do tempo embaixo de tudo, comentários na borda direita']] as const).map(([k, t]) => (
                <button key={k} className={layoutIns === k ? 'ativo' : ''} title={t} onClick={() => { setLayoutIns(k); localStorage.setItem('inserts.layout', k) }}>
                  <i className={`mini-layout ${k}`}><b /><b /><b /></i>
                </button>
              ))}
            </span>
          )}
          {travado && <span className="travado" title={d.trava?.detalhe ? `Claude editando · ${d.trava.detalhe}` : 'Claude editando'}><i className="ponto" />Claude editando</span>}
          <button className="icone-btn" title="Desfazer (⌘Z)" disabled={travado || !d.historico} onClick={() => pj.desfazer()}><Icone nome="desfazer" /></button>
          {d.versoes.length > 0 && (
            <select className="versoes" value="" onChange={(e) => e.target.value && pj.voltarVersao(Number(e.target.value))} disabled={travado} title="Voltar a uma versão">
              <option value="">{versao}</option>
              {[...d.versoes].reverse().map((n) => <option key={n} value={n}>voltar à v{n}</option>)}
            </select>
          )}
          {exportacao?.estado === 'pronta' && exportacao.arquivo
            ? <a className="btn-preto btn-acao pronto" href={exportacao.arquivo} target="_blank" rel="noreferrer" title="Exportar de novo: clique com Alt" onClick={(e) => { if (e.altKey) { e.preventDefault(); exportar() } }}><Icone nome="exportar" />Abrir o MP4</a>
            : <button className="btn-preto btn-acao" disabled={rodando} onClick={exportar} title={exportacao?.erro ?? ''}>
                <Icone nome="exportar" />{rodando ? `Exportando ${Math.round((exportacao?.progresso ?? 0) * 100)}%` : exportacao?.estado === 'erro' ? 'Exportar (falhou)' : 'Exportar'}
              </button>}
        </div>
      )}
      {avisosRes.length > 0 && createPortal(
        <div className="avisos-res">
          {avisosRes.map((x) => (
            <button key={x.id} className="aviso-res" onClick={() => { if (!x.geral) ir(x.quando); setAvisosRes((v) => v.filter((y) => y.id !== x.id)) }}>
              <span className="aviso-res-ic"><Icone nome="check" /></span>
              <span className="aviso-res-tx"><b>Claude resolveu o #{x.n} <small>{x.geral ? 'Geral' : tempo(x.quando)}</small></b>
                <em>“{x.texto}”</em>{x.resposta && <span>{x.resposta}</span>}</span>
            </button>
          ))}
        </div>, document.body)}
    </header>
  )

  if (!slug) return <div className="editor-vazio painel" data-surge><h2>Nenhum projeto aberto</h2><p className="sub">Abra um projeto em <a href="#projetos">Projetos</a>.</p></div>
  if (!d) return <div className="editor-vazio painel" data-surge><h2>{pj.erro ? 'Não deu para abrir o projeto' : 'Abrindo…'}</h2>{pj.erro && <p className="sub">{pj.erro}</p>}</div>

  const pr = d.projeto
  const CONC = CONCEITOS.map((k) => (k.id === 'personalizado'
    ? { ...k, disps: Object.values(disps).filter((x) => (x as { personalizado?: boolean }).personalizado).map((x) => x.id) } : k))
  const ajustesLeg = d.legenda?.ajustes ?? {}
  const pct = (s: number) => `${(s / (duracao || 1)) * 100}%`
  const passoRegua = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1200].find((x) => x * pps >= 64) ?? 1800
  const marcas = Array.from({ length: Math.floor(duracao / passoRegua) + 1 }, (_, i) => i * passoRegua).filter((m) => m < duracao - (40 / pps))
  const coms = [...d.comentarios].sort((a, b) => a.t - b.t)
  const resolvidos = coms.filter((c) => c.resolvido).length
  const sons = cenas.flatMap((c) => c.enriquecimento.sons.map((s) => ({ ...s, t: iniDe[s.palavra] })).filter((s) => s.t != null))
  const palavraNaCena = agora && atual && agora.ini >= atual.ini - 0.001 ? agora : null

  const aoTempo = (x: number) => { setT(x); if (ateFim.current != null && x >= ateFim.current) { ateFim.current = null; setTocando(false) } }
  const quandoNova = (): { geral?: boolean; t: number; fim: number | null } => {
    if (nova.geral) return { geral: true, t, fim: null }
    if (nova.preso) return { t: nova.t, fim: nova.fim }
    if (entrada != null) { const [a, b] = [Math.min(entrada, t), Math.max(entrada, t)]; return { t: a, fim: b - a < 0.05 ? null : b } }
    return { t, fim: null }
  }
  const prender = () => { if (nova.preso || nova.geral) return; setTocando(false); const q = quandoNova(); setNova({ preso: true, geral: false, t: q.t, fim: q.fim }); setEntrada(null) }
  const soltar = () => { setNova((n) => ({ ...n, preso: false, fim: null })); setEntrada(null) }
  const alternarTempo = () => { setNova((n) => ({ preso: false, geral: !n.geral, t: 0, fim: null })); setEntrada(null); setTocando(false); setTimeout(() => campo.current?.focus()) }
  const crescer = (el: HTMLTextAreaElement | null) => { if (el) { el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight, 160)}px` } }
  const comentar = () => {
    if ((!texto.trim() && !anexos.length) || !d.palavras.length) return
    const q = quandoNova()
    const midias = [...texto.matchAll(/@(BAN-[\w.]+)/g)].map((m) => m[1])
    pj.comentar({ palavra: palavraEm(d.palavras, q.t).id, ...(q.geral ? { geral: true } : q.fim != null ? { ate: palavraEm(d.palavras, q.fim).id } : {}),
      texto: texto.trim(), midias, anexos: anexos.map(({ nome, dados }) => ({ nome, dados })) })
    setTexto(''); setAnexos([]); setNova({ preso: false, geral: false, t: 0, fim: null }); setEntrada(null)
    // a lista vai até ele quando chegar
    rolarAoChegar.current = true
  }
  // os prints e vídeos: ⌘V, o clipe ou arrastar na caixa
  const anexar = (fs: Iterable<File>) => {
    for (const f of [...fs].filter((x) => /^(image|video)\//.test(x.type))) {
      const r = new FileReader()
      r.onload = () => { setAnexos((a) => [...a, { nome: f.name || (f.type.startsWith('video') ? 'video.mp4' : 'print.png'), dados: String(r.result).split(',')[1], tipo: f.type }]); prender() }
      r.readAsDataURL(f)
    }
  }
  const colar = (e: React.ClipboardEvent) => {
    const fs = [...e.clipboardData.files]
    if (!fs.some((x) => /^(image|video)\//.test(x.type))) return // texto: cola normal
    e.preventDefault(); anexar(fs)
  }
  const ehVideo = (nome: string) => /\.(mp4|mov|webm|m4v)$/i.test(nome)
  const urlAnexo = (a: string) => `/midia/projetos/${encodeURIComponent(d.slug)}/${a}`
  const quandoTx = (q: { geral?: boolean; t: number; fim?: number | null }) => (q.geral ? 'Geral' : q.fim != null ? `${tempo(q.t)}–${tempo(q.fim)}` : tempo(q.t))
  // o @ (no começo ou depois de um espaço) abre o Marcar do banco, como no 19: as mídias e os motions escolhidos entram no lugar dele
  const marcar = (cods: string[] | null) => {
    const i = arrobaEm, ed = arrobaEdicao.current
    setArrobaEm(null); arrobaEdicao.current = null
    if (ed && i != null) { // editando um comentário: o campo fechou (e gravou) ao abrir o seletor; grava com as marcas e reabre
      const novo = cods?.length ? `${cods.map((c) => `@${c}`).join(' ')} ` : null
      const v = novo ? ed.texto.slice(0, i) + novo + ed.texto.slice(i + 1) : ed.texto
      if (novo) pj.mudarComentario(ed.id, { texto: v.trim() })
      setEditando({ id: ed.id, texto: v })
      return
    }
    const el = campo.current
    if (i == null) return
    const novo = cods?.length ? `${cods.map((c) => `@${c}`).join(' ')} ` : null
    const v = novo ? texto.slice(0, i) + novo + texto.slice(i + 1) : texto
    if (novo) setTexto(v)
    setTimeout(() => { if (el) { el.focus(); const p = novo ? i + novo.length : i + 1; el.setSelectionRange(p, p) } })
  }
  // as marcas do @ (`@BAN-111`, `@BAN-099.1`, `@MOT-07`) no texto de um comentário viram chips: a miniatura e o código
  const comMarcas = (texto: string) => texto.split(/@((?:BAN-\d+(?:\.\d+)?)|(?:MOT-\d+))\b/).map((parte, k) => {
    if (k % 2 === 0) return parte
    const m = porCodigo.get(parte)
    if (!m) return `@${parte}`
    return parte.startsWith('MOT-')
      ? <span key={k} className="marca-banco marca-motion" title={`${parte} · ${m.nome}`}><b>Motion</b>{parte}</span>
      : <span key={k} className="marca-banco" title={`${parte} · ${m.nome}`}>{m.miniatura && <img src={m.miniatura} alt="" loading="lazy" />}{parte}</span>
  })
  // clicar leva a agulha; arrastar a leva junto (sem esperar soltar); o + do comentário aparece onde soltou
  const buscar = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || (e.target as HTMLElement).closest('button, .marco')) return
    // sem o preventDefault o navegador começa a selecionar texto ou a arrastar a imagem da onda, e corta o arrasto
    e.preventDefault()
    const pista = e.currentTarget
    pista.setPointerCapture(e.pointerId)
    const r = pista.getBoundingClientRect()
    const em = (cx: number) => Math.max(0, Math.min(duracao, ((cx - r.left) / r.width) * duracao))
    let x = em(e.clientX)
    ir(x)
    // a agulha anda já (sem a transição, que recomeçando a cada movimento a deixava parada); o tempo, um por quadro
    pista.classList.add('arrastando')
    const agulha = pista.querySelector<HTMLElement>('.agulha')
    let quadro = 0
    const mover = (ev: PointerEvent) => {
      x = em(ev.clientX)
      if (agulha) agulha.style.left = `${(x / (duracao || 1)) * 100}%`
      if (!quadro) quadro = requestAnimationFrame(() => { quadro = 0; ir(x) })
    }
    const soltar = () => {
      cancelAnimationFrame(quadro); ir(x); pista.classList.remove('arrastando')
      pista.removeEventListener('pointermove', mover); pista.removeEventListener('pointerup', soltar); pista.removeEventListener('pointercancel', soltar)
      if (etapa === 'inserts' && comGaveta) setBalao(x)
    }
    pista.addEventListener('pointermove', mover); pista.addEventListener('pointerup', soltar); pista.addEventListener('pointercancel', soltar)
  }
  /** O + da linha do tempo: um comentário preso naquele instante, na gaveta aberta. */
  const comentarEm = (x: number) => {
    setBalao(null); setTocando(false); setEntrada(null)
    setNova({ preso: true, geral: false, t: x, fim: null }); setGaveta(true)
    setTimeout(() => campo.current?.focus(), 320)
  }
  const copiar = (s: string) => { navigator.clipboard?.writeText(s); setCopiado(true); setTimeout(() => setCopiado(false), 1400) }

  // ---------------------------------------------------------------- peças
  // um campo de texto que só grava ao confirmar (Enter ou ao sair): o rascunho vive aqui até lá
  const editavel = (chave: string, valor: string, gravar: (v: string) => void, area = false, placeholder = '') => {
    const v = rascunho?.chave === chave ? rascunho.v : valor
    const confirmar = () => { if (rascunho?.chave === chave) { if (rascunho.v.trim() !== valor) gravar(rascunho.v.trim()); setRascunho(null) } }
    const props = {
      className: 'campo claro', value: v, disabled: travado, placeholder,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setRascunho({ chave, v: e.target.value }),
      onBlur: confirmar,
      onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); (e.target as HTMLElement).blur() } if (e.key === 'Escape') setRascunho(null) },
    }
    return area ? <textarea rows={3} {...props} /> : <input {...props} />
  }
  // um grupo de opções em pílulas (o segmentado da referência); quebra a linha quando são muitas
  const pilulas = (rotulo: string, opcoes: [string, string][], valor: string, aoEscolher: (v: string) => void, desligadas: string[] = []) => (
    <div className="bloco">
      {rotulo && <label className="rotulo">{rotulo}</label>}
      <div className="pilulas">
        {opcoes.map(([v, r]) => <button key={v} className={v === valor ? 'ativa' : ''} disabled={travado || desligadas.includes(v)} onClick={() => v !== valor && aoEscolher(v)}>{r}</button>)}
      </div>
    </div>
  )
  // um slider que mexe solto e grava ao soltar (o componente Deslizador, com o estado dele)
  const deslizar = (chave: string, rotulo: string, c: CfgSlider, pontas?: [string, string], desligado = false) =>
    <Deslizador key={chave} rotulo={rotulo} c={c} pontas={pontas} desligado={travado || desligado} erro={pj.erro} canal={canal} />
  const sliderAtor = (chave: string, rotulo: string, cfg: { min: number; max: number; de: (a: Ator) => number; para: (v: number) => Ator }, ator: Ator, n: number, pontas?: [string, string]) =>
    deslizar(chave, rotulo, { min: cfg.min, max: cfg.max, de: cfg.de(ator), gravar: (v) => cmd(['cena', n, 'ajuste', 'ator', JSON.stringify({ ...ator, ...cfg.para(v) })]), vivo: (v) => ({ n, ajustes: { ator: { ...ator, ...cfg.para(v) } } }) }, pontas)

  const tituloCena = (sub?: string) => atual && (
    <header className="cena-topo">
      <h2 className="titulo-cena">Cena {atual.n}</h2>
      {sub && <span className="meta">{sub}</span>}
      <span className="setas">
        <button title="Cena anterior (⇧←)" onClick={() => vivo.current.passo(-1, true)}><Icone nome="seta" className="esq" /></button>
        <button title="Próxima cena (⇧→)" onClick={() => vivo.current.passo(1, true)}><Icone nome="seta" className="dir" /></button>
      </span>
    </header>
  )

  // o controle do vídeo: nas etapas com a linha do tempo horizontal ele fica em cima dela, de ponta a ponta (como no 19)
  // o controle do vídeo, como no 19: « cena · ‹ quadro · tocar · quadro › · cena », o tempo com décimos e a velocidade.
  // Nas etapas com a linha do tempo horizontal ele divide a barra dela com os atalhos e o zoom (uma linha só)
  const telaCheia = <button className="icone-btn sem-fundo btn-cheia" title="Tela cheia (F)" onClick={() => vivo.current.telaCheia()}><Icone nome="cheia" /></button>
  const video = (
    <section className={`p-video${cheia ? ' cheia' : ''}`} data-surge>
      <div className="quadro" ref={quadro}>
        {/* a imagem 9:16 e o que vai por cima dela (o play no meio e a barra do player embaixo, dentro da imagem) */}
        <div className="palco-video">
        {bibPrevia
          ? <PreviaViva canal={canal} dados={d as unknown as ProjetoApi} biblioteca={bibPrevia}
              t={t} tocando={tocando} velocidade={vel} onTempo={aoTempo} onFim={() => setTocando(false)} />
          : <div className="quadro-vazio">Carregando a prévia…</div>}
        {/* em cima do vídeo: o play no meio (some tocando, volta ao passar o mouse) e a tela cheia no canto */}
        <button className={`sobre-tocar${tocando ? ' tocando' : ''}`} aria-label={tocando ? 'Pausar' : 'Tocar'} title="Tocar (Espaço)" onClick={() => vivo.current.alternar()}>
          {tocando ? <span className="pausa"><i /><i /></span> : <Icone nome="tocar" />}
        </button>
        </div>
        {/* o player, colado no fundo do card: a linha do progresso (clique leva ao ponto) e os ícones soltos sobre um degradê */}
        <div className="barra-video" onClick={(e) => e.stopPropagation()}>
          <div className="progresso-video" onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); ir(((e.clientX - r.left) / r.width) * duracao) }}><i style={{ width: `${duracao ? (100 * t) / duracao : 0}%` }} /></div>
          <button className="tocar" aria-label={tocando ? 'Pausar' : 'Tocar'} title="Tocar (Espaço)" onClick={() => vivo.current.alternar()}>
            {tocando ? <span className="pausa"><i /><i /></span> : <Icone nome="tocar" />}
          </button>
          <span className="relogio">{decimos(t)} <small>/ {decimos(duracao)}</small></span>
          <span className="estica" />
          <EscolherVel vel={vel} onVel={setVel} />
          {telaCheia}
        </div>
      </div>
      {pj.erro && <p className="aviso" onClick={pj.limparErro}>{pj.erro}</p>}
    </section>
  )

  const qNova = quandoNova()
  const focarCom = (c: Comentario) => {
    if (c.aprovado && !verAprovados) setVerAprovados(true)
    if (!c.geral) ir(c.t)
    setTimeout(() => document.querySelector(`.coms li[data-com="${c.id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 60)
  }
  // a lista: os abertos (novos, em revisão e recusados) e, com o botão, também os aprovados
  // (o que está saindo fica com a altura zerada até o projeto voltar já aprovado, e aí sai da lista)
  const visiveis = verAprovados ? coms : coms.filter((c) => !c.aprovado)
  const aprovar = (c: Comentario) => {
    if (c.aprovado || verAprovados) { setSaindo((x) => x.filter((i) => i !== c.id)); return pj.mudarComentario(c.id, { aprovado: !c.aprovado }) }
    setSaindo((x) => [...x, c.id])
    setTimeout(() => pj.mudarComentario(c.id, { aprovado: true }), 650)
  }
  // o comentário em que a agulha está: o último que ela já passou (tocando, o efeito de cima rola a lista até ele)
  const atualId = visiveis.reduce<Comentario | null>((m, c) => (!c.geral && c.t <= t + 0.05 && (!m || c.t >= m.t) ? c : m), null)?.id ?? ''
  if (atualId !== atualCom.current) {
    atualCom.current = atualId
    if (rolarAoChegar.current && atualId) {
      rolarAoChegar.current = false
      requestAnimationFrame(() => document.querySelector(`.coms li[data-com="${atualId}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
    }
  }
  // o número de cada comentário (a ordem no tempo)
  const numCom = new Map([...coms].sort((a, b) => (a.geral ? -1 : a.t) - (b.geral ? -1 : b.t)).map((c, k) => [c.id, k + 1]))
  const contaCom = (e: EstadoCom) => coms.filter((c) => estadoCom(c) === e).length
  const comentarios = (
    <div className="coms-bloco">
      <h3>Comentários <small>{coms.length - contaCom('aprovado')} {coms.length - contaCom('aprovado') === 1 ? 'aberto' : 'abertos'}</small>
        {contaCom('aprovado') > 0 && <button className={`cf cf-aprovado mostrar com-mostrar${verAprovados ? ' ativo' : ''}`} onClick={() => { setSaindo([]); setVerAprovados((v) => !v) }}
          title={verAprovados ? 'Esconder os aprovados' : 'Mostrar também os aprovados'}><i />{verAprovados ? 'Esconder aprovados' : 'Mostrar aprovados'}<small>{contaCom('aprovado')}</small></button>}
      </h3>
      <ul className="coms">
        {visiveis.length === 0 && <li className="vazio-li">{coms.length ? 'Tudo aprovado.' : 'Nenhum comentário. Aperte C para comentar no instante da agulha.'}</li>}
        {visiveis.map((c) => {
          const e = estadoCom(c)
          const fecha = (e === 'aprovado' || e === 'recusado') && !abertosAprov.includes(c.id) && motivo?.id !== c.id
          return <li key={c.id} data-com={c.id} data-t={c.geral ? undefined : c.t} className={`${c.id === atualId ? 'agora' : ''} e-${e}${fecha ? ' fechado' : ''}${saindo.includes(c.id) ? ' saindo' : ''}`}
            onClick={() => { if (e === 'aprovado' || e === 'recusado') setAbertosAprov((a) => (a.includes(c.id) ? a.filter((x) => x !== c.id) : [...a, c.id])); if (!c.geral && editando?.id !== c.id) ir(c.t) }}>
            <span className="com-tx">
              <span className="com-cabeca"><span className="com-num">#{numCom.get(c.id)}</span><b>{quandoTx(c)}</b>
                {e !== 'aberto' && <em className={`com-selo s-${e}`}>{e === 'recusado' ? '♻️ ' : e === 'aprovado' ? <Icone nome="check" /> : null}{ROTULO_COM[e]}</em>}
                {c.andamento && !c.resolvido && <em className="com-editando"><i className="girando" />Claude editando</em>}
                <span className="com-acoes">
                  <button title="Editar" onClick={(e) => { e.stopPropagation(); setEditando({ id: c.id, texto: c.texto }) }}><Icone nome="texto" /></button>
                  <button title="Apagar" onClick={(e) => { e.stopPropagation(); if (confirm('Apagar este comentário?')) pj.apagarComentario(c.id) }}><Icone nome="lixeira" /></button>
                </span>
              </span>
              {motivo?.id === c.id && (
                <textarea className="com-editar com-motivo" autoFocus value={motivo.v} placeholder="O que não ficou bom? (o Claude lê antes de refazer)"
                  onClick={(ev) => ev.stopPropagation()} ref={crescer}
                  onChange={(ev) => { setMotivo({ id: c.id, v: ev.target.value }); crescer(ev.target) }}
                  onBlur={() => salvarMotivo(c)}
                  onKeyDown={(ev) => {
                    if (ev.key === 'Enter' && !ev.shiftKey && !ev.nativeEvent.isComposing) { ev.preventDefault(); (ev.target as HTMLElement).blur() }
                    if (ev.key === 'Escape') { ev.preventDefault(); setMotivo(null) }
                  }} />
              )}
              {editando?.id === c.id
                ? <textarea className="com-editar" autoFocus value={editando.texto} onClick={(e) => e.stopPropagation()}
                    onFocus={(e) => { const n = e.target.value.length; e.target.setSelectionRange(n, n) }}
                    onChange={(e) => {
                      const v = e.target.value, p = e.target.selectionStart
                      setEditando({ id: c.id, texto: v }); crescer(e.target)
                      if ((e.nativeEvent as InputEvent).data?.endsWith('@') && v[p - 1] === '@' && (p < 2 || /[\s(]/.test(v[p - 2]))) { arrobaEdicao.current = { id: c.id, texto: v }; setArrobaEm(p - 1) }
                    }} ref={crescer}
                    onBlur={() => { if (editando.texto.trim() !== c.texto) pj.mudarComentario(c.id, { texto: editando.texto.trim() }); setEditando(null) }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); (e.target as HTMLElement).blur() }
                      if (e.key === 'Escape') { e.preventDefault(); setEditando(null) }
                    }} />
                : c.texto && <small>{comMarcas(c.texto)}</small>}
              {c.resposta && <span className="com-resposta"><b>Claude:</b> {c.resposta}</span>}
              {c.anexos.length > 0 && (
                <span className="com-anexos">
                  {c.anexos.map((a) => (
                    <button key={a} className="com-anexo" title={ehVideo(a) ? 'Tocar o vídeo' : 'Ampliar o print'} onClick={(e) => { e.stopPropagation(); setAmpliado(a) }}>
                      {ehVideo(a) ? <><video muted playsInline preload="metadata" src={`${urlAnexo(a)}#t=0.1`} /><span className="play"><Icone nome="tocar" /></span></> : <img src={urlAnexo(a)} alt="" />}
                    </button>
                  ))}
                </span>
              )}
            </span>
            {/* o que o Claude corrigiu (revisão), aprovado ou recusado: ✓ aprova (verde, fecha) e ♻️ recusa (âmbar, abre o porquê, volta
                para o Claude refazer); clicar no marcado desfaz */}
            {e !== 'aberto' ? (
              <span className="com-veredito">
                {e !== 'recusado' && <button className={`circulo${c.aprovado || saindo.includes(c.id) ? ' aprovado' : ''}`} title={c.aprovado ? 'Aprovado (clique para desfazer)' : 'Ficou bom: aprovar'}
                  onClick={(ev) => { ev.stopPropagation(); aprovar(c) }}>
                  <Icone nome="check" />
                </button>}
                {e !== 'aprovado' && <button className={`circulo refazer${c.refazer ? ' marcado' : ''}`} title={c.refazer ? 'Recusado: o Claude refaz (clique para desfazer)' : 'Não ficou bom: recusar (volta para o Claude refazer; abre a caixinha para dizer o porquê)'}
                  onClick={(ev) => { ev.stopPropagation(); pj.mudarComentario(c.id, { refazer: !c.refazer }); setMotivo(c.refazer ? null : { id: c.id, v: '' }) }}>♻️</button>}
              </span>
            ) : (
              <button className="circulo" title="Pendente: marcar como aplicado"
                onClick={(e) => { e.stopPropagation(); pj.mudarComentario(c.id, { resolvido: true }) }}>
                <Icone nome="check" />
              </button>
            )}
          </li>
        })}
      </ul>
      <div className={`caixa-com${nova.preso && !nova.geral ? ' presa' : ''}${nova.geral ? ' geral' : ''}${soltando ? ' soltando' : ''}`}
        onDragOver={(e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); setSoltando(true) } }}
        onDragLeave={() => setSoltando(false)}
        onDrop={(e) => { if (!e.dataTransfer.files.length) return; e.preventDefault(); setSoltando(false); anexar(e.dataTransfer.files) }}>
        <div className="caixa-topo">
          <span className="rot">{nova.geral ? 'Comentário geral' : nova.preso ? 'Comentário em' : 'Comentar em'}</span>
          <button className={`chip-tempo${nova.geral ? ' desligado' : ''}`} onClick={alternarTempo}
            title={nova.geral ? 'Religar o tempo: o comentário fica no instante do vídeo (C)' : 'Desligar o tempo: vira um comentário geral (C)'}>
            {nova.geral ? <><s>{tempo(t)}</s> sem tempo</> : quandoTx(qNova)}
          </button>
          {nova.preso && !nova.geral && <button className="soltar" title="Soltar: a caixa volta a acompanhar o vídeo" onClick={soltar}><Icone nome="fechar" /></button>}
        </div>
        <textarea ref={campo} rows={1} value={texto} onPaste={colar}
          onChange={(e) => {
            const v = e.target.value, p = e.target.selectionStart
            setTexto(v); if (v.trim()) prender(); else if (!anexos.length && nova.fim == null) soltar()
            if ((e.nativeEvent as InputEvent).data?.endsWith('@') && v[p - 1] === '@' && (p < 2 || /[\s(]/.test(v[p - 2]))) setArrobaEm(p - 1)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); comentar(); campo.current?.blur() }
            if (e.key === 'Escape') { e.preventDefault(); campo.current?.blur(); if (!texto.trim() && !anexos.length) soltar() }
          }}
          placeholder={nova.geral ? 'Sobre o vídeo todo (ex.: legenda um pouco mais baixa).' : 'O que mudar aqui? (@ marca do banco)'} />
        {anexos.length > 0 && (
          <div className="com-anexos novos">
            {anexos.map((a, i) => (
              <span key={i} className="com-anexo">
                {a.tipo.startsWith('video') ? <video muted playsInline src={`data:${a.tipo};base64,${a.dados}`} /> : <img src={`data:${a.tipo};base64,${a.dados}`} alt="" />}
                <button className="tirar" title="Tirar" onClick={() => setAnexos((x) => x.filter((_, k) => k !== i))}><Icone nome="fechar" /></button>
              </span>
            ))}
          </div>
        )}
        <div className="caixa-pe">
          <label className="clipe" title="Anexar imagens ou vídeos (também dá para colar com ⌘V ou arrastar)">
            <input type="file" accept="image/*,video/*" multiple hidden onChange={(e) => { if (e.target.files) anexar(e.target.files); e.target.value = '' }} />
            <Icone nome="anexo" />
          </label>
          <span className="dica">Enter grava · Shift+Enter quebra a linha · ⌘V cola print ou vídeo</span>
          <button className="enviar" title="Comentar (Enter)" disabled={!texto.trim() && !anexos.length} onClick={comentar}><Icone nome="exportar" /></button>
        </div>
      </div>
      {arrobaEm != null && <MarcarDoBanco banco={banco ?? []} motions={(motions ?? []) as unknown as Marcavel[]} onFim={marcar} />}
      {ampliado && createPortal(
        <div className="anexo-janela" onClick={() => setAmpliado(null)}>
          {ehVideo(ampliado) ? <video src={urlAnexo(ampliado)} controls autoPlay playsInline onClick={(e) => e.stopPropagation()} /> : <img src={urlAnexo(ampliado)} alt="print" />}
          <button className="fechar" title="Fechar (Esc)" onClick={() => setAmpliado(null)}><Icone nome="fechar" /></button>
        </div>, document.body)}
    </div>
  )

  // a janela dos atalhos da etapa (o ? da linha do tempo; no Pré-processamento, o ? da linha do bruto)
  const janelaAtalhos = verAtalhos && createPortal(
    <div className="janela-fundo" onMouseDown={() => setVerAtalhos(false)}>
      <div className="janela-atalhos painel" onMouseDown={(e) => e.stopPropagation()}>
        <header><h2>Atalhos</h2><button className="icone-btn sem-fundo" title="Fechar (Esc)" onClick={() => setVerAtalhos(false)}><Icone nome="fechar" /></button></header>
        <ul>{ATALHOS[etapa].map(([k, a]) => <li key={k}><span>{a}</span><kbd>{k}</kbd></li>)}</ul>
      </div>
    </div>, document.body)
  // a linha do tempo horizontal (Inserts, Transições, Áudio, Legenda): os atalhos em cima e as faixas da etapa
  const linhaDoTempo = (faixas: Faixa[]) => (
    <section className="painel p-tempo" data-surge style={{ '--n': faixas.reduce((n, [, , c]) => n + (c?.includes('dupla') ? 2 : 1), 0) } as React.CSSProperties}>
        {janelaAtalhos}
      <div className="rotulos">
        {/* no canto, acima dos rótulos: ajustar à largura e os atalhos (o zoom é ⌘+ ⌘− ou o gesto de pinça) */}
        <span className="canto-tempo">
          <button title="Ajustar à largura (⌘0)" className={pps <= ajustado + 1e-6 ? 'ativo' : ''} onClick={() => setZoom(ajustado)}>⇔</button>
          <button title="Atalhos" onClick={() => setVerAtalhos(true)}>?</button>
        </span>
{faixas.map(([f, , c]) => <span key={f} className={c?.includes('dupla') ? 'dupla' : undefined}>{f}</span>)}</div>
      <div className="pista-rolo" ref={refRolo}>
      <div className="pista" onPointerDown={buscar} style={{ width: largura }}>
        <div className="regua">{marcas.map((m) => <span key={m} style={{ left: pct(m) }}>{tempo(m)}</span>)}<span className="fim">{tempo(duracao)}</span></div>
        {faixas.map(([f, corpo, classe]) => <div key={f} className={`faixa ${classe ?? ''}`}>{corpo}</div>)}
        <div className="agulha" style={{ left: pct(t) }} />
        {balao != null && <button key={balao} className="balao-com" style={{ left: pct(balao) }} title="Comentar aqui" onClick={(e) => { e.stopPropagation(); comentarEm(balao) }}>+</button>}
      </div>
      </div>
    </section>
  )
  const fComs: Faixa = ['Comentários', <>
    {!qNova.geral && (qNova.fim != null || entrada != null) && <span className="trecho-com novo" style={{ left: pct(qNova.t), width: pct((qNova.fim ?? t) - qNova.t) }} />}
    {/* todos os comentários; a cor diz o estado: laranja aberto, azul em revisão (o Claude corrigiu: falta o seu veredito),
        verde aprovado, âmbar recusado; os aprovados escondidos no painel somem daqui também */}
    {coms.filter((c) => !c.geral && (verAprovados || !c.aprovado)).map((c) => {
      const estado = c.andamento && !c.resolvido && !c.refazer ? 'editando' : estadoCom(c)
      const rotulo = estado === 'editando' ? 'Claude editando' : ROTULO_COM[estado]
      return <span key={c.id}>
      {c.fim != null && <span className={`trecho-com ${estado}`} style={{ left: pct(c.t), width: pct(c.fim - c.t) }} />}
      <span className={`marco ${estado}`} style={{ left: pct(c.t) }}
        onClick={(e) => { e.stopPropagation(); focarCom(c) }}
        title={`#${numCom.get(c.id)} · ${rotulo} · ${c.texto}`}>
        {estado === 'editando' ? <i className="girando" /> : estado === 'aberto' ? <Icone nome="comentario" /> : null}</span>
    </span>
    })}
  </>, 'f-coms']
  const fCenas: Faixa = ['Cenas', <FaixaCenas cenas={cenas} atualN={atual?.n} duracao={duracao} pps={pps} disps={disps} />, 'f-cenas']
  // a fala como forma de onda (nos Inserts, em duas linhas, sem a faixa dos sons): os picos do bruto levados ao tempo da saída pelos clipes (uma coluna a cada ~2 px); sem
  // os picos ainda, as palavras como antes
  const fFala = (rotulo = 'Fala', dupla = false): Faixa => [rotulo, picos?.picos.length
    ? <Onda picos={picos} duracao={duracao} n={(duracao * pps) / 2} mapa={clipes} />
    : (
    <svg viewBox={`0 0 ${duracao || 1} 20`} preserveAspectRatio="none">
      {d.palavras.map((w) => <rect key={w.id} x={w.ini} y={4} width={Math.max(0.02, w.fim - w.ini - 0.03)} height={12} rx={0.05} />)}
    </svg>), dupla ? 'f-onda dupla' : 'f-onda']
  const fSons: Faixa = ['Sons', sons.map((s, i) => <i key={i} style={{ left: pct(s.t) }} title={nomeSom[s.som] ?? s.som} />), 'f-sons']
  // a trilha na linha do tempo: um trecho por trilha (as trocas cortam a faixa); com um só, a faixa inteira como antes
  const fTrilha: Faixa = ['Trilha', trechosTrilha.some((x) => x.codigo) && trechosTrilha.map((x, k) => {
    const fim = trechosTrilha[k + 1]?.ini ?? duracao
    const nome = x.codigo ? (trilhas?.find((y) => y.codigo === x.codigo)?.nome ?? x.codigo) : 'sem trilha'
    return <span key={k} className={`trilha-faixa${mudo ? ' muda' : ''}`} style={trechosTrilha.length > 1 ? { position: 'absolute', left: pct(x.ini), width: `calc(${pct(fim - x.ini)} - 2px)` } : undefined}
      title={`${tempo(x.ini, true)} · ${nome}`}>{nome}{k === 0 && nivelFundo ? ` · ${nivelFundo > 0 ? '+' : ''}${num(nivelFundo, 1)} dB` : ''}{mudo ? ' · muda' : ''}</span>
  }), 'f-onda fraca']

  // ---------------------------------------------------------------- as etapas

  // PRÉ-PROCESSAMENTO: a linha vertical do bruto | o vídeo e o detalhe | velocidade, look, enquadramento
  if (etapa === 'pre') {
    const palavraSel = sel && 'palavra' in sel ? trans.find((w) => w.id === sel.palavra) : undefined
    const corteSel = sel && 'corte' in sel ? cortes.find((c) => c.n === sel.corte) : undefined
    const devolver = (c: Corte) => {
      if (c.palavras.length) cmd(['cortes', 'manter', c.palavras[0].id, c.palavras[c.palavras.length - 1].id])
      else cmd(['cortes', 'pausa', '-', c.ini.toFixed(3), c.fim.toFixed(3)]) // um silêncio cortado à mão
    }
    const fonte = Object.values(d.fontes)[0]
    const vertical = !fonte || fonte.altura >= fonte.largura
    const velAtual = pr.velocidade ?? 1
    const look = pr.look ?? { lut: null, intensidade: 1, vinheta: 'leve', nitidez: 'leve' }
    const ms = (s: number) => `${Math.round(s * 1000)} ms`
    const detalhe = (() => {
      if (palavraSel) {
        const w = palavraSel
        return <>
          <h3>“{w.texto}” <code>{w.id}</code><span className={`selo${w.fica ? ' fica' : ''}`}>{w.fica ? 'Fica' : 'Cortada'}</span></h3>
          <p className="det-linha">{num(w.inicio, 3)} → {num(w.fim, 3)} s · {ms(w.fim - w.inicio)}{w.t != null && ` · no vídeo em ${tempo(w.t, true)}`}</p>
          <div className="botoes">
            {w.fica && w.t != null && <button className="btn-claro" onClick={() => tocarTrecho(w.t! - 0.3, w.t! + (w.fim - w.inicio) / velAtual + 0.3)}><Icone nome="tocar" />Ouvir</button>}
            <button className="btn-claro" disabled={travado} onClick={() => cmd(['cortes', w.fica ? 'tirar' : 'manter', w.id, w.id])}>{w.fica ? 'Tirar esta palavra' : 'Devolver ao vídeo'}</button>
            <button className="btn-claro" onClick={() => copiar(`${w.id} “${w.texto}” · ${num(w.inicio, 3)} → ${num(w.fim, 3)} s`)}>{copiado ? 'Copiado ✓' : 'Copiar referência'}</button>
          </div>
        </>
      }
      if (corteSel) {
        const c = corteSel
        const antes = [...trans].reverse().find((w) => w.fica && w.fim <= c.ini + 0.001)
        const depois = trans.find((w) => w.fica && w.inicio >= c.fim - 0.001)
        const x = mapa.naSaida(c.ini)
        return <>
          <h3><Icone nome="corte" />Corte {c.n}<span className="selo">{c.palavras.length ? `${c.palavras.length} palavra${c.palavras.length > 1 ? 's' : ''}` : 'pausa longa'}</span></h3>
          <p className="det-linha">{num(c.ini, 3)} → {num(c.fim, 3)} s · −{num(c.fim - c.ini, 3)} s</p>
          {antes && <p className="det-linha fraca">Começa {ms(c.ini - antes.fim)} depois do fim de “{antes.texto}”</p>}
          {depois && <p className="det-linha fraca">Acaba {ms(depois.inicio - c.fim)} antes de “{depois.texto}”</p>}
          {([[c.antes && `${c.antes.palavra_fim}:fim`, 'Entrada'], [c.depois && `${c.depois.palavra_ini}:inicio`, 'Saída']] as const).map(([k, rot]) => {
            const b = k ? (d.cortes as { bordas?: Record<string, { t: number; auto: number }> }).bordas?.[k] : undefined
            if (!k || !b) return null
            const [w, lado] = k.split(':')
            return <p key={k} className="det-linha mao">✎ {rot} ajustada à mão: o automático era {num(b.auto, 3)} s ({b.t >= b.auto ? '+' : '−'}{ms(Math.abs(b.t - b.auto))})
              <button className="btn-claro mini" disabled={travado} onClick={() => cmd(['cortes', 'borda', w, lado, '-'])}>Restaurar</button></p>
          })}
          {c.palavras.length > 0 && <p className="det-fora">“{c.palavras.map((w) => w.texto).join(' ')}”</p>}
          <div className="botoes">
            <button className="btn-claro" onClick={() => tocarTrecho(x - 2, x + 2)}><Icone nome="tocar" />Ouvir a emenda</button>
            {c.palavras.length > 0 && <button className="btn-claro" disabled={travado} onClick={() => devolver(c)}>Devolver ao vídeo</button>}
            <button className="btn-claro" onClick={() => copiar(`✂${c.n} · ${num(c.ini, 3)} → ${num(c.fim, 3)} s`)}>{copiado ? 'Copiado ✓' : 'Copiar referência'}</button>
          </div>
        </>
      }
      return <p className="sub">Selecione uma palavra ou um corte na linha para ver os tempos em milissegundos.</p>
    })()
    return (
      <div className="editor e-pre">
        {topo}
        <LinhaBruto trans={trans} clipes={clipes} duracao={duracaoBruto} picos={picos} t={t} tocando={tocando} sel={sel} travado={travado}
          onSel={setSel} onIr={irE} onCortar={(a, b) => { cmd(['cortes', 'tirar', a, b]); setCortando(false) }} onDevolver={devolver}
          onCortarPausa={(a, b) => { cmd(['cortes', 'pausa', a.toFixed(3), b.toFixed(3)]); setCortando(false) }}
          pausas={((d.cortes as { pausas?: [number, number][] }).pausas) ?? []}
          cortando={cortando} setCortando={setCortando} onRoteiro={() => setRoteiro(true)}
          bordas={(d.cortes as { bordas?: Record<string, { t: number; auto: number }> }).bordas} onAtalhos={() => setVerAtalhos(true)}
          onBorda={(w, lado, s) => cmd(['cortes', 'borda', w, lado, s.toFixed(3)])} onManter={(a, b) => cmd(['cortes', 'manter', a, b])} />
        {janelaAtalhos}
        <div className="centro">
          {video}
          <section className="painel detalhe" data-surge>{detalhe}</section>
        </div>
        <aside className="painel lado" data-surge>
          <section>
            <h3>Velocidade do ator</h3>
            <p className="sub">Acelera a fala no vídeo todo (o tom da voz não muda).</p>
            {pilulas('', [['1', '1×'], ['1.1', '1,1×'], ['1.2', '1,2×'], ['1.3', '1,3×']], String(velAtual), (v) => cmd(['velocidade', v]))}
            {deslizar('vel', 'Ajuste fino', { min: 1, max: 1.5, passo: 0.05, de: velAtual, gravar: (v) => cmd(['velocidade', v.toFixed(2)]), mostrar: (v) => `${num(v)}×` })}
          </section>
          <section>
            <h3>Look do ator</h3>
            <p className="sub">Vale para o vídeo todo, só no ator. A prévia ainda não aplica a LUT; a vinheta, sim.</p>
            {pilulas('LUT', [['-', 'Sem LUT'], ...(luts ?? []).map((l): [string, string] => [l.id, l.nome])], look.lut ?? '-', (v) => cmd(['look', 'lut', v]))}
            {deslizar('int', 'Intensidade', { min: 0, max: 1, passo: 0.05, de: look.intensidade ?? 1, gravar: (v) => cmd(['look', 'intensidade', v.toFixed(2)]), mostrar: (v) => `${Math.round(v * 100)}%` }, undefined, !look.lut)}
            {pilulas('Vinheta', VINHETAS, look.vinheta ?? 'nenhuma', (v) => cmd(['look', 'vinheta', v]))}
          </section>
          <section>
            <h3>Enquadramento</h3>
            {vertical
              ? <p className="sub">O vídeo chegou vertical: não há recorte a ajustar.</p>
              : <>
                  <p className="sub">O vídeo chegou deitado: o recorte 9:16 segue o rosto. Aqui você desloca o recorte.</p>
                  {deslizar('enq', 'Posição do recorte', { min: 0, max: 1, passo: 0.01, de: pr.enquadramento?.x ?? 0.5, gravar: (v) => cmd(['enquadramento', v.toFixed(2)]), mostrar: (v) => (Math.abs(v - 0.5) < 0.005 ? 'centro' : `${Math.round((v - 0.5) * 100)}%`) }, ['Esquerda', 'Direita'])}
                </>}
          </section>
        </aside>
        {roteiro && <Roteiro trans={trans} onIr={irE} onFechar={() => setRoteiro(false)} />}
      </div>
    )
  }

  // DIREÇÃO: a linha vertical das cenas | o vídeo | a cena e os comentários
  if (etapa === 'direcao') return (
    <div className="editor e-direcao">
      {topo}
      <LinhaCenas cenas={cenas} palavras={d.palavras} comentarios={coms} duracao={duracao} t={t} tocando={tocando} atual={atual}
        nomeDisp={nomeDisp} travado={travado} onIr={irE}
        onInicio={(n, w) => cmd(['cena', n, 'inicio', w])} onDividir={(n, w) => cmd(['cena', n, 'dividir', w])} onCortar={(a, b) => cmd(['cortes', 'tirar', a, b])} />
      <div className="centro">{video}</div>
      <aside className="painel lado" data-surge>
        {atual ? <>
          {tituloCena()}
          <section>
            {pilulas('Disposição', Object.values(disps).map((x) => [x.id, x.nome]), atual.disposicao, (v) => cmd(['cena', atual.n, 'disposicao', v]))}
            <div className="bloco"><label className="rotulo">O que aparece</label>{editavel(`aparece-${atual.n}`, atual.aparece ?? '', (v) => cmd(['cena', atual.n, 'aparece', v]), true)}</div>
            <div className="botoes">
              <button className="btn-claro" onClick={() => vivo.current.repetir()}><Icone nome="tocar" />Ver a cena</button>
              <button className="btn-claro" disabled={travado || !palavraNaCena || palavraNaCena.id === atual.palavras[0]} onClick={() => vivo.current.dividir()}>Dividir em “{palavraNaCena?.texto ?? '…'}”</button>
              <button className="btn-claro" disabled={travado || atual.n === cenas.length} onClick={() => vivo.current.juntar()}>Juntar com a próxima</button>
              {/* a cena inteira sai do vídeo: as palavras dela são cortadas (o ↶ do topo desfaz) */}
              <button className="btn-claro cortar-cena" disabled={travado || cenas.length < 2} title="Tirar a cena inteira do vídeo (o ↶ desfaz)"
                onClick={() => cmd(['cortes', 'tirar', atual.palavras[0], atual.palavras[1]])}><Icone nome="corte" />Cortar a cena</button>
            </div>
          </section>
        </> : <p className="sub">Este vídeo ainda não tem cenas: o Claude escreve a direção.</p>}
        {comentarios}
      </aside>
    </div>
  )

  // INSERTS (o desenho do Rodrigo): o vídeo à esquerda | o painel da cena em três colunas; a linha do tempo
  if (etapa === 'inserts') {
    // INSERTS em duas abas: Insert (qual mídia, o preset e os controles dele, os sons) e Encaixe (como o ator e o insert
    // dividem a tela: o conceito à esquerda e os controles dele à direita)
    const painelCena = (() => {
      if (!atual) return <p className="sub">Este vídeo ainda não tem cenas: o Claude escreve a direção.</p>
      const disp = otimista[`d${atual.n}`] ?? atual.disposicao
      const aj = (atual.encaixe.ajustes ?? {}) as Record<string, unknown>
      const ator = (aj.ator ?? {}) as Ator
      const comRecorte = Object.values((d as unknown as { fontes?: Record<string, { recorte?: string | null }> }).fontes ?? {}).some((f) => f.recorte)
      const mudarDisp = (v: string) => { setOtimista((o) => ({ ...o, [`d${atual.n}`]: v })); cmd(['cena', atual.n, 'disposicao', v]) }
      // trocar de conceito: a disposição padrão dele e, se a mídia não cabe nela (um retrato na dividida 50/50), as outras
      // do mesmo conceito, na ordem; só mostra o erro se nenhuma serve
      const escolherConceito = async (k: (typeof CONCEITOS)[number]) => {
        if (travado) return
        let motivo: string | null = null
        for (const v of [k.padrao, ...k.disps.filter((x) => x !== k.padrao)].filter((x) => disps[x])) {
          setOtimista((o) => ({ ...o, [`d${atual.n}`]: v }))
          motivo = await pj.tentar(['cena', atual.n, 'disposicao', v])
          if (!motivo) return
        }
        setOtimista((o) => { const n = { ...o }; delete n[`d${atual.n}`]; return n })
        if (motivo) pj.mostrarErro(motivo)
      }
      const gravarAtor = (x: Ator) => cmd(['cena', atual.n, 'ajuste', 'ator', JSON.stringify(x)])
      const temInsert = !!disps[disp]?.aceita?.length

      // ---- os sons de apoio da cena (além dos que o preset já toca): ouvir, tirar e pôr um na palavra da agulha
      const somBib = (sonsBib ?? []) as unknown as { codigo: string; id: string; nome: string; familia?: string; url?: string }[]
      const textoDe = Object.fromEntries(d.palavras.map((w) => [w.id, w.texto]))
      const cheiaMidia = ['insert-tela-cheia', 'canto', 'caixa'].includes(disp) && !(atual.opcoes?.[atual.escolhida] as { motion?: string } | undefined)?.motion && (atual.opcoes_info?.[atual.escolhida]?.midias?.length ?? 0) > 0
      const cheio = cheiaMidia && (otimista[`c${atual.n}`] ? otimista[`c${atual.n}`] === 'cheio' : ehTelaCheia(atual as unknown as CenaApi))
      const pad = atual.encaixe_linha?.padrao ?? ''
      const porCod = new Map(((presets ?? []) as unknown as Preset[]).map((x) => [x.codigo, x]))
      // os sons do preset da cena (do 18, pelo momento: entrada, troca, saída…); cada linha escolhe o padrão, uma das
      // opções ou o mudo (`cena N som <momento> SOM-…|-|padrao`). O som da transição de entrada é da etapa Transições
      const idSom = (x?: string | null) => (x ? somBib.find((s) => s.codigo === x || s.id === x)?.id ?? x : null)
      const codSom = (id: string) => somBib.find((s) => s.id === id)?.codigo ?? id
      const nomeDe = (id: string | null) => (id ? somBib.find((s) => s.id === id)?.nome ?? id : 'Mudo')
      const urlDe = (id: string) => somBib.find((s) => s.id === id)?.url ?? null
      type LinhaSom = { momento: string; som: string | null; opcoes: string[]; escolha: string | null | undefined; tem: boolean }
      const recSons = (cheio ? [] : ((porCod.get(atual.encaixe.preset ?? pad)?.receita as { sons?: { momento: string; som: string | null; opcoes?: string[] }[] } | undefined)?.sons ?? []))
      const escolhas = ((atual.encaixe.ajustes as { sons?: Record<string, string | null> }).sons ?? {})
      const linhasSom: LinhaSom[] = recSons.map((x) => ({ momento: x.momento, som: x.som, opcoes: x.opcoes ?? [], escolha: escolhas[x.momento], tem: x.momento in escolhas }))
      const chipSom = (l: LinhaSom, id: string | null, ativo: boolean, valor: string, rotulo: string) => (
        <span key={valor} className={`som-chip${ativo ? ' ativo' : ''}`}>
          {id && <button title="Ouvir" onClick={() => setAmostra(urlDe(id))}><Icone nome="tocar" /></button>}
          <button className="sc-rot" disabled={travado || ativo} onClick={() => cmd(['cena', atual.n, 'som', l.momento, valor])}>{rotulo}</button>
        </span>
      )
      // só quando há o que escolher: sem sons no preset, o pé some e o preset fica com a altura
      const blocoSons = (linhasSom.length > 0 || atual.enriquecimento.sons.length > 0) && (
        <div className="bloco sons-cena">
          <label className="rotulo cg-titulo">Sons do preset</label>
          {linhasSom.map((l) => {
            const opcoes = [...new Set(l.opcoes.map(idSom).filter((x): x is string => !!x && x !== idSom(l.som)))]
            const esc = l.tem ? idSom(l.escolha) : undefined
            return (
              <div key={l.momento} className="som-momento">
                <span className="sm-nome">{NOME_MOMENTO[l.momento] ?? l.momento}</span>
                <div className="sons-lista">
                  {chipSom(l, idSom(l.som), !l.tem, 'padrao', `Padrão · ${nomeDe(idSom(l.som))}`)}
                  {opcoes.map((id) => chipSom(l, id, esc === id, codSom(id), nomeDe(id)))}
                  {l.som && chipSom(l, null, l.tem && esc == null, '-', 'Mudo')}
                </div>
              </div>
            )
          })}
          {atual.enriquecimento.sons.map((x, k) => (
            <span key={k} className="som-chip" title="Som solto (de antes): o som agora é do preset">
              <span>{nomeSom[x.som] ?? x.som} <small>solto, em «{textoDe[x.palavra] ?? x.palavra}»</small></span>
              <button title="Tirar" disabled={travado} onClick={() => cmd(['cena', atual.n, 'som', `-${k + 1}`])}><Icone nome="fechar" /></button>
            </span>
          ))}
        </div>
      )

      // ---- o que a cena é: só o ator | esperando a mídia | uma mídia do banco | um motion. Cada caso tem a sua tela.
      const opE = atual.opcoes[atual.escolhida] as (typeof atual.opcoes)[number] | undefined
      const infoE = atual.opcoes_info?.[atual.escolhida]
      const motionE = infoE?.motion ?? null
      const comMidia = (infoE?.midias.length ?? 0) > 0
      const caso: 'ator' | 'vazio' | 'midia' | 'motion' = !temInsert ? 'ator' : motionE ? 'motion' : comMidia ? 'midia' : 'vazio'
      const abrirBanco = () => setDoBanco('')

      // as mídias da opção escolhida: ficam lado a lado na linha das opções; o + soma outra a esta opção (não vira
      // alternativa). Somar ou tirar muda quantas mídias: os presets da faixa passam a ser os da linha nova da tabela
      const midsE = infoE?.midias ?? []
      const pedeN = Math.max(0, ...(porCod.get(atual.encaixe.preset ?? '')?.receita?.cards ?? []).map((c) => (c.midia ?? 0) + 1))
      // ---- a mídia: as opções em miniatura (o motion toca a prévia; o nome no título) e o banco
      const opcoes = (
        <>
          {atual.opcoes.flatMap((o, i) => {
            const info = atual.opcoes_info?.[i]
            const ativa = atual.escolhida === i
            // a opção escolhida com várias mídias: uma miniatura por mídia, lado a lado, cada uma com o seu ×
            if (ativa && (info?.midias.length ?? 0) > 1) return info!.midias.map((m, k) => (
              <span key={`${i}-${m.codigo}-${k}`} className="op-mini ativa op-varias" title={`${m.codigo} · ${m.nome}\nclique para trocar a mídia · botão direito: deixar como alternativa`}
                onContextMenu={(e) => { e.preventDefault(); if (travado) return; setMenuMidia({ x: e.clientX, y: e.clientY, itens: [['Deixar como alternativa', async () => {
                  await pj.comando(['cena', atual.n, 'midia', ...info!.midias.filter((_, j) => j !== k).map((x) => x.codigo)])
                  await pj.comando(['cena', atual.n, 'opcao', `+${m.codigo}`]) }]] }) }}>
                <button className="op-img" disabled={travado} onClick={() => setTrocar({ k, codigo: m.codigo })}>
                  {m.miniatura ? <img src={m.miniatura} alt="" /> : null}
                  {i === 0 && k === 0 && <i className="op-estrela" title="Recomendada">★</i>}
                </button>
                <button className="op-x" disabled={travado} title="Tirar desta opção"
                  onClick={() => cmd(['cena', atual.n, 'midia', ...info!.midias.filter((_, j) => j !== k).map((x) => x.codigo)])}>×</button>
                <small>{m.codigo}</small>
              </span>
            ))
            const mini = info?.midias[0]?.miniatura
            const cod = info?.midias[0]?.codigo ?? info?.motion?.codigo
            return [
              <button key={i} className={`op-mini${ativa ? ' ativa' : ' op-alt'}`} disabled={travado}
                title={`${i === 0 ? 'Recomendada' : `Alternativa ${i}`}${ativa ? ' · clique para trocar a mídia' : ''}\n${info?.midias.map((m) => `${m.codigo} · ${m.nome}`).join('\n') || info?.motion?.nome || o.aparece || ''}`}
                onClick={() => (ativa ? setTrocar({ k: 0, codigo: info?.midias[0]?.codigo ?? info?.motion?.codigo }) : cmd(['cena', atual.n, 'opcao', i + 1]))}
                onContextMenu={(e) => {
                  e.preventDefault()
                  if (travado || ativa) return
                  const itens: [string, () => Promise<unknown> | void][] = []
                  // somar à cena: as mídias desta alternativa entram nas da escolhida (dividem o tempo) e a alternativa sai
                  if (caso === 'midia' && info?.midias.length) itens.push(['Usar no vídeo (somar às mídias)', async () => {
                    await pj.comando(['cena', atual.n, 'midia', ...midsE.map((x) => x.codigo), ...info.midias.map((x) => x.codigo)])
                    await pj.comando(['cena', atual.n, 'opcao', `-${i + 1}`]) }])
                  itens.push(['Usar no lugar das atuais', () => cmd(['cena', atual.n, 'opcao', i + 1])])
                  setMenuMidia({ x: e.clientX, y: e.clientY, itens })
                }}>
                <span className="op-img">
                  {mini ? <img src={mini} alt="" />
                    : info?.motion?.previa ? <video src={`${info.motion.previa}#t=1.5`} muted loop playsInline preload="metadata" autoPlay={ativa}
                        onMouseEnter={(e) => { e.currentTarget.play().catch(() => {}) }} onMouseLeave={(e) => { if (!ativa) e.currentTarget.pause() }} />
                    : <span className={`diagrama ${DIAGRAMA[o.disposicao ?? atual.disposicao] ?? 'dcheia'}`}><i /><i /><i /></span>}
                  {i === 0 && <i className="op-estrela" title="Recomendada">★</i>}
                  {(info?.midias.length ?? 0) > 1 && <i className="op-qtas">×{info!.midias.length}</i>}
                  {!ativa && <i className="op-selo-alt" title="Outra opção desta cena, fora do vídeo: clique para usá-la no lugar; botão direito para somá-la às do vídeo">alternativa</i>}
                </span>
                {cod && <small>{cod}</small>}
              </button>,
            ]
          })}
          {/* com mídia, o + soma outra mídia a esta opção (lado a lado); sem, escolhe do banco ou um motion */}
          {caso === 'midia'
            ? <button className="op-mais" disabled={travado} title={`Somar outra mídia a esta opção${pedeN > midsE.length ? ` (o preset usa ${pedeN})` : ''}`} onClick={() => setSomar(true)}><Icone nome="mais" /></button>
            : <button className="op-mais" disabled={travado} title="Uma mídia do banco ou um motion" onClick={abrirBanco}><Icone nome="mais" /></button>}
        </>
      )
      // trocar: a mídia (ou o motion) da opção escolhida vira a que se marcar; várias mídias entram juntas, na ordem
      const janelaTrocar = trocar && <MarcarDoBanco titulo={`Trocar ${trocar.codigo ?? 'a mídia'} na cena ${atual.n}`} acao="Trocar" inicial={trocar.codigo} banco={banco ?? []} motions={(motions ?? []) as unknown as Marcavel[]}
        onFim={(cods) => {
          const k = trocar.k
          setTrocar(false)
          if (!cods?.length || (cods.length === 1 && cods[0] === trocar.codigo)) return
          const mot = cods.find((c) => c.startsWith('MOT-'))
          if (mot) cmd(['cena', atual.n, 'motion', mot])
          // só a mídia clicada sai, e as marcadas entram no lugar dela; as outras da opção ficam
          else cmd(['cena', atual.n, 'midia', ...midsE.slice(0, k).map((x) => x.codigo), ...cods, ...midsE.slice(k + 1).map((x) => x.codigo)])
        }} />
      const janelaSomar = somar && <MarcarDoBanco titulo={`Somar mídias à cena ${atual.n}`} acao="Somar" banco={banco ?? []} motions={[]}
        onFim={(cods) => {
          setSomar(false)
          const novos = (cods ?? []).filter((c) => c.startsWith('BAN-'))
          if (novos.length) cmd(['cena', atual.n, 'midia', ...midsE.map((x) => x.codigo), ...novos])
        }} />
      // a mídia aplicada, aberta: assistir só o trecho que a cena usa e ver onde ele cai na mídia inteira
      const mVer = verMidia ? ((banco ?? []) as MidiaBanco[]).find((x) => x.codigo === verMidia) : undefined
      const janelaMidia = mVer && (() => {
        const n = Math.max(atual.opcoes_info?.[atual.escolhida]?.midias.length ?? 1, 1)
        const dCena = (atual.fim - atual.ini) / n
        const total = mVer.duracao ?? dCena
        const ate = mVer.tipo === 'imagem' ? total : Math.min(dCena, total)
        return createPortal(<DetalheMidia m={mVer} todas={(banco ?? []) as MidiaBanco[]} onFechar={() => setVerMidia(null)}
          uso={mVer.tipo === 'imagem' ? undefined : { de: 0, ate, titulo: `A cena ${atual.n}`, parada: dCena - ate > 0.05 ? dCena - ate : undefined }} />, document.body)
      })()
      const janelaBanco = doBanco != null && <MarcarDoBanco titulo={`Opções da cena ${atual.n}`} acao="Usar" banco={banco ?? []} motions={(motions ?? []) as unknown as Marcavel[]}
        onFim={async (cods) => {
          // à mão: cada mídia (ou motion) escolhida vira uma alternativa nova da cena; a primeira já fica escolhida.
          // Numa cena só do ator, o insert entra na tela toda (depois se troca o encaixe)
          setDoBanco(null)
          if (!cods?.length) return
          if (!temInsert) await pj.comando(['cena', atual.n, 'disposicao', 'insert-tela-cheia'])
          const k = atual.opcoes.length + 1
          for (const c of cods) await pj.comando(['cena', atual.n, 'opcao', `+${c}`])
          await pj.comando(['cena', atual.n, 'opcao', k])
        }} />

      // ---- a direção da cena: o que aparece (editável) e a fala, no formato do roteiro
      const cartaoDirecao = (
        <div className="dir-cena">
          <span className="dir-disp">[{nomeDisp(disp)}:</span>
          <span className="dir-texto">{editavel(`ap-${atual.n}`, atual.aparece ?? '', (v) => cmd(['cena', atual.n, 'aparece', v]), false, caso === 'ator' ? 'só o ator' : 'o que aparece na tela')}<b>]</b></span>
          <p className="dir-fala"><small>{(atual.fim - atual.ini).toFixed(1)}s</small> “{atual.fala}”</p>
        </div>
      )

      // o Corte seco (do 18): a mídia no corte, sem entrada nem saída, vale em toda linha (`sempre` da tabela); a tela
      // cheia é uma forma dele (a mídia cobrindo o quadro, sem card), não um preset à parte
      const corte = cheiaMidia ? atual.encaixe_linha?.sempre?.[0] : undefined
      const permitidos = (atual.encaixe_linha?.permitidos ?? []).filter((c) => c !== corte)
      const presetV = atual.encaixe.preset ?? 'padrao'
      const escolhido = otimista[`p${atual.n}`] ?? (presetV === 'padrao' ? pad : presetV)
      const atorP = disp.startsWith('dividida') ? 1 - proporcaoFixa(numero(aj.proporcao) ?? (disp === 'dividida-70-30' ? 0.7 : 0.5)) : 0
      const mexido = ['zoom', 'x', 'y'].some((k) => aj[k] != null)
      const porCheio = (v: boolean) => { setOtimista((o) => ({ ...o, [`c${atual.n}`]: v ? 'cheio' : 'card' })); return pj.comando(['cena', atual.n, 'ajuste', 'cheio', String(v)]) }
      const noCorte = !!corte && (cheio || escolhido === corte)
      const escolherCorte = (tela: boolean) => {
        if (travado || !corte) return
        if (tela) { if (!cheio) porCheio(true); return }
        // card: o Corte seco (o padrão da linha volta à regra, e a regra põe a mídia em pé cheia) e, depois, a forma card
        // gravada à parte (antes só o preset ia: na mídia em pé o card nunca pegava)
        if (cheio || escolhido !== corte) {
          setOtimista((o) => ({ ...o, [`p${atual.n}`]: corte, [`c${atual.n}`]: 'card' }))
          const preset = escolhido !== corte ? pj.comando(['cena', atual.n, 'preset', corte === pad ? 'padrao' : corte]) : Promise.resolve()
          Promise.resolve(preset).then(() => pj.comando(['cena', atual.n, 'ajuste', 'cheio', 'false']))
        }
      }
      // os presets numa faixa; quando o insert ocupa o quadro todo, o primeiro cartão é o Corte seco (card ou tela cheia)
      const faixaPresets = (permitidos.length > 0 || cheiaMidia) && (
        <div className="bloco bloco-presets">
          <label className="rotulo cg-titulo">Preset<small> · {noCorte ? `${porCod.get(corte!)?.nome ?? 'Corte seco'} · ${cheio ? 'tela cheia' : 'card'}` : porCod.get(escolhido)?.nome ?? 'padrão'}</small></label>
          <GradeQueCabe n={(corte ? 1 : 0) + [pad, ...permitidos.filter((c) => c !== pad)].filter((c) => c && c !== corte).length}>
            {corte && (
              <button className={noCorte ? '' : 'apagado'} disabled={travado} title="A mídia no corte, sem entrada nem saída: em card ou na tela cheia"
                onClick={() => { if (!noCorte) escolherCorte(ehTelaCheia(atual as unknown as CenaApi)) }}>
                <CartaoPreset p={porCod.get(corte)} codigo={corte} padrao={noCorte} ator={atorP} soRef />
                {corte === pad && <span className="selo-padrao">padrão</span>}
              </button>
            )}
            {[pad, ...permitidos.filter((c) => c !== pad)].filter((c) => c && c !== corte)
              // os aprovados primeiro; os a revisar no fim, apagados (só o criador os usa antes de aprovar)
              .sort((a, b) => Number(!porCod.get(a)?.aprovado) - Number(!porCod.get(b)?.aprovado)).map((c) => (
              <button key={c} className={noCorte ? 'apagado' : ''} disabled={travado} onClick={async () => {
                if (travado || (c === escolhido && !cheio)) return
                // um comando só (o preset já tira a Tela cheia): dois seguidos faziam a escolha ir e voltar (piscava)
                setOtimista((o) => ({ ...o, [`p${atual.n}`]: c, [`c${atual.n}`]: 'card' }))
                await pj.comando(['cena', atual.n, 'preset', c === pad ? 'padrao' : c])
              }}>
                <CartaoPreset p={porCod.get(c)} codigo={c} padrao={!noCorte && c === escolhido} ator={atorP} soRef />
                {c === pad && <span className="selo-padrao">padrão</span>}
                {!porCod.get(c)?.aprovado && <span className="selo-revisar" title="A revisar: aprove na tela de Presets">a revisar</span>}
              </button>
            ))}
          </GradeQueCabe>
          {noCorte && <div className="rapido">{pilulas('Forma', [['card', 'Card'], ['tela', 'Tela cheia']], cheio ? 'tela' : 'card', (v) => escolherCorte(v === 'tela'))}</div>}
          {/* na tela cheia o Corte seco não passa pelo preset: o zoom lento dele fica aqui (no card, nos ajustes rápidos) */}
          {noCorte && cheio && <div className="rapido">{pilulas('Zoom lento', [['Parado', 'Parado'], ['Leve', 'Leve'], ['Mais', 'Mais']],
            (atual.encaixe as { rapidos?: Record<string, string> }).rapidos?.camera ?? 'Parado',
            (v) => cmd(['cena', atual.n, 'rapido', 'camera', v === 'Parado' ? '-' : v]))}</div>}
        </div>
      )
      // os ajustes rápidos do preset (do 18): poucos controles de 2 ou 3 opções que valem só nesta cena; a opção marcada
      // sem escolha é a que o preset já é. "Salvar como padrão do preset" grava a receita ajustada no preset (todos os vídeos)
      const pEsc = cheio ? undefined : porCod.get(escolhido)
      const rap = (atual.encaixe as { rapidos?: Record<string, string> }).rapidos ?? {}
      const blocoRapidos = pEsc?.receita && (
        <div className="bloco bloco-rapidos">
          <label className="rotulo cg-titulo">Ajustes rápidos<small> · só nesta cena</small></label>
          {rapidosDe(pEsc as Parameters<typeof rapidosDe>[0]).map((id) => {
            const a = AJUSTES.find((x) => x.id === id)!
            const pad = a.opcoes[padraoDe(a, pEsc.receita!)]
            const escolher = (v: string) => cmd(['cena', atual.n, 'rapido', id, v === pad ? '-' : v])
            // o Mergulha em (como no 18): a imagem em 9 zonas, o ponto na zona para onde o mergulho vai
            if (a.grade) {
              const valor = rap[id] ?? pad
              return <div key={id} className="rapido">
                <div className="bloco">
                  <label className="rotulo">{a.nome}</label>
                  <div className="rapido-grade">
                    <div className="zonas">
                      {a.opcoes.map((o) => <button key={o} title={o} disabled={travado} className={o === valor ? 'ativa' : ''} onClick={() => o !== valor && escolher(o)}><i /></button>)}
                    </div>
                    <span>{valor}{valor === pad ? ' · do preset' : ''}</span>
                  </div>
                </div>
              </div>
            }
            return <div key={id} className="rapido">{pilulas(a.nome, a.opcoes.map((o) => [o, o]), rap[id] ?? pad, (v) => cmd(['cena', atual.n, 'rapido', id, v === pad ? '-' : v]))}</div>
          })}
          {Object.keys(rap).length > 0 && (
            <button className="salvar-padrao" disabled={travado} title={`Grava estes ajustes no ${escolhido}: vale para todas as cenas e vídeos que o usam`}
              onClick={async () => {
                if (!confirm(`Gravar estes ajustes no ${pEsc.nome} (${escolhido})? Vale para todas as cenas que o usam.`)) return
                const receita = comAjustes(comAjustes(pEsc.receita!, rap, 'antes'), rap, 'depois')
                const r = await fetch(`/api/presets/${escolhido}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ receita }) })
                const j = await r.json().catch(() => ({}))
                if (!r.ok) return void alert(j.erro ?? `O servidor respondeu ${r.status}`)
                cache.delete('presets')
                setPresetsMudados((m) => ({ ...m, [escolhido]: j }))
                for (const id of Object.keys(rap)) await pj.comando(['cena', atual.n, 'rapido', id, '-'])
              }}><Icone nome="check" />Salvar como padrão do preset</button>
          )}
        </div>
      )
      const ajusteInsert = (
        <div className="linha-ctl">
          <span className="lc-titulo">Insert</span>
          {deslizar(`izoom-${atual.n}`, 'Zoom', { min: 0.6, max: 2.5, passo: 0.01, de: numero(aj.zoom) ?? 1, gravar: (v) => cmd(['cena', atual.n, 'ajuste', 'zoom', v.toFixed(3)]), vivo: (v) => ({ n: atual.n, ajustes: { zoom: v } }), mostrar: (v) => `${Math.round(v * 100)}%` })}
          {deslizar(`ix-${atual.n}`, 'Horizontal', { min: -40, max: 40, passo: 0.5, de: numero(aj.x) ?? 0, gravar: (v) => cmd(['cena', atual.n, 'ajuste', 'x', v.toFixed(1)]), vivo: (v) => ({ n: atual.n, ajustes: { x: v } }), mostrar: (v) => `${v > 0 ? '+' : ''}${Math.round(v)}%` })}
          {deslizar(`iy-${atual.n}`, 'Vertical', { min: -40, max: 40, passo: 0.5, de: numero(aj.y) ?? 0, gravar: (v) => cmd(['cena', atual.n, 'ajuste', 'y', v.toFixed(1)]), vivo: (v) => ({ n: atual.n, ajustes: { y: v } }), mostrar: (v) => `${v > 0 ? '+' : ''}${Math.round(v)}%` })}
          <button className={`zerar${mexido ? '' : ' oculto'}`} disabled={travado || !mexido} title="Voltar ao do preset" onClick={async () => { for (const k of ['zoom', 'x', 'y']) if (aj[k] != null) await pj.comando(['cena', atual.n, 'ajuste', k, '-']) }}><Icone nome="desfazer" /></button>
        </div>
      )

      // ---- a altura da legenda só nesta cena (`cena N legenda`): sem escolha, a automática (a da disposição, fora do insert)
      const legY = (atual as { legenda_y?: number }).legenda_y
      const legAuto = ALTURA_PADRAO[disp] ?? ALTURA_PADRAO['full-ator']
      const semLeg = !!(atual as { sem_legenda?: boolean }).sem_legenda
      const ajusteLegenda = d.projeto.legenda?.ligada !== false && (
        <div className="linha-ctl leg-ctl">
          <span className="lc-titulo">Legenda
            <label className="leg-liga" title="Desligar a legenda só nesta cena">
              <input type="checkbox" checked={!semLeg} disabled={travado} onChange={(e) => cmd(['cena', atual.n, 'legenda', e.target.checked ? 'sim' : 'nao'])} />
              <span>nesta cena</span>
            </label>
          </span>
          {!semLeg && deslizar(`leg-${atual.n}`, '↕', { min: 0.1, max: 0.9, passo: 0.005, de: legY ?? legAuto,
            gravar: (v) => cmd(['cena', atual.n, 'legenda', v.toFixed(3)]), vivo: (v) => ({ n: atual.n, ajustes: {}, cena: { legenda_y: v } }),
            mostrar: (v) => (legY == null && Math.abs(v - legAuto) < 0.003 ? 'automática' : `${Math.round(v * 100)}% do topo`) }, ['em cima', 'embaixo'])}
          {!semLeg && <button className={`zerar${legY != null ? '' : ' oculto'}`} disabled={travado || legY == null} title="Voltar à automática (a da disposição, fora do insert)"
            onClick={() => cmd(['cena', atual.n, 'legenda', '-'])}><Icone nome="desfazer" /></button>}
        </div>
      )

      // ---- o motion: a prévia tocando e os textos dele, editáveis (gravam ao confirmar)
      const motionBib = motionE && ((motions ?? []) as unknown as { codigo: string; nome: string; previa?: string; descricao?: string; campos?: Record<string, { tipo: string; rotulo?: string; padrao?: string }> }[]).find((m) => m.codigo === motionE.codigo)
      const camposTexto = Object.entries(motionBib?.campos ?? {}).filter(([, c]) => c.tipo === 'texto')
      const blocoMotion = motionE && (
        <div className="motion-cena">
          <span className="mc-previa" title={motionBib?.descricao ?? ''}>
            {motionE.previa ? <video key={motionE.previa} src={motionE.previa} muted loop playsInline autoPlay /> : <i className="mini-conceito m-insert"><b /><b /></i>}
          </span>
          <div className="mc-campos" key={`${atual.n}-${motionE.codigo}`}>
            <label className="rotulo cg-titulo">Motion<small> · {motionE.nome} · {motionE.codigo}</small></label>
            {camposTexto.map(([k, c]) => (
              <div key={k} className="bloco">
                <label className="rotulo">{c.rotulo ?? k}</label>
                {editavel(`mc-${atual.n}-${k}`, opE?.campos?.[k] ?? '', (v) => cmd(['cena', atual.n, 'motion', motionE.codigo, `${k}=${v}`]), true, c.padrao ?? '')}
              </div>
            ))}
            {!camposTexto.length && <p className="sub">Este motion não tem texto: ele se desenha com a fala.</p>}
          </div>
        </div>
      )

      // ---- a cena esperando a mídia: escolher no banco (ou um motion), com o que a direção pede
      const blocoVazio = (
        <button className="pedir-midia" disabled={travado} onClick={abrirBanco}>
          <span className="pm-icone"><Icone nome="mais" /></span>
          <b>{caso === 'ator' ? 'Pôr um insert' : 'Escolher a mídia'}</b>
          <small>{caso === 'ator' ? 'do banco ou um motion; entra na tela toda' : 'do banco ou um motion'}</small>
        </button>
      )

      // ---- só o ator: os jeitos de pôr um insert (o clique muda o encaixe e já abre o banco)
      const porInsert = (
        <div className="bloco por-insert">
          <label className="rotulo cg-titulo">Pôr um insert</label>
          <div className="pi-grade">
            {CONC.filter((k) => k.id !== 'ator' && k.disps.some((x) => disps[x])).map((k) => (
              <button key={k.id} className="pi-card" disabled={travado} onClick={() => { if (k.id === 'personalizado') { setPersAberto(atual.n); return } mudarDisp(k.padrao); setDoBanco('') }}>
                <span className="pi-quadro"><i className={`mini-conceito m-${k.id}`}><b /><b /></i></span>
                <b>{k.nome}</b>
              </button>
            ))}
          </div>
        </div>
      )
      // ---- só o ator: o zoom nele (o punch-in) e o atalho para pôr um insert
      const zAtor = (ator.zoom as number | undefined) ?? 1
      const blocoAtor = (
        <div className="ator-cena">
          <div className={`ator-quadro${zAtor > 1.001 ? ' zoom' : ''}`} style={{ '--z': zAtor } as React.CSSProperties}><i /></div>
          <div className="ator-ctl">
            {deslizar(`azoom-${atual.n}`, 'Zoom no ator', { min: 1, max: 1.6, passo: 0.01, de: zAtor, gravar: (v) => gravarAtor({ ...ator, zoom: +v.toFixed(3) }), vivo: (v) => ({ n: atual.n, ajustes: { ator: { ...ator, zoom: v } } }), mostrar: (v) => `${Math.round(v * 100)}%` })}
            <span className="ator-acoes">
              {zAtor > 1.001 && <button className="zerar" disabled={travado} title="Sem zoom" onClick={() => cmd(['cena', atual.n, 'ajuste', 'ator', '-'])}><Icone nome="desfazer" /></button>}
            </span>
          </div>
        </div>
      )

      // ---- o encaixe: os conceitos (ícone e nome curto) e os controles do escolhido
      const conceito = (persAberto === atual.n ? CONC.find((k) => k.id === 'personalizado') : undefined) ?? CONC.find((k) => k.disps.includes(disp)) ?? CONC[0]
      const conceitos = (
        <div className="conceitos-linha">
          {CONC.filter((k) => k.disps.some((x) => disps[x])).map((k) => (
            <button key={k.id} className={`conceito${k.id === conceito.id ? ' ativo' : ''}`} disabled={travado} title={k.nome} onClick={() => { if (k.id === conceito.id) return; if (k.id === 'personalizado') { setPersAberto(atual.n); return } setPersAberto(null); void escolherConceito(k) }}>
              <i className={`mini-conceito m-${k.id}`}><b /><b /></i>
              <span>{k.curto}</span>
            </button>
          ))}
        </div>
      )
      const ctl = controlesDoAtor(disp)
      const voltarAtor = ctl && Object.keys(ator).length > 0 && <button className="zerar" disabled={travado} title="Voltar ao enquadramento automático" onClick={() => cmd(['cena', atual.n, 'ajuste', 'ator', '-'])}><Icone nome="desfazer" /></button>
      // o fundo atrás da mídia em card (vale no vídeo todo): na dividida em card, e no Sobre e no Insert fora da Tela cheia
      const fundoAtual = (d?.projeto as { fundo?: string } | undefined)?.fundo ?? 'gradiente'
      const blocoFundo = (
        <div className="bloco">
          <label className="rotulo">Fundo<b>{NOMES_FUNDO[fundoAtual]}</b></label>
          <div className="fundos">
            {FUNDOS.map((f) => <button key={f.id} className={f.id === fundoAtual ? 'ativa' : ''} title={`${NOMES_FUNDO[f.id]} (no vídeo todo)`} disabled={travado}
              style={{ background: f.amostra }} onClick={() => f.id !== fundoAtual && cmd(['fundo', f.id])} />)}
          </div>
        </div>
      )
      const ladoEncaixe = (() => {
        if (conceito.id === 'dividida') {
          // com mídia, como no 18: a forma (um card na proporção dela, sobre o fundo, ou a mídia de ponta a ponta) e a
          // altura do insert sai da mídia. Com um motion, três proporções fixas (o palco dele): 50, 60 ou 70% em cima; a
          // disposição segue a mais perto. Na tela dividida a cabeça não sai por cima: isso é do Sobre.
          const motion = !!(atual as unknown as CenaApi).efetiva?.motion
          const prop = proporcaoFixa(numero(aj.proporcao) ?? (disp === 'dividida-70-30' ? 0.7 : 0.5))
          const PROPS: [string, string][] = [['0.5', '50/50'], ['0.6', '60/40'], ['0.7', '70/30']]
          const pr = porCod.get(atual.encaixe?.preset ?? atual.encaixe_linha?.padrao ?? '')
          const forma = aj.forma === 'card' || aj.forma === 'tela-toda' ? aj.forma : formaSemEscolha(pr as unknown as Parameters<typeof formaSemEscolha>[0], ((atual as unknown as CenaApi).opcoes_info?.[atual.escolhida]?.midias ?? []).map(aspecto))
          return <>
            {motion
              ? pilulas('Proporção', PROPS, String(prop), async (v) => {
                if (travado) return
                const alvo = +v >= 0.6 ? 'dividida-70-30' : 'dividida-50-50'
                if (alvo !== disp) await pj.comando(['cena', atual.n, 'disposicao', alvo])
                await pj.comando(['cena', atual.n, 'ajuste', 'proporcao', v])
              })
              : pilulas('Forma', [['card', 'Card'], ['tela-toda', 'Tela toda']], forma, (v) => cmd(['cena', atual.n, 'ajuste', 'forma', v]))}
            <div className="duas-lado">
              {ctl && sliderAtor(`tam-${atual.n}`, 'Zoom no ator', ctl.tam, ator, atual.n)}
              {ctl && sliderAtor(`pos-${atual.n}`, 'Altura', ctl.pos, ator, atual.n)}
            </div>
            {!motion && forma === 'card' && blocoFundo}
          </>
        }
        if (conceito.id === 'sobre') {
          const modo = disp === 'canto' ? (comRecorte ? 'recortado' : 'canto') : 'caixa'
          const e = (ator.escala as number | undefined) ?? { caixa: 0.41, recortado: 0.46, canto: 0.34 }[modo]
          const xs = { esquerda: modo === 'recortado' ? e / 2 - 0.02 : e / 2 + 0.04, meio: 0.5, direita: modo === 'recortado' ? 1 - e / 2 + 0.02 : 1 - e / 2 - 0.04 }
          const x = (ator.x as number | undefined) ?? (modo === 'caixa' ? 0.5 : xs.direita)
          const lado = x < 0.4 ? 'esquerda' : x > 0.6 ? 'direita' : 'meio'
          return <>
            {pilulas('', [['caixa', 'Caixa'], ['canto', comRecorte ? 'Recortado' : 'Canto']], disp, mudarDisp)}
            {/* o lado: um quadro com o ator, que desliza até o terço clicado */}
            <div className={`lado-ator l-${lado}`}>
              {(['esquerda', 'meio', 'direita'] as const).map((k) => <button key={k} disabled={travado} title={k[0].toUpperCase() + k.slice(1)} onClick={() => k !== lado && gravarAtor({ ...ator, x: +xs[k].toFixed(3) })} />)}
              <i />
            </div>
            <div className="duas-lado">
              {ctl && sliderAtor(`tam-${atual.n}`, 'Tamanho', ctl.tam, ator, atual.n)}
              {ctl && sliderAtor(`pos-${atual.n}`, 'Altura', ctl.pos, ator, atual.n)}
            </div>
            {disp === 'caixa' && comRecorte && pilulas('Cabeça', [['dentro', 'Dentro'], ['sai', 'Saindo']], ator.cabeca === false ? 'dentro' : 'sai', (v) => gravarAtor({ ...ator, cabeca: v === 'sai' }))}
          </>
        }
        if (conceito.id === 'sobreposto') {
          // onde fica (o centro, em % do quadro), de que tamanho (a largura) e como entra; a saída é a mesma, ao contrário
          const s = { ...SOBREPOSTO_PADRAO, ...((aj.sobreposto ?? {}) as Sobreposto) }
          const gravarS = (x: Partial<Sobreposto>) => cmd(['cena', atual.n, 'ajuste', 'sobreposto', JSON.stringify({ ...s, ...x })])
          const vivoS = (x: Partial<Sobreposto>) => ({ n: atual.n, ajustes: { sobreposto: { ...s, ...x } } })
          const pc = (v: number) => `${Math.round(v * 100)}%`
          // os atalhos de posição: o terço de cima, o meio e o de baixo, à esquerda, no centro e à direita
          const POS: [number, number][] = [[0.27, 0.2], [0.5, 0.2], [0.73, 0.2], [0.27, 0.5], [0.5, 0.5], [0.73, 0.5], [0.27, 0.8], [0.5, 0.8], [0.73, 0.8]]
          const perto = (a: number, b: number) => Math.abs(a - b) < 0.04
          return <>
            <div className="bloco">
              <label className="rotulo">Posição</label>
              <div className="sob-posicao">
                {POS.map(([x, y]) => <button key={`${x}-${y}`} disabled={travado} className={perto(s.x, x) && perto(s.y, y) ? 'ativa' : ''} onClick={() => gravarS({ x, y })}><i /></button>)}
              </div>
            </div>
            <div className="duas-lado">
              {deslizar(`sx-${atual.n}`, 'Horizontal', { min: 0, max: 1, passo: 0.005, de: s.x, gravar: (v) => gravarS({ x: +v.toFixed(3) }), vivo: (v) => vivoS({ x: v }), mostrar: pc })}
              {deslizar(`sy-${atual.n}`, 'Vertical', { min: 0, max: 1, passo: 0.005, de: s.y, gravar: (v) => gravarS({ y: +v.toFixed(3) }), vivo: (v) => vivoS({ y: v }), mostrar: pc })}
            </div>
            {deslizar(`st-${atual.n}`, 'Tamanho', { min: 0.1, max: 1, passo: 0.005, de: s.tam, gravar: (v) => gravarS({ tam: +v.toFixed(3) }), vivo: (v) => vivoS({ tam: v }), mostrar: pc })}
            {pilulas('Entrada', ENTRADAS_SOBREPOSTO, s.entrada, (v) => gravarS({ entrada: v }))}
            {aj.sobreposto != null && <button className="zerar" disabled={travado} title="Voltar ao padrão (em cima, no centro, com fade)" onClick={() => cmd(['cena', atual.n, 'ajuste', 'sobreposto', '-'])}><Icone nome="desfazer" /></button>}
          </>
        }
        if (conceito.id === 'personalizado') {
          // as variações já criadas (escolher uma muda a disposição; o validador diz se ela não aceita a mídia da cena) e o
          // pedido de uma nova: o texto vai para a cena (`cena N pedido`) e o Claude lê com `ed <slug> pedidos`
          const pedido = (atual as unknown as { pedido?: { texto: string; feito?: boolean } }).pedido
          const txt = pedidoTxt[atual.n] ?? pedido?.texto ?? ''
          const vars = conceito.disps.filter((x) => disps[x]).map((x) => [x, disps[x].nome] as [string, string])
          return <>
            {vars.length > 0 && pilulas('Variações', vars, disp, (v) => void escolherConceito({ ...conceito, padrao: v, disps: [v] }))}
            <div className="bloco pedido-pers">
              <label className="rotulo">Pedir uma nova{pedido && <b>{pedido.feito ? 'atendido' : 'aberto: o Claude cria por fora e traz pra cá'}</b>}</label>
              <textarea rows={4} disabled={travado} value={txt} placeholder="Explique o que você quer nesta cena: um motion novo, um insert diferente…"
                onChange={(e) => setPedidoTxt((o) => ({ ...o, [atual.n]: e.target.value }))} />
              <div className="pilulas">
                <button disabled={travado || !txt.trim() || (txt.trim() === pedido?.texto && !pedido?.feito)} onClick={() => { cmd(['cena', atual.n, 'pedido', txt.trim()]); setPedidoTxt((o) => { const n = { ...o }; delete n[atual.n]; return n }) }}>{pedido ? 'Atualizar o pedido' : 'Pedir ao Claude'}</button>
                {pedido && <button disabled={travado} onClick={() => { cmd(['cena', atual.n, 'pedido', '-']); setPedidoTxt((o) => ({ ...o, [atual.n]: '' })) }}>Tirar</button>}
              </div>
            </div>
          </>
        }
        return null
      })()

      // tudo numa tela, em três faixas: em cima a cena e a direção dela; no meio a mídia, o encaixe e o que o caso pede (os
      // presets da mídia, o motion e os textos dele, o pedido de mídia, ou o ator); embaixo os sons do preset, se há (a
      // transição de entrada é da etapa Transições)
      return (
        <div className={`cena-grade caso-${caso}`} key={`${atual.n}-${caso}`}>
          <header className="cg-cab">
            <span className="setas">
              <button title="Cena anterior (⇧←)" onClick={() => vivo.current.passo(-1, true)}><Icone nome="seta" className="esq" /></button>
              <button title="Próxima cena (⇧→)" onClick={() => vivo.current.passo(1, true)}><Icone nome="seta" className="dir" /></button>
            </span>
            <span className="cg-n">{atual.n}<small>/{cenas.length}</small></span>
            {cartaoDirecao}
            <button className="btn-claro ver-direcao" onClick={() => setVerDirecao(true)} title="A direção do vídeo inteiro"><Icone nome="texto" />Direção</button>
          </header>
          {temInsert && <div className="cg-midia"><h3 className="cg-titulo">Mídia</h3>{opcoes}</div>}
          {janelaBanco}{janelaTrocar}{janelaSomar}{janelaMidia}
          {menuMidia && createPortal(<div className="menu-midia-fundo" onClick={() => setMenuMidia(null)} onContextMenu={(e) => { e.preventDefault(); setMenuMidia(null) }}>
            <div className="menu-midia" style={{ left: menuMidia.x, top: menuMidia.y }}>
              {menuMidia.itens.map(([rot, f]) => <button key={rot} onClick={(e) => { e.stopPropagation(); setMenuMidia(null); f() }}>{rot}</button>)}
            </div>
          </div>, document.body)}
          <div className="cg-encaixe">
            <h3 className="cg-titulo">Encaixe</h3>
            {conceitos}
            <div className="cg-ctl" key={conceito.id}>{caso === 'ator' && conceito.id !== 'personalizado' ? blocoAtor : ladoEncaixe}</div>
            {voltarAtor}
            {caso === 'midia' && !cheio && conceito.id !== 'sobreposto' && ajusteInsert}
            {caso === 'midia' && !cheio && conceito.id !== 'dividida' && conceito.id !== 'sobreposto' && blocoFundo}
            {ajusteLegenda}
          </div>
          <div className="cg-insert">
            {caso === 'midia' && !disps[disp]?.sem_preset && faixaPresets}
            {caso === 'midia' && !disps[disp]?.sem_preset && blocoRapidos}
            {caso === 'midia' && midsE.length > 1 && <Proporcoes key={`${atual.n}-${midsE.length}`} midias={midsE} valores={aj.tempos} dur={atual.fim - atual.ini} travado={travado}
              onMudar={(v) => cmd(['cena', atual.n, 'ajuste', 'tempos', v ? JSON.stringify(v) : '-'])}
              onOrdem={async (cods, t) => { if (travado) return; await pj.comando(['cena', atual.n, 'midia', ...cods]); if (t) await pj.comando(['cena', atual.n, 'ajuste', 'tempos', JSON.stringify(t)]) }} />}
            {caso === 'motion' && blocoMotion}
            {caso === 'vazio' && blocoVazio}
            {caso === 'ator' && porInsert}
          </div>
          {blocoSons && <footer className="cg-pe">{blocoSons}</footer>}
        </div>
      )
    })()
    return (
      <div className={`editor e-inserts${layoutIns === 'alto' ? ' alto' : layoutIns === 'solto' ? ' solto' : layoutIns === 'embaixo' ? ' embaixo' : ''}`}>
        {topo}
        {video}
        <section className="painel p-cena" data-surge>
          {painelCena}
        </section>
        {verDirecao && <JanelaDirecao cenas={cenas} palavras={d.palavras} t={t} tocando={tocando} atual={atual} nomeDisp={nomeDisp} onIr={irE} nome={nomeDe} onFechar={() => setVerDirecao(false)} />}
        {!comGaveta && <aside className="painel lado" data-surge>{comentarios}</aside>}
        {linhaDoTempo([fComs, fCenas, fFala('Fala', true), fTrilha])}
        {comGaveta && <>
          {/* a borda que chama a gaveta (e a alça com a conta dos abertos) */}
          <div className="gaveta-borda" onMouseEnter={() => setGaveta(true)}><span className="gaveta-alca"><Icone nome="comentario" />{coms.length - resolvidos || ''}</span></div>
          <aside className={`gaveta-com painel${gaveta ? ' aberta' : ''}`} onMouseEnter={() => { sobreGaveta.current = true }}
            onMouseLeave={() => { sobreGaveta.current = false; if (document.activeElement !== campo.current && !texto.trim() && !anexos.length && !editando) setGaveta(false) }}
            // gravou (ou largou a caixa) com o mouse fora: a gaveta volta para a borda
            onBlur={() => setTimeout(() => { if (!sobreGaveta.current && document.activeElement !== campo.current && !texto.trim() && !editando) setGaveta(false) }, 150)}>
            {comentarios}
          </aside>
        </>}
      </div>
    )
  }

  // TRANSIÇÕES (como a do 18): o corte selecionado (o próximo a partir da agulha) com a transição que vale nele — a
  // automática (as favoritas do par alternando, nunca três efeitos seguidos: motor/biblioteca.py transicoes_automaticas)
  // ou a escolhida —, as favoritas do par e as outras, e o som dela | o vídeo | os comentários; a linha do tempo com a
  // transição de cada corte
  if (etapa === 'transicoes') {
    const todas = transicoes ?? []
    const porCod = new Map(todas.map((x) => [x.codigo, x]))
    const nomeTra = (cod?: string | null) => (cod ? porCod.get(cod)?.nome ?? cod : 'Corte seco')
    // com algo: efeito visual ou som (o corte seco puro não aparece na linha)
    const marcada = (cod?: string | null) => { const x = cod ? porCod.get(cod) : undefined; return !!x && (x.efeito?.tipo !== 'seco' || !!x.som?.som) }
    const cortesV = cenas.slice(1)
    const comAlgo = cortesV.filter((c) => marcada(c.efetiva?.entrada)).length
    const escolhidas = cortesV.filter((c) => c.efetiva && !c.efetiva.entrada_do_par).length
    const QUEM: Record<string, string> = { criador: 'por você', claude: 'pelo Claude' }
    const fTransicoes: Faixa = ['Transições', cortesV.map((c) => {
      const ent = c.efetiva?.entrada
      const auto = !!c.efetiva?.entrada_do_par
      return (
        <span key={c.n} className={`entrada${marcada(ent) ? ' com' : ''}${auto ? ' auto' : ' escolhida'}${c.n === corteSel?.n ? ' ativo' : ''}`} style={{ left: pct(c.ini) }}
          title={`${tempo(c.ini, true)} · ${nomeTra(ent)}${auto ? ' (automática)' : ` (escolhida ${QUEM[c.efetiva?.entrada_autor ?? ''] ?? ''})`}`}
          onClick={(e) => { e.stopPropagation(); setTocando(false); ir(Math.max(0, c.ini - 0.4)) }}>
          {marcada(ent) && (Math.min(c.fim - c.ini, c.ini - (cenas[c.n - 2]?.ini ?? 0)) * pps > 70) ? nomeTra(ent) : ''}
        </span>
      )
    }), 'f-entradas']

    const c = corteSel
    const ant = c ? cenas[c.n - 2] : undefined
    const ef = c?.efetiva
    const auto = !!ef?.entrada_do_par
    const seco = todas.find((x) => x.id === 'corte-seco')?.codigo
    const vale = ef?.entrada ?? seco ?? null
    const ord = paresTra?.ordem[ef?.entrada_familia ?? '']
    const favIds = (ord?.ids ?? []).slice(0, ord?.favoritas ?? 0)
    const favs = favIds.map((i) => todas.find((x) => x.id === i)).filter((x): x is Transicao => !!x)
    const outras = todas.filter((x) => !favIds.includes(x.id ?? ''))
    const cartao = (x: Transicao) => {
      const usada = x.codigo === vale
      return (
        <button key={x.codigo} className={`cartao${usada ? ' ativo' : ''}`} disabled={travado} title={x.descricao ?? ''}
          onClick={() => c && !(usada && !auto) && cmd(['cena', c.n, 'entrada', x.codigo])}>
          <span className="cartao-mini">
            {x.url
              ? <video src={x.url} muted loop playsInline preload="metadata" onMouseEnter={(e) => { e.currentTarget.play().catch(() => {}) }} onMouseLeave={(e) => { e.currentTarget.pause(); e.currentTarget.currentTime = 0 }} />
              : <span className="corte-seco" />}
            {usada && <i className={`tr-selo${auto ? ' auto' : ''}`}>{auto ? 'automática' : 'escolhida'}</i>}
          </span>
          <span className="cartao-nome">{usada && <Icone nome="check" />}{x.nome}{x.som?.som && <small> · som</small>}</span>
        </button>
      )
    }
    // o som da transição que vale (do 18, pelo momento): o padrão, uma das opções ou o mudo (`cena N som transicao …`)
    const somBib = (sonsBib ?? []) as unknown as { codigo: string; id: string; nome: string; url?: string }[]
    const idSom = (x?: string | null) => (x ? somBib.find((s) => s.codigo === x || s.id === x)?.id ?? x : null)
    const nomeSomId = (id: string | null) => (id ? somBib.find((s) => s.id === id)?.nome ?? id : 'Mudo')
    const tra = vale ? porCod.get(vale) : undefined
    const enr = (c?.enriquecimento ?? {}) as { entrada_som?: string | null }
    const temEscolha = 'entrada_som' in enr
    const escSom = temEscolha ? idSom(enr.entrada_som) : undefined
    const chip = (id: string | null, ativo: boolean, valor: string, rotulo: string) => (
      <span key={valor} className={`som-chip${ativo ? ' ativo' : ''}`}>
        {id && <button title="Ouvir" onClick={() => setAmostra(somBib.find((s) => s.id === id)?.url ?? null)}><Icone nome="tocar" /></button>}
        <button className="sc-rot" disabled={travado || ativo} onClick={() => c && cmd(['cena', c.n, 'som', 'transicao', valor])}>{rotulo}</button>
      </span>
    )
    const blocoSom = tra?.som?.som && (() => {
      const padrao = idSom(tra.som!.som)
      const opcoes = [...new Set((tra.som!.opcoes ?? []).map(idSom).filter((x): x is string => !!x && x !== padrao))]
      return (
        <section className="sons-cena">
          <h3>Som da transição</h3>
          <div className="sons-lista">
            {chip(padrao, !temEscolha, 'padrao', `Padrão · ${nomeSomId(padrao)}`)}
            {opcoes.map((id) => chip(id, escSom === id, somBib.find((s) => s.id === id)?.codigo ?? id, nomeSomId(id)))}
            {chip(null, temEscolha && escSom == null, '-', 'Mudo')}
          </div>
        </section>
      )
    })()

    return (
      <div className="editor e-lado e-transicoes">
        {topo}
        <section className="painel lado largo" data-surge>
          <header className="cena-topo">
            <h2 className="titulo-cena">{c ? `Corte ${c.n - 1}` : 'Transições'}<small> / {cortesV.length}</small></h2>
            <span className="meta">{comAlgo} com efeito ou som · {escolhidas} escolhida{escolhidas === 1 ? '' : 's'}</span>
            <span className="setas">
              <button title="Corte anterior (⇧←)" onClick={() => vivo.current.passo(-1, true)}><Icone nome="seta" className="esq" /></button>
              <button title="Próximo corte (⇧→)" onClick={() => vivo.current.passo(1, true)}><Icone nome="seta" className="dir" /></button>
            </span>
          </header>
          {!c || !ant ? <p className="sub">Este vídeo tem uma cena só: não há corte entre cenas.</p> : <>
            <section className="tr-corte">
              <p className="tr-par"><b>{nomeDisp(ant.efetiva?.disposicao ?? ant.disposicao)}</b> → <b>{nomeDisp(ef?.disposicao ?? c.disposicao)}</b><small>{tempo(c.ini, true)} · {nomeGrupoPar(ef?.entrada_familia)}</small></p>
              <p className="tr-vale">
                <span className={`tr-origem${auto ? ' auto' : ''}`}>{auto ? 'Automática' : `Escolhida ${QUEM[ef?.entrada_autor ?? ''] ?? ''}`}</span>
                {nomeTra(ef?.entrada)}
              </p>
              <div className="botoes">
                <button className="btn-claro" onClick={() => vivo.current.repetir()}><Icone nome="tocar" />Ver o corte <kbd>R</kbd></button>
                {!auto && <button className="btn-claro" disabled={travado} onClick={() => cmd(['cena', c.n, 'entrada', 'auto'])}>Voltar à automática</button>}
              </div>
              <p className="sub">A automática: as favoritas do par alternando (a 1ª primeiro), nunca três efeitos seguidos nem o mesmo som em dois cortes seguidos. As favoritas se marcam em <a href="#transicoes">Transições</a>.</p>
            </section>
            {blocoSom}
            <section>
              <h3>Favoritas do par</h3>
              {favs.length ? <div className="cartoes">{favs.map(cartao)}</div> : <p className="sub">Nenhuma favorita neste par: a automática é o corte seco.</p>}
            </section>
            <section>
              <h3>Outras</h3>
              <div className="cartoes">{outras.map(cartao)}</div>
            </section>
          </>}
        </section>
        {video}
        <aside className="painel lado" data-surge>{comentarios}</aside>
        {linhaDoTempo([fComs, fCenas, fTransicoes, fFala()])}
      </div>
    )
  }

  // ÁUDIO: a voz e a trilha | o vídeo | o mixer e os comentários
  if (etapa === 'audio') {
    const au = pr.audio ?? {}
    const niveis = au.niveis ?? {}
    // o trecho que a lista de trilhas muda: o escolhido ou o sob a agulha; o 1º é a trilha do vídeo, os outros são trocas
    const kSel = trechoSel != null && trechoSel < trechosTrilha.length ? trechoSel : kTrecho
    const sel = trechosTrilha[kSel]
    const alvo = sel?.codigo ?? null
    const escolher = (cod: string) => sel?.palavra ? cmd(['audio', 'troca', sel.palavra, cod === '-' ? '-' : cod]) : cmd(['audio', 'fundo', cod])
    return (
      <div className="editor e-lado">
        {topo}
        <section className="painel lado largo" data-surge>
          <section>
            <h3>Voz</h3>
            {pilulas('Limpeza de ruído', LIMPEZAS, au.voz?.limpeza ?? 'leve', () => {}, LIMPEZAS.map(([v]) => v).filter((v) => v !== (au.voz?.limpeza ?? 'leve')))}
            <p className="sub">A limpeza roda no preparar (DeepFilterNet): para outra, peça ao Claude. Timbre: {au.voz?.timbre ?? 'natural'}.</p>
          </section>
          <section className="trilhas">
            <h3>Trilha de fundo</h3>
            {/* a trilha por trecho: cada troca começa numa palavra e vai até a próxima; a lista abaixo muda o trecho escolhido */}
            <ul className="escolhas trechos-trilha">
              {trechosTrilha.map((x, k) => (
                <li key={k} className={k === kSel ? 'ativo' : ''} onClick={() => { setTrechoSel(k); ir(x.ini + 0.01) }}>
                  <span>{k === 0 ? 'Do início' : `De ${tempo(x.ini)}`}<small> · {x.codigo ? (trilhas?.find((y) => y.codigo === x.codigo)?.nome ?? x.codigo) : 'sem trilha'}</small></span>
                  {x.palavra && <button className="tirar" title="Tirar esta troca (volta a trilha do trecho anterior)" disabled={travado}
                    onClick={(e) => { e.stopPropagation(); setTrechoSel(null); cmd(['audio', 'troca', x.palavra!, '-']) }}>×</button>}
                </li>
              ))}
              {agora && !trechosTrilha.some((x) => x.palavra === agora.id) && agora.ini > 0.5 && (
                <li className="novo" onClick={() => { if (travado) return; setTrechoSel(null); cmd(['audio', 'troca', agora.id, trechoTrilha?.codigo ?? au.fundo ?? trilhas?.[0]?.codigo ?? '-']) }}>
                  <span>+ Trocar a trilha em {tempo(agora.ini)}<small> · em “{agora.texto}”</small></span>
                </li>
              )}
            </ul>
            <ul className="escolhas">
              <li className={!alvo ? 'ativo' : ''} onClick={() => alvo && escolher('-')}><span>Sem trilha</span></li>
              {(trilhas ?? []).map((x) => (
                <li key={x.codigo} className={alvo === x.codigo ? 'ativo' : ''} onClick={() => alvo !== x.codigo && escolher(x.codigo)}>
                  <button className="ouvir" title={amostra === x.url ? 'Parar' : 'Ouvir sozinha'} onClick={(e) => { e.stopPropagation(); setTocando(false); setAmostra(amostra === x.url ? null : x.url) }}>
                    {amostra === x.url ? <span className="pausa escura"><i /><i /></span> : <Icone nome="tocar" />}
                  </button>
                  <span>{x.nome}<small> · {[x.clima, x.bpm && `${Math.round(x.bpm)} BPM`, x.duracao && tempo(x.duracao)].filter(Boolean).join(' · ')}</small></span>
                </li>
              ))}
            </ul>
          </section>
        </section>
        {video}
        <aside className="painel lado" data-surge>
          <section>
            <h3>Mixer</h3>
            <div className="mixer">
              {CANAIS.map(([k, rot]) => {
                const chave = `nivel-${k}`
                const v = arrasto?.chave === chave ? arrasto.v : niveis[k] ?? 0
                const gravar = () => { if (arrasto?.chave === chave) { if (arrasto.v !== (niveis[k] ?? 0)) cmd(['audio', 'nivel', k, arrasto.v]); setArrasto(null) } }
                const semTrilha = k === 'fundo' && !au.fundo
                return (
                  <div key={k} className={`canal${semTrilha || (k === 'fundo' && mudo) ? ' apagado' : ''}`}>
                    <b>{v > 0 ? '+' : ''}{num(v, 1)}</b>
                    <input type="range" className="fader" min={-12} max={6} step={0.5} value={v} disabled={travado || semTrilha}
                      onChange={(e) => setArrasto({ chave, v: Number(e.target.value) })} onPointerUp={gravar} onKeyUp={gravar} onBlur={gravar}
                      onDoubleClick={() => (niveis[k] ?? 0) !== 0 && cmd(['audio', 'nivel', k, 0])} title="Duplo clique volta a 0 dB" />
                    <small>{rot}</small>
                    {k === 'fundo' && <button className={`mudo${mudo ? ' ligado' : ''}`} disabled={travado || semTrilha} title={mudo ? 'Tirar o mudo' : 'Deixar a trilha muda'} onClick={() => cmd(['audio', 'mudo', mudo ? 'nao' : 'sim'])}><Icone nome="volume" /></button>}
                  </div>
                )
              })}
            </div>
            <p className="sub">Em dB, em volta do nível medido nas referências; o MP4 sai a −14 LUFS.</p>
          </section>
          {comentarios}
        </aside>
        {linhaDoTempo([fComs, fFala('Voz'), fSons, fTrilha])}
      </div>
    )
  }

  // LEGENDA: a legenda | o vídeo | os comentários; a linha do tempo com os blocos
  const lg = pr.legenda ?? { ligada: true, modo: 'palavra' }
  const blocos = blocosLeg
  const blocoAgora = blocos.find((b) => t >= b.ini && t < b.fim)
  const mudadas = d.palavras.filter((w) => ajustesLeg[w.id])
  const fLegenda: Faixa = ['Legenda', blocos.map((b) => (
    <span key={b.id} className={`bloco-leg${ajustesLeg[b.id] ? ' mudado' : ''}${b === blocoAgora ? ' ativo' : ''}${lg.ligada ? '' : ' apagado'}`}
      style={{ left: pct(b.ini), width: `max(1px, calc(${pct(b.fim - b.ini)} - 1px))` }} title={`${tempo(b.ini, true)} · ${b.texto}`}>{b.texto}</span>
  )), 'f-legenda']
  return (
    <div className="editor e-lado">
      {topo}
      <section className="painel lado largo" data-surge>
        <header className="cena-topo">
          <h2 className="titulo-cena">Legenda</h2>
          <span className="meta">{blocos.length} blocos · {mudadas.length} mudadas à mão</span>
          <label className="chave"><input type="checkbox" checked={lg.ligada} disabled={travado} onChange={(e) => cmd(['legenda', 'ligada', e.target.checked ? 'sim' : 'nao'])} /><span>{lg.ligada ? 'Ligada' : 'Desligada'}</span></label>
        </header>
        <div className={`lado-corpo${lg.ligada ? '' : ' apagado'}`}>
          <section>
            {pilulas('Ritmo', [['palavra', 'Palavra a palavra'], ['frase', 'Frase curta']], lg.modo ?? 'palavra', (v) => cmd(['legenda', 'modo', v]))}
            <p className="sub">SF Pro bold branca com sombra, na altura da disposição de cada cena.{lg.modo === 'frase' ? ' Na frase curta, mudar uma palavra a deixa num bloco só dela.' : ''}</p>
          </section>
          {agora && (
            <section>
              <h3>Sob a agulha <small>{blocoAgora ? `${tempo(blocoAgora.ini, true)} → ${tempo(blocoAgora.fim, true)}` : 'entre blocos'}</small></h3>
              {editavel(`leg-${agora.id}`, ajustesLeg[agora.id]?.texto ?? agora.texto, (v) => cmd(['legenda', agora.id, v || '-']), false, '(escondida)')}
              <div className="botoes">
                {ajustesLeg[agora.id]?.texto === ''
                  ? <button className="btn-claro" disabled={travado} onClick={() => cmd(['legenda', agora.id, '-'])}>Mostrar</button>
                  : <button className="btn-claro" disabled={travado} onClick={() => cmd(['legenda', agora.id, ''])}>Esconder</button>}
                {ajustesLeg[agora.id] && ajustesLeg[agora.id].texto !== '' && <button className="btn-claro" disabled={travado} onClick={() => cmd(['legenda', agora.id, '-'])}>Voltar a “{agora.texto}”</button>}
              </div>
            </section>
          )}
          {mudadas.length > 0 && (
            <section>
              <h3>Mudadas à mão</h3>
              <div className="chips">
                {mudadas.map((w) => <button key={w.id} className={w.id === agora?.id ? 'ativo' : ''} onClick={() => ir(w.ini)}>{ajustesLeg[w.id].texto || <s>{w.texto}</s>}</button>)}
              </div>
            </section>
          )}
        </div>
      </section>
      {video}
      <aside className="painel lado" data-surge>{comentarios}</aside>
      {linhaDoTempo([fComs, fCenas, fLegenda])}
    </div>
  )
}

// A grade do Marcar em masonry: cada capa na proporção da mídia (9:16 alta, 16:9 baixa), e cada uma vai para a coluna
// mais curta, na ordem da lista (assim a ordem segue a leitura, da esquerda para a direita).
const N_COLUNAS = 5
const PROPORCOES: Record<string, number> = { '9:16': 16 / 9, '4:5': 5 / 4, '1:1': 1, '16:9': 9 / 16 }
function altura(m: Marcavel) { // altura ÷ largura da capa, entre 16:9 e 9:16
  const r = m.largura && m.altura ? m.altura / m.largura : PROPORCOES[m.formato ?? ''] ?? 10 / 16
  return Math.min(16 / 9, Math.max(9 / 16, r))
}
function colunas(lista: Marcavel[]) {
  const cols: Marcavel[][] = Array.from({ length: N_COLUNAS }, () => [])
  const alt = new Array(N_COLUNAS).fill(0)
  for (const m of lista) { const i = alt.indexOf(Math.min(...alt)); cols[i].push(m); alt[i] += altura(m) + 0.3 } // 0.3: o texto embaixo
  return cols
}

// A faixa das cenas na linha do tempo, num memo: só se redesenha quando a cena atual, o zoom ou o projeto mudam (as 530
// cenas de uma VSL eram refeitas a cada tique do vídeo)
const FaixaCenas = memo(function FaixaCenas({ cenas, atualN, duracao, pps, disps }: { cenas: Cena[]; atualN?: number; duracao: number; pps: number; disps: Record<string, { aceita?: unknown[] }> }) {
  const pct = (s: number) => `${(s / (duracao || 1)) * 100}%`
  return <>{cenas.map((c) => (
    <span key={c.n} className={`seg d-${c.efetiva?.disposicao ?? c.disposicao}${c.n === atualN ? ' ativo' : ''}${(c.efetiva?.entrada !== undefined ? c.efetiva.entrada : c.enriquecimento.entrada) ? ' com-entrada' : ''}${disps[c.efetiva?.disposicao ?? c.disposicao]?.aceita?.length ? ' com-insert' : ''}`} style={{ left: pct(c.ini), width: `calc(${pct(c.fim - c.ini)} - 4px)` }} title={`Cena ${c.n}`}>{(c.fim - c.ini) * pps >= 8 + String(c.n).length * 7 ? c.n : ''}</span>
  ))}</>
})

// O Marcar do banco (o @ do comentário), como no 19: as abas Banco e Motions, a busca e a grade; marca vários e devolve
// os códigos. Esc ou Cancelar fecha sem marcar.
type Marcavel = MidiaBanco
/** `inicial`: a mídia que abre marcada e no topo da grade (a que se clicou para trocar), sem filtro que a esconda. */
function MarcarDoBanco({ banco: bancoDado, motions, onFim, titulo = 'Marcar do banco', acao = 'Marcar', inicial }: { banco: Marcavel[]; motions: Marcavel[]; onFim: (cods: string[] | null) => void; titulo?: string; acao?: string; inicial?: string }) {
  const [aba, setAba] = useState<'banco' | 'motions'>(() => (inicial ? (inicial.startsWith('MOT-') ? 'motions' : 'banco') : localStorage.getItem('marcar.aba') === 'motions' ? 'motions' : 'banco'))
  const [busca, setBusca] = useState('')
  const [sel, setSel] = useState<string[]>(inicial ? [inicial] : [])
  // arrastar arquivos para a janela sobe cada um ao banco (POST /api/banco/enviar) e já os marca: o banco é relido aqui
  // (o do Editor só é lido ao abrir), e as mídias novas, as mais recentes, aparecem no topo
  const [bancoNovo, setBancoNovo] = useState<Marcavel[] | null>(null)
  const banco = bancoNovo ?? bancoDado
  const [soltando, setSoltando] = useState(false)
  const [subindo, setSubindo] = useState<{ feitos: number; total: number; erro?: string } | null>(null)
  const subir = async (arquivos: File[]) => {
    if (!arquivos.length) return
    setAba('banco'); setBusca('')
    const novos: string[] = []
    let erro: string | undefined
    for (const [k, f] of arquivos.entries()) {
      setSubindo({ feitos: k, total: arquivos.length })
      try {
        const r = await fetch(`/api/banco/enviar?${new URLSearchParams({ arquivo: f.name })}`, { method: 'POST', body: f })
        const j = await r.json().catch(() => ({}))
        if (!r.ok) erro = j.erro ?? `Não deu para subir ${f.name}.`
        else novos.push(j.codigo)
      } catch { erro = `Não deu para subir ${f.name}.` }
    }
    // as novas não têm tag nem passam por um filtro de formato: tira os dois, para elas aparecerem no topo
    if (novos.length) { setBancoNovo(await ler<Marcavel[]>('banco')); setTagBanco(''); setFormato('todos'); setSel((x) => [...x, ...novos.filter((c) => !x.includes(c))]) }
    setSubindo(erro ? { feitos: arquivos.length, total: arquivos.length, erro } : null)
  }
  const [tagBanco, setTagBanco] = useTagLembrada('banco')
  const [tagMotions, setTagMotions] = useTagLembrada('motions')
  const [tag, setTag] = aba === 'banco' ? [tagBanco, setTagBanco] : [tagMotions, setTagMotions]
  // aberta: a mídia aberta para assistir (o detalhe por cima); o Esc fecha ela primeiro, depois a janela
  const [aberta, setAberta] = useState<string | null>(null)
  const abertaRef = useRef(aberta)
  abertaRef.current = aberta
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (abertaRef.current) setAberta(null); else onFim(null) } }
    addEventListener('keydown', esc, true)
    return () => removeEventListener('keydown', esc, true)
  }, [onFim])
  // os motions renderizados que moram no banco (tag motion/…) vão para a aba Motions, não para os inserts
  const ehMotion = (m: Marcavel) => temTag(m.tags, 'motion')
  const daAba = aba === 'banco' ? banco.filter((m) => !ehMotion(m)) : [...motions, ...banco.filter(ehMotion)]
  const [formato, setFormato] = useFormatoLembrado()
  // a ordem da grade: os mais recentes primeiro, ou os mais usados (as cenas em que entraram); lembrada entre aberturas
  const [ordem, setOrdem] = useState<'recentes' | 'usados'>(() => (localStorage.getItem('marcar.ordem') === 'usados' ? 'usados' : 'recentes'))
  const quando = (m: Marcavel) => m.criado_em ?? ''
  const ordenar = (a: Marcavel, b: Marcavel) => (ordem === 'usados' ? (b.usado_em?.length ?? 0) - (a.usado_em?.length ?? 0) : 0) || quando(b).localeCompare(quando(a))
  const filtrada = daAba.filter((m) => noFormato(m, formato) && temTag(m.tags, tag) && casa(busca, m.codigo, m.nome, m.id, m.descricao, ...(m.tags ?? []))).sort(ordenar)
  const fixa = !busca && inicial ? daAba.find((m) => m.codigo === inicial) : undefined
  const lista = (fixa ? [fixa, ...filtrada.filter((m) => m !== fixa)] : filtrada).slice(0, 180)
  const comTags = daAba.some((m) => m.tags?.length)
  const todas = [...banco, ...motions]
  const abertaM = aberta ? todas.find((m) => m.codigo === aberta) : undefined
  const paiAberta = abertaM?.pai ? todas.find((m) => m.id === abertaM.pai) : undefined
  const alternar = (c: string) => setSel((s) => (s.includes(c) ? s.filter((x) => x !== c) : [...s, c]))
  // trocando uma mídia (`inicial`), o clique noutra marca só ela (a original sai); ⌘ ou Shift soma, como antes
  const trocar = (c: string, somar = false) => (inicial && !somar ? setSel([c]) : alternar(c))
  return createPortal(
    <div className="janela-fundo" onMouseDown={() => onFim(null)}>
      <div className={`janela-marcar painel${soltando ? ' soltando' : ''}`} onMouseDown={(e) => e.stopPropagation()}
        onDragOver={(e) => { if ([...e.dataTransfer.types].includes('Files')) { e.preventDefault(); setSoltando(true) } }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setSoltando(false) }}
        onDrop={(e) => { if (!e.dataTransfer.files.length) return; e.preventDefault(); setSoltando(false); subir([...e.dataTransfer.files]) }}>
        {soltando && <div className="marcar-soltar"><Icone nome="exportar" />Solte para subir ao banco (vídeo ou imagem)</div>}
        <header>
          <div className="marcar-topo">
          <h2>{titulo}</h2>
          <span className="acoes">
            {subindo && <span className={`marcar-subindo${subindo.erro ? ' erro' : ''}`} title={subindo.erro}>
              {subindo.erro ?? `Subindo ${subindo.feitos + 1} de ${subindo.total}…`}</span>}
            {(() => {
              // a mídia que está na cena: cortar direto no original dela (o editor de trechos), sem achar o card na grade
              const m0 = inicial ? todas.find((m) => m.codigo === inicial) : undefined
              const orig = m0?.pai ? todas.find((m) => m.id === m0.pai) ?? m0 : m0
              return orig && (orig.tipo === 'video' || orig.tipo === 'imagem') && orig.codigo.startsWith('BAN-') &&
                <button className="btn-claro" title={`Abrir ${orig.codigo} no editor de trechos: cortar, criar e marcar trechos novos`} onClick={() => setAberta(orig.codigo)}>
                  <Icone nome="corte" />Cortar {orig.codigo}</button>
            })()}
            <label className="btn-claro" title="Subir vídeos ou imagens ao banco (ou arraste para esta janela)">
              <Icone nome="exportar" />Subir<input type="file" multiple accept="video/*,image/*" hidden onChange={(e) => { subir([...(e.target.files ?? [])]); e.target.value = '' }} /></label>
            <button className="btn-claro" onClick={() => onFim(null)}>Cancelar</button>
            <button className="btn-preto" disabled={!sel.length} onClick={() => onFim(sel)}>{sel.length ? `${acao} ${sel.length}` : acao}</button>
          </span>
          </div>
          <div className="pilulas">
            {(['banco', 'motions'] as const).map((k) => <button key={k} className={aba === k ? 'ativa' : ''} onClick={() => { setAba(k); localStorage.setItem('marcar.aba', k) }}>{k === 'banco' ? 'Banco' : 'Motions'}</button>)}
          </div>
          <div className="pilulas" title="O formato das mídias">
            {FORMATOS.map(([k, r, t]) => <button key={k} className={formato === k ? 'ativa' : ''} title={t} onClick={() => setFormato(k)}>{r}</button>)}
          </div>
          <div className="pilulas" title="A ordem da grade">
            {(['recentes', 'usados'] as const).map((k) => <button key={k} className={ordem === k ? 'ativa' : ''} onClick={() => { setOrdem(k); localStorage.setItem('marcar.ordem', k) }}>{k === 'recentes' ? 'Recentes' : 'Mais usados'}</button>)}
          </div>
          <CampoBusca valor={busca} onValor={setBusca} placeholder="Buscar (nome, tag, código)…" onEnter={() => { if (sel.length) onFim(sel) }} />
        </header>
        <div className={`marcar-corpo${comTags ? ' com-tags' : ''}`}>
        {comTags && <aside className="b-esquerda"><ArvoreTags base={daAba} itens={daAba.filter((m) => noFormato(m, formato))} tag={tag} onTag={setTag} /></aside>}
        <div className="marcar-grade">
          {colunas(lista).map((col, ci) => <div key={ci} className="marcar-coluna">{col.map((m) => (
            <button key={m.codigo} className={sel.includes(m.codigo) ? 'marcado' : ''} title={`${m.codigo} · ${m.nome ?? m.id}${m.descricao ? `\n${m.descricao}` : ''}\nBotão direito: cortar no original`} onClick={(e) => trocar(m.codigo, e.metaKey || e.shiftKey)} onDoubleClick={() => setAberta(m.codigo)}
              onContextMenu={(e) => {
                // botão direito: o editor de trechos do vídeo original (de um trecho, o pai dele)
                const orig = m.pai ? todas.find((x) => x.id === m.pai) ?? m : m
                if (!orig.codigo.startsWith('BAN-')) return
                e.preventDefault(); setAberta(orig.codigo)
              }}>
              <CapaMidia m={m} estilo={{ aspectRatio: String(1 / altura(m)) }}>
                {sel.includes(m.codigo) && <span className="check"><Icone nome="check" /></span>}
                <span className="cm-abrir" role="button" title="Abrir: assistir e ver os detalhes (ou dois cliques)" onClick={(e) => { e.stopPropagation(); setAberta(m.codigo) }}><Icone nome="tocar" /></span>
              </CapaMidia>
              <small>{m.nome ?? m.id}</small>
              <span className="linha-cod"><span className="cod">{m.codigo}</span><TagsMidia tags={m.tags} onTag={setTag} max={2} /></span>
            </button>
          ))}</div>)}
          {lista.length === 0 && <p className="sub">Nada com “{busca}”.</p>}
        </div>
        </div>
        {/* aberta: assistir e editar ali mesmo (os cortes e recortes do vídeo original, como no Banco); um trecho abre o
            original dele para editar, e o banco é relido ao salvar (os trechos novos entram no topo da grade) */}
        {abertaM && createPortal(<DetalheMidia m={abertaM} todas={todas as MidiaBanco[]} onFechar={() => setAberta(null)} onTag={setTag}
          onTrechos={async () => setBancoNovo(await ler<Marcavel[]>('banco'))}
          usar={{ marcados: sel, onUsar: (cods) => onFim(cods) }}
          acao={<>
            {paiAberta && <button className="btn-claro" title="Abrir o vídeo original deste trecho para cortar e recortar" onClick={() => setAberta(paiAberta.codigo)}>Editar no original</button>}
            <button className={sel.includes(abertaM.codigo) ? 'btn-claro' : 'btn-preto'} onClick={() => { trocar(abertaM.codigo); setAberta(null) }}>{sel.includes(abertaM.codigo) ? 'Desmarcar' : acao}</button>
          </>} />, document.body)}
      </div>
    </div>, document.body)
}

/** Um campo de busca que não é um <input>: o Senhas do iCloud (e outros gerenciadores) tomam o único campo de texto de
 *  uma janela por um login e ignoram `autocomplete="off"`; uma caixa editável com papel de busca eles não tocam. */
function CampoBusca({ valor, onValor, placeholder, onEnter }: { valor: string; onValor: (v: string) => void; placeholder: string; onEnter?: () => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => { ref.current?.focus() }, [])
  useEffect(() => { const el = ref.current; if (el && el.textContent !== valor) el.textContent = valor }, [valor])
  return (
    <div ref={ref} className="campo-busca" role="searchbox" aria-label={placeholder} contentEditable="plaintext-only" suppressContentEditableWarning
      spellCheck={false} data-vazio={valor ? undefined : ''} data-placeholder={placeholder}
      onInput={(e) => onValor((e.currentTarget.textContent ?? '').replace(/\n/g, ' '))}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); onEnter?.() } }} />
  )
}

/** O tempo de cada mídia na cena (`ajustes.tempos`): uma faixa com uma parte por mídia, na ordem, e as divisas
 *  arrastáveis (cada parte fica com ao menos 10%). Sem escolha, partes iguais. Solta = grava; ↺ volta às partes iguais.
 *  Arrastar uma parte (fora da divisa) para outro lugar troca a ordem das mídias, cada uma com o seu tempo. */
function Proporcoes(p: { midias: { codigo: string; miniatura?: string | null }[]; valores: unknown; dur: number; travado: boolean; onMudar: (v: number[] | null) => void; onOrdem: (codigos: string[], tempos: number[] | null) => void }) {
  const n = p.midias.length
  const salvo = Array.isArray(p.valores) && p.valores.length === n && p.valores.every((v) => typeof v === 'number' && v > 0) ? (p.valores as number[]) : null
  const base = salvo ? salvo.map((v) => v / salvo.reduce((a, b) => a + b, 0)) : Array(n).fill(1 / n)
  const [vivo, setVivo] = useState<number[] | null>(null)
  // a ordem enquanto uma parte é arrastada (índices das mídias) e qual está na mão
  const [ordem, setOrdem] = useState<number[] | null>(null)
  const [mao, setMao] = useState<number | null>(null)
  const partes = vivo ?? base
  const faixa = useRef<HTMLDivElement>(null)
  const ondeX = (ev: PointerEvent) => {
    const r = faixa.current!.getBoundingClientRect()
    return Math.min(Math.max((ev.clientX - r.left) / r.width, 0), 1)
  }
  const pegar = (k: number) => (e: React.PointerEvent) => {
    if (p.travado || !faixa.current) return
    e.preventDefault(); e.stopPropagation()
    const ini = partes.slice()
    let atual = ini
    const antes = ini.slice(0, k).reduce((a, b) => a + b, 0) // a divisa k fica entre as partes k-1 e k
    const par = ini[k - 1] + ini[k]
    const mover = (ev: PointerEvent) => {
      const esq = Math.min(Math.max(ondeX(ev) - (antes - ini[k - 1]), 0.1), par - 0.1)
      atual = ini.map((v, j) => (j === k - 1 ? esq : j === k ? par - esq : v))
      setVivo(atual)
    }
    const soltar = () => {
      removeEventListener('pointermove', mover); removeEventListener('pointerup', soltar)
      const r3 = atual.map((v) => Math.round(v * 1000) / 1000)
      if (r3.some((v, j) => Math.abs(v - base[j]) > 0.004)) p.onMudar(r3.every((v) => Math.abs(v - 1 / n) < 0.006) ? null : r3)
      setTimeout(() => setVivo(null), 600)
    }
    addEventListener('pointermove', mover); addEventListener('pointerup', soltar)
  }
  const arrastar = (k: number) => (e: React.PointerEvent) => {
    if (p.travado || !faixa.current || e.button !== 0) return
    e.preventDefault()
    const x0 = e.clientX
    let nova = [...Array(n).keys()]
    let moveu = false
    const mover = (ev: PointerEvent) => {
      if (!moveu && Math.abs(ev.clientX - x0) < 4) return
      moveu = true
      setMao(k)
      // a parte vai para onde o ponteiro está: antes da 1ª outra parte cujo meio fica à direita dele
      const x = ondeX(ev)
      const outras = [...Array(n).keys()].filter((j) => j !== k)
      let acc = 0, pos = outras.length
      for (let j = 0; j < outras.length; j++) {
        const w = partes[outras[j]]
        if (x < acc + w / 2) { pos = j; break }
        acc += w
      }
      nova = [...outras.slice(0, pos), k, ...outras.slice(pos)]
      setOrdem(nova)
    }
    const soltar = () => {
      removeEventListener('pointermove', mover); removeEventListener('pointerup', soltar)
      setMao(null)
      if (moveu && nova.some((v, j) => v !== j)) {
        p.onOrdem(nova.map((j) => p.midias[j].codigo), salvo ? nova.map((j) => salvo[j]) : null)
        setTimeout(() => setOrdem(null), 800)
      } else setOrdem(null)
    }
    addEventListener('pointermove', mover); addEventListener('pointerup', soltar)
  }
  const seq = ordem ?? [...Array(n).keys()]
  let acc = 0
  return (
    <div className="bloco proporcoes">
      <label className="rotulo">Tempo de cada mídia</label>
      <div className="prop-linha">
        <div className="prop-faixa" ref={faixa}>
          {seq.map((k, pos) => {
            const v = partes[k]
            const esq = acc
            acc += v
            return <div key={p.midias[k].codigo + k} className={`prop-parte${mao === k ? ' na-mao' : ''}`} style={{ left: `${esq * 100}%`, width: `${v * 100}%` }}
              title={`${p.midias[k].codigo}: arraste para trocar a ordem`} onPointerDown={arrastar(k)}>
              {p.midias[k].miniatura && <img src={p.midias[k].miniatura!} alt="" />}
              <span>{Math.round(v * 100)}% · {(v * p.dur).toFixed(1)}s</span>
              {pos > 0 && !ordem && <i className="prop-divisa" onPointerDown={pegar(k)} />}
            </div>
          })}
        </div>
        {salvo && <button className="zerar" disabled={p.travado} title="Partes iguais" onClick={() => p.onMudar(null)}><Icone nome="desfazer" /></button>}
      </div>
    </div>
  )
}
