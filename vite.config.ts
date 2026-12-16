import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Dev proxy: SPA calls /api/* and /events (SSE) and they reach the realtime Node server on :8787.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': { target: 'http://localhost:8787', changeOrigin: true },
      '/events': { target: 'http://localhost:8787', changeOrigin: true, ws: false },
    },
  },
})
