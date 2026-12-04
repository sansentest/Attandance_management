import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'

// Register Service Worker for PWA 1-Click Install using Vite BASE_URL
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const base = import.meta.env.BASE_URL || '/'
    const swPath = `${base.endsWith('/') ? base : `${base}/`}sw.js`
    navigator.serviceWorker.register(swPath)
      .then((reg) => {
        reg.update().catch(() => {})
        console.log('[PWA] Service Worker registered with scope:', reg.scope)
      })
      .catch((err) => {
        console.warn('[PWA] Service Worker registration failed:', err)
      })
  })
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
