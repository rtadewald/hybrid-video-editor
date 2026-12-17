import { useMemo, useState } from 'react'
import Icone from '../Icone'
import { useApi } from '../api'
import { dois, palavraEm, tempo, useProjeto, type Cena } from '../projeto'
import { Previa } from '../previa/Previa'
import type { BibliotecaPrevia, ProjetoApi } from '../previa/tipos'
import './editor.css'

// A tela do Editor (spec §4) sobre o projeto aberto (servidor/api.md). Ordem do olhar: a prévia; à direita, o cartão
// laranja (o momento: a cena atual) e o verde (a escolha: as opções e o encaixe); depois os comentários; embaixo, a
// linha do tempo. Tudo o que o criador muda vira um comando do motor (o mesmo `ed` do Claude, com autor "criador").
const VISTAS = [['cenas', 'Cenas', 'cenas-v'], ['inserts', 'Inserts', 'camadas'], ['audio', 'Áudio', 'musica'], ['ajustes', 'Ajustes', 'engrenagem']] as const
const VELOCIDADES = [0.5, 1, 1.5, 2]
const FAIXAS = ['Comentários', 'Cenas', 'Fala', 'Sons', 'Trilha']
const DIAGRAMA: Record<string, string> = {
  'full-ator': 'dfull', 'dividida-50-50': 'd5050', 'dividida-70-30': 'd7030', caixa: 'dcaixa', canto: 'dcanto',
  'insert-tela-cheia': 'dcheia', 'motion-tela-cheia': 'dcheia', comentario: 'dcaixa',
}
type Disposicao = { id: string; nome: string; aceita: string[] }
type Catalogo = { formatos: Record<string, { disposicoes: Disposicao[] }>; tipos_de_insert: { id: string; nome: string }[] }
type Midia = { codigo: string; nome: string; miniatura?: string }
type Preset = { codigo: string; nome: string }

