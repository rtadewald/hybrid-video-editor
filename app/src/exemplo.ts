// Projeto de EXEMPLO, só para a casca do Editor existir antes do motor. Sai quando o servidor entregar projetos de verdade.
export type Cena = { n: number; disposicao: string; titulo: string; fala: string; insert: string; preset: string; inicio: number; fim: number }
export type Comentario = { t: number; texto: string; aplicado: boolean }

const CENAS: [string, string, string, string][] = [
  ['Full ator', 'Esse é o Skydive.', 'Esse é o Skydive.', ''],
  ['Tela cheia', 'Interface inicial', 'Ele entende o que você quer.', 'gravação de tela'],
  ['Full ator', 'Ele usa IA de verdade.', 'E usa IA de verdade para fazer por você.', ''],
  ['Dividida 70/30', 'vídeo oficial', 'Basta você falar o que quer, que ela já sai usando o seu computador.', 'vídeo oficial'],
  ['Tela cheia', 'Biblioteca de motions', 'Tem uma biblioteca inteira de motions.', 'gravação de tela'],
  ['Full ator', 'Milhares de opções.', 'Milhares de opções.', ''],
  ['Tela cheia', 'Presets prontos', 'Com presets prontos para usar.', 'gravação de tela'],
  ['Dividida 70/30', 'depoimento', 'E quem usa já mostra o resultado.', 'vídeo da comunidade'],
  ['Full ator', 'Exporta em 4K.', 'E exporta em 4K.', ''],
  ['Tela cheia', 'Configurações', 'Tudo se ajusta do seu jeito.', 'gravação de tela'],
  ['Full ator', 'Simples e poderoso.', 'Simples e poderoso.', ''],
  ['Dividida 70/30', 'vídeo oficial', 'Abre o e-mail, escreve e envia sozinha.', 'vídeo oficial'],
  ['Tela cheia', 'Linha do tempo', 'Você vê tudo na linha do tempo.', 'gravação de tela'],
  ['Full ator', 'Tudo no fluxo.', 'Tudo no fluxo.', ''],
  ['Tela cheia', 'Transições', 'Com transições entre as cenas.', 'gravação de tela'],
  ['Full ator', 'Feito pra criadores.', 'Feito pra criadores.', ''],
  ['Dividida 70/30', 'depoimento', 'E já tem gente mostrando casos de uso.', 'vídeo da comunidade'],
  ['Full ator', 'Skydive. Vá mais longe.', 'Skydive. Vá mais longe.', ''],
]
const DURS = [4, 5, 5, 9, 4, 5, 4, 4, 3, 4, 3, 4, 3, 4, 3, 4, 4, 4.3]

let t = 0
export const exemplo = {
  nome: 'Skydive',
  formato: '9:16',
  versao: 'v2',
  duracao: DURS.reduce((a, b) => a + b, 0),
  cenas: CENAS.map(([disposicao, titulo, fala, insert], i): Cena => {
    const inicio = t
    t += DURS[i]
    return { n: i + 1, disposicao, titulo, fala, insert, preset: insert ? 'PRE-07 Vitrine' : '—', inicio, fim: t }
  }),
  comentarios: [
    { t: 22, texto: 'trocar por gravação nossa', aplicado: false },
    { t: 41, texto: 'zoom demais aqui', aplicado: false },
    { t: 62, texto: 'som mais baixo', aplicado: true },
  ] as Comentario[],
}

export const tempo = (s: number, dec = false) =>
  `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}${dec ? ',' + Math.floor((s % 1) * 10) : ''}`
export const dois = (n: number) => String(n).padStart(2, '0')
