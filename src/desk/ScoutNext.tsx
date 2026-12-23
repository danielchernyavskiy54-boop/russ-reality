import { useState, useEffect } from 'react'
import { ArrowRight, ChevronRight, ListChecks, MapPinned } from 'lucide-react'
import { shortDate } from './model'
import { nextTasks, suggestedStreets, remainingLots } from './scoutQueue'
import { months, type Atlas, type Street } from './scouting'
import { useDesk } from './shared'

function StreetPreview({
  atlas,
  area,
  src,
  open,
}: {
  atlas: Atlas
  area: Street
  src: (k: string) => string
  open: () => void
}) {
  const { data } = useDesk()
  const [wide, show] = useState(false)
  const [failed, fail] = useState('')
  useEffect(() => {
    const screen = window.matchMedia('(min-width: 950px)')
    const sync = () => show(screen.matches)
    sync()
    screen.addEventListener('change', sync)
    return () => screen.removeEventListener('change', sync)
  }, [])
  if (!wide) return null
  const lots = remainingLots(atlas, data.sites || []).filter((item) => item.street.id === area.id)
  const xs = lots.map((r) => r.lot.x),
    ys = lots.map((r) => r.lot.y)
  const size = Math.min(
    1000,
    Math.max(380, Math.max(...xs) - Math.min(...xs) + 200, Math.max(...ys) - Math.min(...ys) + 200),
  )
  const origin = (v: number[]) =>
    Math.max(0, Math.min(1000 - size, (Math.max(...v) + Math.min(...v) - size) / 2))
  return (
    <button className="rr-card sq-preview" onClick={open} aria-label={'Review lots on ' + area.name}>
      <div className="sr-photo">
        <svg className="sr-image" viewBox={[origin(xs), origin(ys), size, size].join(' ')} aria-hidden="true">
          <image
            key={area.area}
            width="1000"
            height="1000"
            href={src(area.area + '-2024')}
            onError={() => fail(area.area)}
          />
          {lots.map(({ lot }) => (
            <path
              key={lot.number}
              d={lot.outline}
              className="sr-selected"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
        <span className="sr-tag">{failed === area.area ? 'Outlines only' : '2024 aerial · USDA NAIP'}</span>
      </div>
      <div className="sr-caption">
        <span>
          <i />
          Approximate lots
        </span>
        <span className="rr-link">
          {area.name} <ArrowRight />
        </span>
      </div>
    </button>
  )
}

export function ScoutNext({
  atlas,
  street,
  permits,
  src,
}: {
  atlas: Atlas
  src: (k: string) => string
  street: (s: Street) => void
  permits: (id: string) => void
}) {
  const { data, today, open } = useDesk()
  const sites = data.sites || []
  const tasks = nextTasks(atlas, sites, today)
  const areas = suggestedStreets(atlas, sites)
  const [showTasks, expandTasks] = useState(false)
  const [showAll, expandAll] = useState(false)
  const [selected, preview] = useState('')
  const visible = areas.slice(0, showAll ? areas.length : 3)
  const current = visible.find((row) => row.street.id === selected) || areas[0]
  const end = atlas.reports.length
  const [a, b, c, d] = months.slice(end - 4, end)
  const peak = Math.max(1, ...areas.map((row) => row.recent))
  return (
    <div className={'sq-board' + (tasks.length || current ? ' sq-pair' : '')}>
      {tasks.length > 0 && (
        <section className="rr-card sq-list" aria-label="Saved work">
          <span className="sr-kicker">
            <ListChecks />
            Saved sites
          </span>
          <h2>Ready to review</h2>
          {tasks.slice(0, showTasks ? tasks.length : 3).map(({ site, pending, section }) => (
            <button
              className="sq-item"
              key={site.id}
              onClick={() =>
                pending && !site.due ? permits(site.street) : open({ kind: 'site', draft: site, section })
              }
            >
              <span>
                <b>{site.title}</b>
                <small>
                  {pending && !site.due
                    ? pending + ' new permit' + (pending === 1 ? '' : 's') + ' since review'
                    : section === 'records'
                      ? 'Check county records'
                      : site.step}
                </small>
              </span>
              {site.due && (
                <span className={site.due < today ? 'sq-late' : 'sq-due'}>
                  {site.due === today ? 'Due today' : 'Due ' + shortDate(site.due)}
                </span>
              )}
              <ChevronRight />
            </button>
          ))}
          {tasks.length > 3 && (
            <button className="rr-link" aria-expanded={showTasks} onClick={() => expandTasks(!showTasks)}>
              {showTasks ? 'Show fewer' : 'See all ' + tasks.length + ' tasks'}
            </button>
          )}
        </section>
      )}
      <section className="rr-card sq-list" aria-label="Suggested streets">
        <span className="sr-kicker">
          <MapPinned />
          Nixa · {c}–{d} 2026
        </span>
        <h2>{areas.length ? 'Where to look next' : 'No lots left to check'}</h2>
        {areas.length > 0 && (
          <>
            <p>
              Start with the streets that had the most new home permits. Tap a street to see unsaved lots.
            </p>
            {visible.map(({ street: s, recent, previous, remaining }) => (
              <button
                className="sq-item sq-street"
                key={s.id}
                onFocus={() => preview(s.id)}
                onMouseMove={() => {
                  // Keyboard navigation can scroll a different row under a stationary pointer.
                  if (selected !== s.id) preview(s.id)
                }}
                onClick={() => street(s)}
              >
                <span>
                  <b>{s.name}</b>
                  <small>
                    {recent} permit{recent === 1 ? '' : 's'} · {previous} in {a}–{b}
                  </small>
                  <span className="sq-track" aria-hidden="true">
                    <i style={{ width: (recent / peak) * 100 + '%' }} />
                  </span>
                </span>
                <span className="sq-count">
                  {remaining} lot{remaining === 1 ? '' : 's'}
                </span>
                <ArrowRight />
              </button>
            ))}
            {areas.length > 3 && (
              <button className="rr-link" aria-expanded={showAll} onClick={() => expandAll(!showAll)}>
                {showAll ? 'Show fewer' : 'See all ' + areas.length + ' streets'}
              </button>
            )}
            <small>
              Permits cover the whole street. Check each lot’s current use and owner. A map can’t tell you
              whether it’s for sale.
            </small>
          </>
        )}
      </section>
      {!tasks.length && current && (
        <StreetPreview atlas={atlas} area={current.street} src={src} open={() => street(current.street)} />
      )}
    </div>
  )
}
