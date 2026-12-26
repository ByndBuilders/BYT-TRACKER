import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'
import { detectMode } from './lib/api'

// Kick off server-detection immediately so mode is resolved before the first
// form submit. With a backend configured this never resolves to 'local'; if the
// API is unreachable the login screen says so instead of switching storage.
detectMode().catch(() => {});

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
