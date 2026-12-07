import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import '@fontsource-variable/vazirmatn'
import './styles.css'
import './paper.css'
import App from './App'
import { AuthProvider } from './auth'

const pal = new URLSearchParams(location.search).get('palette') || localStorage.getItem('palette')
if (pal) { localStorage.setItem('palette', pal); document.documentElement.dataset.palette = pal }

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
)
