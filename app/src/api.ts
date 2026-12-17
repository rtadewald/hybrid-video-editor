// A interface lê tudo do servidor local (:8724). Enquanto ele não existe, as telas mostram o estado vazio.
import { useEffect, useState } from 'react'

export type Estado<T> = { dados: T | null; erro: boolean; carregando: boolean }

export function useApi<T>(caminho: string): Estado<T> {
  const [estado, setEstado] = useState<Estado<T>>({ dados: null, erro: false, carregando: true })
  useEffect(() => {
    let vivo = true
    fetch(`/api/${caminho}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((dados) => vivo && setEstado({ dados, erro: false, carregando: false }))
      .catch(() => vivo && setEstado({ dados: null, erro: true, carregando: false }))
    return () => { vivo = false }
  }, [caminho])
  return estado
}
