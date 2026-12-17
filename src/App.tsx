import { useState, useEffect, lazy, Suspense } from 'react'
import { Route, Routes, useLocation } from 'react-router-dom'
import { Privacy, Terms } from './Notices'
import { InventoryProvider } from './Inventory'
import { metadata } from './seo'
import { Funding } from './Resources'
import { Header, Footer, savedContext } from './ui'
import { HomePage } from './Home'
import { Browse, Detail, Missing } from './Browse'
import { homes } from './data'
import { Plan } from './Plan'
import { Contact } from './Contact'
import { Finance } from './Finance'
import { About, Sell, Sold, Article, Insights, Credits } from './Pages'
const Office = lazy(() => import('./Office'))
const pages: Record<string, React.ReactNode> = {
  '/': <HomePage />,
  '/buy': <Browse />,
  '/invest': <Browse invest />,
  '/saved': <Browse saved />,
  '/funding': <Funding />,
  '/financing': <Finance />,
  '/sell': <Sell />,
  '/sold': <Sold />,
  '/about': <About />,
  '/insights': <Insights />,
  '/contact': <Contact />,
  '/plan': <Plan />,
  '/valuation': <Plan selling />,
  '/privacy': <Privacy />,
  '/terms': <Terms />,
  '/credits': <Credits />,
  '/homes/:id': <Detail />,
  '/insights/:id': <Article />,
}
const key = 'russ.saved'
export function App() {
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
    const meta = metadata(path)
    document.title = meta.title
    document.querySelector('link[rel="canonical"]')?.setAttribute('href', meta.url)
    document.querySelector('meta[name="description"]')?.setAttribute('content', meta.description)
    for (const k of ['url', 'title', 'description', 'image'] as const)
      document.querySelector('meta[property="og:' + k + '"]')?.setAttribute('content', meta[k])
    document
      .querySelector('meta[property="og:type"]')
      ?.setAttribute('content', meta.article ? 'article' : 'website')
    const data = document.getElementById('page-data')
    if (data && JSON.parse(data.textContent || '{}').url !== meta.url) data.remove()
    if (loc.hash) document.getElementById(loc.hash.slice(1))?.scrollIntoView()
    else window.scrollTo({ top: 0, behavior: 'instant' })
  }, [path, loc.hash])
  if (path === '/admin')
    return (
      <Suspense
        fallback={
          <main className="wrap page" role="status">
            Opening the office…
          </main>
        }
      >
        <Office />
      </Suspense>
    )
  return (
    <InventoryProvider>
      <savedContext.Provider value={{ ids, toggle }}>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <Header />
        <main id="main" key={path + (path === '/contact' ? loc.key : '')}>
          <Routes>
            {Object.entries(pages).map(([to, el]) => (
              <Route path={to} key={to} element={el} />
            ))}
            <Route path="*" element={<Missing />} />
          </Routes>
        </main>
        <Footer />
      </savedContext.Provider>
    </InventoryProvider>
  )
}
