import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, ArrowUpRight, Eye, EyeOff } from 'lucide-react'
import { money } from '../data'
import { displayedLocation } from '../idxFlow'
import type { FeaturedResult } from '../idxSearch'
import { officeRequest, OfficeError } from '../officeApi'
import { remainingDisplayTime } from '../useIdx'
import { useDesk } from './shared'

type Selection = FeaturedResult & { revision: number; hidden: string[] }
type Snapshot = { data: Selection; until: number }

async function request(body?: object): Promise<Snapshot> {
  const start = Date.now()
  const data = await officeRequest<Selection>('idx-featured', body)
  const remaining = remainingDisplayTime(data, start)
  return { data, until: Date.now() + remaining }
}

export function IdxFeatured() {
  const { flash } = useDesk()
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [draft, change] = useState<Selection>()
  const [version, reload] = useState(0)
  const [saving, busy] = useState(false)
  const [error, warn] = useState('')
  useEffect(() => {
    let active = true
    request().then(
      (result) => {
        if (active) setSnapshot(result)
      },
      () => {
        if (active) warn('Featured listings are unavailable right now.')
      },
    )
    return () => {
      active = false
    }
  }, [version])
  useEffect(() => {
    if (!snapshot) return
    const expire = () => {
      if (Date.now() < snapshot.until) return
      setSnapshot(undefined)
      change(undefined)
      warn('The listing data has expired. Reload to get the latest update.')
    }
    const timer = window.setTimeout(expire, Math.max(0, snapshot.until - Date.now()))
    document.addEventListener('visibilitychange', expire)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', expire)
    }
  }, [snapshot])

  const data = draft ?? snapshot?.data
  const visible = data?.items.filter((item) => !data.hidden.includes(item.id)) ?? []
  function move(id: string, by: number) {
    const target = visible[visible.findIndex((item) => item.id === id) + by]
    if (!data || !target) return
    const items = [...data.items]
    const i = items.findIndex((item) => item.id === id)
    const j = items.indexOf(target)
    items[j] = items[i]
    items[i] = target
    change({ ...data, items })
  }
  function toggle(id: string) {
    if (!data) return
    const hidden = data.hidden.includes(id) ? data.hidden.filter((h) => h !== id) : [...data.hidden, id]
    change({ ...data, hidden })
  }
  async function save() {
    if (!draft || saving) return
    busy(true)
    try {
      const result = await request({
        revision: draft.revision,
        order: draft.items.map((item) => item.id),
        hidden: draft.hidden,
      })
      setSnapshot(result)
      change(undefined)
      flash('Homepage updated')
    } catch (e) {
      setSnapshot(undefined)
      change(undefined)
      warn(
        e instanceof OfficeError
          ? e.message
          : 'Couldn’t confirm the change. Reload to check the homepage order.',
      )
    } finally {
      busy(false)
    }
  }
  return (
    <section className="rr-card rr-featured" aria-label="Featured listings">
      <div className="rr-head">
        <h2>Featured listings</h2>
        <a href="/#featured" className="rr-link" target="_blank" rel="noreferrer">
          View homepage <ArrowUpRight />
        </a>
      </div>
      {error ? (
        <div className="rr-head">
          <span role="alert">{error}</span>
          <button
            className="rr-link"
            onClick={() => {
              warn('')
              reload((n) => n + 1)
            }}
          >
            Reload listings
          </button>
        </div>
      ) : !data ? (
        <small className="rr-caption" role="status">
          Loading listings…
        </small>
      ) : data.items.length === 0 ? (
        <small className="rr-caption">
          Russ has no active listings to feature. New listings appear here automatically.
        </small>
      ) : (
        <>
          <small className="rr-caption">
            Russ’s active listings appear automatically. Hiding one here keeps it in search.
          </small>
          {data.items.map((item) => {
            const index = visible.indexOf(item)
            const hidden = index === -1
            const name = displayedLocation(item)
            return (
              <div key={item.id} className="rr-featureRow" data-hidden={hidden}>
                <span>{hidden ? '–' : index + 1}</span>
                {item.photos[0] ? (
                  <img alt="" loading="lazy" src={item.photos[0]} />
                ) : (
                  <div className="rr-featureThumb" />
                )}
                <div>
                  <strong>{name}</strong>
                  <small>
                    {money(item.price)} · MLS #{item.number}
                    {hidden && ' · Hidden'}
                  </small>
                </div>
                <div className="rr-actions">
                  {!hidden && visible.length > 1 && (
                    <>
                      <button
                        type="button"
                        className="rr-icon"
                        disabled={saving || index === 0}
                        aria-label={'Move ' + name + ' up'}
                        onClick={() => move(item.id, -1)}
                      >
                        <ArrowUp size={18} />
                      </button>
                      <button
                        type="button"
                        className="rr-icon"
                        disabled={saving || index === visible.length - 1}
                        aria-label={'Move ' + name + ' down'}
                        onClick={() => move(item.id, 1)}
                      >
                        <ArrowDown size={18} />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    className="rr-btn"
                    disabled={saving}
                    aria-label={(hidden ? 'Show ' : 'Hide ') + name}
                    onClick={() => toggle(item.id)}
                  >
                    {hidden ? (
                      <>
                        <Eye size={17} /> Show
                      </>
                    ) : (
                      <>
                        <EyeOff size={17} /> Hide
                      </>
                    )}
                  </button>
                </div>
              </div>
            )
          })}
          {draft && (
            <div className="rr-head">
              <span role="status">
                {visible.length ? visible.length + ' on homepage' : 'The featured section will be hidden.'}
              </span>
              <div className="rr-actions">
                <button type="button" className="rr-btn" onClick={() => change(undefined)} disabled={saving}>
                  Undo
                </button>
                <button type="button" className="rr-btn gold" onClick={save} disabled={saving}>
                  {saving ? 'Saving…' : 'Save changes'}
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  )
}
