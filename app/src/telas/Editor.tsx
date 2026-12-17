import { useEffect, useRef, useState } from 'react'
import Icone from '../Icone'
import { useApi } from '../api'
import { emCampo, palavraEm, tempo, useProjeto, useVivo, type Cena, type PalavraBruta } from '../projeto'
import { Previa } from '../previa/Previa'
import type { BibliotecaPrevia, ProjetoApi } from '../previa/tipos'
import './editor.css'

// A tela do Editor (spec §4) sobre o projeto aberto (servidor/api.md). Em cima, as etapas da edição em abas (as do 18:
// o pré-processamento, a direção, os inserts, as transições, o áudio e a legenda), o desfazer, as versões e o Exportar.
// No meio, o vídeo à esquerda (com o seu controle) e, à direita, o painel da cena sob a agulha em três colunas: as duas
// da etapa (nos Inserts, as Opções e o Encaixe) e os Comentários. Embaixo, a linha do tempo com os atalhos. Tudo o que
// o criador muda vira um comando do motor (o mesmo `ed` do Claude, com autor "criador"). Laranja = onde se está (a
// etapa, a cena, a palavra, a agulha); verde = o que está escolhido ou feito (a opção, o comentário aplicado, o que
// você mudou).
const ETAPAS = [
  ['transcricao', 'Transcrição', 'chat'], ['cortes', 'Cortes', 'corte'], ['ajuste', 'Ajuste', 'ajuste'],
  ['direcao', 'Direção', 'cenas-v'], ['inserts', 'Inserts', 'camadas'], ['transicoes', 'Transições', 'transicoes'],
  ['audio', 'Áudio', 'musica'], ['legenda', 'Legenda', 'legenda'],
] as const
type Etapa = (typeof ETAPAS)[number][0]
const POR_CENA: Etapa[] = ['direcao', 'inserts', 'transicoes', 'audio', 'legenda']
const QUADRO = 1 / 30
const VELOCIDADES = [0.5, 1, 1.5, 2]
const FAIXAS = ['Comentários', 'Cenas', 'Fala', 'Sons', 'Trilha']
// os atalhos (os do 18 e da revisão do 19), mostrados acima da linha do tempo
const ATALHOS = [['Espaço', 'tocar'], ['← →', 'quadro'], ['⇧ ← →', 'cena'], ['R', 'repetir a cena'], ['C', 'comentar'], ['F', 'tela cheia'], ['⌘Z', 'desfazer'], ['⌘B', 'lateral']]
const DIAGRAMA: Record<string, string> = {
  'full-ator': 'dfull', 'dividida-50-50': 'd5050', 'dividida-70-30': 'd7030', caixa: 'dcaixa', canto: 'dcanto',
  'insert-tela-cheia': 'dcheia', 'motion-tela-cheia': 'dcheia', comentario: 'dcaixa',
}
type Disposicao = { id: string; nome: string; aceita: string[] }
type Catalogo = { formatos: Record<string, { disposicoes: Disposicao[] }>; tipos_de_insert: { id: string; nome: string }[] }
type Midia = { codigo: string; nome: string; miniatura?: string }
type Item = { codigo: string; nome: string }
type Exportacao = { estado: 'parada' | 'rodando' | 'pronta' | 'erro'; progresso?: number; arquivo?: string; erro?: string }
type Ator = { x?: number; y?: number; escala?: number; dx?: number; dy?: number; zoom?: number }

const seg = (s: number) => `${s.toFixed(1).replace('.', ',')} s`

// Os dois controles do ator, conforme a disposição (os mesmos números que a prévia lê em `encaixe.ajustes.ator`): na
// tela dividida, o deslocamento e o zoom sobre o enquadramento automático; no canto e na caixa, a altura e o tamanho.
// O valor do slider cresce para a direita = mais alto / maior.
function controlesDoAtor(disp: string) {
  if (disp.startsWith('dividida')) return {
    pos: { min: -0.15, max: 0.15, de: (a: Ator) => -(a.dy ?? 0), para: (v: number) => ({ dy: +(-v).toFixed(3) }) },
    tam: { min: 0.7, max: 1.6, de: (a: Ator) => a.zoom ?? 1, para: (v: number) => ({ zoom: +v.toFixed(3) }) },
  }
  if (disp === 'canto' || disp === 'caixa') {
    const padrao = disp === 'canto' ? { y: 1 - 0.34 / 2 - 0.035, escala: 0.34 } : { y: 0.82, escala: 0.41 }
    return {
      pos: { min: 0.05, max: 0.7, de: (a: Ator) => 1 - (a.y ?? padrao.y), para: (v: number) => ({ y: +(1 - v).toFixed(3) }) },
      tam: { min: 0.2, max: 0.7, de: (a: Ator) => a.escala ?? padrao.escala, para: (v: number) => ({ escala: +v.toFixed(3) }) },
    }
  }
  return null
}

