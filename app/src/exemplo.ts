// Projeto de EXEMPLO, só para a casca do Editor existir antes do motor. Sai quando o servidor entregar projetos de verdade.
export type Cena = { n: number; disposicao: string; tipo: string; fala: string; inicio: number; fim: number; miniatura: string }
export type Comentario = { t: number; texto: string }

const falas: [string, string, string][] = [
  ['Full ator', '', 'Esse é o Skydive.'],
  ['Dividida 70/30', 'vídeo oficial', 'Ele entende o que você quer.'],
  ['Canto', 'gravação de tela', 'E usa o computador para fazer por você.'],
  ['Dividida 70/30', 'vídeo oficial', 'Basta você falar o que quer, que ela já sai usando o seu computador.'],
  ['Motion tela cheia', 'motion', 'Do começo ao fim.'],
  ['Caixa', 'gravação de tela', 'Abre o e-mail, escreve e envia sozinha.'],
  ['Dividida 70/30', 'vídeo da comunidade', 'E já tem gente mostrando casos de uso.'],
]
const inicios = [0, 6.5, 13, 19.5, 25, ...Array.from({ length: 13 }, (_, i) => +(25 + (51 / 14) * (i + 1)).toFixed(2)), 76]
const minis = ['op2', 'op1', 'op3', 'previa', 'op2', 'op3', 'op1']

export const exemplo = {
  nome: 'Skydive',
  formato: '9:16',
  versao: 'v2',
  duracao: 76,
  cenas: inicios.slice(0, -1).map((inicio, i): Cena => {
    const [disposicao, tipo, fala] = falas[i % falas.length]
    return { n: i + 1, disposicao, tipo, fala, inicio, fim: inicios[i + 1], miniatura: `/exemplo/${minis[i % minis.length]}.png` }
  }),
  comentarios: [
    { t: 22, texto: 'trocar por gravação nossa' },
    { t: 41, texto: 'zoom demais aqui' },
    { t: 62, texto: 'som mais baixo' },
  ] as Comentario[],
}

export const tempo = (t: number) => `${Math.floor(t / 60)}:${String(Math.round(t % 60)).padStart(2, '0')}`
