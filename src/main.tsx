import { useState, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes, useLocation } from 'react-router-dom'
import '@fontsource-variable/dm-sans/index.css'
import '@fontsource/cormorant-garamond/latin-500.css'
import '@fontsource/cormorant-garamond/latin-500-italic.css'
import '@fontsource/cormorant-garamond/latin-600.css'
import './style.css'
import { Header, Footer, savedContext } from './ui'
import { HomePage } from './Home'
import { Browse, Detail, Missing } from './Browse'
import { homes } from './data'
import { articles } from './editorial'
import { Plan } from './Plan'
import { Contact } from './Contact'
import { Finance } from './Finance'
import { About, Sell, Sold, Article, Insights, Credits } from './Pages'
const pages: Record<string, [string, React.ReactNode]> = {
  '/': ['Real Estate. Real Results.', <HomePage />],
  '/buy': ['Explore homes', <Browse />],
  '/invest': ['Invest', <Browse invest />],
  '/saved': ['Saved homes', <Browse saved />],
  '/financing': ['Financing', <Finance />],
  '/sell': ['Sell', <Sell />],
  '/sold': ['Sold portfolio', <Sold />],
  '/about': ['About Russ', <About />],
  '/insights': ['Market insights', <Insights />],
  '/contact': ['Talk to Russ', <Contact />],
  '/plan': ['Buying plan', <Plan />],
  '/valuation': ['Selling plan', <Plan selling />],
  '/credits': ['Image credits', <Credits />],
  '/homes/:id': ['Home', <Detail />],
  '/insights/:id': ['Article', <Article />],
}
const key = 'russ.saved'
function App() {
  const loc = useLocation(),
    path = loc.pathname.replace(/\/$/, '') || '/'
  const [ids, save] = useState<string[]>(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(key) || '[]')
      return homes.filter((h) => Array.isArray(parsed) && parsed.includes(h.id)).map((h) => h.id)
    } catch {
      return []
    }
  })
  function toggle(id: string) {
    const next = ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id]
    save(next)
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch {
      /* Use memory when storage is disabled. */
    }
  }
  useEffect(() => {
    const title =
      pages[path]?.[0] ||
      homes.find((h) => '/homes/' + h.id === path)?.name ||
      articles.find((a) => '/insights/' + a.id === path)?.title ||
      'Page unavailable'
    document.title = title + ' | Russ Realty Group'
    document.querySelector('link[rel="canonical"]')?.setAttribute('href', 'https://russ.chillyx.com' + path)
    if (loc.hash) document.getElementById(loc.hash.slice(1))?.scrollIntoView()
    else window.scrollTo({ top: 0, behavior: 'instant' })
  }, [path, loc.hash])
  return (
    <savedContext.Provider value={{ ids, toggle }}>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <Header />
      <main id="main" key={path + (path === '/contact' ? loc.key : '')}>
        <Routes>
          {Object.entries(pages).map(([to, [, el]]) => (
            <Route path={to} key={to} element={el} />
          ))}
          <Route path="*" element={<Missing />} />
        </Routes>
      </main>
      <Footer />
    </savedContext.Provider>
  )
}
createRoot(document.getElementById('root')!).render(
  <BrowserRouter>
    <App />
  </BrowserRouter>,
)
