import { useState } from 'react'
import Icone from '../Icone'
import { exemplo, tempo } from '../exemplo'

// A tela do Editor (spec §4), no desenho da A2 (EDT-032), ainda sobre o projeto de exemplo: sem vídeo nem servidor.
// Laranja = o momento (a cena atual); verde = a escolha (o encaixe e as opções da cena).
const OPCOES = [['Recomendada', 'op1'], ['Alternativa 1', 'op2'], ['Alternativa 2', 'op3']]
const FAIXAS = ['Cenas', 'Sons', 'Trilha', 'Legenda']
const MIN = 54, MAX = 76

export default function Editor() {
  const p = exemplo
  const [t, setT] = useState(22)
  const [opcao, setOpcao] = useState(0)
  const [faixa, setFaixa] = useState(0)
  const atual = p.cenas.find((c) => t >= c.inicio && t < c.fim) ?? p.cenas[p.cenas.length - 1]
  const comentariosDa = (n: number) => p.comentarios.filter((c) => p.cenas[n - 1].inicio <= c.t && c.t < p.cenas[n - 1].fim)
  const durs = p.cenas.map((c) => c.fim - c.inicio)
  const [dmin, dmax] = [Math.min(...durs), Math.max(...durs)]
  const altura = (d: number) => Math.round(MIN + ((d - dmin) / (dmax - dmin || 1)) * (MAX - MIN))
  const feitos = Math.round((atual.n / p.cenas.length) * 10)
  return (
    <main className="pagina">
      <div className="editor">
        <header className="e-topo">
          <p className="trilha-nav" data-surge>Projetos / {p.nome}</p>
          <h1 data-surge>{p.nome} <em>revisão</em></h1>
          <div className="stats" data-surge>
            {[['formato', 'Formato', p.formato], ['versao', 'Versão', p.versao], ['cenas', 'Cenas', String(p.cenas.length)], ['relogio', 'Duração', tempo(p.duracao)]].map(([ic, l, v]) => (
              <div key={l} className="stat"><span className="stat-ic"><Icone nome={ic} /></span><span><small>{l}</small><b>{v}</b></span></div>
            ))}
          </div>
        </header>

        <section className="card laranja" data-surge>
          <div className="card-topo"><span>Cena atual</span><span className="tag">projeto de exemplo</span></div>
          <p className="numero"><b>{atual.n}</b><span>/ {p.cenas.length}</span></p>
          <p className="frase">{atual.fala}</p>
          <div className="tracos">{Array.from({ length: 10 }, (_, i) => <i key={i} className={i < feitos ? 'feito' : ''} />)}</div>
        </section>

        <section className="painel p-cenas" data-surge>
          <h2>Cenas</h2>
          <p className="sub">{p.cenas.length} cenas · {tempo(p.duracao)}</p>
          <ul className="cenas">
            {p.cenas.map((c) => {
              const n = comentariosDa(c.n).length
              return (
                <li key={c.n} className={`cena${c.n === atual.n ? ' ativa' : ''}`} onClick={() => setT(c.inicio)}>
                  <span className="num">{c.n}</span>
                  <span className="cena-tx"><b>{c.fala}</b><small>{c.disposicao}{c.tipo && ` · ${c.tipo}`} · {Math.round(c.fim - c.inicio)} s</small></span>
                  {n > 0 && <span className="flag"><i className="ponto" />{n} comentário{n > 1 ? 's' : ''}</span>}
                </li>
              )
            })}
          </ul>
        </section>

        <section className="previa" data-surge>
          <div className="quadro"><img src="/exemplo/previa.png" alt="Prévia" /></div>
          <div className="controles">
            <button className="ctl" aria-label="Tocar"><Icone nome="tocar" /></button>
            <button className="ctl" aria-label="Volume"><Icone nome="volume" /></button>
            <span className="tempo">{tempo(t)} / {tempo(p.duracao)}</span>
            <button className="ctl" aria-label="Tela cheia"><Icone nome="cheia" /></button>
          </div>
        </section>

        <section className="card verde" data-surge>
          <div className="card-topo"><h2>Encaixe</h2><span className="tag">#{atual.n} · {atual.tipo || 'ator'}</span></div>
          <div className="opcoes">
            {OPCOES.map(([rotulo, img], i) => (
              <button key={rotulo} className={`opcao${opcao === i ? ' ativa' : ''}`} onClick={() => setOpcao(i)}>
                <span className="miniatura"><img src={`/exemplo/${img}.png`} alt="" /><i className="marcado"><Icone nome="check" /></i></span>
                <span className="rot">{rotulo}</span>
              </button>
            ))}
          </div>
          <div className="ajustes">
            <div className="ajuste"><Icone nome="layout" /><span>Disposição</span><b>{atual.disposicao}</b></div>
            <div className="ajuste"><Icone nome="ajuste" /><span>Preset</span><b>PRE-07 Vitrine</b></div>
          </div>
        </section>

        <section className="painel p-com" data-surge>
          <h2>Comentários</h2>
          <ul className="coms">
            {p.comentarios.map((c) => (
              <li key={c.t} className={Math.round(t) === c.t ? 'ativo' : ''} onClick={() => setT(c.t)}>
                <Icone nome="comentario" className="bolha" /><span><b>{tempo(c.t)}</b><small>{c.texto}</small></span>
              </li>
            ))}
          </ul>
          <input className="campo" placeholder="Comente… @ para mídia" />
        </section>

        <section className="painel p-tempo" data-surge>
          <h2>Linha do tempo</h2>
          <div className="seg-ctl">{FAIXAS.map((f, i) => <button key={f} className={faixa === i ? 'ativo' : ''} onClick={() => setFaixa(i)}>{f}</button>)}</div>
          <div className="barras">
            {p.cenas.map((c, i) => {
              const h = altura(c.fim - c.inicio)
              const com = comentariosDa(c.n)[0]
              return (
                <div key={c.n} className={`barra${c.n === atual.n ? ' ativa' : ''}`} style={{ left: `${(i / (p.cenas.length - 1)) * 100}%`, height: h }} onClick={() => setT(c.inicio)}>
                  {com && (
                    <span className="marco" style={{ bottom: `calc(100% + ${MAX - h + 8}px)`, ['--fio' as string]: `${MAX - h + 19}px` }}>
                      <Icone nome="comentario" className="bolha" /><b>{tempo(com.t)}</b><small>{com.texto}</small>
                    </span>
                  )}
                  <i /><small>{c.n}</small>
                </div>
              )
            })}
          </div>
        </section>
      </div>
    </main>
  )
}
