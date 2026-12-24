import { useState, useEffect, lazy, Suspense } from 'react'
import { Link, Route, Routes, useLocation } from 'react-router-dom'
import { Privacy, Terms } from './Notices'
import { InventoryProvider } from './Inventory'
import { metadata } from './seo'
import { Funding } from './Funding'
import { Header, Footer, savedContext } from './ui'
import { HomePage } from './Home'
import { Browse, Detail, Missing } from './Browse'
import { homes } from './data'
import { articles } from './editorial'
import { SellerPlan } from './Plan'
import { BuyingPlan } from './BuyingPlan'
import { JourneyProvider, useJourney } from './Journey'
import { Contact } from './Contact'
import { Finance } from './Finance'
import { Sell } from './Sell'
import { About, Sold, Article, Insights, Credits } from './Pages'
import { staging, licensed } from './staging'
import { publicId, saveLimit } from './idxSearch'
import { LicensedBrowse } from './LicensedBrowse'
import { Fragment } from 'react'
const Catalog = licensed ? Fragment : InventoryProvider
const Office = staging ? null : lazy(() => import('./Office'))
const pages: Record<string, React.ReactNode> = {
  '/': <HomePage />,
  '/buy': licensed ? <LicensedBrowse /> : <Browse />,
  '/invest': licensed ? <LicensedBrowse invest /> : <Browse invest />,
  '/saved': licensed ? <LicensedBrowse saved /> : <Browse saved />,
  '/funding': <Funding />,
  '/financing': <Finance />,
  '/sell': <Sell />,
  '/sold': <Sold />,
  '/about': <About />,
  '/insights': <Insights />,
  '/contact': <Contact />,
  '/plan': <BuyingPlan />,
  '/valuation': <SellerPlan />,
  '/privacy': <Privacy />,
  '/terms': <Terms />,
  '/credits': <Credits />,
  '/homes/:id': licensed ? <Missing /> : <Detail />,
  '/insights/:id': <Article />,
}
function ReturnToPlan() {
  const { step, saleStep, seller } = useJourney()
  const { pathname } = useLocation()
  const sellerGuide = articles.some((a) => a.category === 'Selling' && pathname === '/insights/' + a.id)
  if (
    (saleStep || seller.city) &&
    (sellerGuide || pathname === '/sold' || ((pathname === '/insights' || pathname === '/about') && !step))
  )
    return (
      <div className="returnPlan">
        <Link to="/valuation">
          {saleStep === 3 ? 'View my selling plan' : 'Continue my selling plan'} <span aria-hidden>→</span>
        </Link>
      </div>
    )
  return step && !['/plan', '/contact', '/', '/valuation', '/sell'].includes(pathname) ? (
    <div className="returnPlan">
      <Link to="/plan">
        {step === 8 ? 'View my buying plan' : 'Continue my buying plan'} <span aria-hidden="true">→</span>
      </Link>
    </div>
  ) : null
}
const key = licensed ? 'russ.idx.saved' : 'russ.saved'
export function App() {
  const loc = useLocation(),
    path = loc.pathname.replace(/\/$/, '') || '/'
  const [ids, save] = useState<string[]>(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(key) || '[]')
      if (licensed)
        return Array.isArray(parsed)
          ? [...new Set(parsed.filter((v): v is string => typeof v === 'string' && publicId.test(v)))].slice(
              0,
              saveLimit,
            )
          : []
      return homes.filter((h) => Array.isArray(parsed) && parsed.includes(h.id)).map((h) => h.id)
    } catch {
      return []
    }
  })
  function toggle(id: string) {
    if (licensed && (!publicId.test(id) || (!ids.includes(id) && ids.length >= saveLimit))) return
    storeSaved(ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id])
  }
  const forget = (removed: string[]) => storeSaved(ids.filter((id) => !removed.includes(id)))
  function storeSaved(next: string[]) {
    save(next)
    try {
      localStorage.setItem(key, JSON.stringify(next))
    } catch {
      /* Use memory when storage is disabled. */
    }
  }
  useEffect(() => {
    const meta = metadata(path, staging || import.meta.env.DEV, loc.search, licensed)
    document.title = meta.title
    document.querySelector('meta[name="robots"]')?.setAttribute('content', meta.robots)
    document.querySelector('link[rel="canonical"]')?.setAttribute('href', meta.url)
    document.querySelector('meta[name="description"]')?.setAttribute('content', meta.description)
    for (const k of ['url', 'title', 'description', 'image'] as const)
      document.querySelector('meta[property="og:' + k + '"]')?.setAttribute('content', meta[k])
    document
      .querySelector('meta[property="og:type"]')
      ?.setAttribute('content', meta.article ? 'article' : 'website')
    const data = document.querySelector<HTMLScriptElement>('script#page-data')
    if (!meta.json) data?.remove()
    else {
      const script = data || document.createElement('script')
      script.type = 'application/ld+json'
      script.id = 'page-data'
      script.textContent = JSON.stringify(meta.json).replaceAll('<', '\\u003c')
      if (!data) document.head.append(script)
    }
  }, [path, loc.search])
  useEffect(() => {
    const card = loc.state?.focusCard && document.getElementById('card-' + loc.state.focusCard)
    if (loc.hash) document.getElementById(loc.hash.slice(1))?.scrollIntoView({ behavior: 'instant' })
    else if (card) {
      card.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' })
      card.querySelector('a')?.focus({ preventScroll: true })
    } else window.scrollTo({ top: 0, behavior: 'instant' })
  }, [path, loc.hash, loc.hash && loc.key])
  if (Office && path === '/admin')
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
    <Catalog>
      <JourneyProvider>
        <savedContext.Provider value={{ ids, toggle, forget }}>
          <a className="skip" href="#main">
            Skip to content
          </a>
          <Header />
          <ReturnToPlan />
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
      </JourneyProvider>
    </Catalog>
  )
}
