import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// Dev proxy: SPA calls /api/*, /events (SSE) and /health and they reach the realtime Node server on :8787.
// /health matters: the SPA probes it on startup to decide between server mode and the localStorage fallback.
// Without this entry the probe hits Vite itself (index.html), the app silently drops to localStorage
// and the dev server in server/index.mjs is never used.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': { target: 'http://localhost:8787', changeOrigin: true },
      '/events': { target: 'http://localhost:8787', changeOrigin: true, ws: false },
      '/health': { target: 'http://localhost:8787', changeOrigin: true },
    },
  },
})