export default function Editor({ slug }: { slug?: string | null }) {
  const pj = useProjeto(slug ?? null)
  const catalogo = useApi<Catalogo>('catalogo').dados
  const banco = useApi<Midia[]>('banco').dados
  const presets = useApi<Item[]>('presets').dados
  const transicoes = useApi<Item[]>('transicoes').dados
  const motions = useApi<BibliotecaPrevia['motions']>('motions').dados
  const sonsBib = useApi<BibliotecaPrevia['sons']>('sons').dados
  const exportacao = useVivo<Exportacao>(slug ? `projetos/${encodeURIComponent(slug)}/exportacao` : null, 2000).dados
  const [t, setT] = useState(0)
  const [tocando, setTocando] = useState(false)
  const [vel, setVel] = useState(1)
  const [etapa, setEtapaBruta] = useState<Etapa>(() => {
    const e = localStorage.getItem(`etapa.${slug}`)
    return ETAPAS.some(([id]) => id === e) ? (e as Etapa) : 'inserts'
  })
  const setEtapa = (e: Etapa) => { setEtapaBruta(e); localStorage.setItem(`etapa.${slug}`, e); setMenu(null) }
  const [menu, setMenu] = useState<string | null>(null)
  const [texto, setTexto] = useState('')
  const [anexos, setAnexos] = useState<{ nome: string; dados: string }[]>([])
  const [rascunho, setRascunho] = useState<{ chave: string; v: string } | null>(null)
  const [arrasto, setArrasto] = useState<{ chave: string; v: number } | null>(null)
  const campo = useRef<HTMLInputElement>(null)
  const quadro = useRef<HTMLDivElement>(null)
  const ateFim = useRef<number | null>(null)

  const d = pj.dados
  const duracao = d?.duracao ?? 0
  const cenas = d?.cenas ?? []
  const atual: Cena | undefined = cenas.find((c) => t >= c.ini && t < c.fim) ?? cenas[cenas.length - 1]
  const travado = !!d?.trava

  // os atalhos leem sempre o estado desta renderização
  const vivo = useRef({ alternar: () => {}, passo: (_l: number, _c: boolean) => {}, repetir: () => {}, desfazer: () => {}, telaCheia: () => {} })
  vivo.current = {
    alternar: () => { if (t >= duracao) setT(0); ateFim.current = null; setTocando((v) => !v) },
    passo: (lado, cena) => {
      setTocando(false)
      if (cena) {
        const inis = cenas.map((c) => c.ini)
        const alvo = lado > 0 ? inis.find((x) => x > t + 0.05) : [...inis].reverse().find((x) => x < t - 0.05)
        setT(alvo != null ? alvo + 0.001 : lado < 0 ? 0 : t)
      } else setT(Math.max(0, Math.min(duracao, (Math.round(t / QUADRO) + lado) * QUADRO + 0.001)))
    },
    repetir: () => { if (!atual) return; ateFim.current = atual.fim - 0.03; setT(atual.ini + 0.001); setTocando(true) },
    desfazer: () => { if (!travado && d?.historico) pj.desfazer() },
    telaCheia: () => { const el = quadro.current; if (!el) return; if (document.fullscreenElement) document.exitFullscreen(); else el.requestFullscreen?.().catch(() => {}) },
  }
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (emCampo(e.target, e.key)) { if (e.key === 'Escape') (e.target as HTMLElement).blur(); return }
      if (e.key === 'Escape') { setMenu(null); return }
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') { e.preventDefault(); vivo.current.desfazer(); return }
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const k = e.key.length === 1 ? e.key.toLowerCase() : e.key
      const f = ({
        ' ': () => vivo.current.alternar(),
        ArrowLeft: () => vivo.current.passo(-1, e.shiftKey),
        ArrowRight: () => vivo.current.passo(1, e.shiftKey),
        r: () => vivo.current.repetir(),
        c: () => { setTocando(false); campo.current?.focus() },
        f: () => vivo.current.telaCheia(),
      } as Record<string, () => void>)[k]
      if (!f) return
      e.preventDefault()
      if (e.target instanceof HTMLElement && e.target !== document.body) e.target.blur() // o botão focado não age junto
      f()
    }
    addEventListener('keydown', tecla)
    return () => removeEventListener('keydown', tecla)
  }, [])

  const exportar = () => slug && fetch(`/api/projetos/${encodeURIComponent(slug)}/exportar`, { method: 'POST' })
  const rodando = exportacao?.estado === 'rodando'
  const versao = d?.versoes.length ? `v${d.versoes[d.versoes.length - 1]}` : 'sem versão'
  const topo = (
    <header className="e-topo" data-surge>
      <nav className="abas">
        {ETAPAS.map(([id, rotulo, ic]) => (
          <button key={id} className={etapa === id ? 'ativa' : ''} onClick={() => setEtapa(id)}><Icone nome={ic} />{rotulo}</button>
        ))}
      </nav>
      {d && (
        <div className="e-acoes">
          <button className="icone-btn" title="Desfazer (⌘Z)" disabled={travado || !d.historico} onClick={() => pj.desfazer()}><Icone nome="desfazer" /></button>
          {d.versoes.length > 0 && (
            <select className="versoes" value="" onChange={(e) => e.target.value && pj.voltarVersao(Number(e.target.value))} disabled={travado} title="Voltar a uma versão">
              <option value="">{versao}</option>
              {[...d.versoes].reverse().map((n) => <option key={n} value={n}>voltar à v{n}</option>)}
            </select>
          )}
          {exportacao?.estado === 'pronta' && exportacao.arquivo
            ? <a className="btn-preto" href={exportacao.arquivo} target="_blank" rel="noreferrer" title="Exportar de novo: clique com Alt" onClick={(e) => { if (e.altKey) { e.preventDefault(); exportar() } }}><Icone nome="exportar" />Abrir o MP4</a>
            : <button className="btn-preto" disabled={rodando} onClick={exportar} title={exportacao?.erro ?? ''}>
                <Icone nome="exportar" />{rodando ? `Exportando ${Math.round((exportacao?.progresso ?? 0) * 100)}%` : exportacao?.estado === 'erro' ? 'Exportar (falhou)' : 'Exportar'}
              </button>}
        </div>
      )}
    </header>
  )

  if (!slug) return <div className="editor-vazio painel" data-surge><h2>Nenhum projeto aberto</h2><p className="sub">Abra um projeto em <a href="#projetos">Projetos</a>.</p></div>
  if (!d) return <div className="editor-vazio painel" data-surge><h2>{pj.erro ? 'Não deu para abrir o projeto' : 'Abrindo…'}</h2>{pj.erro && <p className="sub">{pj.erro}</p>}</div>

  const disps = Object.fromEntries((catalogo?.formatos[d.projeto.formato ?? '9:16']?.disposicoes ?? []).map((x) => [x.id, x]))
  const tipos = Object.fromEntries((catalogo?.tipos_de_insert ?? []).map((x) => [x.id, x.nome]))
  const nomePreset = Object.fromEntries((presets ?? []).map((x) => [x.codigo, x.nome]))
  const nomeTra = Object.fromEntries((transicoes ?? []).map((x) => [x.codigo, x.nome]))
  const nomeSom = Object.fromEntries(((sonsBib ?? []) as unknown as Item[]).map((x) => [x.codigo, x.nome]))
  const iniDe = Object.fromEntries(d.palavras.map((w) => [w.id, w.ini]))
  const ajustesLeg = d.legenda?.ajustes ?? {}
  const pct = (s: number) => `${(s / (duracao || 1)) * 100}%`
  const marcas = Array.from({ length: Math.floor(duracao / 5) + 1 }, (_, i) => i * 5).filter((m) => m < duracao - 3)
  const coms = [...d.comentarios].sort((a, b) => a.t - b.t)
  const resolvidos = coms.filter((c) => c.resolvido).length
  const nomeDisp = (id?: string | null) => (id ? disps[id]?.nome ?? id : '')
  const ef = atual?.efetiva ?? atual
  const agora = d.palavras.length ? palavraEm(d.palavras, t) : null
  const sons = cenas.flatMap((c) => c.enriquecimento.sons.map((s) => ({ ...s, t: iniDe[s.palavra] })).filter((s) => s.t != null))

  const cmd = (args: (string | number)[]) => { setMenu(null); if (!travado) pj.comando(args) }
  const aoTempo = (x: number) => { setT(x); if (ateFim.current != null && x >= ateFim.current) { ateFim.current = null; setTocando(false) } }
  const ir = (s: number | null | undefined) => { if (s != null) { ateFim.current = null; setT(s + 0.001) } }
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

  // um campo de texto que só grava ao confirmar (Enter ou ao sair): o rascunho vive aqui até lá
  const editavel = (chave: string, valor: string, gravar: (v: string) => void, area = false) => {
    const v = rascunho?.chave === chave ? rascunho.v : valor
    const confirmar = () => { if (rascunho?.chave === chave) { if (rascunho.v.trim() !== valor) gravar(rascunho.v.trim()); setRascunho(null) } }
    const props = {
      className: 'campo claro', value: v, disabled: travado,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setRascunho({ chave, v: e.target.value }),
      onBlur: confirmar,
      onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); (e.target as HTMLElement).blur() } if (e.key === 'Escape') setRascunho(null) },
    }
    return area ? <textarea rows={3} {...props} /> : <input {...props} />
  }
  // um grupo de opções em pílulas (o segmentado da referência); quebra a linha quando são muitas
  const pilulas = (rotulo: string, opcoes: [string, string][], valor: string, aoEscolher: (v: string) => void) => (
    <div className="bloco">
      <label className="rotulo">{rotulo}</label>
      <div className="pilulas">
        {opcoes.map(([v, r]) => <button key={v} className={v === valor ? 'ativa' : ''} disabled={travado} onClick={() => v !== valor && aoEscolher(v)}>{r}</button>)}
      </div>
    </div>
  )
  // um slider do ator: mexe solto e grava ao soltar (um comando só)
  const slider = (chave: string, rotulo: string, cfg: { min: number; max: number; de: (a: Ator) => number; para: (v: number) => Ator }, ator: Ator, n: number, pontas: [string, string]) => {
    const v = arrasto?.chave === chave ? arrasto.v : cfg.de(ator)
    const gravar = () => { if (arrasto?.chave === chave) { cmd(['cena', n, 'ajuste', 'ator', JSON.stringify({ ...ator, ...cfg.para(arrasto.v) })]); setArrasto(null) } }
    return (
      <div className="bloco">
        <label className="rotulo">{rotulo}</label>
        <input type="range" className="slider" min={cfg.min} max={cfg.max} step={0.005} value={v} disabled={travado}
          style={{ '--p': `${((v - cfg.min) / (cfg.max - cfg.min)) * 100}%` } as React.CSSProperties}
          onChange={(e) => setArrasto({ chave, v: Number(e.target.value) })} onPointerUp={gravar} onKeyUp={gravar} onBlur={gravar} />
        <div className="pontas"><small>{pontas[0]}</small><small>{pontas[1]}</small></div>
      </div>
    )
  }

  const linhaCena = (c: Cena, sub: string) => (
    <li key={c.n} className={`linha-cena${c.n === atual?.n ? ' ativa' : ''}`} onClick={() => ir(c.ini)}>
      <span className="num">{c.n}</span>
      <span className="cena-tx"><b>{c.fala}</b><small>{sub}</small></span>
      {c.autor === 'criador' && <i className="sua" title="Mudada por você" />}
      {coms.some((x) => !x.resolvido && x.t >= c.ini && x.t < c.fim) && <i className="ponto" title="Comentário pendente" />}
    </li>
  )

  // ---------- as duas colunas da etapa: [título, conteúdo] (uma só ocupa as duas)
  const trans: PalavraBruta[] = d.transcricao ?? []
  const palavraNaCena = agora && atual && agora.ini >= atual.ini - 0.001 ? agora : null
  const colunas: [string, React.ReactNode][] = (() => {
    if (etapa === 'transcricao') {
      const pars: PalavraBruta[][] = []
      trans.forEach((w, i) => { const ant = trans[i - 1]; if (!ant || w.inicio - ant.fim > 0.7) pars.push([]); pars[pars.length - 1].push(w) })
      return [[`O bruto · riscado o que saiu`, (
        <div className="texto-bruto">
          {pars.map((p, i) => <p key={i}>{p.map((w) => (
            <span key={w.id} className={`${w.fica ? '' : 'cortada'}${w.id === agora?.id ? ' agora' : ''}`} onClick={() => ir(w.t)}>{w.texto} </span>
          ))}</p>)}
        </div>)]]
    }
    if (etapa === 'cortes') {
      const pos = Object.fromEntries(trans.map((w, i) => [w.id, i]))
      const fala = (a: number, b: number, fica: boolean) => trans.slice(a, b).filter((w) => w.fica === fica).map((w) => w.texto).join(' ')
      const ultimo = d.clipes[d.clipes.length - 1]
      const resto = ultimo ? fala((pos[ultimo.palavra_fim ?? ''] ?? trans.length) + 1, trans.length, false) : ''
      return [['Os trechos que ficam', (
        <ul className="cenas">
          {d.clipes.map((c, i) => {
            const a = pos[c.palavra_ini ?? ''] ?? 0, b = pos[c.palavra_fim ?? ''] ?? a
            const antes = i === 0 ? 0 : (pos[d.clipes[i - 1].palavra_fim ?? ''] ?? -1) + 1
            const fora = fala(antes, a, false), pausa = i ? c.inicio - d.clipes[i - 1].fim : 0
            return (
              <div key={c.id ?? i} style={{ display: 'contents' }}>
                {fora ? <li className="fora"><Icone nome="corte" /><span>{fora}</span></li> : pausa > 0.05 && <li className="fora pausa"><Icone nome="corte" /><span>pausa de {seg(pausa)}</span></li>}
                <li className={`linha-cena${t >= c.ini && t < c.fim_saida ? ' ativa' : ''}`} onClick={() => ir(c.ini)}>
                  <span className="num">{i + 1}</span>
                  <span className="cena-tx"><b>{fala(a, b + 1, true)}</b><small>{tempo(c.inicio, true)}–{tempo(c.fim, true)} no bruto · {seg(c.fim - c.inicio)}</small></span>
                </li>
              </div>
            )
          })}
          {resto && <li className="fora"><Icone nome="corte" /><span>{resto}</span></li>}
        </ul>)]]
    }
    if (etapa === 'ajuste') {
      const pr = d.projeto
      const linhas: [string, string][] = [
        ['Enquadramento', pr.enquadramento ? (pr.enquadramento.x === 0.5 ? 'no centro' : `${Math.round(pr.enquadramento.x * 100)}% da largura`) : 'pelo rosto'],
        ['Velocidade', `${String(pr.velocidade ?? 1).replace('.', ',')}×`],
        ['LUT', pr.look?.lut ?? 'nenhuma'], ['Intensidade', `${Math.round((pr.look?.intensidade ?? 1) * 100)}%`],
        ['Vinheta', pr.look?.vinheta ?? '—'], ['Nitidez', pr.look?.nitidez ?? '—'],
        ['Voz', pr.audio?.voz ? `limpeza ${pr.audio.voz.limpeza} · timbre ${pr.audio.voz.timbre}` : '—'],
        ['Legenda', pr.legenda?.ligada ? `ligada · ${pr.legenda.modo ?? 'palavra'}` : 'desligada'],
      ]
      return [['O ator, o vídeo todo', <dl className="fatos">{linhas.map(([k, v]) => <div key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>]]
    }
    if (!atual) return []
    if (etapa === 'inserts') {
      if (!(atual.efetiva?.tipo ?? atual.tipo)) return [['Opções', <p className="sub">Esta cena é só o ator. Dê um insert a ela na Direção.</p>], ['Encaixe', null]]
      const ctl = controlesDoAtor(atual.disposicao)
      const ator = ((atual.encaixe.ajustes ?? {}).ator ?? {}) as Ator
      const permitidos = atual.encaixe_linha?.permitidos ?? []
      const presetV = atual.encaixe.preset ?? 'padrao'
      return [
        ['Opções', atual.opcoes.length ? (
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
                  </span>
                  <span className="rot">{i === 0 ? 'Recomendada' : `Alternativa ${i}`}</span>
                </button>
              )
            })}
          </div>
        ) : <p className="sub">Esperando a mídia.</p>],
        ['Encaixe', <>
          {pilulas('Disposição', Object.values(disps).map((x) => [x.id, x.nome]), atual.disposicao, (v) => cmd(['cena', atual.n, 'disposicao', v]))}
          {permitidos.length > 0 && pilulas('Preset', [['padrao', `Padrão · ${atual.encaixe_linha?.padrao ?? ''}`], ...permitidos.filter((c) => c !== atual.encaixe_linha?.padrao).map((c): [string, string] => [c, nomePreset[c] ?? c])], presetV === atual.encaixe_linha?.padrao ? 'padrao' : presetV, (v) => cmd(['cena', atual.n, 'preset', v]))}
          {ctl && slider(`pos-${atual.n}`, 'Posição do ator', ctl.pos, ator, atual.n, ['Mais baixo', 'Mais alto'])}
          {ctl && slider(`tam-${atual.n}`, 'Tamanho do ator', ctl.tam, ator, atual.n, ['Menor', 'Maior'])}
          {ctl && Object.keys(ator).length > 0 && <button className="btn-claro" disabled={travado} onClick={() => cmd(['cena', atual.n, 'ajuste', 'ator', '-'])}>Voltar ao enquadramento automático</button>}
        </>],
      ]
    }
    if (etapa === 'direcao') return [
      ['Cenas', <ul className="cenas">{cenas.map((c) => linhaCena(c, `${nomeDisp(c.efetiva?.disposicao ?? c.disposicao)} · ${(c.efetiva?.aparece ?? c.aparece) || 'só o ator'}`))}</ul>],
      ['Direção', <>
        {pilulas('Disposição', Object.values(disps).map((x) => [x.id, x.nome]), atual.disposicao, (v) => cmd(['cena', atual.n, 'disposicao', v]))}
        {pilulas('Insert', [['-', 'Só o ator'], ...Object.entries(tipos)], atual.tipo ?? '-', (v) => cmd(['cena', atual.n, 'tipo', v]))}
        <div className="bloco"><label className="rotulo">O que aparece</label>{editavel(`aparece-${atual.n}`, atual.aparece ?? '', (v) => cmd(['cena', atual.n, 'aparece', v]), true)}</div>
        <div className="botoes">
          <button className="btn-claro" disabled={travado || !palavraNaCena || palavraNaCena.id === atual.palavras[0]} onClick={() => palavraNaCena && cmd(['cena', atual.n, 'dividir', palavraNaCena.id])}>Dividir em “{palavraNaCena?.texto ?? '…'}”</button>
          <button className="btn-claro" disabled={travado || atual.n === cenas.length} onClick={() => cmd(['cena', atual.n, 'juntar'])}>Juntar com a próxima</button>
        </div>
      </>],
    ]
    if (etapa === 'transicoes') return [
      ['Cenas', <ul className="cenas">{cenas.map((c) => linhaCena(c, c.enriquecimento.entrada ? `${c.enriquecimento.entrada} · ${nomeTra[c.enriquecimento.entrada] ?? ''}` : 'corte seco'))}</ul>],
      ['Entrada', (
        <ul className="escolhas">
          {[['-', 'Corte seco'] as [string, string], ...(transicoes ?? []).map((x): [string, string] => [x.codigo, `${x.codigo} · ${x.nome}`])].map(([v, r]) => (
            <li key={v} className={(atual.enriquecimento.entrada ?? '-') === v ? 'ativo' : ''} onClick={() => cmd(['cena', atual.n, 'entrada', v])}>{r}</li>
          ))}
        </ul>)],
    ]
    if (etapa === 'audio') return [
      ['Cenas', <ul className="cenas">{cenas.map((c) => linhaCena(c, c.enriquecimento.sons.length ? c.enriquecimento.sons.map((s) => nomeSom[s.som] ?? s.som).join(', ') : 'sem som'))}</ul>],
      ['Sons da cena', <>
        <ul className="escolhas">
          {atual.enriquecimento.sons.length === 0 && <li className="vazio-li">Nenhum som nesta cena.</li>}
          {atual.enriquecimento.sons.map((s, i) => (
            <li key={i} className="fixo" onClick={() => ir(iniDe[s.palavra])}>
              <span>{nomeSom[s.som] ?? s.som} <small>em “{d.palavras.find((w) => w.id === s.palavra)?.texto ?? s.palavra}”</small></span>
              <button disabled={travado} title="Tirar" onClick={(e) => { e.stopPropagation(); cmd(['cena', atual.n, 'som', `-${i + 1}`]) }}><Icone nome="fechar" /></button>
            </li>
          ))}
        </ul>
        <div className="escolha">
          <button className="ajuste" disabled={travado || !palavraNaCena} onClick={() => setMenu(menu === 'som' ? null : 'som')}><Icone nome="mais" /><span>Som em “{palavraNaCena?.texto ?? '…'}”</span></button>
          {menu === 'som' && palavraNaCena && (
            <ul className="menu">
              {((sonsBib ?? []) as unknown as Item[]).map((x) => <li key={x.codigo} onClick={() => cmd(['cena', atual.n, 'som', `+${x.codigo}`, palavraNaCena.id])}>{x.codigo} · {x.nome}</li>)}
            </ul>
          )}
        </div>
        <p className="sub">Trilha: {d.projeto.audio?.fundo ?? 'nenhuma'}</p>
      </>],
    ]
    // legenda: as palavras da cena, as que você mudou em verde; à direita, a que está sob a agulha
    return [
      ['Texto da cena', (
        <div className="texto-bruto">
          <p>{d.palavras.filter((w) => w.ini >= atual.ini - 0.001 && w.ini < atual.fim).map((w) => (
            <span key={w.id} className={`${ajustesLeg[w.id] ? 'mudada' : ''}${w.id === agora?.id ? ' agora' : ''}`} onClick={() => ir(w.ini)}>{ajustesLeg[w.id]?.texto ?? w.texto} </span>
          ))}</p>
        </div>)],
      ['Palavra', agora ? <>
        <div className="bloco"><label className="rotulo">Sob a agulha</label>{editavel(`leg-${agora.id}`, ajustesLeg[agora.id]?.texto ?? agora.texto, (v) => cmd(['legenda', agora.id, v || '-']))}</div>
        {ajustesLeg[agora.id] && <button className="btn-claro" disabled={travado} onClick={() => cmd(['legenda', agora.id, '-'])}>Voltar a “{agora.texto}”</button>}
        <p className="sub">Legenda {d.projeto.legenda?.ligada ? 'ligada' : 'desligada'} · {Object.keys(ajustesLeg).length} palavras mudadas</p>
      </> : null],
    ]
  })()

  const porCena = POR_CENA.includes(etapa) && atual
  const titulo = porCena
    ? <><h2 className="titulo-cena">Cena {atual!.n}</h2><span className="meta">#{atual!.n} · {nomeDisp(ef?.disposicao)}{ef?.tipo ? ` · ${tipos[ef.tipo] ?? ef.tipo}` : ''} · {tempo(atual!.fim - atual!.ini, true)}</span></>
    : <><h2 className="titulo-cena">{ETAPAS.find(([id]) => id === etapa)?.[1]}</h2><span className="meta">{
        etapa === 'transcricao' ? `${trans.length} palavras · ${trans.filter((w) => !w.fica).length} cortadas`
        : etapa === 'cortes' ? `${d.clipes.length} trechos · ${tempo(duracao)} no vídeo` : 'o vídeo todo'}</span></>

  return (
    <div className="editor">
      {topo}
      <section className="p-video" data-surge>
        <div className="quadro" ref={quadro}>
          {presets && motions && sonsBib
            ? <Previa dados={d as unknown as ProjetoApi} biblioteca={{ presets, motions, sons: sonsBib } as unknown as BibliotecaPrevia}
                t={t} tocando={tocando} velocidade={vel} onTempo={aoTempo} onFim={() => setTocando(false)} />
            : <div className="quadro-vazio">Carregando a prévia…</div>}
        </div>
        <div className="controle">
          <button className="tocar" aria-label={tocando ? 'Pausar' : 'Tocar'} onClick={() => vivo.current.alternar()}>
            {tocando ? <span className="pausa"><i /><i /></span> : <Icone nome="tocar" />}
          </button>
          <span className="relogio">{tempo(t)} <small>/ {tempo(duracao)}</small></span>
          <input type="range" className="slider barra-tempo" min={0} max={duracao || 1} step={0.01} value={t}
            style={{ '--p': pct(t) } as React.CSSProperties} onChange={(e) => ir(Number(e.target.value))} />
          <button className="vel" title="Velocidade" onClick={() => setVel(VELOCIDADES[(VELOCIDADES.indexOf(vel) + 1) % VELOCIDADES.length])}>{String(vel).replace('.', ',')}×</button>
          <button className="icone-btn sem-fundo" title="Tela cheia (F)" onClick={() => vivo.current.telaCheia()}><Icone nome="cheia" /></button>
        </div>
        {pj.erro && <p className="aviso" onClick={pj.limparErro}>{pj.erro}</p>}
      </section>

      <section className="painel p-cena" data-surge>
        <header className="cena-topo">
          {titulo}
          {travado && <span className="travado"><i className="ponto" />Claude editando{d.trava?.detalhe ? ` · ${d.trava.detalhe}` : ''}</span>}
          {porCena && (
            <span className="setas">
              <button title="Cena anterior (⇧←)" onClick={() => vivo.current.passo(-1, true)}><Icone nome="seta" className="esq" /></button>
              <button title="Próxima cena (⇧→)" onClick={() => vivo.current.passo(1, true)}><Icone nome="seta" className="dir" /></button>
            </span>
          )}
        </header>
        <div className={`colunas${colunas.length === 1 ? ' larga' : ''}`}>
          {colunas.map(([rot, corpo]) => (
            <div key={rot} className="coluna"><h3>{rot}</h3><div className="coluna-corpo">{corpo}</div></div>
          ))}
          <div className="coluna coms-col">
            <h3>Comentários <small>{resolvidos} de {coms.length} aplicados</small></h3>
            <ul className="coms">
              {coms.length === 0 && <li className="vazio-li">Nenhum comentário. Aperte C para comentar no instante da agulha.</li>}
              {coms.map((c) => (
                <li key={c.id} className={`${Math.abs(t - c.t) < 0.5 ? 'agora' : ''}${c.resolvido ? ' feito' : ''}`} onClick={() => ir(c.t)}>
                  <span className="com-tx">
                    <b>{tempo(c.t)}</b>
                    <small>{c.texto}</small>
                    {c.anexos.map((a) => <img key={a} src={`/midia/projetos/${encodeURIComponent(d.slug)}/${a}`} alt="" />)}
                  </span>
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
              <input ref={campo} value={texto} onChange={(e) => setTexto(e.target.value)} onPaste={colar}
                onKeyDown={(e) => { if (e.key === 'Enter' && !sugestoes.length) comentar() }}
                placeholder={`Comentar em ${tempo(t)}…`} />
              <button className="enviar" title="Comentar (Enter)" disabled={!texto.trim()} onClick={comentar}><Icone nome="exportar" /></button>
            </div>
            {anexos.length > 0 && <p className="anexos"><Icone nome="anexo" /> {anexos.length} print{anexos.length > 1 ? 's' : ''} <button onClick={() => setAnexos([])}>tirar</button></p>}
          </div>
        </div>
      </section>

      <section className="painel p-tempo" data-surge>
        <div className="linha-barra">
          <span className="rotulo">Linha do tempo</span>
          <div className="atalhos">{ATALHOS.map(([k, a]) => <span key={k}>{a}<kbd>{k}</kbd></span>)}</div>
        </div>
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
          <div className="faixa f-sons">{sons.map((s, i) => <i key={i} style={{ left: pct(s.t) }} title={nomeSom[s.som] ?? s.som} />)}</div>
          <div className="faixa f-onda fraca">{d.projeto.audio?.fundo && <span className="trilha-faixa">{d.projeto.audio.fundo}</span>}</div>
          <div className="agulha" style={{ left: pct(t) }} />
        </div>
      </section>
    </div>
  )
}
