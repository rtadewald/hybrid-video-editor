// O projeto aberto, como a API entrega (servidor/api.md), e o que a interface faz com ele: recarregar quando um
// arquivo muda (eventos do servidor), mandar comandos do criador e mexer nos comentários.
import { useCallback, useEffect, useRef, useState } from 'react'
import { cache } from './api'

export type MidiaInfo = { codigo: string; nome: string; tipo: string; formato?: string; duracao?: number; miniatura?: string; url?: string }
export type OpcaoInfo = { midias: MidiaInfo[]; motion: { codigo: string; nome: string; previa?: string } | null }
export type Opcao = { midias?: string[]; motion?: string; campos?: Record<string, string>; aparece?: string; disposicao?: string; nota?: string }
export type Cena = {
  n: number; palavras: [string, string]; disposicao: string; aparece: string; legenda_y?: number
  opcoes: Opcao[]; escolhida: number
  encaixe: { preset: string | null; ajustes: Record<string, unknown>; rapidos?: Record<string, string> }
  enriquecimento: { entrada: string | null; sons: { som: string; palavra: string }[] }
  autor: 'claude' | 'criador'
  efetiva?: { disposicao: string; aparece: string; entrada?: string | null; entrada_do_par?: boolean; entrada_familia?: string; entrada_autor?: string | null }
  ini: number; fim: number; fala: string
  opcoes_info?: OpcaoInfo[]
  encaixe_linha?: { padrao: string; permitidos: string[] } | null
}
export type Comentario = { id: string; palavra: string; t: number; ate?: string; fim?: number | null; geral?: boolean; texto: string; autor: string; anexos: string[]; midias: string[]; criado_em: string; resolvido: boolean; andamento?: boolean; resposta?: string; resolvido_em?: string; resolvido_por?: string; aprovado?: boolean; refazer?: boolean }
export type Palavra = { id: string; texto: string; ini: number; fim: number }
export type PalavraBruta = { id: string; texto: string; inicio: number; fim: number; fica: boolean; t: number | null }
export type Dados = {
  slug: string
  projeto: {
    nome: string; formato: string; categoria?: string; estado: string; trava: { de: string; desde: string; detalhe?: string } | null
    legenda?: { ligada: boolean; modo?: string }
    audio?: { fundo?: string | null; fundo_mudo?: boolean; voz?: { limpeza?: string; timbre?: string }; niveis?: Record<string, number> }
    enquadramento?: { x: number }; velocidade?: number
    look?: { lut: string | null; intensidade: number; vinheta: string; nitidez: string }
  }
  cenas: Cena[]; comentarios: Comentario[]; palavras: Palavra[]; transcricao?: PalavraBruta[]
  legenda?: { ajustes: Record<string, { texto: string }> }
  cortes?: { parametros?: Record<string, number>; duvidas?: unknown[] }
  duracao: number; versoes: number[]; historico: number; trava: Dados['projeto']['trava']
  clipes: { id?: string; fonte: string; inicio: number; fim: number; ini: number; fim_saida: number; palavra_ini?: string; palavra_fim?: string; intercalado?: boolean }[]
  fontes: Record<string, { proxy: string; rosto?: string; largura: number; altura: number }>
}

async function pedir(caminho: string, metodo = 'GET', corpo?: unknown) {
  const r = await fetch(`/api/${caminho}`, { method: metodo, headers: corpo ? { 'Content-Type': 'application/json' } : undefined, body: corpo ? JSON.stringify(corpo) : undefined })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.erro ?? `O servidor respondeu ${r.status}`)
  return j
}

// Um só canal de eventos para o app inteiro.
type Ouvinte = (e: { slug: string; arquivo: string }) => void
const ouvintes = new Set<Ouvinte>()
let fonte: EventSource | null = null
export function ouvirEventos(f: Ouvinte) {
  ouvintes.add(f)
  if (!fonte) {
    fonte = new EventSource('/api/eventos')
    fonte.onmessage = (m) => { try { const e = JSON.parse(m.data); ouvintes.forEach((o) => o(e)) } catch { /* linha que não é JSON */ } }
  }
  return () => { ouvintes.delete(f) }
}

// o último projeto lido de cada slug (e o texto dele): abrir de novo mostra na hora, e a resposta igual à de antes (o aviso
// de um arquivo que não mudou o que se vê, a ação recusada) não redesenha o Editor
const lidos = new Map<string, { texto: string; dados: Dados }>()

