import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './index.css'
import { DEMO } from './demo'

function DemoBanner() {
    return (
        <div style={{ background: '#4f46e5', color: '#fff', padding: '8px 16px', fontSize: '14px', textAlign: 'center', lineHeight: 1.4 }}>
            Demonstração com documentos de exemplo: nada é enviado a um servidor.{' '}
            <a href="https://github.com/Tutusvip/neuralpdf-intelligence" style={{ color: '#fff', fontWeight: 700 }}>Código e versão completa no GitHub</a>
        </div>
    )
}

ReactDOM.createRoot(document.getElementById('root')).render(
    <React.StrictMode>
        {DEMO && <DemoBanner />}
        <App />
    </React.StrictMode>,
)
