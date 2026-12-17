// A interface lê tudo do servidor local (:8724). Enquanto ele não existe, as telas mostram o estado vazio.
// O que já veio fica guardado (`cache`): ao voltar a uma tela, ela abre já com os dados de antes, sem o "Carregando" e
// sem os blocos mudando de lugar, e a resposta nova só troca o conteúdo quando chega.
import { useEffect, useState } from 'react'

export type Estado<T> = { dados: T | null; erro: boolean; carregando: boolean }

export const cache = new Map<string, unknown>()

export function ler<T>(caminho: string): Promise<T> {
  return fetch(`/api/${caminho}`).then((r) => (r.ok ? r.json() : Promise.reject(r.status))).then((d) => { cache.set(caminho, d); return d })
}

// abre o app já buscando o que as telas pedem, para a primeira visita também chegar pronta
export function aquecer(caminhos: string[]) { caminhos.forEach((c) => { if (!cache.has(c)) ler(c).catch(() => {}) }) }

export function useApi<T>(caminho: string): Estado<T> {
  const [estado, setEstado] = useState<Estado<T>>(() => cache.has(caminho)
    ? { dados: cache.get(caminho) as T, erro: false, carregando: false }
    : { dados: null, erro: false, carregando: true })
  useEffect(() => {
    let vivo = true
    if (cache.has(caminho)) setEstado({ dados: cache.get(caminho) as T, erro: false, carregando: false })
    ler<T>(caminho)
      .then((dados) => vivo && setEstado({ dados, erro: false, carregando: false }))
      .catch(() => vivo && setEstado((e) => (e.dados ? e : { dados: null, erro: true, carregando: false })))
    return () => { vivo = false }
  }, [caminho])
  return estado
}