export function useProjeto(slug: string | null) {
  const [dados, setDados] = useState<Dados | null>(() => (slug && lidos.get(slug)?.dados) || null)
  // conta as leituras pedidas por uma ação (mesmo as que voltam iguais): o Editor limpa o que mostrou antes da resposta
  const [lido, setLido] = useState(0)
  const depoisDeAcao = useRef(false)
  const [erro, setErro] = useState<string | null>(null)
  // um pedido por vez: o fim de uma ação e o evento do arquivo pedem o projeto quase juntos; o segundo pedido só marca
  // que falta recarregar, e sai um só depois do que está em voo (numa VSL longa, cada um são 2,6 MB)
  const voo = useRef<{ slug: string | null; em: boolean; falta: boolean }>({ slug: null, em: false, falta: false })
  const carregar = useCallback(() => {
    if (!slug) return
    if (voo.current.slug === slug && voo.current.em) { voo.current.falta = true; return }
    const v = { slug, em: true, falta: false }
    voo.current = v
    // o erro de uma ação fica à vista até a próxima dar certo
    fetch(`/api/projetos/${encodeURIComponent(slug)}`).then(async (r) => {
      const texto = await r.text()
      if (!r.ok) throw new Error((() => { try { return JSON.parse(texto).erro } catch { return null } })() ?? `O servidor respondeu ${r.status}`)
      if (voo.current !== v) return
      if (depoisDeAcao.current) { depoisDeAcao.current = false; setLido((n) => n + 1) }
      if (lidos.get(slug)?.texto === texto) return
      const d = JSON.parse(texto) as Dados
      lidos.set(slug, { texto, dados: d })
      setDados(d)
    }).catch((e) => setErro(String(e.message ?? e)))
      .finally(() => { v.em = false; if (voo.current === v && v.falta) carregar() })
  }, [slug])
  useEffect(() => { setDados((slug && lidos.get(slug)?.dados) || null); carregar() }, [carregar, slug])
  useEffect(() => ouvirEventos((e) => { if (e.slug === slug) carregar() }), [slug, carregar])
  const acao = useCallback(async (f: () => Promise<unknown>) => {
    try { await f(); setErro(null) } catch (e) { setErro(String((e as Error).message)) } finally { depoisDeAcao.current = true; carregar() }
  }, [carregar])
  const s = encodeURIComponent(slug ?? '')
  return {
    dados, lido, erro, limparErro: () => setErro(null),
    comando: (args: (string | number)[]) => acao(() => pedir(`projetos/${s}/comando`, 'POST', { args: args.map(String) })),
    // um comando que pode ser recusado sem virar erro na tela (tentar uma opção, depois a próxima): devolve o motivo ou null
    tentar: (args: (string | number)[]) => pedir(`projetos/${s}/comando`, 'POST', { args: args.map(String) })
      .then(() => { setErro(null); return null }, (e) => String((e as Error).message)).finally(() => { depoisDeAcao.current = true; carregar() }),
    mostrarErro: setErro,
    desfazer: () => acao(() => pedir(`projetos/${s}/desfazer`, 'POST')),
    voltarVersao: (n: number) => acao(() => pedir(`projetos/${s}/versoes/${n}/voltar`, 'POST')),
    comentar: (c: { palavra: string; ate?: string; geral?: boolean; texto: string; midias: string[]; anexos: { nome: string; dados: string }[] }) => acao(() => pedir(`projetos/${s}/comentarios`, 'POST', c)),
    mudarComentario: (id: string, m: { resolvido?: boolean; texto?: string; aprovado?: boolean; refazer?: boolean }) => acao(() => pedir(`projetos/${s}/comentarios/${id}`, 'PATCH', m)),
    apagarComentario: (id: string) => acao(() => pedir(`projetos/${s}/comentarios/${id}`, 'DELETE')),
  }
}

export const tempo = (s: number, dec = false) =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}${dec ? ',' + Math.floor((s % 1) * 10) : ''}`
export const dois = (n: number) => String(n).padStart(2, '0')

/** A palavra sob o instante t (ou a última que já começou): onde um comentário novo fica preso. */
export function palavraEm(palavras: Palavra[], t: number) {
  let achada = palavras[0]
  for (const p of palavras) { if (p.ini <= t) achada = p; else break }
  return achada
}

/** Um JSON do servidor relido a cada `ms` e a cada evento de projeto (o estado do Claude, a exportação). */
export function useVivo<T>(caminho: string | null, ms = 3000) {
  const [dados, setDados] = useState<T | null>(() => (caminho ? (cache.get(caminho) as T) ?? null : null))
  const [erro, setErro] = useState(false)
  useEffect(() => {
    if (!caminho) { setDados(null); return }
    let vivo = true
    setDados((cache.get(caminho) as T) ?? null)
    // a resposta igual à anterior não vira estado novo: o estado do Claude, lido a cada 3 s na lateral, redesenhava o App
    // (e o Editor inteiro com ele) toda vez, mesmo parado
    let antes = ''
    const ler = () => fetch(`/api/${caminho}`).then((r) => (r.ok ? r.text() : Promise.reject())).then((texto) => {
      if (vivo) setErro(false)
      if (texto === antes) return
      antes = texto
      const d = JSON.parse(texto)
      cache.set(caminho, d); if (vivo) setDados(d)
    }).catch(() => vivo && setErro(true))
    ler()
    const i = setInterval(ler, ms)
    // um caminho de projeto só relê com os eventos dele (antes, qualquer arquivo de qualquer projeto relia)
    const doProjeto = /^projetos\/([^/]+)\//.exec(caminho)?.[1]
    const parar = ouvirEventos((e) => { if (!doProjeto || decodeURIComponent(doProjeto) === e.slug) ler() })
    return () => { vivo = false; clearInterval(i); parar() }
  }, [caminho, ms])
  return { dados, erro }
}

// a tecla é do campo focado (digitar ou escolher), como no 18: aí os atalhos da tela ficam quietos
const NAO_TEXTO = new Set(['checkbox', 'radio', 'range', 'button', 'submit', 'reset', 'color', 'file'])
// num slider, as setas são dele (o ajuste fino) e o espaço continua sendo do vídeo: passe a `tecla`
export function emCampo(alvo: EventTarget | null, tecla?: string) {
  const el = alvo as HTMLElement | null
  if (!el?.closest) return false
  if (el.closest('textarea, select, [contenteditable]:not([contenteditable="false"])')) return true
  // a alça de um corte focada: as setas são dela (o ajuste fino)
  if (el.closest('[data-alca]') && tecla?.startsWith('Arrow')) return true
  const i = el.closest('input')
  if (i?.type === 'range' && tecla?.startsWith('Arrow')) return true
  return !!i && !NAO_TEXTO.has(i.type)
}