export default function Editor({ slug }: { slug?: string | null }) {
  const pj = useProjeto(slug ?? null)
  const catalogo = useApi<Catalogo>('catalogo').dados
  const banco = useApi<Midia[]>('banco').dados
  const presets = useApi<Preset[]>('presets').dados
  const motions = useApi<BibliotecaPrevia['motions']>('motions').dados
  const sonsBib = useApi<BibliotecaPrevia['sons']>('sons').dados
  const [t, setT] = useState(0)
  const [tocando, setTocando] = useState(false)
  const [vel, setVel] = useState(1)
  const [vista, setVista] = useState<string>('cenas')
  const [lista, setLista] = useState(true)
  const [menu, setMenu] = useState<'disposicao' | 'preset' | null>(null)
  const [texto, setTexto] = useState('')
  const [anexos, setAnexos] = useState<{ nome: string; dados: string }[]>([])

  const d = pj.dados
  const duracao = d?.duracao ?? 0

  const disps = useMemo(() => Object.fromEntries((catalogo?.formatos[d?.projeto.formato ?? '9:16']?.disposicoes ?? []).map((x) => [x.id, x])), [catalogo, d?.projeto.formato])
  const tipos = useMemo(() => Object.fromEntries((catalogo?.tipos_de_insert ?? []).map((x) => [x.id, x.nome])), [catalogo])
  const nomePreset = useMemo(() => Object.fromEntries((presets ?? []).map((x) => [x.codigo, x.nome])), [presets])
  const iniDe = useMemo(() => Object.fromEntries((d?.palavras ?? []).map((w) => [w.id, w.ini])), [d?.palavras])

  if (!slug) return <div className="editor-vazio painel" data-surge><h2>Nenhum projeto aberto</h2><p className="sub">Abra um projeto em <a href="#projetos">Projetos</a>.</p></div>
  if (!d) return <div className="editor-vazio painel" data-surge><h2>{pj.erro ? 'Não deu para abrir o projeto' : 'Abrindo…'}</h2>{pj.erro && <p className="sub">{pj.erro}</p>}</div>

  const cenas = d.cenas
  const atual: Cena | undefined = cenas.find((c) => t >= c.ini && t < c.fim) ?? cenas[cenas.length - 1]
  const travado = !!d.trava
  const pct = (s: number) => `${(s / (duracao || 1)) * 100}%`
  const marcas = Array.from({ length: Math.floor(duracao / 5) + 1 }, (_, i) => i * 5).filter((m) => m < duracao - 3)
  const coms = [...d.comentarios].sort((a, b) => a.t - b.t)
  const resolvidos = coms.filter((c) => c.resolvido).length
  const nomeDisp = (id?: string | null) => (id ? disps[id]?.nome ?? id : '')
  const ef = atual?.efetiva ?? atual
  const presetAtual = atual?.encaixe.preset ?? atual?.encaixe_linha?.padrao ?? null
  const versao = d.versoes.length ? `v${d.versoes[d.versoes.length - 1]}` : 'sem versão'

  const cmd = (args: (string | number)[]) => { setMenu(null); if (!travado) pj.comando(args) }
  const comentar = () => {
    if (!texto.trim() || !d.palavras.length) return
    const midias = [...texto.matchAll(/@(BAN-[\w.]+)/g)].map((m) => m[1])
    pj.comentar({ palavra: palavraEm(d.palavras, t).id, texto: texto.trim(), midias, anexos })
    setTexto(''); setAnexos([])
  }
  const colar = (e: React.ClipboardEvent) => {
    for (const f of [...e.clipboardData.files].filter((x) => x.type.startsWith('image/'))) {
      e.preventDefault()
      const r = new FileReader()
      r.onload = () => setAnexos((a) => [...a, { nome: f.name || 'print.png', dados: String(r.result).split(',')[1] }])
      r.readAsDataURL(f)
    }
  }
  const arroba = /@([\w-]*)$/.exec(texto)
  const sugestoes = arroba && banco ? banco.filter((m) => `${m.codigo} ${m.nome}`.toLowerCase().includes(arroba[1].toLowerCase())).slice(0, 6) : []
  const buscar = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    setT(Math.max(0, Math.min(duracao, ((e.clientX - r.left) / r.width) * duracao)))
  }

  const itens = vista === 'inserts' ? cenas.filter((c) => c.tipo) : cenas
  const feitos = atual ? Math.round((atual.n / cenas.length) * 10) : 0
  const sons = cenas.flatMap((c) => c.enriquecimento.sons.map((s) => ({ ...s, t: iniDe[s.palavra] })).filter((s) => s.t != null))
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
          <p className="sub">{vista === 'cenas' ? `${cenas.length} cenas · ${tempo(duracao)}` : vista === 'inserts' ? `${itens.length} cenas com insert` : vista === 'audio' ? 'trilha, sons e voz' : 'o projeto todo'}</p>
          {vista === 'audio' || vista === 'ajustes' ? (
            <ul className="cenas">
              {(vista === 'audio'
                ? [['Trilha', d.projeto.audio?.fundo ?? 'sem trilha'], ['Sons de apoio', `${sons.length}`], ['Voz', 'limpa']]
                : [['Formato', d.projeto.formato], ['Estado', d.projeto.estado], ['Legenda', d.projeto.legenda?.ligada ? 'ligada' : 'desligada'], ['Versão', versao]]
              ).map(([k, v]) => <li key={k} className="linha-cena"><span className="cena-tx"><b>{v}</b><small>{k}</small></span></li>)}
            </ul>
          ) : (
            <ul className="cenas">
              {itens.map((c) => (
                <li key={c.n} className={`linha-cena${c.n === atual?.n ? ' ativa' : ''}`} onClick={() => setT(c.ini + 0.01)}>
                  <span className="num">{c.n}</span>
                  <span className="cena-tx"><b>{c.fala}</b><small>{nomeDisp(c.efetiva?.disposicao ?? c.disposicao)}{c.tipo && ` · ${tipos[c.efetiva?.tipo ?? c.tipo] ?? c.tipo}`} · {tempo(c.fim - c.ini)}</small></span>
                  {c.autor === 'criador' && <i className="sua" title="Mudada por você" />}
                  {coms.some((x) => !x.resolvido && x.t >= c.ini && x.t < c.fim) && <i className="ponto" title="Comentário pendente" />}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section className="p-previa" data-surge>
        <div className="quadro">
          {presets && motions && sonsBib
            ? <Previa dados={d as unknown as ProjetoApi} biblioteca={{ presets, motions, sons: sonsBib } as unknown as BibliotecaPrevia}
                t={t} tocando={tocando} velocidade={vel} onTempo={setT} onFim={() => setTocando(false)} />
            : <div className="quadro-vazio">Carregando a prévia…</div>}
        </div>
        <div className="transporte">
          <button className="tocar" aria-label={tocando ? 'Pausar' : 'Tocar'} onClick={() => { if (t >= duracao) setT(0); setTocando((v) => !v) }}>
            {tocando ? <span className="pausa"><i /><i /></span> : <Icone nome="tocar" />}
          </button>
          <span className="relogio">{tempo(t, true)} <small>/ {tempo(duracao, true)}</small></span>
          <div className="seg-ctl">
            {VELOCIDADES.map((v) => <button key={v} className={vel === v ? 'ativo' : ''} onClick={() => setVel(v)}>{String(v).replace('.', ',')}×</button>)}
          </div>
          <button className="icone-btn" title="Desfazer" disabled={travado || !d.historico} onClick={() => pj.desfazer()}><Icone nome="desfazer" /></button>
          {d.versoes.length > 0 && (
            <select className="versoes" value="" onChange={(e) => e.target.value && pj.voltarVersao(Number(e.target.value))} disabled={travado} title="Voltar a uma versão">
              <option value="">{versao}</option>
              {[...d.versoes].reverse().map((n) => <option key={n} value={n}>voltar à v{n}</option>)}
            </select>
          )}
        </div>
        {pj.erro && <p className="aviso" onClick={pj.limparErro}>{pj.erro}</p>}
      </section>

      <div className="p-direita">
        <section className="card laranja" data-surge>
          <div className="card-topo"><span>{travado ? 'Claude editando' : 'Cena atual'}</span><span className="tag">{nomeDisp(ef?.disposicao)}</span></div>
          <p className="numero"><b>{dois(atual?.n ?? 0)}</b><span>/ {cenas.length}</span></p>
          <p className="frase">{atual?.fala}</p>
          <div className="tracos">{Array.from({ length: 10 }, (_, i) => <i key={i} className={i < feitos ? 'feito' : ''} />)}</div>
        </section>

        <section className="card verde" data-surge>
          <div className="card-topo"><h2>Encaixe</h2><span className="tag">{ef?.tipo ? tipos[ef.tipo] ?? ef.tipo : 'só o ator'}</span></div>
          {atual && atual.opcoes.length > 0 ? (
            <div className="opcoes">
              {atual.opcoes.map((o, i) => {
                const info = atual.opcoes_info?.[i]
                const mini = info?.midias[0]?.miniatura
                return (
                  <button key={i} className={`opcao${atual.escolhida === i ? ' ativa' : ''}`} disabled={travado}
                    title={info?.midias.map((m) => `${m.codigo} · ${m.nome}`).join('\n') || info?.motion?.nome || o.aparece || ''}
                    onClick={() => atual.escolhida !== i && cmd(['cena', atual.n, 'opcao', i + 1])}>
                    <span className="miniatura">
                      {mini ? <img src={mini} alt="" /> : <span className={`diagrama ${DIAGRAMA[o.disposicao ?? atual.disposicao] ?? 'dcheia'}`}><i /><i /><i /></span>}
                      <b className="marcado"><Icone nome="check" /></b>
                    </span>
                    <span className="rot">{i === 0 ? 'Recomendada' : `Alternativa ${i}`}</span>
                  </button>
                )
              })}
            </div>
          ) : <p className="sem-opcao">{atual?.tipo ? 'Esperando a mídia' : 'Esta cena é só o ator.'}</p>}
          <div className="ajustes">
            <button className="ajuste" disabled={travado} onClick={() => setMenu(menu === 'disposicao' ? null : 'disposicao')}><Icone nome="layout" /><span>Disposição</span><b>{nomeDisp(atual?.disposicao)}</b></button>
            <button className="ajuste" disabled={travado || !atual?.tipo} onClick={() => setMenu(menu === 'preset' ? null : 'preset')}><Icone nome="ajuste" /><span>Preset</span><b>{presetAtual ? nomePreset[presetAtual] ?? presetAtual : 'padrão'}</b></button>
          </div>
          {menu && atual && (
            <ul className="menu" onMouseLeave={() => setMenu(null)}>
              {menu === 'disposicao'
                ? Object.values(disps).map((x) => <li key={x.id} className={x.id === atual.disposicao ? 'ativo' : ''} onClick={() => cmd(['cena', atual.n, 'disposicao', x.id])}>{x.nome}</li>)
                : [<li key="padrao" className={!atual.encaixe.preset ? 'ativo' : ''} onClick={() => cmd(['cena', atual.n, 'preset', 'padrao'])}>Padrão da tabela</li>,
                   ...(atual.encaixe_linha?.permitidos ?? (presets ?? []).map((x) => x.codigo)).map((c) => (
                     <li key={c} className={c === atual.encaixe.preset ? 'ativo' : ''} onClick={() => cmd(['cena', atual.n, 'preset', c])}>{c} · {nomePreset[c] ?? ''}</li>))]}
            </ul>
          )}
        </section>
      </div>

      <section className="painel p-coms" data-surge>
        <h2>Comentários</h2>
        <p className="sub">{resolvidos} de {coms.length} aplicados · {versao}</p>
        <ul className="coms">
          {coms.map((c) => (
            <li key={c.id} className={`${Math.abs(t - c.t) < 0.5 ? 'agora' : ''}${c.resolvido ? ' feito' : ''}`} onClick={() => setT(c.t)}>
              <Icone nome="comentario" className="bolha" />
              <span><b>{tempo(c.t)}{c.anexos.length > 0 && <em className="clipe"> · {c.anexos.length} print{c.anexos.length > 1 ? 's' : ''}</em>}</b><small>{c.texto}</small></span>
              <button className={`circulo${c.resolvido ? ' feito' : ''}`} title={c.resolvido ? 'Aplicado' : 'Pendente'}
                onClick={(e) => { e.stopPropagation(); pj.mudarComentario(c.id, { resolvido: !c.resolvido }) }}>
                <Icone nome="check" />
              </button>
            </li>
          ))}
        </ul>
        <div className="escrever">
          {sugestoes.length > 0 && (
            <ul className="menu acima">
              {sugestoes.map((m) => <li key={m.codigo} onClick={() => setTexto(texto.replace(/@[\w-]*$/, `@${m.codigo} `))}><b>{m.codigo}</b> {m.nome}</li>)}
            </ul>
          )}
          <input className="campo" value={texto} onChange={(e) => setTexto(e.target.value)} onPaste={colar}
            onKeyDown={(e) => e.key === 'Enter' && !sugestoes.length && comentar()}
            placeholder={`Comentar em ${tempo(t)}… @ para mídia, cole um print`} />
        </div>
        {anexos.length > 0 && <p className="anexos"><Icone nome="anexo" /> {anexos.length} print{anexos.length > 1 ? 's' : ''} <button onClick={() => setAnexos([])}>tirar</button></p>}
        <button className="btn-preto comentar" onClick={comentar}>Comentar</button>
      </section>

      <section className="painel p-tempo" data-surge>
        <div className="rotulos">{FAIXAS.map((f) => <span key={f}>{f}</span>)}</div>
        <div className="pista" onClick={buscar}>
          <div className="regua">{marcas.map((m) => <span key={m} style={{ left: pct(m) }}>{tempo(m)}</span>)}<span className="fim">{tempo(duracao)}</span></div>
          <div className="faixa f-coms">{coms.map((c) => <span key={c.id} className={`marco${c.resolvido ? ' feito' : ''}`} style={{ left: pct(c.t) }} title={c.texto}><Icone nome="comentario" /></span>)}</div>
          <div className="faixa f-cenas">
            {cenas.map((c) => (
              <span key={c.n} className={`seg${c.n === atual?.n ? ' ativo' : ''}${c.tipo ? ' com-insert' : ''}`} style={{ left: pct(c.ini), width: `calc(${pct(c.fim - c.ini)} - 4px)` }}>{c.n}</span>
            ))}
          </div>
          <div className="faixa f-onda">
            <svg viewBox={`0 0 ${duracao || 1} 20`} preserveAspectRatio="none">
              {d.palavras.map((w) => <rect key={w.id} x={w.ini} y={4} width={Math.max(0.02, w.fim - w.ini - 0.03)} height={12} rx={0.05} />)}
            </svg>
          </div>
          <div className="faixa f-sons">{sons.map((s, i) => <i key={i} style={{ left: pct(s.t) }} title={s.som} />)}</div>
          <div className="faixa f-onda fraca">{d.projeto.audio?.fundo && <span className="trilha-faixa">{d.projeto.audio.fundo}</span>}</div>
          <div className="agulha" style={{ left: pct(t) }} />
        </div>
      </section>
    </div>
  )
}
