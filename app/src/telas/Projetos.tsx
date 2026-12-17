import { useMemo, useState } from 'react'
import { useApi } from '../api'
import { exemplo, tempo } from '../exemplo'
import Biblioteca, { Aviso, Grupo, casa } from './Biblioteca'

// Projetos: os vídeos em edição, com a capa 9:16, o estado e o que espera o criador. Clicar abre no Editor.
type Projeto = { slug: string; nome: string; categoria?: string; formato?: string; estado?: string; duracao?: number; versao?: number | string; cenas?: number; pendentes?: number; capa?: string | null; atualizado?: string }

// a cor do estado: em andamento (claro), entregue = esperando o criador (laranja), aprovado (verde)
const ESTADOS: Record<string, string> = { preparado: 'Preparado', cortado: 'Cortado', inserts: 'Inserts', enriquecimento: 'Enriquecimento', entregue: 'Entregue', aprovado: 'Aprovado' }
const rotulo = (e?: string) => (e ? ESTADOS[e] ?? e : 'Sem estado')

export default function Projetos() {
  const api = useApi<Projeto[]>('projetos')
  const [estado, setEstado] = useState('todos')
  const [cat, setCat] = useState('todas')
  const [busca, setBusca] = useState('')
  // Sem servidor, fica o projeto de exemplo (o mesmo do Editor).
  const todos: Projeto[] = useMemo(() => api.dados ?? (api.erro ? [{ slug: '', nome: exemplo.nome, categoria: 'Reels', formato: exemplo.formato, estado: 'entregue', duracao: exemplo.duracao, versao: exemplo.versao, cenas: exemplo.cenas.length, pendentes: 2, capa: '/exemplo/quadro.jpg' }] : []), [api.dados, api.erro])
  const conta = (f: (p: Projeto) => boolean) => todos.filter(f).length
  const estados = [...new Set(todos.map((p) => p.estado ?? ''))].sort((a, b) => Object.keys(ESTADOS).indexOf(a) - Object.keys(ESTADOS).indexOf(b))
  const cats = [...new Set(todos.map((p) => p.categoria || p.formato || ''))].filter(Boolean).sort()
  const itens = todos
    .filter((p) => estado === 'todos' || (estado === 'pendentes' ? (p.pendentes ?? 0) > 0 : (p.estado ?? '') === estado))
    .filter((p) => cat === 'todas' || (p.categoria || p.formato) === cat)
    .filter((p) => casa(busca, p.nome, p.slug, p.categoria))
    .sort((a, b) => String(b.atualizado ?? '').localeCompare(String(a.atualizado ?? '')))

  const filtros = <>
    <Grupo titulo="Estado" valor={estado} onValor={setEstado} opcoes={[['todos', 'Todos', todos.length], ['pendentes', 'Aguardando você', conta((p) => (p.pendentes ?? 0) > 0)], ...estados.map((e): [string, string, number] => [e, rotulo(e), conta((p) => (p.estado ?? '') === e)])]} />
    {cats.length > 0 && <Grupo titulo="Categoria" valor={cat} onValor={setCat} opcoes={[['todas', 'Todas', todos.length], ...cats.map((c): [string, string, number] => [c, c, conta((p) => (p.categoria || p.formato) === c)])]} />}
  </>

  return (
    <Biblioteca titulo="Projetos" sub={api.erro ? 'de exemplo' : 'em edição'} filtros={filtros} busca={busca} onBusca={setBusca}>
      <Aviso estado={api} total={itens.length} filtrado={todos.length > 0} vazio="Mande um bruto ao Claude para começar." />
      {itens.length > 0 && (
        <div className="grade retrato" data-surge>
          {itens.map((p) => (
            <a key={p.slug || 'exemplo'} href={p.slug ? `#editor/${p.slug}` : '#editor'} className="item projeto">
              <span className="capa">
                {p.capa && <img src={p.capa} alt="" loading="lazy" />}
                <span className={`tag ${p.estado === 'aprovado' ? 'estado-pronto' : p.estado === 'entregue' ? 'estado-voce' : 'estado-andando'}`}>{rotulo(p.estado)}</span>
                {(p.pendentes ?? 0) > 0 && <span className="pend" title="Comentários abertos">{p.pendentes}</span>}
              </span>
              <b>{p.nome}</b>
              <small>{[p.categoria, p.formato, p.duracao ? tempo(p.duracao) : null, p.versao != null ? (String(p.versao).startsWith('v') ? p.versao : `v${p.versao}`) : null, p.cenas ? `${p.cenas} cenas` : null].filter(Boolean).join(' · ')}</small>
            </a>
          ))}
        </div>
      )}
    </Biblioteca>
  )
}
