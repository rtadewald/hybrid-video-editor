import { Fragment, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import Icone from '../Icone'
import { cache, useApi } from '../api'
import Biblioteca, { Aviso, Grupo, casa, Cod, segundos } from './Biblioteca'
import Simulacao, { amostrasDoBanco, aspectosSim, descreverDivisao, PROPORCOES, type Amostras, type Proporcoes } from '../previa/Simulacao'
import { formaSemEscolha, telaTodaPermitida, type Forma } from '../previa/divisao'
import type { PresetApi } from '../previa/tipos'
import type { Receita } from '../previa/presets'
import { RapidosDoPreset, ReceitaPreset } from './ReceitaPreset'

// Presets: a tabela de encaixe (spec §2.3), uma disposição por vez. Para cada formato de mídia e quantidade, os presets
// permitidos e o padrão; o criador marca outro padrão, tira e põe permitidos, e grava (PUT /api/encaixe).
type Pose = { dx?: number; dy?: number; escala?: number; altura?: number; rot?: number; opacidade?: number; desfoque?: number }
type Card = { midia?: number; inicio_frac?: number; fim_frac?: number | null; repouso: { cx: number; cy: number; w: number; h: number; rot?: number; raio?: number; z?: number }; entrada?: { duracao?: number; de?: Pose } | null; saida?: { duracao?: number; para?: Pose } | null }
type Receita = { formato?: string; duracao_ref?: number; cards?: Card[] }
export type Preset = { codigo: string; id: string; nome: string; descricao?: string; formato?: string; receita?: Receita; previa?: string; referencia?: { url: string; inicio: number; fim: number } | null; aprovado?: boolean | null; fontes?: { ref: string; inicio: number; fim: number }[]; formatos?: string[]; rapidos?: string[] }
type Disposicao = { id: string; nome: string; o_que_e?: string; ator?: boolean; aceita?: string[] }
type Catalogo = { formatos: Record<string, { disposicoes: Disposicao[] }> }
type Linha = { disposicao?: string; formato?: string; formato_midia?: string; quantas?: number; padrao?: string | null; permitidos: string[]; saida?: string }

// A tabela ainda não tem forma final no servidor: acha-se cada linha (o objeto com `permitidos`) onde ela estiver, e o
// que faltar nela (a saída, a disposição, o formato) vem das chaves de cima. Edita-se no lugar e grava-se tudo de volta.
type Achada = { linha: Linha; saida: string; disposicao: string; formato: string; quantas: number }
function achar(no: unknown, ctx: Record<string, string> = {}, out: Achada[] = []): Achada[] {
  if (Array.isArray(no)) no.forEach((x) => achar(x, ctx, out))
  else if (no && typeof no === 'object') {
    const o = no as Record<string, unknown>
    if (Array.isArray(o.permitidos)) {
      const l = o as Linha
      out.push({ linha: l, saida: l.saida ?? ctx.saida ?? '9:16', disposicao: l.disposicao ?? ctx.disposicao ?? '', formato: l.formato_midia ?? l.formato ?? ctx.formato ?? '—', quantas: Number(l.quantas ?? ctx.quantas ?? 1) })
    } else for (const [k, v] of Object.entries(o)) {
      const c = { ...ctx }
      if (/^\d+:\d+$/.test(k) && !c.saida) c.saida = k
      else if (/^\d+:\d+$/.test(k) || /^(vertical|horizontal|quadrad)/.test(k)) c.formato = k
      else if (/^\d+$/.test(k)) c.quantas = k
      else if (!['linhas', 'tabela', 'disposicoes'].includes(k)) c.disposicao = k
      achar(v, c, out)
    }
  }
  return out
}

// A página Presets, como a do 18 (frontend/src/paginas/Presets.tsx e presets/*): cada preset num cartão com a referência
// (o trecho de onde ele saiu) e a simulação lado a lado; clicar toca os dois. A engrenagem abre o preset: a simulação em
// cada situação (a disposição, quantas mídias e as proporções, com a divisão de tela que a regra calcula), onde ele vale
// (a tabela de encaixe) e os sons por momento. "Encaixe por disposição" é a tabela inteira, uma disposição por vez (o
// "Recomendados" do 18: no 24 a tabela de encaixe diz o permitido e o padrão de cada situação).
type Situacao = { tela: string; n: number; prop: Proporcoes; forma?: Forma }
type Sim = { disposicao: string; aspectos: number[]; amostras: Amostras | null }
type SomCat = { id: string; codigo: string; nome: string; familia?: string; url: string }
type SomMomento = { momento: string; som: string | null; opcoes?: string[]; intensidade: 'baixo' | 'medio'; atraso: number }
type ReceitaToda = Receita & { repete?: boolean; sons?: SomMomento[] }

/** As telas que se simulam (as disposições do 24 com mídia; as duas divididas têm a mesma divisão pela mídia). */
const TELAS: { id: string; nome: string }[] = [
  { id: 'dividida-50-50', nome: 'Tela dividida' },
  { id: 'insert-tela-cheia', nome: 'Tela cheia' },
  { id: 'caixa', nome: 'Caixa' },
  { id: 'canto', nome: 'Canto' },
]
const FORMATO_ASPECTO: Record<string, number> = { paisagem: 16 / 9, quadrado: 1, retrato: 9 / 16 }
const nCards = (r?: ReceitaToda) => Math.max(1, ...(r?.cards ?? []).map((c, k) => ((c as { midia?: number }).midia ?? k) + 1))
const simDaLinha = (a: Achada, amostras: Amostras | null): Sim | null => amostras && { disposicao: a.disposicao, aspectos: Array(a.quantas).fill(FORMATO_ASPECTO[a.formato] ?? 16 / 9), amostras }
/** A situação de cada preset no cartão: a 1ª tela em que ele vale, quantas mídias a receita pede, horizontais. */
const situacaoInicial = (p: Preset, usos: Usos): Situacao => {
  const r = p.receita as ReceitaToda | undefined
  const n = Math.min(Math.max(nCards(r), r?.repete ? 2 : 1), 3)
  return { tela: usos.find((u) => u.permitido)?.disposicao ?? (p.formato === 'vertical' ? 'insert-tela-cheia' : 'dividida-50-50'), n, prop: n === 1 ? '16:9' : 'deitada' }
}
/** Onde o preset vale e é o padrão: as linhas da tabela de encaixe que o têm. */
type Usos = { disposicao: string; formato: string; quantas: number; permitido: boolean; padrao: boolean; linha: Linha }[]
const usosDe = (linhas: Achada[], codigo: string): Usos =>
  linhas.filter((l) => l.saida === '9:16').map((l) => ({ disposicao: l.disposicao, formato: l.formato, quantas: l.quantas, permitido: l.linha.permitidos.includes(codigo), padrao: l.linha.padrao === codigo, linha: l.linha }))

export default function Presets() {
  const pre = useApi<Preset[]>('presets')
  const banco = useApi<Parameters<typeof amostrasDoBanco>[0]>('banco')
  const enc = useApi<unknown>('encaixe')
  const [vista, setVista] = useState<'presets' | 'encaixe'>('presets')
  const [filtro, setFiltro] = useState<'todos' | 'pendentes' | 'aprovados'>('todos')
  const [qtd, setQtd] = useState<'todas' | '1' | '2' | '3+'>('todas')
  const [busca, setBusca] = useState('')
  const [tocando, setTocando] = useState<string | null>(null) // um por vez
  const [aberto, setAberto] = useState<string | null>(null)
  // o que a página mudou (aprovar, renomear, sons) fica por cima da lista até ela voltar do servidor
  const [mudados, setMudados] = useState<Record<string, Preset>>({})
  const [tabela, setTabela] = useState<unknown>(null)
  useEffect(() => { if (enc.dados) setTabela(enc.dados) }, [enc.dados])
  const amostras = useMemo(() => (banco.dados ? amostrasDoBanco(banco.dados) : null), [banco.dados])
  const presets = (pre.dados ?? []).map((p) => mudados[p.codigo] ?? p)
  const linhas = useMemo(() => achar(tabela), [tabela])

  const editar = async (p: Preset, campos: Record<string, unknown>) => {
    const r = await fetch(`/api/presets/${p.codigo}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(campos) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) return void alert(j.erro ?? `O servidor respondeu ${r.status}`)
    cache.delete('presets')
    setMudados((m) => ({ ...m, [p.codigo]: j as Preset }))
  }
  // a tabela inteira de volta ao servidor (o "Vale em" muda uma linha dela)
  const gravarTabela = async (nova: unknown) => {
    const r = await fetch('/api/encaixe', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(nova) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) return void alert(j.erro ?? `O servidor respondeu ${r.status}`)
    cache.set('encaixe', nova)
    setTabela(structuredClone(nova))
  }

  const passa = (f: typeof filtro, p: Preset) => (f === 'todos' ? true : f === 'aprovados' ? !!p.aprovado : !p.aprovado)
  const temQtd = (q: typeof qtd, p: Preset) => {
    const r = p.receita as ReceitaToda | undefined
    return q === 'todas' || (r?.repete ? q !== '1' : q === '3+' ? nCards(r) >= 3 : nCards(r) === Number(q))
  }
  // os que faltam revisar primeiro
  const lista = presets.filter((p) => passa(filtro, p) && temQtd(qtd, p) && casa(busca, p.codigo, p.nome, p.descricao)).sort((a, b) => Number(!!a.aprovado) - Number(!!b.aprovado))
  const vistas = <div className="seg-ctl">{([['presets', 'Presets'], ['encaixe', 'Encaixe por disposição']] as const).map(([v, n]) => <button key={v} className={vista === v ? 'ativo' : ''} onClick={() => setVista(v)} title={v === 'encaixe' ? 'Os permitidos e o padrão de cada situação (o Recomendados do 18)' : undefined}>{n}</button>)}</div>
  if (vista === 'encaixe') return <Encaixe topoVista={vistas} amostras={amostras} />
  const filtros = (
    <>
      <Grupo titulo="Revisão" valor={filtro} onValor={setFiltro} opcoes={(['todos', 'pendentes', 'aprovados'] as const).map((f): [typeof f, string, number] => [f, f === 'todos' ? 'Todos' : f === 'pendentes' ? 'A revisar' : 'Aprovados', presets.filter((p) => passa(f, p) && temQtd(qtd, p)).length])} />
      <Grupo titulo="Mídias" valor={qtd} onValor={setQtd} opcoes={(['todas', '1', '2', '3+'] as const).map((q): [typeof q, string, number] => [q, q === 'todas' ? 'Qualquer nº' : q === '1' ? '1 mídia' : q === '2' ? '2 mídias' : '3 ou mais', presets.filter((p) => passa(filtro, p) && temQtd(q, p)).length])} />
    </>
  )
  const abertoP = presets.find((p) => p.codigo === aberto)
  return (
    <Biblioteca titulo="Presets" filtros={filtros} topo={vistas} busca={busca} onBusca={setBusca}>
      <Aviso estado={pre} total={lista.length} filtrado={presets.length > 0} vazio="Nenhum preset ainda. Mande ao Claude o trecho de uma referência e ele monta o preset." />
      {lista.length > 0 && (
        <div className="grade-presets" data-surge>
          {lista.map((p) => (
            <CardPreset key={p.codigo} p={p} amostras={amostras} usos={usosDe(linhas, p.codigo)} tocando={tocando === p.codigo} tocar={(sim) => setTocando(sim ? p.codigo : null)}
              abrir={() => { setTocando(null); setAberto(p.codigo) }} aprovar={() => editar(p, { aprovado: !p.aprovado })} />
          ))}
        </div>
      )}
      {abertoP && <ModalPreset p={abertoP} amostras={amostras} usos={usosDe(linhas, abertoP.codigo)} editar={(c) => editar(abertoP, c)}
        mudarUso={(l, permitir) => {
          // tirar o padrão passa o padrão ao próximo permitido; a linha não fica vazia (sem nenhum, a mídia não caberia)
          const nova = structuredClone(tabela) as unknown
          const alvo = achar(nova).find((x) => x.linha.disposicao === l.disposicao && (x.linha.formato_midia ?? x.formato) === l.formato && x.quantas === l.quantas)?.linha
          if (!alvo) return
          if (permitir) { if (!alvo.permitidos.includes(abertoP.codigo)) alvo.permitidos.push(abertoP.codigo) }
          else {
            if (alvo.permitidos.length === 1) return void alert('É o único preset desta situação: a linha não pode ficar vazia.')
            alvo.permitidos = alvo.permitidos.filter((c) => c !== abertoP.codigo)
            if (alvo.padrao === abertoP.codigo) alvo.padrao = alvo.permitidos[0]
          }
          void gravarTabela(nova)
        }}
        tornarPadrao={(l) => {
          const nova = structuredClone(tabela) as unknown
          const alvo = achar(nova).find((x) => x.linha.disposicao === l.disposicao && (x.linha.formato_midia ?? x.formato) === l.formato && x.quantas === l.quantas)?.linha
          if (!alvo) return
          if (!alvo.permitidos.includes(abertoP.codigo)) alvo.permitidos.unshift(abertoP.codigo)
          alvo.padrao = abertoP.codigo
          void gravarTabela(nova)
        }}
        fechar={() => setAberto(null)} />}
    </Biblioteca>
  )
}

/** A referência (o trecho de onde o preset saiu: o clipe recortado ou, sem ele, o trecho no vídeo da referência) parada
 *  no repouso; tocando, em laço desde o começo do trecho. */
function Referencia({ p, tocando }: { p: Preset; tocando: boolean }) {
  const ref = useRef<HTMLVideoElement>(null)
  const repouso = (p.receita?.duracao_ref ?? 2) * 0.6
  const [src, ini, fim] = p.previa ? [p.previa, 0, Infinity] : p.referencia ? [p.referencia.url, p.referencia.inicio, p.referencia.fim] : [null, 0, 0]
  useEffect(() => {
    const v = ref.current
    if (!v) return
    if (!tocando) { v.pause(); if (v.readyState >= 1) v.currentTime = ini + repouso; return }
    v.currentTime = ini
    void v.play().catch(() => {})
    const laco = () => { if (v.currentTime >= fim || v.currentTime < ini - 0.2) v.currentTime = ini }
    v.addEventListener('timeupdate', laco)
    return () => v.removeEventListener('timeupdate', laco)
  }, [tocando, repouso, ini, fim])
  if (!src) return <span className="cp-sem">sem referência</span>
  return <video ref={ref} src={`${src}#t=${(ini + repouso).toFixed(2)}`} muted loop={!!p.previa} playsInline preload="metadata" />
}

function CardPreset({ p, amostras, usos, tocando, tocar, abrir, aprovar }: { p: Preset; amostras: Amostras | null; usos: Usos; tocando: boolean; tocar: (sim: boolean) => void; abrir: () => void; aprovar: () => void }) {
  const s = situacaoInicial(p, usos)
  const aspectos = useMemo(() => aspectosSim(s.n, s.prop), [s.n, s.prop])
  const r = p.receita as ReceitaToda | undefined
  const n = nCards(r)
  const fonte = p.fontes?.[0]
  return (
    <section className="card-preset">
      <div className="cp-mini" role="button" tabIndex={0} onClick={() => tocar(!tocando)} title={tocando ? 'Parar' : 'Tocar em laço (a referência e a simulação)'}>
        <div className="cp-lado"><Referencia p={p} tocando={tocando} /></div>
        <div className="cp-lado">{r && <Simulacao preset={p as unknown as PresetApi} disposicao={s.tela} aspectos={aspectos} amostras={amostras} tocando={tocando} />}</div>
        <span className="cp-rotulo">Referência</span>
        <span className="cp-rotulo dir">Simulação · {TELAS.find((t) => t.id === s.tela)?.nome}</span>
        <span className={`cp-selo${p.aprovado ? ' ok' : ''}`}>{p.aprovado ? 'Aprovado' : 'A revisar'}</span>
        <span className={`cp-play${tocando ? ' tocando' : ''}`}><Icone nome={tocando ? 'fechar' : 'tocar'} /></span>
      </div>
      <div className="cp-pe">
        <div className="cp-txt">
          <b title={p.descricao}>{p.nome}</b>
          <small><Cod c={p.codigo} nome={p.nome} /> · {!p.formatos || p.formatos.length === 2 ? 'Tela cheia e dividida' : p.formato === 'vertical' ? 'Tela cheia' : 'Tela dividida'} · {r?.repete ? '2 ou mais mídias' : `${n} mídia${n > 1 ? 's' : ''}`}{fonte && ` · ${fonte.ref} ${segundos(fonte.inicio)}`}</small>
        </div>
        <button className={`cp-ic${p.aprovado ? ' ok' : ''}`} onClick={aprovar} title={p.aprovado ? 'Aprovado (clique para tirar a aprovação)' : 'Aprovar'}><Icone nome="check" /></button>
        <button className="cp-ic" onClick={abrir} title="Abrir: simular, onde vale e os sons"><Icone nome="engrenagem" /></button>
      </div>
    </section>
  )
}

function ModalPreset({ p, amostras, usos, editar, mudarUso, tornarPadrao, fechar }: { p: Preset; amostras: Amostras | null; usos: Usos; editar: (c: Record<string, unknown>) => Promise<void>; mudarUso: (u: Usos[number], permitir: boolean) => void; tornarPadrao: (u: Usos[number]) => void; fechar: () => void }) {
  const [s, setS] = useState<Situacao>(() => situacaoInicial(p, usos))
  const [tocando, setTocando] = useState(true)
  const [reinicio, setReinicio] = useState(0)
  const [nome, setNome] = useState<string | null>(null)
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, select, textarea')) return
      if (e.key === 'Escape') fechar()
      if (e.key.toLowerCase() === 'r' && !e.metaKey && !e.ctrlKey) { setReinicio((x) => x + 1); setTocando(true) }
    }
    addEventListener('keydown', tecla); return () => removeEventListener('keydown', tecla)
  }, [fechar])
  const aspectos = useMemo(() => aspectosSim(s.n, s.prop), [s.n, s.prop])
  // a receita em edição (os sliders mexem na simulação na hora; gravam ao soltar)
  const [rascunho, setRascunho] = useState<Receita | null>(null)
  const [card, setCard] = useState(0)
  const r = (rascunho ?? p.receita) as ReceitaToda
  const api = { ...p, receita: r } as unknown as PresetApi
  const mudarReceita = (nova: Receita, gravar: boolean) => { setRascunho(nova); if (gravar) void editar({ receita: nova }) }
  const dividida = s.tela.startsWith('dividida')
  const podeTelaToda = telaTodaPermitida('dividida', false, aspectos)
  const forma = dividida ? (s.forma === 'tela-toda' && !podeTelaToda ? 'card' : s.forma) : undefined
  const ns = r.repete ? [1, 2, 3] : [...new Set([1, 2, 3].filter((k) => k <= nCards(r)))]
  const muda = (c: Partial<Situacao>) => setS((x) => {
    const novo = { ...x, ...c }
    if (!PROPORCOES(novo.n).some((y) => y.id === novo.prop)) novo.prop = novo.n === 1 ? '16:9' : 'deitada'
    return novo
  })
  const formaPadrao = formaSemEscolha(api, aspectos)
  return (
    <div className="modal-fundo" onClick={fechar}>
      <div className="painel modal-preset" onClick={(e) => e.stopPropagation()}>
        <header className="mp-topo">
          {nome == null
            ? <h2 onDoubleClick={() => setNome(p.nome)} title="Dois cliques para renomear">{p.nome}</h2>
            : <input autoFocus value={nome} onChange={(e) => setNome(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') { e.stopPropagation(); setNome(null) } }}
                onBlur={() => { const v = nome.trim(); setNome(null); if (v && v !== p.nome) void editar({ nome: v }) }} />}
          <Cod c={p.codigo} nome={p.nome} />
          <button className={`btn-aprovar${p.aprovado ? ' ok' : ''}`} onClick={() => void editar({ aprovado: !p.aprovado })}><Icone nome="check" />{p.aprovado ? 'Aprovado' : 'Aprovar'}</button>
          <button className="icone-btn" onClick={fechar} title="Fechar (Esc)"><Icone nome="fechar" /></button>
        </header>
        <div className="mp-corpo">
          <div className="mp-previa">
            <div className="cp-mini grande" onClick={() => setTocando(!tocando)} title={tocando ? 'Parar' : 'Tocar (R recomeça)'}>
              <div className="cp-lado"><Referencia p={p} tocando={tocando} /></div>
              <div className="cp-lado"><Simulacao preset={api} disposicao={s.tela} aspectos={aspectos} amostras={amostras} tocando={tocando} forma={forma} reinicio={reinicio} /></div>
              <span className="cp-rotulo">Referência</span>
              <span className="cp-rotulo dir">Simulação</span>
            </div>
            {p.descricao && <p className="mp-desc">{p.descricao}</p>}
            <section className="mp-bloco">
              <small className="rotulo">Simular</small>
              <div className="chips">{TELAS.map((t) => <button key={t.id} className={s.tela === t.id ? 'ativo' : ''} onClick={() => muda({ tela: t.id })}>{t.nome}</button>)}</div>
              <div className="chips">{ns.map((k) => <button key={k} className={s.n === k ? 'ativo' : ''} onClick={() => muda({ n: k })}>{k === 3 ? '3 mídias' : `${k} mídia${k > 1 ? 's' : ''}`}</button>)}</div>
              <div className="chips">{PROPORCOES(s.n).map((x) => <button key={x.id} className={s.prop === x.id ? 'ativo' : ''} onClick={() => muda({ prop: x.id })}>{x.nome}</button>)}</div>
              {dividida && (
                <div className="chips" title="A forma do insert na tela dividida (o ajuste Forma da cena no Editor)">
                  {(['card', 'tela-toda'] as const).map((f) => (
                    <button key={f} disabled={f === 'tela-toda' && !podeTelaToda} className={(forma ?? formaPadrao) === f ? 'ativo' : ''} onClick={() => muda({ forma: f === formaPadrao ? undefined : f })}
                      title={f === 'tela-toda' && !podeTelaToda ? 'Esta mídia seria cortada: na tela dividida, só horizontais ocupam a área' : undefined}>
                      {f === 'card' ? 'Card' : 'Tela toda'}{f === formaPadrao ? ' · do preset' : ''}
                    </button>
                  ))}
                </div>
              )}
              <p className="mp-divisao">{descreverDivisao(api, s.tela, aspectos, forma)}</p>
            </section>
            <ValeEm usos={usos} mudar={mudarUso} tornarPadrao={tornarPadrao} />
            <RapidosDoPreset p={api as unknown as Parameters<typeof RapidosDoPreset>[0]['p']} gravar={(rapidos) => void editar({ rapidos })} />
            <SonsDoPreset r={r} salvar={(sons) => editar({ sons })} />
          </div>
          <div className="mp-lado"><ReceitaPreset r={r as unknown as Receita} mudar={mudarReceita} parte="lugar" card={card} escolherCard={setCard} /></div>
          <div className="mp-lado"><ReceitaPreset r={r as unknown as Receita} mudar={mudarReceita} parte="movimento" card={card} escolherCard={setCard} /></div>
        </div>
      </div>
    </div>
  )
}

/** Onde o preset vale: as linhas da tabela de encaixe (a disposição × o formato da mídia × quantas). Clicar põe ou tira
 *  o preset da linha; a estrela o torna o padrão dela. */
function ValeEm({ usos, mudar, tornarPadrao }: { usos: Usos; mudar: (u: Usos[number], permitir: boolean) => void; tornarPadrao: (u: Usos[number]) => void }) {
  const disps = [...new Set(usos.map((u) => u.disposicao))]
  const cols = ([['paisagem', 'Horizontal'], ['quadrado', 'Quadrada'], ['retrato', '9:16']] as const).flatMap(([f, nf]) => [1, 2, 3].map((q) => ({ f, q, nome: `${nf} ${q === 3 ? '3+' : q}` })))
  return (
    <section className="mp-bloco">
      <small className="rotulo">Vale em <span className="tenue">· a tabela de encaixe ({usos.filter((u) => u.permitido).length} situações, padrão em {usos.filter((u) => u.padrao).length})</span></small>
      <div className="vale-em" style={{ gridTemplateColumns: `110px repeat(${cols.length}, minmax(0, 1fr))` }}>
        <span />
        {cols.map((c) => <span key={c.nome} className="ve-col">{c.nome.replace(' ', '\n')}</span>)}
        {disps.map((d) => (
          <Fragment key={d}>
            <span className="ve-disp">{d}</span>
            {cols.map((c) => {
              const u = usos.find((x) => x.disposicao === d && x.formato === c.f && x.quantas === c.q)
              if (!u) return <span key={c.nome} className="ve-cel vazia" title="Sem linha: esta mídia não cabe aqui" />
              return (
                <span key={c.nome} className={`ve-cel${u.permitido ? ' sim' : ''}${u.padrao ? ' padrao' : ''}`}>
                  <button onClick={() => mudar(u, !u.permitido)} title={u.permitido ? `Permitido (${u.linha.permitidos.length} na linha): clique para tirar` : 'Pôr na linha'}>{u.padrao ? '★' : u.permitido ? '●' : '○'}</button>
                  {u.permitido && !u.padrao && <button className="ve-estrela" onClick={() => tornarPadrao(u)} title="Tornar o padrão desta situação">☆</button>}
                </span>
              )
            })}
          </Fragment>
        ))}
      </div>
    </section>
  )
}

const NOME_MOMENTO: Record<string, string> = { entrada: 'Entrada de cada card', troca: 'Troca (cada mídia nova)', saida: 'Saída', mergulho: 'Mergulho (acompanha o zoom)', zoom: 'Zoom na mídia' }
/** Os momentos que existem numa receita (do 18: momentosDaReceita), mais os que ela já tem com som. */
function momentosDe(r: ReceitaToda): string[] {
  const cs = r.cards as { saida?: { para?: { escala?: number } } | null; zoom?: unknown }[]
  const escala = (c: (typeof cs)[number]) => c.saida?.para?.escala ?? 1
  const tem = ['entrada', (cs.length > 1 || r.repete) && 'troca', cs.some((c) => c.saida && escala(c) <= 1.05) && 'saida', cs.some((c) => c.saida && escala(c) > 1.05) && 'mergulho', cs.some((c) => c.zoom) && 'zoom']
  return Object.keys(NOME_MOMENTO).filter((m) => tem.includes(m) || r.sons?.some((s) => s.momento === m))
}

/** Os sons do preset (do 18: SonsDoPreset), um por momento: o som (as opções que a cena pode escolher em volta), a
 *  intensidade e quando o golpe cai. Vale para todas as cenas com o preset (a cena escolhe entre as opções no Editor). */
function SonsDoPreset({ r, salvar }: { r: ReceitaToda; salvar: (sons: SomMomento[]) => Promise<void> }) {
  const cat = useApi<SomCat[]>('sons').dados ?? []
  const audio = useRef<HTMLAudioElement | null>(null)
  const ouvir = (id: string | null, intensidade: 'baixo' | 'medio' = 'medio') => {
    const u = cat.find((x) => x.id === id)?.url
    if (!u) return
    audio.current?.pause()
    audio.current = new Audio(u)
    audio.current.volume = intensidade === 'medio' ? 1 : 0.5
    void audio.current.play().catch(() => {})
  }
  const familias = [...new Set(cat.map((x) => x.familia || 'Outros'))]
  const linhas = momentosDe(r).map((m) => r.sons?.find((s) => s.momento === m) ?? { momento: m, som: null, intensidade: 'baixo' as const, atraso: 0 })
  const mudar = (m: string, c: Partial<SomMomento>) => {
    const base = linhas.find((l) => l.momento === m)!
    const novo = { ...base, ...c }
    void salvar([...(r.sons ?? []).filter((x) => x.momento !== m), ...(novo.som || novo.opcoes?.length ? [novo] : [])])
  }
  const nomeSom = (id: string) => cat.find((x) => x.id === id)?.nome ?? id
  return (
    <section className="mp-bloco">
      <small className="rotulo">Sons</small>
      {linhas.map((l) => (
        <div key={l.momento} className="som-momento">
          <span className="sm-nome">{NOME_MOMENTO[l.momento] ?? l.momento}</span>
          <div className="sm-linha">
            <select value={l.som ?? ''} onChange={(e) => mudar(l.momento, { som: e.target.value || null })}>
              <option value="">{l.opcoes?.length ? 'Nenhum (a cena escolhe entre as opções)' : 'Nenhum'}</option>
              {familias.map((f) => <optgroup key={f} label={f}>{cat.filter((x) => (x.familia || 'Outros') === f).map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}</optgroup>)}
            </select>
            <div className="seg-ctl">{(['baixo', 'medio'] as const).map((i) => <button key={i} disabled={!l.som} className={l.intensidade === i ? 'ativo' : ''} onClick={() => mudar(l.momento, { intensidade: i })}>{i === 'baixo' ? 'Baixo' : 'Médio'}</button>)}</div>
            <button className="sm-ouvir" disabled={!l.som} onClick={() => ouvir(l.som, l.intensidade)} title="Ouvir"><Icone nome="tocar" /></button>
          </div>
          {l.som && (
            <label className="sm-atraso" title="Quando o golpe do som cai em relação ao momento (dois cliques: zero)">
              Quando cai
              <input type="range" min={-0.6} max={1.6} step={0.02} defaultValue={l.atraso} key={`${l.momento}${l.atraso}`}
                onPointerUp={(e) => mudar(l.momento, { atraso: Number(e.currentTarget.value) })} onDoubleClick={() => mudar(l.momento, { atraso: 0 })} />
              <span>{l.atraso >= 0 ? '+' : ''}{l.atraso.toFixed(2).replace('.', ',')} s</span>
            </label>
          )}
          {!!l.opcoes?.length && (
            <div className="sm-opcoes">Opções da cena: {l.opcoes.map((o) => <button key={o} onClick={() => ouvir(o)} title="Ouvir"><Icone nome="tocar" />{nomeSom(o)}</button>)}</div>
          )}
        </div>
      ))}
    </section>
  )
}

function Encaixe({ topoVista, amostras }: { topoVista: ReactNode; amostras: Amostras | null }) {
  const cat = useApi<Catalogo>('catalogo')
  const pre = useApi<Preset[]>('presets')
  const enc = useApi<unknown>('encaixe')
  const [saida, setSaida] = useState('9:16')
  const [disp, setDisp] = useState('')
  const [busca, setBusca] = useState('')
  const [tabela, setTabela] = useState<unknown>(null)
  const [mudou, setMudou] = useState(false)
  const [gravando, setGravando] = useState<'' | 'gravando' | 'gravado' | string>('')
  const [abertas, setAbertas] = useState<Set<string>>(new Set())
  useEffect(() => { if (enc.dados) setTabela(structuredClone(enc.dados)) }, [enc.dados])

  const disposicoes = cat.dados?.formatos[saida]?.disposicoes ?? []
  const d = disposicoes.find((x) => x.id === disp) ?? disposicoes.find((x) => (x.aceita ?? []).length > 0) ?? disposicoes[0]
  const linhas = useMemo(() => achar(tabela), [tabela])
  const presets = pre.dados ?? []
  const porCodigo = new Map(presets.map((p) => [p.codigo, p]))
  const daqui = linhas.filter((l) => l.saida === saida && l.disposicao === d?.id).sort((a, b) => a.formato.localeCompare(b.formato) || a.quantas - b.quantas)
  const ator = d?.id === 'dividida-50-50' ? 0.5 : d?.id === 'dividida-70-30' ? 0.3 : 0
  const visivel = (c: string) => { const p = porCodigo.get(c); return casa(busca, c, p?.nome, p?.descricao) }

  const mexer = (a: Achada, f: (l: Linha) => void) => { f(a.linha); setTabela(structuredClone(tabela)); setMudou(true); setGravando('') }
  const gravar = async () => {
    setGravando('gravando')
    try {
      const r = await fetch('/api/encaixe', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(tabela) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(j.erro ?? `O servidor respondeu ${r.status}`)
      setMudou(false); setGravando('gravado')
    } catch (e) { setGravando((e as Error).message) }
  }

  const filtros = disposicoes.length > 0 && (
    <Grupo titulo={`Disposições ${saida}`} valor={d?.id ?? ''} onValor={setDisp}
      opcoes={disposicoes.map((x): [string, string, number] => [x.id, x.nome, linhas.filter((l) => l.saida === saida && l.disposicao === x.id).length])} />
  )
  const topo = <>{topoVista}<div className="seg-ctl">{['9:16', '16:9'].map((s) => <button key={s} className={saida === s ? 'ativo' : ''} onClick={() => { setSaida(s); setDisp('') }}>{s}</button>)}</div></>

  return (
    <Biblioteca titulo="Presets" filtros={filtros} topo={topo} busca={busca} onBusca={setBusca}>
      {!d ? (
        <Aviso estado={cat} total={0} vazio={`As disposições ${saida} ainda não foram definidas (spec §9).`} />
      ) : (d.aceita ?? []).length === 0 ? (
        <div className="vazio" data-surge><b>{d.o_que_e ?? d.nome}</b><span>Esta disposição não leva insert: não tem preset.</span></div>
      ) : (
        <>
          <div className="barra-salvar" data-surge>
            <span>{d.o_que_e}{d.aceita && ` · aceita ${d.aceita.join(' e ')}`}</span>
            <span style={{ flex: 1 }} />
            {gravando && gravando !== 'gravando' && <span className={gravando === 'gravado' ? '' : 'erro'}>{gravando === 'gravado' ? 'Gravado.' : gravando}</span>}
            {mudou && <button className="btn-preto" onClick={gravar} disabled={gravando === 'gravando'}><Icone nome="check" />{gravando === 'gravando' ? 'Gravando…' : 'Gravar encaixe'}</button>}
          </div>
          {daqui.length === 0 ? (
            <>
              <div className="vazio" data-surge>
                <b>{enc.carregando ? 'Carregando…' : enc.erro ? 'Sem tabela de encaixe' : 'Sem linhas nesta disposição'}</b>
                <span>{enc.erro ? 'O servidor não entregou /api/encaixe. Abaixo, os presets da biblioteca.' : 'O Claude monta a primeira versão a partir dos presets aprovados.'}</span>
              </div>
              <section className="linha-encaixe" data-surge>
                <header><b>Todos os presets</b><small>{presets.length} na biblioteca</small></header>
                <div className="presets-linha">{presets.filter((p) => visivel(p.codigo)).map((p) => <CartaoPreset key={p.codigo} p={p} codigo={p.codigo} ator={ator} />)}</div>
              </section>
            </>
          ) : daqui.map((a) => {
            const chave = `${a.formato}·${a.quantas}`
            const fora = presets.map((p) => p.codigo).filter((c) => !a.linha.permitidos.includes(c))
            const aberta = abertas.has(chave)
            return (
              <section key={chave} className="linha-encaixe" data-surge>
                <header>
                  <b>Mídia {a.formato}</b>
                  <small>{a.quantas} mídia{a.quantas > 1 ? 's' : ''} · {a.linha.permitidos.length} permitido{a.linha.permitidos.length === 1 ? '' : 's'}</small>
                  <small>Padrão: {a.linha.padrao ? `${a.linha.padrao} ${porCodigo.get(a.linha.padrao)?.nome ?? ''}` : '—'}</small>
                  <button className="filtro" style={{ marginTop: 8, height: 30, fontSize: 12 }} onClick={() => setAbertas((s) => { const n = new Set(s); if (aberta) n.delete(chave); else n.add(chave); return n })}>
                    <span>{aberta ? 'Esconder os outros' : `Pôr outro (${fora.length})`}</span>
                  </button>
                </header>
                <div className="presets-linha">
                  {a.linha.permitidos.filter(visivel).map((c) => (
                    <CartaoPreset key={c} ator={ator} p={porCodigo.get(c)} codigo={c} padrao={a.linha.padrao === c} sim={simDaLinha(a, amostras)}
                      acoes={a.linha.padrao === c ? null : <>
                        <button onClick={() => mexer(a, (l) => { l.padrao = c })}>Padrão</button>
                        <button onClick={() => mexer(a, (l) => { l.permitidos = l.permitidos.filter((x) => x !== c) })}>Tirar</button>
                      </>} />
                  ))}
                  {aberta && fora.filter(visivel).map((c) => (
                    <CartaoPreset key={c} ator={ator} p={porCodigo.get(c)} codigo={c} fora sim={simDaLinha(a, amostras)}
                      acoes={<button onClick={() => mexer(a, (l) => { l.permitidos = [...l.permitidos, c]; if (!l.padrao) l.padrao = c })}>Pôr</button>} />
                  ))}
                </div>
              </section>
            )
          })}
        </>
      )}
    </Biblioteca>
  )
}

export function CartaoPreset({ p: p0, codigo, padrao, fora, acoes, ator, soMock, soRef, sim }: { p?: Preset; codigo: string; padrao?: boolean; fora?: boolean; acoes?: ReactNode; ator: number; soMock?: boolean; soRef?: boolean; sim?: Sim | null }) {
  // a ref (o trecho do vídeo de onde o preset saiu) parada no quadro do meio; ao passar o mouse, o mock da receita
  // anima por cima, do começo. Sem ref, o mock fica à vista e só anima no mouse. `soMock` (o encaixe do Editor): sempre
  // o mock, animando sem parar (dá para comparar os presets de olho); a ref fica para a página Presets
  const [sobre, setSobre] = useState(false)
  const p = soMock && p0 ? { ...p0, previa: undefined } : p0
  return (
    <div className={`preset${padrao ? ' padrao' : ''}${fora ? ' fora' : ''}${sobre ? ' sobre' : ''}`} title={p?.descricao} onMouseEnter={() => setSobre(true)} onMouseLeave={() => setSobre(false)}>
      <div className="quadro-preset">
        {/* na tabela de encaixe: o preset simulado na situação da linha (a divisão que a regra calcula), tocando no mouse */}
        {sim && p ? <Simulacao preset={p as unknown as PresetApi} disposicao={sim.disposicao} aspectos={sim.aspectos} amostras={sim.amostras} tocando={sobre} /> : <>
        {/* `soRef` (o encaixe do Editor): o exemplo real, parado no meio; ao passar o mouse, toca em laço. O mock só sem ref */}
        {p?.previa && soRef && <VideoRef src={p.previa} meio={(p.receita?.duracao_ref ?? 2) * 0.6} tocando={sobre} />}
        {p?.previa && !soRef && <video src={`${p.previa}#t=${((p.receita?.duracao_ref ?? 2) * 0.6).toFixed(2)}`} muted playsInline preload="metadata" />}
        {((sobre && !soRef) || !p?.previa) && <div className={`mock${p?.previa ? ' por-cima' : ''}`}><Palco receita={p?.receita} ator={ator} parado={!sobre && !soMock} /></div>}
        {p?.previa && !soRef && <span className="selo-ref">{sobre ? 'mock' : 'ref'}</span>}
        </>}
      </div>
      <span className="marcado"><Icone nome="check" /></span>
      <b>{p?.nome ?? codigo}</b>
      <small><Cod c={codigo} nome={p?.nome} />{padrao && <span className="padrao-tx">padrão</span>}</small>
      {acoes && <div className="botoes">{acoes}</div>}
    </div>
  )
}

/** A ref de um preset parada num quadro; tocando (o mouse em cima), em laço do começo. */
function VideoRef({ src, meio, tocando }: { src: string; meio: number; tocando: boolean }) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const v = ref.current
    if (!v) return
    if (tocando) { v.currentTime = 0; void v.play().catch(() => {}) } else { v.pause(); v.currentTime = meio }
  }, [tocando, meio])
  return <video ref={ref} src={`${src}#t=${meio.toFixed(2)}`} muted loop playsInline preload="metadata" />
}

