import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import './cor.css' // a camada de cor, por último: vale sobre o CSS de cada tela
import './tema-escuro.css' // o tema escuro, com <html class="escuro">

// o tema antes do primeiro quadro, para não piscar claro
document.documentElement.classList.toggle('escuro', localStorage.getItem('tema') !== 'claro')

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
