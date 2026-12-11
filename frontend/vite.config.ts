import { fileURLToPath } from 'node:url'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  const rootEnv = loadEnv(mode, fileURLToPath(new URL('../', import.meta.url)), 'CSC_')
  const target = rootEnv.CSC_API_TARGET || 'http://127.0.0.1:' + (rootEnv.CSC_API_PORT || '8000')
  return {
    plugins: [react(), tailwindcss()],
    server: {
      host: rootEnv.CSC_WEB_BIND_HOST || '127.0.0.1',
      port: Number(rootEnv.CSC_WEB_PORT || 5173),
      strictPort: true,
      proxy: { '/health': target, '/api': target },
    },
  }
})
