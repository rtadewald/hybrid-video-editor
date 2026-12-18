import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { aplicarEscala, aplicarTema, lerTema } from './tema'
import './cor.css' // a camada de cor, por último: vale sobre o CSS de cada tela
import './tema.css' // o tema: <html class="neo escuro|clara">; o claro v2 é sem classe

// o tema antes do primeiro quadro, para não piscar
aplicarTema(lerTema())
aplicarEscala()

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
