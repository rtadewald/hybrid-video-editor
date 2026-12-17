import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import './cor.css' // a camada de cor, por último: vale sobre o CSS de cada tela

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