// A prévia de um preset: um retângulo cinza por card da receita, entrando e saindo como ela manda, em laço. As medidas
// da receita são em % da área (x e largura da largura; y e altura da altura).
function Palco({ receita, ator, parado }: { receita?: Receita; ator: number; parado?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  const chave = useMemo(() => JSON.stringify(receita ?? null), [receita])
  useEffect(() => {
    const el = ref.current
    if (!el || !receita?.cards?.length || parado) return
    const W = el.clientWidth, H = el.clientHeight
    const ref_ = receita.duracao_ref ?? 2
    const L = ref_ + 0.9
    const pose = (p: Pose | undefined, r: Card['repouso']) => ({
      transform: `translate(${((p?.dx ?? 0) * W) / 100}px, ${((p?.dy ?? 0) * H) / 100}px) rotate(${p?.rot ?? r.rot ?? 0}deg) scale(${p?.escala ?? 1}, ${(p?.escala ?? 1) * (p?.altura ?? 1)})`,
      opacity: p?.opacidade ?? 1, filter: `blur(${((p?.desfoque ?? 0) * W) / 1080}px)`,
    })
    const anims = [...el.children].map((filho, i) => {
      const c = receita.cards![i]
      const r = c.repouso
      const t0 = (c.inicio_frac ?? 0) * ref_
      const te = Math.min(t0 + (c.entrada?.duracao ?? 0), ref_)
      const tf = (c.fim_frac ?? 1) * ref_
      const ts = Math.max(te, tf - (c.fim_frac != null ? c.saida?.duracao ?? 0 : 0))
      const descanso = pose({ rot: r.rot }, r)
      const de = c.entrada?.de ? pose(c.entrada.de, r) : descanso
      const para = c.fim_frac != null && c.saida?.para ? pose(c.saida.para, r) : { ...descanso, opacity: c.fim_frac != null ? 0 : 1 }
      const k = (t: number) => Math.min(1, Math.max(0, t / L))
      // um card que não entra (nem espera para entrar) e não sai fica à vista o laço todo: apagar no fim e acender no
      // começo de cada volta era uma piscada a cada ~3 s (o Corte seco, a Tela toda seca)
      const fixo = !c.entrada && t0 <= 0 && c.fim_frac == null
      const quadros: Keyframe[] = fixo ? [{ offset: 0, ...descanso }, { offset: 1, ...descanso }] : [
        { offset: 0, ...de, opacity: 0 }, { offset: k(t0), ...de, opacity: t0 > 0 ? 0 : de.opacity },
        { offset: k(t0) + 0.0001, ...de, easing: 'cubic-bezier(.2,.8,.2,1)' }, { offset: k(te), ...descanso },
        { offset: k(ts), ...descanso }, { offset: k(tf), ...para }, { offset: 1, ...para, opacity: 0 },
      ]
      quadros.sort((a, b) => (a.offset as number) - (b.offset as number))
      return filho.animate(quadros, { duration: L * 1000, iterations: Infinity })
    })
    return () => anims.forEach((a) => a.cancel())
    // pelo conteúdo da receita, não pelo objeto: o Editor redesenha várias vezes por segundo tocando, e cada objeto novo
    // recomeçava o laço do zero (os mocks piscavam)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave, ator, parado])
  // a receita "dividida" mede na área do insert (em cima); a "vertical", no quadro inteiro
  const area = receita?.formato === 'dividida' && ator > 0 ? 1 - ator : 1
  return (
    <div ref={ref} className="palco" style={{ height: `${area * 100}%` }}>
      {(receita?.cards ?? []).map((c, i) => {
        const r = c.repouso
        return <i key={i} style={{ left: `${r.cx - r.w / 2}%`, top: `${r.cy - r.h / 2}%`, width: `${r.w}%`, height: `${r.h}%`, zIndex: r.z ?? i, borderRadius: r.raio ? `${r.raio}px` : undefined }} />
      })}
    </div>
  )
}
