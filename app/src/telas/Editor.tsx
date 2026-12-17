import { useState, type CSSProperties } from 'react'
import Icone from '../Icone'
import { exemplo, tempo } from '../exemplo'

// A tela do Editor (spec §4), ainda sobre o projeto de exemplo: a casca visual, sem vídeo nem servidor.
const ABAS = ['Cena', 'Comentários', 'Banco', 'Áudio'] as const
const OPCOES = [['Recomendada', 'op1'], ['Alternativa 1', 'op2'], ['Alternativa 2', 'op3']]
const pct = (t: number) => `${(t / exemplo.duracao) * 100}%`

function Deslizante({ rotulo, inicial }: { rotulo: string; inicial: number }) {
  const [v, setV] = useState(inicial)
  return <div className="linha"><label>{rotulo}</label><input type="range" value={v} onChange={(e) => setV(+e.target.value)} style={{ '--v': `${v}%` } as CSSProperties} /></div>
}

export default function Editor() {
  const [t, setT] = useState(22)
  const [aba, setAba] = useState<(typeof ABAS)[number]>('Cena')
  const [opcao, setOpcao] = useState(0)
  const p = exemplo
  const atual = p.cenas.find((c) => t >= c.inicio && t < c.fim) ?? p.cenas[p.cenas.length - 1]
  const comComentario = (n: number) => p.comentarios.some((c) => p.cenas[n - 1].inicio <= c.t && c.t < p.cenas[n - 1].fim)
  return (
    <main className="pagina">
      <header className="topo">
        <div>
          <h1>{p.nome} <em>revisão</em></h1>
          <div className="chips">
            <span className="chip"><Icone nome="formato" />{p.formato}</span>
            <span className="chip"><Icone nome="versao" />{p.versao}</span>
            <span className="chip"><Icone nome="cenas" />{p.cenas.length} cenas</span>
            <span className="chip"><Icone nome="relogio" />{tempo(p.duracao)}</span>
          </div>
        </div>
        <div className="acoes">
          <span className="selo neutro">projeto de exemplo</span>
          <button className="btn" disabled><Icone nome="desfazer" />Desfazer</button>
          <button className="btn" disabled><Icone nome="exportar" />Exportar</button>
        </div>
      </header>

      <div className="editor">
        <section className="painel p-cenas">
          <h2>Cenas ({p.cenas.length})</h2>
          <ul className="cenas">
            {p.cenas.map((c) => (
              <li key={c.n} className={`cena${c.n === atual.n ? ' ativa' : ''}`} onClick={() => setT(c.inicio)}>
                <span className="cena-n">{comComentario(c.n) && <i className="ponto" />}{c.n}</span>
                <img className="cena-th" src={c.miniatura} alt="" />
                <div className="cena-tx"><span className="pil">{c.disposicao}</span><p>{c.fala}</p></div>
              </li>
            ))}
          </ul>
        </section>

        <section className="previa">
          <div className="quadro"><img src="/exemplo/previa.png" alt="Prévia" /></div>
          <div className="controles">
            <button className="ctl" aria-label="Tocar"><Icone nome="tocar" /></button>
            <button className="ctl" aria-label="Volume"><Icone nome="volume" /></button>
            <span className="tempo"><b>{tempo(t)}</b> / {tempo(p.duracao)}</span>
            <button className="ctl" aria-label="Tela cheia"><Icone nome="cheia" /></button>
          </div>
        </section>

        <section className="painel p-cena">
          <div className="abas">
            {ABAS.map((a) => <button key={a} className={`aba${aba === a ? ' ativa' : ''}`} onClick={() => setAba(a)}>{a}{a === 'Comentários' && <span className="conta">{p.comentarios.length}</span>}</button>)}
          </div>
          {aba === 'Cena' && (
            <div className="folha">
              <h3>#{atual.n} · {atual.disposicao}{atual.tipo && ` · ${atual.tipo}`}</h3>
              <div className="opcoes">
                {OPCOES.map(([rotulo, img], i) => <button key={rotulo} className={`opcao${opcao === i ? ' ativa' : ''}`} onClick={() => setOpcao(i)}><img src={`/exemplo/${img}.png`} alt="" /><span>{rotulo}</span></button>)}
              </div>
              <h3>Encaixe</h3>
              <div className="linha"><label>Disposição</label><span className="pil escura">{atual.disposicao}</span><Icone nome="seta" className="fim" /></div>
              <div className="linha"><label>Preset</label><span className="pil escura">PRE-07 Vitrine</span><Icone nome="seta" className="fim" /></div>
              <Deslizante rotulo="Posição do ator" inicial={28} />
              <Deslizante rotulo="Tamanho do ator" inicial={60} />
              <div className="linha fio"><b>Transição</b><span>Corte seco</span><Icone nome="seta" className="fim" /></div>
              <div className="linha fio"><b>Som</b><span>clique</span><Icone nome="seta" className="fim" /></div>
            </div>
          )}
          {aba === 'Comentários' && (
            <div className="folha">
              <ul className="notas">{p.comentarios.map((c) => <li key={c.t} onClick={() => setT(c.t)}><b>{tempo(c.t)}</b><p>{c.texto}</p></li>)}</ul>
              <input className="campo" placeholder="Comente… use @ para mídia" />
            </div>
          )}
          {aba === 'Banco' && <div className="folha"><label className="busca"><Icone nome="busca" /><input placeholder="Buscar no banco…" /></label></div>}
          {aba === 'Áudio' && <div className="folha"><Deslizante rotulo="Voz" inicial={80} /><Deslizante rotulo="Trilha" inicial={35} /><Deslizante rotulo="Sons" inicial={55} /></div>}
        </section>

        <section className="painel p-tempo">
          <div className="regua">{[0, 10, 20, 30, 40, 50, 60, 70, p.duracao].map((s) => <span key={s} style={{ left: pct(s) }}>{tempo(s)}</span>)}</div>
          <div className="trilha t-com"><span className="rot">Comentários</span><div className="faixa">
            {p.comentarios.map((c) => <div key={c.t} className="nota" style={{ left: pct(c.t) }} onClick={() => setT(c.t)}><span><b>{tempo(c.t)}</b>{c.texto}</span></div>)}
          </div></div>
          <div className="trilha"><span className="rot">Cenas</span><div className="faixa">
            {p.cenas.map((c) => <div key={c.n} className={`seg${c.n === atual.n ? ' ativa' : ''}`} style={{ left: pct(c.inicio), width: `calc(${pct(c.fim - c.inicio)} - 2px)` }} onClick={() => setT(c.inicio)}>{c.n}</div>)}
          </div></div>
          <div className="trilha"><span className="rot">Sons</span><div className="faixa" /></div>
          <div className="trilha"><span className="rot">Trilha</span><div className="faixa"><div className="traco cheia" style={{ left: 0, width: '100%' }} /></div></div>
          <div className="trilha"><span className="rot">Legenda</span><div className="faixa" /></div>
          <div className="agulha" style={{ left: `calc(138px + (100% - 168px) * ${t / p.duracao})` }} />
        </section>
      </div>
    </main>
  )
}
