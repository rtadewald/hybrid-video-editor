// A entrada da tela: os blocos ([data-surge]) surgem um a um na ordem de leitura (110 ms); o que mora dentro deles
// (.menu-item, .cena, .opcao, .ajuste, .coms li, .barra, .item, .stat) vem logo atrás, em cascata curta (45 ms).
const FILHOS = '.menu-item, .cena, .opcao, .ajuste, .coms li, .barra, .item, .lista li, .stat'

export function entrada(raiz: ParentNode, inicio = 0) {
  raiz.querySelectorAll<HTMLElement>('[data-surge]').forEach((bloco, i) => {
    const d = inicio + i * 110
    anima(bloco, d, true)
    bloco.querySelectorAll<HTMLElement>(FILHOS).forEach((f, j) => anima(f, d + 180 + Math.min(j, 14) * 45, false))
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
