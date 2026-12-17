// A entrada da tela: os blocos ([data-surge]) surgem um a um na ordem de leitura (110 ms); o que mora dentro deles
// (as linhas das listas, as opções, os segmentos) vem logo atrás, em cascata curta (35 ms).
const FILHOS = '.linha-cena, .opcao, .campo-linha, .coms li, .seg, .item, .filtro'

export function entrada(raiz: ParentNode, inicio = 0) {
  raiz.querySelectorAll<HTMLElement>('[data-surge]').forEach((bloco, i) => {
    const d = inicio + i * 110
    anima(bloco, d, true)
    bloco.querySelectorAll<HTMLElement>(FILHOS).forEach((f, j) => anima(f, d + 160 + Math.min(j, 18) * 35, false))
  })
}

function anima(el: HTMLElement, atraso: number, bloco: boolean) {
  el.classList.remove('entra')
  el.classList.add('surge')
  void el.offsetWidth
  el.style.animationDelay = `${atraso}ms`
  el.classList.add('entra')
  el.classList.toggle('bloco', bloco)
  el.addEventListener('animationend', () => { el.classList.remove('surge', 'entra', 'bloco'); el.style.animationDelay = '' }, { once: true })
}
