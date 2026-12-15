// Run the Windows virtualenv from any directory using the repository's .env.
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { fileURLToPath } from 'node:url'

const cwd = fileURLToPath(new URL('./', import.meta.url))
const config = parseEnv(readFileSync(new URL('../.env', import.meta.url), 'utf8'))
const env = {
  CSC_DB_HOST: '127.0.0.1',
  CSC_REDIS_URL: 'redis://127.0.0.1:6379/0',
  ...process.env,
  ...Object.fromEntries(Object.entries(config).filter(([key]) => key.startsWith('CSC_'))),
}
const args = process.argv.slice(2)
const command = args.length ? args : [
  'uvicorn', 'app.main:app', '--reload', '--host', '127.0.0.1', '--port', env.CSC_API_PORT || '8000',
]
const result = spawnSync(fileURLToPath(new URL('./.venv/Scripts/python.exe', import.meta.url)),
  ['-m', ...command], { cwd, env, stdio: 'inherit' })
if (result.error) throw result.error
process.exitCode = result.status ?? 1
