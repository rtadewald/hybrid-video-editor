import { useEffect, useMemo, useRef, useState } from 'react'
import Icone from '../Icone'
import { exemplo, tempo, dois, type Comentario } from '../exemplo'

// A tela do Editor (spec §4) no desenho da EDT-062, ainda sobre o projeto de exemplo (sem vídeo nem servidor).
// Ordem do olhar: a prévia no centro; à direita, a cena atual (as opções e o encaixe) e os comentários; embaixo, a
// linha do tempo. A lateral é a navegação de dentro do projeto: o trilho troca o que a lista mostra.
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
  return (
    <div className={`editor${lista ? '' : ' sem-lista'}`}>
      <aside className="trilho" data-surge>
        {VISTAS.map(([id, rotulo, ic]) => (
          <button key={id} className={vista === id && lista ? 'ativo' : ''} title={rotulo} onClick={() => { setVista(id); setLista(true) }}><Icone nome={ic} /></button>
        ))}
        <button className="recolher" title={lista ? 'Recolher a lista' : 'Abrir a lista'} onClick={() => setLista((v) => !v)}><Icone nome="recolher" /></button>
      </aside>

      {lista && (
        <section className="bloco p-lista" data-surge>
          <h2>{VISTAS.find(([id]) => id === vista)?.[1]} <span>{vista === 'audio' || vista === 'ajustes' ? '' : itens.length}</span></h2>
          {vista === 'audio' || vista === 'ajustes' ? (
            <ul className="campos">
              {(vista === 'audio'
                ? [['Trilha', 'Calma · TRI-04'], ['Volume da trilha', '−18 dB'], ['Sons de apoio', '6 cliques · 2 whooshes'], ['Voz', 'limpa']]
                : [['Formato', p.formato], ['Look', 'LUT neutra'], ['Legenda', 'Inter · 2 linhas'], ['Versão', p.versao]]
              ).map(([k, v]) => <li key={k} className="campo-linha"><span>{k}</span><b>{v}</b><Icone nome="seta" /></li>)}
            </ul>
          ) : (
            <ul className="cenas">
              {itens.map((c) => (
                <li key={c.n} className={`linha-cena${c.n === atual.n ? ' ativa' : ''}`} onClick={() => setT(c.inicio)}>
                  <span className="num">{dois(c.n)}</span>
                  <span className="tx">{c.disposicao} · {vista === 'inserts' ? c.insert : c.titulo}</span>
                  <span className="dur">{tempo(c.fim - c.inicio)}</span>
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
          <div className="velocidades">
            {VELOCIDADES.map((v) => <button key={v} className={vel === v ? 'ativo' : ''} onClick={() => setVel(v)}>{String(v).replace('.', ',')}×</button>)}
          </div>
        </div>
      </section>

      <div className="p-direita">
        <section className="bloco p-cena" data-surge>
          <h2>Cena {dois(atual.n)} <span>· {atual.disposicao}{atual.insert && ` · ${atual.insert}`}</span></h2>
          <div className="opcoes">
            {OPCOES.map(([rotulo, d], i) => (
              <button key={rotulo} className={`opcao${opcao === i ? ' ativa' : ''}`} onClick={() => setOpcao(i)}>
                <span className={`diagrama ${d}`}><i /><i /><i />{opcao === i && <b className="marcado"><Icone nome="check" /></b>}</span>
                <span className="rot">{rotulo}</span>
              </button>
            ))}
          </div>
          <div className="campos">
            <button className="campo-linha"><span>Disposição</span><b>{atual.disposicao}</b><Icone nome="seta" /></button>
            <button className="campo-linha"><span>Preset</span><b>{atual.preset}</b><Icone nome="seta" /></button>
          </div>
        </section>

        <section className="bloco p-coms" data-surge>
          <ul className="coms">
            {coms.map((c, i) => (
              <li key={`${c.t}-${i}`} className={Math.floor(t) === c.t ? 'agora' : ''} onClick={() => setT(c.t)}>
                <b>{tempo(c.t)}</b><span>{c.texto}</span><small>{c.aplicado ? 'aplicado' : 'pendente'}</small>
                <button className={`circulo${c.aplicado ? ' feito' : ''}`} aria-label="Marcar aplicado"
                  onClick={(e) => { e.stopPropagation(); setComs((cs) => cs.map((x, j) => (j === i ? { ...x, aplicado: !x.aplicado } : x))) }}>
                  {c.aplicado && <Icone nome="check" />}
                </button>
              </li>
            ))}
          </ul>
          <div className="progresso">
            <small>{aplicados} de {coms.length} aplicados</small>
            <div className="tracos">{coms.map((c, i) => <i key={i} className={c.aplicado ? 'feito' : ''} />)}</div>
          </div>
          <label className="caixa">
            <input value={texto} onChange={(e) => setTexto(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && comentar()}
              placeholder={`Comentar em ${tempo(t)} — o que mudar aqui? @ mídia`} />
            <Icone nome="emoji" />
          </label>
          <button className="btn-branco comentar" onClick={comentar}>Comentar</button>
        </section>
      </div>

      <section className="p-tempo" data-surge>
        <div className="rotulos">{FAIXAS.map((f) => <span key={f}>{f}</span>)}</div>
        <div className="pista" onClick={buscar}>
          <div className="regua">{marcas.map((m) => <span key={m} style={{ left: pct(m) }}>{tempo(m)}</span>)}<span className="fim">{tempo(p.duracao)}</span></div>
          <div className="faixa f-coms">{coms.map((c, i) => <span key={i} className={`marco${c.aplicado ? ' feito' : ''}`} style={{ left: pct(c.t) }} title={c.texto}><Icone nome="comentario" /></span>)}</div>
          <div className="faixa f-cenas">
            {p.cenas.map((c) => (
              <span key={c.n} className={`seg${c.n === atual.n ? ' ativo' : ''}`} style={{ left: pct(c.inicio), width: `calc(${pct(c.fim - c.inicio)} - 4px)` }}>{dois(c.n)}</span>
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
