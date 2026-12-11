import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './app.tsx'
import { PilotApp } from './pilot.tsx'
import './styles.css'

const root = document.getElementById('root')
if (!root) throw new Error('Application mount point missing')
const pilot = import.meta.env.VITE_CSC_DEFAULT_WORKSPACE === 'pilot'
  || new URLSearchParams(location.search).get('workspace') === 'pilot'
  || location.hash.startsWith('#/login/')
createRoot(root).render(<StrictMode>{pilot ? <PilotApp /> : <App />}</StrictMode>)
