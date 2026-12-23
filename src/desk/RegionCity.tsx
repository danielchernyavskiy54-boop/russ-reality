import { useState } from 'react'
import { ArrowUpRight, MapPin, BookOpen } from 'lucide-react'
import { ask, external, why } from './RegionTools'
import type { Pin } from './region'

type Entry = { title: string; id: string; href: string }
type Project = Entry & Pin
type Meeting = Entry & { changed: string }
export type City = {
  time: number
  projects: Project[]
  meetings: Meeting[]
  reports: { href: string; title: string }[]
}
type Excerpts = { date?: string; ai?: boolean; lines: { topic: string; text: string }[] }
const panels = ['Projects', 'Agendas', 'Permits'] as const
export function RegionCity({
  data,
  error,
  pin,
  view,
  retry,
}: {
  data: City | null
  error: string
  pin: Pin
  view: (p: Pin) => void
  retry: () => void
}) {
  const [tab, choose] = useState<(typeof panels)[number]>('Projects')
  const [selected, select] = useState<string>('')
  const [busy, wait] = useState(false)
  const [issue, warn] = useState('')
  const [records, remember] = useState<Record<string, Excerpts>>({})
  const query = async (id: string) => {
    warn('')
    select(id)
    if (records[id]) return
    wait(true)
    try {
      const r = await ask<Excerpts>({ kind: 'project', id })
      remember((old) => ({ ...old, [id]: r }))
    } catch (e) {
      warn(why(e))
    } finally {
      wait(false)
    }
  }
  const onMap = pin.source === 'Nixa project' && data?.projects.find((p) => p.title === pin.title)
  const items = tab === 'Agendas' ? data?.meetings : tab === 'Projects' ? data?.projects : undefined
  const current = onMap && tab === 'Projects' ? onMap : items?.find((p) => p.id === selected)
  const content = current && records[current.id]
  return (
    <div className="rg-block">
      <div className="rr-line">
        <h2>Nixa development</h2>
        <a {...external} className="rr-link" href="https://www.nixa.com/project-tracker/">
          City map <ArrowUpRight />
        </a>
      </div>
      <div className="rr-choices rg-pair">
        {panels.map((t) => (
          <button
            key={t}
            onClick={() => {
              choose(t)
              warn('')
              select('')
            }}
            aria-pressed={tab === t}
          >
            {t}
          </button>
        ))}
      </div>
      {data ? (
        tab === 'Permits' ? (
          <>
            <p>Open the city’s monthly building reports. Check the date on each report.</p>
            <div className="rg-items">
              {data.reports
                .slice()
                .reverse()
                .map((v) => (
                  <a key={v.href} {...external} href={v.href}>
                    {v.title}
                    <ArrowUpRight />
                  </a>
                ))}
            </div>
            <a className="rr-link" href="https://www.nixa.com/building-permit-data-reports/" {...external}>
              All city reports <ArrowUpRight />
            </a>
          </>
        ) : (
          <>
            <p>
              {tab === 'Projects'
                ? 'Select a city project to locate it and read its status.'
                : 'Choose an agenda. Gemma labels excerpts on the office server. If it’s busy, Scout uses keywords.'}
            </p>
            {current && (
              <section className="rg-excerpt">
                <div className="rr-line">
                  <h3>{current.title}</h3>
                  <a className="rr-link" {...external} href={current.href}>
                    Source <ArrowUpRight />
                  </a>
                </div>
                {busy ? (
                  <p role="status">
                    {tab === 'Agendas'
                      ? 'Reading the agenda. The first check can take a minute…'
                      : 'Reading city records…'}
                  </p>
                ) : content ? (
                  <>
                    {content.date && (
                      <small>
                        {content.date} · {content.ai ? 'Gemma labels' : 'Keyword search'}
                      </small>
                    )}
                    {content.lines.length ? (
                      content.lines.map((item, i) => (
                        <div key={i}>
                          <b>{item.topic}</b>
                          <p>{item.text}</p>
                        </div>
                      ))
                    ) : (
                      <p>No matching items in the available text. Check the full agenda.</p>
                    )}
                  </>
                ) : (
                  <>
                    {issue && <small role="alert">{issue}</small>}
                    <button className="rr-link" disabled={busy} onClick={() => void query(current.id)}>
                      <BookOpen />
                      Read details
                    </button>
                  </>
                )}
              </section>
            )}
            {items?.length ? (
              <div className="rg-items" aria-label={tab}>
                {items.map((item) => (
                  <button
                    key={item.id}
                    disabled={busy}
                    aria-pressed={item.id === current?.id}
                    onClick={() => {
                      if ('point' in item) view({ ...item, zoom: 16 })
                      void query(item.id)
                    }}
                  >
                    {'point' in item ? <MapPin /> : <BookOpen />}
                    <span>
                      {item.title}
                      {'changed' in item && <small>Page updated {item.changed}</small>}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p>This city list is unavailable.</p>
            )}
            {tab === 'Agendas' && (
              <small>Sorted by last page update. A proposal can change before a vote.</small>
            )}
          </>
        )
      ) : error ? (
        <>
          <p role="alert">{error}</p>
          <button className="rr-btn" onClick={retry}>
            Try again
          </button>
        </>
      ) : (
        <p role="status">Opening city records…</p>
      )}
    </div>
  )
}
