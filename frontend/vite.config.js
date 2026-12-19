import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { viteSingleFile } from 'vite-plugin-singlefile'

// `npm run dev` / `npm run build`       -> talks to the Django REST API
// `npm run dev:demo` / `npm run build:demo` -> runs fully in the browser
//    (in-browser mock backend, single self-contained HTML file for phones)
export default defineConfig(({ mode }) => ({
  plugins: [react(), ...(mode === 'demo' ? [viteSingleFile()] : [])],
  base: './',
  build: { outDir: mode === 'demo' ? 'dist-demo' : 'dist' },
  server: {
    host: true,
    fs: { allow: ['..'] },
    proxy: { '/api': 'http://localhost:8000', '/media': 'http://localhost:8000' },
  },
}))
