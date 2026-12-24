import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5174,
    proxy: {
      '/api-proxy': {
        target: 'https://d-poms.diw.go.th',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api-proxy/, '/api'),
      },
    },
  },
  preview: {
    port: 5174,
    proxy: {
      '/api-proxy': {
        target: 'https://d-poms.diw.go.th',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api-proxy/, '/api'),
      },
    },
  },
})
