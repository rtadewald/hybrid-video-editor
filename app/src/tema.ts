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

// A escala do app: os tamanhos são em px pensados para uma tela de ~1600×1000; numa tela maior (o ultrawide 3440×1440)
// tudo cresce junto (zoom no #root), até 1,6×; em 1920×1080 fica 1. Dentro do zoom, o vh/vw do CSS cresce junto: o CSS
// usa var(--vh)/var(--vw), já divididos pela escala. O mouse e o getBoundingClientRect vêm na escala da tela; o
// scrollTop e o clientHeight, na do layout: quem mistura os dois divide pela escala().
let z = 1
export const escala = () => z
export function aplicarEscala() {
  const medir = () => {
    z = Math.round(Math.min(1.6, Math.max(1, Math.min(innerWidth / 1600, innerHeight / 1000))) * 100) / 100
    document.documentElement.style.setProperty('--z', String(z))
  }
  medir()
  addEventListener('resize', medir)
}
