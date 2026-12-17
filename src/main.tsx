import { createRoot, hydrateRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { App } from './App'
import { rememberCampaign } from './entry'
import '@fontsource-variable/dm-sans/index.css'
import '@fontsource/cormorant-garamond/latin-500.css'
import '@fontsource/cormorant-garamond/latin-500-italic.css'
import '@fontsource/cormorant-garamond/latin-600.css'
import './style.css'
import './buying.css'
import './costs.css'
import './selling.css'
import './discovery.css'
import './plan-print.css'

const root = document.getElementById('root')!
const app = (
  <BrowserRouter>
    <App />
  </BrowserRouter>
)
rememberCampaign(location.search)
let local = false
try {
  local = !!localStorage.getItem('russ.saved')
} catch {
  /* private browsing */
}
if (root.hasChildNodes() && !location.search && !location.hash && !local && !window.history.state?.usr)
  hydrateRoot(root, app)
else createRoot(root).render(app)
