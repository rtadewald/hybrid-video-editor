import { useEffect, useMemo, useRef, useState } from 'react'
import Icone from '../Icone'
import { exemplo, tempo, dois, type Comentario } from '../exemplo'

// A tela do Editor (spec §4) no design system v2, ainda sobre o projeto de exemplo (sem vídeo nem servidor).
// Ordem do olhar: a prévia; à direita, o cartão laranja (o momento: a cena atual) e o verde (a escolha: as opções e o
// encaixe); depois os comentários; embaixo, a linha do tempo. O trilho grafite troca o que a lista mostra.
const VISTAS = [['cenas', 'Cenas', 'cenas-v'], ['inserts', 'Inserts', 'camadas'], ['audio', 'Áudio', 'musica'], ['ajustes', 'Ajustes', 'engrenagem']] as const
const OPCOES = [['Recomendada', 'd7030'], ['Alternativa 1', 'dcaixa'], ['Alternativa 2', 'd5050']]
const VELOCIDADES = [0.5, 1, 1.5, 2]
const FAIXAS = ['Comentários', 'Cenas', 'Fala', 'Sons', 'Trilha']

function onda(n: number, semente: number, base = 0.25) {
  let s = semente
  const r = () => ((s = (s * 9301 + 49297) % 233280) / 233280)
  return Array.from({ length: n }, (_, i) => Math.max(0.06, base + 0.55 * Math.abs(Math.sin(i * 0.21 + semente)) * r() + 0.2 * r()))
}

