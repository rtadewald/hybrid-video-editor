import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import Icone from '../Icone'
import { useApi } from '../api'
import Biblioteca, { Aviso, Grupo, casa, Cod } from './Biblioteca'

// Presets: a tabela de encaixe (spec §2.3), uma disposição por vez. Para cada formato de mídia e quantidade, os presets
// permitidos e o padrão; o criador marca outro padrão, tira e põe permitidos, e grava (PUT /api/encaixe).
type Pose = { dx?: number; dy?: number; escala?: number; altura?: number; rot?: number; opacidade?: number; desfoque?: number }
type Card = { inicio_frac?: number; fim_frac?: number | null; repouso: { cx: number; cy: number; w: number; h: number; rot?: number; raio?: number; z?: number }; entrada?: { duracao?: number; de?: Pose } | null; saida?: { duracao?: number; para?: Pose } | null }
type Receita = { formato?: string; duracao_ref?: number; cards?: Card[] }
export type Preset = { codigo: string; id: string; nome: string; descricao?: string; formato?: string; receita?: Receita; previa?: string }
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

export default function Presets() {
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
  const topo = <div className="seg-ctl">{['9:16', '16:9'].map((s) => <button key={s} className={saida === s ? 'ativo' : ''} onClick={() => { setSaida(s); setDisp('') }}>{s}</button>)}</div>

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
                    <CartaoPreset key={c} ator={ator} p={porCodigo.get(c)} codigo={c} padrao={a.linha.padrao === c}
                      acoes={a.linha.padrao === c ? null : <>
                        <button onClick={() => mexer(a, (l) => { l.padrao = c })}>Padrão</button>
                        <button onClick={() => mexer(a, (l) => { l.permitidos = l.permitidos.filter((x) => x !== c) })}>Tirar</button>
                      </>} />
                  ))}
                  {aberta && fora.filter(visivel).map((c) => (
                    <CartaoPreset key={c} ator={ator} p={porCodigo.get(c)} codigo={c} fora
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

export function CartaoPreset({ p: p0, codigo, padrao, fora, acoes, ator, soMock }: { p?: Preset; codigo: string; padrao?: boolean; fora?: boolean; acoes?: ReactNode; ator: number; soMock?: boolean }) {
  // a ref (o trecho do vídeo de onde o preset saiu) parada no quadro do meio; ao passar o mouse, o mock da receita
  // anima por cima, do começo. Sem ref, o mock fica à vista e só anima no mouse. `soMock` (o encaixe do Editor): sempre
  // o mock, animando sem parar (dá para comparar os presets de olho); a ref fica para a página Presets
  const [sobre, setSobre] = useState(false)
  const p = soMock && p0 ? { ...p0, previa: undefined } : p0
  return (
    <div className={`preset${padrao ? ' padrao' : ''}${fora ? ' fora' : ''}${sobre ? ' sobre' : ''}`} title={p?.descricao} onMouseEnter={() => setSobre(true)} onMouseLeave={() => setSobre(false)}>
      <div className="quadro-preset">
        {p?.previa && <video src={`${p.previa}#t=${((p.receita?.duracao_ref ?? 2) * 0.6).toFixed(2)}`} muted playsInline preload="metadata" />}
        {(sobre || !p?.previa) && <div className={`mock${p?.previa ? ' por-cima' : ''}`}><Palco receita={p?.receita} ator={ator} parado={!sobre && !soMock} /></div>}
        {p?.previa && <span className="selo-ref">{sobre ? 'mock' : 'ref'}</span>}
      </div>
      <span className="marcado"><Icone nome="check" /></span>
      <b>{p?.nome ?? codigo}</b>
      <small><Cod c={codigo} nome={p?.nome} />{padrao && <span className="padrao-tx">padrão</span>}</small>
      {acoes && <div className="botoes">{acoes}</div>}
    </div>
  )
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
