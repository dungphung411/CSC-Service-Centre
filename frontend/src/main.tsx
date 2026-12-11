import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'

const root = document.getElementById('root')
if (!root) throw new Error('Application mount point missing')

const renderer = createRoot(root)
if (import.meta.env.MODE === 'demo') {
  void import('./app.tsx').then(({ App }) => renderer.render(<StrictMode><App /></StrictMode>))
} else {
  void import('./workspace.tsx').then(({ WorkspaceApp }) => renderer.render(<StrictMode><WorkspaceApp /></StrictMode>))
}