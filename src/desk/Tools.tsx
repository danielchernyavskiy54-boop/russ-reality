import { useEffect, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { JourneyProvider } from '../Journey'
import { Proceeds } from '../Sell'
import { Calculator } from '../Finance'
import type { Home } from '../data'
export function Tools({ home, close }: { home?: Home; close: () => void }) {
  const [mode, set] = useState('Mortgage')
  useEffect(() => {
    const y = window.scrollY
    window.scrollTo({ top: 0, behavior: 'instant' })
    const esc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('keydown', esc)
      window.scrollTo({ top: y, behavior: 'instant' })
    }
  }, [])
  return (
    <main className="rr-tools">
      <div className="rr-calchead">
        <button className="lineLink" onClick={close}>
          <ArrowLeft size={18} />
          Back to office
        </button>
        <div className="rr-choices">
          {['Mortgage', 'Seller proceeds'].map((m) => (
            <button key={m} aria-pressed={m === mode} onClick={() => set(m)}>
              {m}
            </button>
          ))}
        </div>
      </div>
      <div className="wrap page">
        <JourneyProvider>
          <h1>{mode === 'Mortgage' ? 'Mortgage calculator' : 'Seller proceeds'}</h1>
          {mode === 'Mortgage' ? <Calculator office home={home} /> : <Proceeds office />}
        </JourneyProvider>
      </div>
    </main>
  )
}
