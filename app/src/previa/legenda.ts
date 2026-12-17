/** A legenda (do 19: render/src/legenda.ts, reduzida): a SF Pro Display em negrito, branca, com sombra difusa,
 *  centralizada, **uma palavra por vez** (o modo `palavra`) ou frases curtas (`frase`, até 3 palavras), na altura da
 *  disposição da cena. No 19 ela saía no ASS do ffmpeg; no 24 a prévia desenha e a exportação fotografa. Fica de fora,
 *  por enquanto: desviar de card de comentário e sumir sob um lettering. */

/** O tamanho em fração da altura do quadro (56 px num 1080×1920) e a sombra, medidos nas referências pelo 19. */
export const ESTILO = {
  fonte: "'SF Pro Display', -apple-system, system-ui, sans-serif",
  peso: 700,
  tamanho: 56 / 1920,
  sombra: { y: 3 / 1920, blur: 12 / 1920, cor: 'rgba(0,0,0,0.67)' },
}
/** A altura do centro do texto em cada disposição (fração do quadro; as do 19 por tipo de plano, e a costura nas
 *  divididas). */
const ALTURA: Record<string, number> = {
  'full-ator': 0.554,
  'dividida-50-50': 0.5,
  'dividida-70-30': 0.7,
  caixa: 0.6,
  canto: 0.6,
  'insert-tela-cheia': 0.428,
  'motion-tela-cheia': 0.504,
  comentario: 0.409,
}
/** O tempo (do 19, medido nas referências): o bloco entra 0,17 s antes da 1ª palavra; numa pausa de 0,3 s ou mais some
 *  antes da próxima palavra, numa menor fica até o próximo bloco. */
const ANTECIPA = 0.17
const SEGURA = 0.3
const MINIMO = 0.12
const SOBRA = 0.07
const FRASE = { palavras: 3, letras: 18, pausa: 0.3 }

/** O texto de uma palavra na legenda (a vírgula e o ponto e vírgula saem; a pergunta e a exclamação ficam). */
const limpar = (t: string) => t.replace(/[,;:]+$/, '')

export type Bloco = { id: string; texto: string; ini: number; fim: number; y: number }

/** Os blocos no tempo da saída. `ajustes`: o texto corrigido por palavra (`legenda.json`; '' esconde). `disposicaoEm`:
 *  a disposição da cena num instante (a altura do bloco). */
export function blocosDaLegenda(palavras: { id: string; texto: string; ini: number; fim: number }[], modo: string, ajustes: Record<string, { texto?: string }>, disposicaoEm: (t: number) => string): Bloco[] {
  const ws = [...palavras].sort((a, b) => a.ini - b.ini)
  const brutos: { id: string; texto: string; ini: number; fala: number; fimFala: number }[] = []
  for (let i = 0; i < ws.length; ) {
    let j = i
    if (modo === 'frase' && ajustes[ws[i].id]?.texto == null) {
      let letras = ws[i].texto.length
      while (
        j + 1 < ws.length &&
        j - i + 1 < FRASE.palavras &&
        ajustes[ws[j + 1].id]?.texto == null &&
        !/[.!?,;:…]$/.test(ws[j].texto) &&
        ws[j + 1].ini - ws[j].fim < FRASE.pausa &&
        letras + 1 + ws[j + 1].texto.length <= FRASE.letras
      ) {
        j++
        letras += 1 + ws[j].texto.length
      }
    }
    const grupo = ws.slice(i, j + 1)
    const texto = ajustes[ws[i].id]?.texto ?? grupo.map((w) => limpar(w.texto)).join(' ')
    const ant = brutos[brutos.length - 1]
    const ini = Math.max(ws[i].ini - ANTECIPA, 0, ant ? Math.min(ant.ini + MINIMO, ws[i].ini) : 0)
    brutos.push({ id: ws[i].id, texto, ini, fala: ws[i].ini, fimFala: ws[j].fim })
    i = j + 1
  }
  return brutos
    .map((b, k) => {
      const prox = brutos[k + 1]
      let fim = prox && prox.fala - b.fimFala < SEGURA ? prox.ini : b.fimFala - ANTECIPA + SOBRA
      fim = Math.max(fim, b.ini + 0.05)
      if (prox) fim = Math.min(fim, prox.ini)
      return { id: b.id, texto: b.texto, ini: b.ini, fim, y: ALTURA[disposicaoEm(b.fala)] ?? ALTURA['full-ator'] }
    })
    .filter((b) => b.texto.trim())
}
