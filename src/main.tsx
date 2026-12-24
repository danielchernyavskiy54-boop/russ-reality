import { createRoot, hydrateRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { App } from './App'
import { rememberCampaign } from './entry'
import { staging, licensed } from './staging'
import '@fontsource-variable/dm-sans/index.css'
import '@fontsource/cormorant-garamond/latin-500.css'
import '@fontsource/cormorant-garamond/latin-500-italic.css'
import '@fontsource/cormorant-garamond/latin-600.css'
import './style.css'
import './buying.css'
import './costs.css'
import './selling.css'
import './discovery.css'
import './funding.css'
import './plan-print.css'

// Only the review server can serve a valid invitation. Remove it before routing or sharing.
if (staging && location.pathname.startsWith('/review/')) history.replaceState(null, '', '/')
const root = document.getElementById('root')!
const app = (
  <BrowserRouter>
    <App />
  </BrowserRouter>
)
rememberCampaign(location.search)
let local = false
try {
  local = !!localStorage.getItem(licensed ? 'russ.idx.saved' : 'russ.saved')
} catch {
  /* private browsing */
}
const dynamicSearch = licensed && /^\/(buy|invest|saved)\/?$/.test(location.pathname)
if (
  root.hasChildNodes() &&
  !dynamicSearch &&
  !location.search &&
  !location.hash &&
  !local &&
  !window.history.state?.usr
)
  hydrateRoot(root, app)
else createRoot(root).render(app)
