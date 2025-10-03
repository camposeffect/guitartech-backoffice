import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  base: './', // importante para deploy em subdiretório (Netlify)
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      // Aponta o alias "@guitartech/firebase" para o ficheiro local do backoffice
      '@guitartech/firebase': path.resolve(__dirname, 'src/firebase/firebaseClient.js')
    }
  },
  build: {
    outDir: 'dist',
    rollupOptions: {
      input: './index.html',
      // remove external, deixa o Vite empacotar o módulo
    },
  },
})
