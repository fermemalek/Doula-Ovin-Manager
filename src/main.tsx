import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

if (import.meta.env.PROD && (location.protocol === 'https:' || location.hostname === '127.0.0.1') && 'serviceWorker' in navigator &&
    !('Capacitor' in window && location.hostname === 'localhost')) {
  navigator.serviceWorker.register('./ov-offline.js').catch(err => console.warn('Cache hors ligne indisponible', err))
}
