import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { proxy: {
    '/health': process.env.CSC_API_TARGET ?? 'http://127.0.0.1:8000',
    '/api': process.env.CSC_API_TARGET ?? 'http://127.0.0.1:8000',
  } },
})
