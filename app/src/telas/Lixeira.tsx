import { useEffect, useState } from 'react'
import { useApi } from '../api'
import Biblioteca, { Aviso, Grupo, casa } from './Biblioteca'

// Lixeira: o que se apagou (projetos, mídias, motions…), com restaurar. Apagar de vez fica para depois.
type Apagado = { id: string; tipo: string; nome: string; apagado_em?: string }

const quando = (s?: string) => { if (!s) return ''; const d = new Date(s); return isNaN(+d) ? s : d.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) }

export default function Lixeira() {
  const api = useApi<Apagado[]>('lixeira')
  const [itens, setItens] = useState<Apagado[]>([])
  const [tipo, setTipo] = useState('tudo')
  const [busca, setBusca] = useState('')
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [erro, setErro] = useState('')
  useEffect(() => { if (api.dados) setItens(api.dados) }, [api.dados])
  const tipos = [...new Set(itens.map((i) => i.tipo))].sort()
  const vistos = itens.filter((i) => (tipo === 'tudo' || i.tipo === tipo) && casa(busca, i.nome, i.tipo, i.id)).sort((a, b) => String(b.apagado_em ?? '').localeCompare(String(a.apagado_em ?? '')))

  const restaurar = async (i: Apagado) => {
    setOcupado(i.id); setErro('')
    try {
      const r = await fetch(`/api/lixeira/${encodeURIComponent(i.id)}/restaurar`, { method: 'POST' })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j.erro ?? `O servidor respondeu ${r.status}`)
      setItens((v) => v.filter((x) => x.id !== i.id))
    } catch (e) { setErro(`${i.nome}: ${(e as Error).message}`) }
    setOcupado(null)
  }

  const filtros = <Grupo titulo="Tipo" valor={tipo} onValor={setTipo} opcoes={[['tudo', 'Tudo', itens.length], ...tipos.map((t): [string, string, number] => [t, t, itens.filter((i) => i.tipo === t).length])]} />
  return (
    <Biblioteca titulo="Lixeira" filtros={filtros} busca={busca} onBusca={setBusca}>
      {erro && <div className="barra-salvar"><span className="erro">{erro}</span></div>}
      <Aviso estado={api} total={vistos.length} filtrado={itens.length > 0} vazio="O que você apaga vem para cá." />
      {vistos.length > 0 && (
        <ul className="painel lista" data-surge>
          {vistos.map((i) => (
            <li key={i.id} className="item">
              <span className="tag clara">{i.tipo}</span>
              <b>{i.nome}</b>
              <small>{quando(i.apagado_em)}</small>
              <button className="acao" disabled={ocupado === i.id} onClick={() => restaurar(i)}>{ocupado === i.id ? 'Restaurando…' : 'Restaurar'}</button>
            </li>
          ))}
        </ul>
      )}
    </Biblioteca>
  )
}
