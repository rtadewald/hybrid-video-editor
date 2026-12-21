import { useMemo, useState } from 'react'
import { useApi } from '../api'
import { exemplo, tempo } from '../exemplo'
import Biblioteca, { Aviso, Grupo, casa } from './Biblioteca'

// Projetos: os vídeos em edição, com a capa 9:16, o estado e o que espera o criador. Clicar abre no Editor.
type Projeto = { slug: string; nome: string; categoria?: string; formato?: string; estado?: string; duracao?: number; versao?: number | string; cenas?: number; pendentes?: number; capa?: string | null; atualizado?: string }

// a cor do estado: em andamento (claro), entregue = esperando o criador (laranja), aprovado (verde)
const ESTADOS: Record<string, string> = { preparado: 'Preparado', cortado: 'Cortado', inserts: 'Inserts', enriquecimento: 'Enriquecimento', entregue: 'Entregue', aprovado: 'Aprovado' }
const rotulo = (e?: string) => (e ? ESTADOS[e] ?? e : 'Sem estado')

// como no 19: os em edição em cima; os aprovados embaixo, os de hoje numa linha e os antigos por mês (da última mexida)
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
function grupos(l: Projeto[]): [string, Projeto[]][] {
  const hoje = new Date().toISOString().slice(0, 10)
  const dia = (p: Projeto) => String(p.atualizado ?? '').slice(0, 10)
  const aprovados = l.filter((p) => p.estado === 'aprovado')
  const antigos = aprovados.filter((p) => dia(p) !== hoje)
  const meses = [...new Set(antigos.map((p) => dia(p).slice(0, 7)))].sort().reverse()
  const nomeMes = (m: string) => (m ? `${MESES[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}` : 'sem data')
  return ([['Em edição', l.filter((p) => p.estado !== 'aprovado')], ['Aprovados · hoje', aprovados.filter((p) => dia(p) === hoje)],
    ...meses.map((m): [string, Projeto[]] => [`Aprovados · ${nomeMes(m)}`, antigos.filter((p) => dia(p).slice(0, 7) === m)])] as [string, Projeto[]][])
    .filter(([, ps]) => ps.length)
}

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
      {grupos(itens).map(([titulo, ps]) => (
        <section key={titulo} className="secao-projetos">
          <h2 className="eyebrow-secao">{titulo} · {ps.length}</h2>
          <div className="grade retrato" data-surge>
            {ps.map((p) => (
              <a key={p.slug || 'exemplo'} href={p.slug ? `#editor/${p.slug}` : '#editor'} className="item projeto">
                <span className="capa">
                  {p.capa && <img src={p.capa} alt="" loading="lazy" />}
                  <span className={`tag ${p.estado === 'aprovado' ? 'estado-pronto' : p.estado === 'entregue' ? 'estado-voce' : 'estado-andando'}`}>{rotulo(p.estado)}</span>
                  {(p.pendentes ?? 0) > 0 && <span className="pend" title="Comentários abertos">{p.pendentes}</span>}
                </span>
                <span className="pe-projeto">
                  <span className="txt">
                    <b>{p.nome}</b>
                    <small>{[p.categoria, p.formato, p.versao != null ? (String(p.versao).startsWith('v') ? p.versao : `v${p.versao}`) : null].filter(Boolean).join(' · ')}</small>
                  </span>
                  {!!p.duracao && <span className="chip-duracao">{tempo(p.duracao)}</span>}
                </span>
              </a>
            ))}
          </div>
        </section>
      ))}
    </Biblioteca>
  )
}
