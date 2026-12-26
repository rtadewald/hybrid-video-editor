/** O que a prévia lê: o projeto como a API entrega (`GET /api/projetos/<slug>`, servidor/api.md) e a biblioteca
 *  (`/api/presets`, `/api/motions`, `/api/sons`). Só os campos que a prévia usa; o resto passa sem ser lido. */
import type { Receita } from './presets'

export type Curva = [number, number, number, number]
export type EfeitoTransicao = { tipo: string; antes?: number; depois?: number; forca?: number }
/** Um estilo CSS como objeto (o `React.CSSProperties` do 18). */
export type Estilo = Record<string, string | number | undefined>

export type Intensidade = 'baixo' | 'medio'
/** Um momento de som de um preset (do 19: render/src/sons.ts). */
/** Um momento de som de um preset (ou de uma transição): `som` é o padrão (null: mudo) e `opcoes`, os outros sons que
 *  cabem ali; a cena escolhe entre eles ou silencia (`encaixe.ajustes.sons[momento]`; na transição,
 *  `enriquecimento.entrada_som`). Som solto na cena não existe mais: o som é do preset e da transição. */
export type SomMomento = { momento: 'entrada' | 'troca' | 'saida' | 'mergulho' | 'zoom'; som: string | null; opcoes?: string[]; intensidade: Intensidade; atraso: number }
/** Uma transição como vem de /api/transicoes: o som do corte (com as opções) e o efeito sobre o quadro montado (do 18:
 *  `tipo` seco · luz · brilho · preto · zoom, quanto dura antes e depois do corte, em s, e a força, de 0 a 1). */
export type TransicaoApi = { codigo: string | null; id: string; nome?: string; efeito?: EfeitoTransicao; som?: { som: string | null; opcoes?: string[]; intensidade?: Intensidade; atraso?: number } | null }

/** Uma mídia do banco como vem em `opcoes_info`. `largura`/`altura` e, num trecho, `inicio`/`fim` (s no arquivo) são
 *  opcionais: sem as medidas, a proporção sai do `formato` ("16:10"); sem `inicio`, o vídeo toca do zero. */
export type MidiaApi = {
  codigo: string
  nome?: string
  tipo: string
  formato?: string | null
  duracao?: number | null
  miniatura?: string | null
  url: string
  largura?: number | null
  altura?: number | null
  inicio?: number | null
  fim?: number | null
  /** o recorte (fração do quadro do arquivo); `largura`/`altura` já são as dele */
  recorte?: { x: number; y: number; w: number; h: number } | null
  /** o cache de exportação que cobre a mídia (o render toca ele) */
  exportacao?: { url: string; desde: number; ate: number } | null
}
export type MotionInfoApi = { codigo: string; nome?: string; previa?: string | null; id?: string }

export type CenaApi = {
  n: number
  palavras: [string, string]
  disposicao: string
  tipo: string | null
  escolhida: number
  encaixe: { preset: string | null; ajustes: Record<string, unknown>; rapidos?: Record<string, string> }
  enriquecimento: { entrada: string | null; sons: { som: string; palavra: string }[] }
  efetiva: { disposicao: string; tipo: string | null; aparece?: string; midias: string[]; motion: string | null; campos: Record<string, unknown>; recorte?: { palco: 'vertical' | 'dividida' | 'alto'; cx: number; cy: number } | null; entrada?: string | null; entrada_do_par?: boolean }
  ini: number | null
  fim: number | null
  fala?: string
  opcoes_info?: { midias: MidiaApi[]; motion: MotionInfoApi | null }[]
  encaixe_linha?: { padrao: string; permitidos: string[]; sempre?: string[] } | null
  legenda_y?: number | null // a altura da legenda só nesta cena (cena N legenda)
  sem_legenda?: boolean // a legenda desligada só nesta cena (cena N legenda nao)
}

export type ProjetoApi = {
  slug: string
  projeto: {
    formato: '9:16' | '16:9' | string
    saida: { largura: number; altura: number }
    enquadramento?: { x?: number }
    velocidade?: number
    look?: { vinheta?: string | null }
    fundo?: string
    audio?: { fundo?: string | null; fundo_mudo?: boolean; trocas?: { palavra: string; trilha: string }[]; niveis?: { ator?: number; presets?: number; fundo?: number } }
    legenda?: { ligada?: boolean; modo?: string }
  }
  legenda?: { ajustes?: Record<string, { texto?: string }> }
  duracao: number
  clipes: { fonte: string; inicio: number; fim: number; ini: number; fim_saida: number; intercalado?: boolean }[]
  /** Os vídeos de fora com o som deles entre duas falas (`cortes intercalar`): a mídia, o instante na saída e a tela (o
   *  motion com os campos; sem motion, a mídia na tela toda). */
  intercalados?: { midia: string; depois: string; ini: number; fim: number; inicio: number; motion?: string | null; campos?: Record<string, unknown> }[]
  fontes: Record<string, { proxy: string; original?: string | null; rosto?: string | null; recorte?: string | null; recorte_hd?: string | null; aberto?: { proxy: string; original: string; R: number; x: number } | null; largura?: number; altura?: number; fps?: string }>
  palavras: { id: string; texto: string; ini: number; fim: number }[]
  cenas: CenaApi[]
}

export type PresetApi = { codigo: string; id: string; nome: string; descricao?: string; formato: 'vertical' | 'dividida'; receita: Receita; divisao_tipo?: 'area' | 'card' | 'atras'; rapidos?: string[] }
export type MotionApi = { codigo: string; id: string; nome?: string; campos?: Record<string, unknown>; escreve_fala?: boolean }
/** Um som da biblioteca (o `biblioteca/sons/catalogo.json` com o código e o endereço). */
export type SomApi = { codigo: string; id: string; nome?: string; duracao?: number; ataque?: number; url: string }
export type BibliotecaPrevia = { presets: PresetApi[]; motions: MotionApi[]; sons: SomApi[]; transicoes?: TransicaoApi[] }
