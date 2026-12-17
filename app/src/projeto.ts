// O projeto aberto, como a API entrega (servidor/api.md), e o que a interface faz com ele: recarregar quando um
// arquivo muda (eventos do servidor), mandar comandos do criador e mexer nos comentários.
import { useCallback, useEffect, useState } from 'react'

export type MidiaInfo = { codigo: string; nome: string; tipo: string; formato?: string; duracao?: number; miniatura?: string; url?: string }
export type OpcaoInfo = { midias: MidiaInfo[]; motion: { codigo: string; nome: string; previa?: string } | null }
export type Opcao = { midias?: string[]; motion?: string; campos?: Record<string, string>; tipo?: string; aparece?: string; disposicao?: string; nota?: string }
export type Cena = {
  n: number; palavras: [string, string]; disposicao: string; tipo: string | null; aparece: string
  opcoes: Opcao[]; escolhida: number
  encaixe: { preset: string | null; ajustes: Record<string, unknown> }
  enriquecimento: { entrada: string | null; sons: { som: string; palavra: string }[] }
  autor: 'claude' | 'criador'
  efetiva?: { disposicao: string; tipo: string | null; aparece: string }
  ini: number; fim: number; fala: string
  opcoes_info?: OpcaoInfo[]
  encaixe_linha?: { padrao: string; permitidos: string[] } | null
}
export type Comentario = { id: string; palavra: string; t: number; texto: string; autor: string; anexos: string[]; midias: string[]; criado_em: string; resolvido: boolean }
export type Palavra = { id: string; texto: string; ini: number; fim: number }
export type Dados = {
  slug: string
  projeto: { nome: string; formato: string; categoria?: string; estado: string; audio?: { fundo?: string | null }; trava: { de: string; desde: string; detalhe?: string } | null; legenda?: { ligada: boolean } }
  cenas: Cena[]; comentarios: Comentario[]; palavras: Palavra[]
  duracao: number; versoes: number[]; historico: number; trava: Dados['projeto']['trava']
  clipes: { fonte: string; inicio: number; fim: number; ini: number; fim_saida: number }[]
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

export function useProjeto(slug: string | null) {
  const [dados, setDados] = useState<Dados | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const carregar = useCallback(() => {
    if (!slug) return
    pedir(`projetos/${encodeURIComponent(slug)}`).then((d) => { setDados(d); setErro(null) }).catch((e) => setErro(String(e.message ?? e)))
  }, [slug])
  useEffect(() => { setDados(null); carregar() }, [carregar])
  useEffect(() => ouvirEventos((e) => { if (e.slug === slug) carregar() }), [slug, carregar])
  const acao = useCallback(async (f: () => Promise<unknown>) => {
    try { await f(); setErro(null) } catch (e) { setErro(String((e as Error).message)) } finally { carregar() }
  }, [carregar])
  const s = encodeURIComponent(slug ?? '')
  return {
    dados, erro, limparErro: () => setErro(null),
    comando: (args: (string | number)[]) => acao(() => pedir(`projetos/${s}/comando`, 'POST', { args: args.map(String) })),
    desfazer: () => acao(() => pedir(`projetos/${s}/desfazer`, 'POST')),
    voltarVersao: (n: number) => acao(() => pedir(`projetos/${s}/versoes/${n}/voltar`, 'POST')),
    comentar: (c: { palavra: string; texto: string; midias: string[]; anexos: { nome: string; dados: string }[] }) => acao(() => pedir(`projetos/${s}/comentarios`, 'POST', c)),
    mudarComentario: (id: string, m: { resolvido?: boolean; texto?: string }) => acao(() => pedir(`projetos/${s}/comentarios/${id}`, 'PATCH', m)),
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
