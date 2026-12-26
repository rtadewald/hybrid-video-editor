import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// A interface em :5240; a API do servidor local em :8724.
export default defineConfig({
  plugins: [react()],
  // duas páginas: o app (index.html) e a página que a exportação fotografa (render.html); no Vite 8 o `input` de cima
  // vale para o build (build.rolldownOptions.input) e para o dev
  input: { index: 'index.html', render: 'render.html' },
  server: { port: 5240, allowedHosts: ['.ts.net'], proxy: { '/api': 'http://localhost:8724', '/midia': 'http://localhost:8724' } },
})
