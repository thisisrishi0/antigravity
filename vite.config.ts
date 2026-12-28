import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Use relative base so the app works on GitHub Pages subpaths, custom domains, and local previews.
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    target: 'es2020',
    outDir: 'dist',
  },
  server: {
    host: true,
    port: 5173,
  },
})
