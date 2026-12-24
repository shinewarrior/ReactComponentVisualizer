import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { loadCliProject } from './cliProject'
import './i18n'
import './styles.css'

const project = await loadCliProject()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App project={project} />
  </StrictMode>,
)
