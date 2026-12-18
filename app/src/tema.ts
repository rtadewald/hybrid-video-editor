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
