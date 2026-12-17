import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'
import { detectMode } from './lib/api'

// Kick off server-detection immediately so mode is resolved before the first
// form submit. On Netlify this resolves to 'local' within the timeout.
detectMode();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