export default function Editor() {
  const p = exemplo
  const [t, setT] = useState(22)
  const [tocando, setTocando] = useState(false)
  const [vel, setVel] = useState(1)
  const [vista, setVista] = useState<string>('cenas')
  const [lista, setLista] = useState(true)
  const [opcao, setOpcao] = useState(0)
  const [coms, setComs] = useState<Comentario[]>(p.comentarios)
  const [texto, setTexto] = useState('')
  const quadro = useRef(0)

  useEffect(() => {
    if (!tocando) return
    let ultimo = performance.now()
    const passo = (agora: number) => {
      setT((v) => { const n = v + ((agora - ultimo) / 1000) * vel; if (n >= p.duracao) { setTocando(false); return p.duracao } return n })
      ultimo = agora
      quadro.current = requestAnimationFrame(passo)
    }
    quadro.current = requestAnimationFrame(passo)
    return () => cancelAnimationFrame(quadro.current)
  }, [tocando, vel, p.duracao])

  const atual = p.cenas.find((c) => t >= c.inicio && t < c.fim) ?? p.cenas[p.cenas.length - 1]
  const pct = (s: number) => `${(s / p.duracao) * 100}%`
  const fala = useMemo(() => onda(260, 3), [])
  const trilha = useMemo(() => onda(260, 7, 0.35), [])
  const marcas = Array.from({ length: Math.floor(p.duracao / 5) + 1 }, (_, i) => i * 5).filter((m) => m < p.duracao - 3)
  const aplicados = coms.filter((c) => c.aplicado).length
  const comentar = () => {
    if (!texto.trim()) return
    setComs((cs) => [...cs, { t: Math.floor(t), texto: texto.trim(), aplicado: false }].sort((a, b) => a.t - b.t))
    setTexto('')
  }
  const buscar = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    setT(Math.max(0, Math.min(p.duracao, ((e.clientX - r.left) / r.width) * p.duracao)))
  }

  const itens = vista === 'inserts' ? p.cenas.filter((c) => c.insert) : p.cenas
  const feitos = Math.round((atual.n / p.cenas.length) * 10)
  return (
    <div className={`editor${lista ? '' : ' sem-lista'}`}>
      <aside className="trilho" data-surge>
        {VISTAS.map(([id, rotulo, ic]) => (
          <button key={id} className={vista === id && lista ? 'ativo' : ''} title={rotulo} onClick={() => { setVista(id); setLista(true) }}><Icone nome={ic} /></button>
        ))}
        <button className="recolher" title={lista ? 'Recolher a lista' : 'Abrir a lista'} onClick={() => setLista((v) => !v)}><Icone nome="recolher" /></button>
      </aside>

      {lista && (
        <section className="painel p-lista" data-surge>
          <h2>{VISTAS.find(([id]) => id === vista)?.[1]}</h2>
          <p className="sub">{vista === 'cenas' ? `${p.cenas.length} cenas · ${tempo(p.duracao)}` : vista === 'inserts' ? `${itens.length} cenas com insert` : vista === 'audio' ? 'trilha, sons e voz' : 'o projeto todo'}</p>
          {vista === 'audio' || vista === 'ajustes' ? (
            <ul className="cenas">
              {(vista === 'audio'
                ? [['Trilha', 'Calma · TRI-04'], ['Volume da trilha', '−18 dB'], ['Sons de apoio', '6 cliques · 2 whooshes'], ['Voz', 'limpa']]
                : [['Formato', p.formato], ['Look', 'LUT neutra'], ['Legenda', 'Inter · 2 linhas'], ['Versão', p.versao]]
              ).map(([k, v]) => <li key={k} className="linha-cena"><span className="cena-tx"><b>{v}</b><small>{k}</small></span><Icone nome="seta" /></li>)}
            </ul>
          ) : (
            <ul className="cenas">
              {itens.map((c) => (
                <li key={c.n} className={`linha-cena${c.n === atual.n ? ' ativa' : ''}`} onClick={() => setT(c.inicio)}>
                  <span className="num">{c.n}</span>
                  <span className="cena-tx"><b>{c.fala}</b><small>{c.disposicao}{vista === 'inserts' && ` · ${c.insert}`} · {tempo(c.fim - c.inicio)}</small></span>
                  {coms.some((x) => !x.aplicado && x.t >= c.inicio && x.t < c.fim) && <i className="ponto" title="Comentário pendente" />}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section className="p-previa" data-surge>
        <div className="quadro"><img src="/exemplo/quadro.jpg" alt={`Prévia da cena ${atual.n}`} /></div>
        <div className="transporte">
          <button className="tocar" aria-label={tocando ? 'Pausar' : 'Tocar'} onClick={() => { if (t >= p.duracao) setT(0); setTocando((v) => !v) }}>
            {tocando ? <span className="pausa"><i /><i /></span> : <Icone nome="tocar" />}
          </button>
          <span className="relogio">{tempo(t, true)} <small>/ {tempo(p.duracao, true)}</small></span>
          <div className="seg-ctl">
            {VELOCIDADES.map((v) => <button key={v} className={vel === v ? 'ativo' : ''} onClick={() => setVel(v)}>{String(v).replace('.', ',')}×</button>)}
          </div>
        </div>
      </section>

      <div className="p-direita">
        <section className="card laranja" data-surge>
          <div className="card-topo"><span>Cena atual</span><span className="tag">{atual.disposicao}</span></div>
          <p className="numero"><b>{dois(atual.n)}</b><span>/ {p.cenas.length}</span></p>
          <p className="frase">{atual.fala}</p>
          <div className="tracos">{Array.from({ length: 10 }, (_, i) => <i key={i} className={i < feitos ? 'feito' : ''} />)}</div>
        </section>

        <section className="card verde" data-surge>
          <div className="card-topo"><h2>Encaixe</h2><span className="tag">{atual.insert || 'só o ator'}</span></div>
          <div className="opcoes">
            {OPCOES.map(([rotulo, d], i) => (
              <button key={rotulo} className={`opcao${opcao === i ? ' ativa' : ''}`} onClick={() => setOpcao(i)}>
                <span className="miniatura"><span className={`diagrama ${d}`}><i /><i /><i /></span><b className="marcado"><Icone nome="check" /></b></span>
                <span className="rot">{rotulo}</span>
              </button>
            ))}
          </div>
          <div className="ajustes">
            <button className="ajuste"><Icone nome="layout" /><span>Disposição</span><b>{atual.disposicao}</b></button>
            <button className="ajuste"><Icone nome="ajuste" /><span>Preset</span><b>{atual.preset}</b></button>
          </div>
        </section>
      </div>

      <section className="painel p-coms" data-surge>
        <h2>Comentários</h2>
        <p className="sub">{aplicados} de {coms.length} aplicados · {p.versao}</p>
        <ul className="coms">
          {coms.map((c, i) => (
            <li key={`${c.t}-${i}`} className={`${Math.floor(t) === c.t ? 'agora' : ''}${c.aplicado ? ' feito' : ''}`} onClick={() => setT(c.t)}>
              <Icone nome="comentario" className="bolha" />
              <span><b>{tempo(c.t)}</b><small>{c.texto}</small></span>
              <button className={`circulo${c.aplicado ? ' feito' : ''}`} title={c.aplicado ? 'Aplicado' : 'Pendente'}
                onClick={(e) => { e.stopPropagation(); setComs((cs) => cs.map((x, j) => (j === i ? { ...x, aplicado: !x.aplicado } : x))) }}>
                <Icone nome="check" />
              </button>
            </li>
          ))}
        </ul>
        <input className="campo" value={texto} onChange={(e) => setTexto(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && comentar()}
          placeholder={`Comentar em ${tempo(t)}… @ para mídia`} />
        <button className="btn-preto comentar" onClick={comentar}>Comentar</button>
      </section>

      <section className="painel p-tempo" data-surge>
        <div className="rotulos">{FAIXAS.map((f) => <span key={f}>{f}</span>)}</div>
        <div className="pista" onClick={buscar}>
          <div className="regua">{marcas.map((m) => <span key={m} style={{ left: pct(m) }}>{tempo(m)}</span>)}<span className="fim">{tempo(p.duracao)}</span></div>
          <div className="faixa f-coms">{coms.map((c, i) => <span key={i} className={`marco${c.aplicado ? ' feito' : ''}`} style={{ left: pct(c.t) }} title={c.texto}><Icone nome="comentario" /></span>)}</div>
          <div className="faixa f-cenas">
            {p.cenas.map((c) => (
              <span key={c.n} className={`seg${c.n === atual.n ? ' ativo' : ''}`} style={{ left: pct(c.inicio), width: `calc(${pct(c.fim - c.inicio)} - 4px)` }}>{c.n}</span>
            ))}
          </div>
          <div className="faixa f-onda"><svg viewBox="0 0 260 20" preserveAspectRatio="none">{fala.map((v, i) => <rect key={i} x={i + 0.2} y={10 - v * 9} width={0.55} height={v * 18} />)}</svg></div>
          <div className="faixa f-sons">{[3, 19, 25, 40, 47, 61, 70].map((s) => <i key={s} style={{ left: pct(s) }} />)}</div>
          <div className="faixa f-onda fraca"><svg viewBox="0 0 260 20" preserveAspectRatio="none">{trilha.map((v, i) => <rect key={i} x={i + 0.2} y={10 - v * 7} width={0.55} height={v * 14} />)}</svg></div>
          <div className="agulha" style={{ left: pct(t) }} />
        </div>
      </section>
    </div>
  )
}
