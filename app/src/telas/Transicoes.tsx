import { useMemo, useState } from 'react'
import { useApi } from '../api'
import Biblioteca, { Aviso, Grupo, Previa, casa, segundos, Cod } from './Biblioteca'

// Transições: as passagens de uma cena para a outra, com a prévia (se houver) tocando ao passar o mouse.
type Transicao = { codigo: string; id: string; nome: string; descricao?: string; duracao?: number; previa?: string | null; miniatura?: string | null; url?: string | null }

export default function Transicoes() {
  const api = useApi<Transicao[]>('transicoes')
  const [filtro, setFiltro] = useState('todas')
  const [busca, setBusca] = useState('')
  const todas = useMemo(() => api.dados ?? [], [api.dados])
  const video = (t: Transicao) => t.previa ?? (t.url && /\.(mp4|webm|mov)$/i.test(t.url) ? t.url : null)
  const passa = (t: Transicao, f: string) => f === 'todas' || (f === 'com' ? !!video(t) : !video(t))
  const itens = todas.filter((t) => passa(t, filtro) && casa(busca, t.nome, t.codigo, t.descricao, t.id))
  const filtros = <Grupo titulo="Prévia" valor={filtro} onValor={setFiltro} opcoes={[['todas', 'Todas', todas.length], ['com', 'Com prévia', todas.filter((t) => passa(t, 'com')).length], ['sem', 'Sem prévia', todas.filter((t) => passa(t, 'sem')).length]]} />
  return (
    <Biblioteca titulo="Transições" sub="entre cenas" filtros={filtros} busca={busca} onBusca={setBusca}>
      <Aviso estado={api} total={itens.length} filtrado={todas.length > 0} vazio="As passagens de uma cena para a outra." />
      {itens.length > 0 && (
        <div className="grade paisagem" data-surge>
          {itens.map((t) => (
            <div key={t.codigo} className="item" title={t.descricao}>
              {video(t) || t.miniatura ? <Previa imagem={t.miniatura} video={video(t)} /> : <span className="capa sem-previa">{t.nome}</span>}
              <b>{t.nome}</b>
              <span className="linha-meta"><Cod c={t.codigo} nome={t.nome} /><small>{[t.descricao, segundos(t.duracao)].filter(Boolean).join(' · ')}</small></span>
            </div>
          ))}
        </div>
      )}
    </Biblioteca>
  )
}
