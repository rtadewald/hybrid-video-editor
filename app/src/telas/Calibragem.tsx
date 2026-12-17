import { useMemo, useState } from 'react'
import { useApi } from '../api'
import Biblioteca, { Aviso, casa } from './Biblioteca'

// Calibragem: os exemplos da heurística (spec §5), um vídeo aprovado decomposto cena a cena. À esquerda, os exemplos;
// no centro, a decomposição do escolhido: a fala, a disposição, o insert, o preset, os sons, a entrada e o "trocado de".
type Som = string | { som?: string; codigo?: string; nome?: string; palavra?: string; em?: string }
type CenaEx = { n?: number; fala?: string; disposicao?: string; tipo?: string | null; insert?: string; aparece?: string; midia?: string | string[]; midias?: string[]; motion?: string; preset?: string | null; sons?: Som[] | string; entrada?: string | null; trocado_de?: string | null }
type Exemplo = { id?: string; slug?: string; nome?: string; titulo?: string; origem?: string; formato?: string; categoria?: string; cenas?: CenaEx[] }

const idDe = (e: Exemplo, i: number) => e.id ?? e.slug ?? String(i)
const nomeDe = (e: Exemplo, i: number) => e.nome ?? e.titulo ?? e.slug ?? e.id ?? `Exemplo ${i + 1}`
const lista = (v: unknown) => (Array.isArray(v) ? v : v ? [v] : []) as unknown[]
const sons = (s: CenaEx['sons']) => lista(s).map((x) => typeof x === 'string' ? x : [(x as { nome?: string; som?: string; codigo?: string }).nome ?? (x as { som?: string }).som ?? (x as { codigo?: string }).codigo, (x as { palavra?: string; em?: string }).em ?? (x as { palavra?: string }).palavra].filter(Boolean).join(' em ')).join(' · ')
const insert = (c: CenaEx) => {
  const o_que = c.aparece ?? c.insert
  const cods = [...lista(c.midias ?? c.midia), ...lista(c.motion)].join(', ')
  return [c.tipo, cods, o_que].filter(Boolean).join(' · ')
}

export default function Calibragem() {
  const api = useApi<Exemplo[] | Record<string, Exemplo>>('calibragem')
  const exemplos = useMemo(() => { const d = api.dados; return !d ? [] : Array.isArray(d) ? d : Object.entries(d).map(([id, e]) => ({ id, ...e })) }, [api.dados])
  const [aberto, setAberto] = useState<string | null>(null)
  const [busca, setBusca] = useState('')
  const sel = exemplos.find((e, i) => idDe(e, i) === aberto) ?? exemplos[0]
  const cenas = (sel?.cenas ?? []).filter((c) => casa(busca, c.fala, c.disposicao, insert(c), c.preset, sons(c.sons), c.entrada, c.trocado_de))
  const iSel = sel ? exemplos.indexOf(sel) : -1

  const filtros = (
    <div className="grupo lista-exemplos">
      <small>Exemplos</small>
      {exemplos.length === 0 && <button className="filtro" disabled><span>{api.carregando ? 'Carregando…' : 'Nenhum ainda'}</span></button>}
      {exemplos.map((e, i) => (
        <button key={idDe(e, i)} className={`filtro${e === sel ? ' ativo' : ''}`} onClick={() => setAberto(idDe(e, i))}>
          <span>{nomeDe(e, i)}</span>
          <small>{[e.categoria ?? e.origem, e.formato, `${e.cenas?.length ?? 0} cenas`].filter(Boolean).join(' · ')}</small>
        </button>
      ))}
    </div>
  )

  return (
    <Biblioteca titulo={sel ? nomeDe(sel, iSel) : 'Calibragem'} sub={sel ? 'decomposto' : 'da direção'} filtros={filtros} busca={busca} onBusca={setBusca}>
      <Aviso estado={api} total={exemplos.length} vazio="Os vídeos aprovados viram exemplos aqui, cena por cena: a fala, a disposição, o insert, o preset e o que o criador trocou." />
      {sel && (cenas.length === 0 ? (
        <div className="vazio" data-surge><b>{busca ? 'Nada com essa busca' : 'Exemplo sem cenas'}</b><span>{busca ? 'Tente outra palavra.' : 'Este exemplo ainda não foi decomposto.'}</span></div>
      ) : (
        <section className="painel bloco-tabela" data-surge>
          <table className="tabela">
            <thead><tr><th>Cena</th><th>Fala</th><th>Disposição</th><th>Insert</th><th>Preset</th><th>Sons</th><th>Entrada</th><th>Trocado de</th></tr></thead>
            <tbody>
              {cenas.map((c, i) => (
                <tr key={i}>
                  <td><span className="num">{c.n ?? i + 1}</span></td>
                  <td className="fala">{c.fala ? `“${c.fala}”` : <span className="tenue">—</span>}</td>
                  <td>{c.disposicao ?? <span className="tenue">—</span>}</td>
                  <td>{insert(c) || <span className="tenue">—</span>}</td>
                  <td>{c.preset ?? <span className="tenue">—</span>}</td>
                  <td>{sons(c.sons) || <span className="tenue">—</span>}</td>
                  <td>{c.entrada ?? <span className="tenue">—</span>}</td>
                  <td className={c.trocado_de ? 'trocado' : ''}>{c.trocado_de ?? <span className="tenue">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </Biblioteca>
  )
}
