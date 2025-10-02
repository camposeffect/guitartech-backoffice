import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  base: './', // importante para deploy em subdiretório (Netlify)
  plugins: [react(), tailwindcss()],
  build: {
    outDir: 'dist',
    rollupOptions: {
      input: './index.html',
      external: ["@guitartech/firebase"], // conforme antes
    },
  },
})
