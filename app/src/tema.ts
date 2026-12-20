// os temas que já fizemos: o desenho do ds/escuro em duas luzes (<html class="neo escuro|clara">) e o claro v2 (ds/, sem classe)
export type Tema = 'escuro' | 'clara' | 'v2'
export const TEMAS: { id: Tema; nome: string; sub: string }[] = [
  { id: 'escuro', nome: 'Escuro', sub: 'carvão, vidro e cobre' },
  { id: 'clara', nome: 'Claro', sub: 'o mesmo desenho, em papel' },
  { id: 'v2', nome: 'Claro v2', sub: 'o primeiro, cinza e grafite' },
]
export function lerTema(): Tema {
  const t = localStorage.getItem('tema')
  return t === 'v2' ? 'v2' : t === 'clara' || t === 'claro' ? 'clara' : 'escuro'
}
export function aplicarTema(t: Tema) {
  const h = document.documentElement.classList
  h.toggle('neo', t !== 'v2'); h.toggle('escuro', t === 'escuro'); h.toggle('clara', t === 'clara')
}

// A escala do app: fica em 1 em qualquer tela, como o Neo-Obsidian (antes crescia até 1,6× no ultrawide e ficava
// grande demais). O zoom no #root e o --vh/--vw continuam, para quem quiser voltar a escalar: escala() diz o fator.
let z = 1
export const escala = () => z
export function aplicarEscala() {
  document.documentElement.style.setProperty('--z', String(z))
}
