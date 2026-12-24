import { useEffect, useState } from 'react'
import { ArrowUpRight, RefreshCw } from 'lucide-react'
import { officeRequest } from '../officeApi'
import { number } from '../data'

type Status =
  | {
      state: 'ready'
      updated: string
      cutoff: string
      listings: number
      located: number
      photos: number
      remaining: number
    }
  | {
      state: 'hidden' | 'unavailable' | 'incomplete' | 'reseed'
      updated?: string
    }
const time = (v: string) =>
  new Date(v).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'America/Chicago',
    timeZoneName: 'short',
  })
const reason = {
  hidden: 'Listings are hidden until a successful update.',
  incomplete: 'The last update hasn’t finished. Listings stay hidden until it succeeds.',
  unavailable: 'Listing status is unavailable. Check the site configuration and storage.',
  reseed: 'Listings are hidden. The data is too old to safely update. A clean import is required.',
}

export function IdxStatus() {
  const [data, show] = useState<Status | null>(null)
  const [revision, refresh] = useState(0)
  useEffect(() => {
    let open = true
    officeRequest<Status>('idx-status').then(
      (result) => {
        if (open) show(result)
      },
      () => {
        if (open) show({ state: 'unavailable' })
      },
    )
    return () => {
      open = false
    }
  }, [revision])
  return (
    <section className="rr-card">
      <div className="rr-head">
        <h2>SOMO listings</h2>
        <a className="rr-link" href="/buy" target="_blank" rel="noreferrer">
          Open map <ArrowUpRight />
        </a>
      </div>
      <div aria-live="polite">
        {data?.state === 'ready' ? (
          <>
            <div className="rr-stats">
              {[
                ['In search', data.listings],
                ['On the map', data.located],
                ['Photos stored', data.photos],
                ['Photos left', data.remaining],
              ].map(([label, value]) => (
                <div key={label}>
                  <span>{label}</span>
                  <b>{number(Number(value))}</b>
                </div>
              ))}
            </div>
            <small className="rr-caption">
              Listings updated {time(data.updated)}.{' '}
              {data.listings > data.located && 'Properties without coordinates appear in the list only.'}
            </small>
          </>
        ) : (
          <small className="rr-caption">{data ? reason[data.state] : 'Checking the local database…'}</small>
        )}
      </div>
      <div className="rr-head">
        <span>Update listing details in the MLS.</span>
        <button
          type="button"
          disabled={!data}
          className="rr-link"
          onClick={() => {
            show(null)
            refresh((n) => n + 1)
          }}
        >
          Check status <RefreshCw />
        </button>
      </div>
    </section>
  )
}
