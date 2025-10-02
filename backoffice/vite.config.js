import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    outDir: 'dist',  // sai para a pasta dist
    rollupOptions: {
      input: './index.html',  // entry point
      external: ["@guitartech/firebase"],  // <-- indica este pacote para não empacotar
    },
  },
})
