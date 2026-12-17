import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// A interface em :5240; a API do servidor local em :8724.
export default defineConfig({
  plugins: [react()],
  server: { port: 5240, proxy: { '/api': 'http://localhost:8724', '/midia': 'http://localhost:8724' } },
})
