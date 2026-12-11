import { defineConfig } from '@playwright/test'

const dev = 'http://127.0.0.1:4173'
const demo = 'http://127.0.0.1:4174'

export default defineConfig({
  testDir: './tests',
  projects: [
    { name: 'workspace', testMatch: 'workspace.spec.ts', use: { baseURL: dev } },
    { name: 'demo', testMatch: 'portal.spec.ts', use: { baseURL: demo } },
  ],
  webServer: [
    { command: 'npm run dev -- --host 127.0.0.1 --port 4173', url: dev, reuseExistingServer: false },
    { command: 'npm run dev:demo -- --host 127.0.0.1 --port 4174', url: demo, reuseExistingServer: false },
  ],
})
