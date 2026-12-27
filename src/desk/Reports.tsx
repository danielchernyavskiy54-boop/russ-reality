import { useState, type FormEvent, type ReactNode } from 'react'
import { Plus, ChevronRight, Trash2 } from 'lucide-react'
import {
  breakdown,
  dayOf,
  income,
  intervals,
  monthStart,
  shiftDay,
  shortDate,
  sources,
  summarize,
  usd,
  net,
  type Summary,
  type Person,
  type Deal,
} from './model'
import { Marketing } from './Marketing'
import { pilotResults } from './campaigns'
import { Sheet, NoRows, useDesk, read, cents } from './shared'

const duration = (n: number | null) =>
  n === null
    ? '—'
    : n < 1
      ? '< 1 min'
      : n < 60
        ? n + ' min'
        : n < 1440
          ? +(n / 60).toFixed(1) + ' hr'
          : +(n / 1440).toFixed(1) + ' days'
const dollars = (n: number | null) => (n !== null ? usd(n) : '—')
const trends = ['Net received', 'Closings', 'New leads'] as const
type ReportDetail = {
  title: string
  deals?: Deal[]
  people?: Person[]
  mode?: 'price' | 'gross' | 'net' | 'paid'
}
function Details({ detail, close }: { detail: ReportDetail; close: () => void }) {
  const { show, byId } = useDesk()
  return (
    <Sheet title={detail.title} close={close}>
      {!detail.deals?.length && !detail.people?.length && <NoRows title="No matching records" />}
      {detail.deals?.map((d) => (
        <button
          className="rr-hit"
          key={d.id}
          onClick={() => {
            close()
            show(d.person, d)
          }}
        >
          <span>
            <b>{byId.get(d.person)?.name}</b>
            <small>
              {d.side} · {d.property || d.stage} · {shortDate(detail.mode === 'paid' ? d.paid : d.closeDate)}
            </small>
          </span>
          <span>
            {dollars(detail.mode === 'price' ? d.value : detail.mode === 'gross' ? d.gross : net(d))}
          </span>
          <ChevronRight />
        </button>
      ))}
      {detail.people?.map((p) => (
        <button
          className="rr-hit"
          key={p.id}
          onClick={() => {
            close()
            show(p.id)
          }}
        >
          <span>
            <b>{p.name}</b>
            <small>
              {p.source} · {shortDate(dayOf(p.created))}
            </small>
          </span>
          <ChevronRight />
        </button>
      ))}
    </Sheet>
  )
}

function Trend({
  report,
  from,
  to,
  inspect,
}: {
  report: Summary
  from: string
  to: string
  inspect: (d: ReportDetail) => void
}) {
  const [metric, set] = useState<(typeof trends)[number]>('Net received')
  const [active, pick] = useState(-1)
  const series = intervals(from, to).map((bin) => {
    const includes = (v: string) => v >= bin.start && v <= bin.end
    const contacts = report.contacts.filter((p) => includes(dayOf(p.created)))
    const closed = report.closed.filter((d) => includes(d.closeDate))
    const paid = report.payments.filter((d) => includes(d.paid))
    const value =
      metric === 'Net received'
        ? paid.reduce((n, d) => n + income(d), 0)
        : metric === 'New leads'
          ? contacts.length
          : closed.length
    return { ...bin, contacts, closed, paid, value }
  })
  const max = Math.max(1, ...series.map((v) => v.value))
  const selected = series[active]
  const label = (value: number) => (metric === 'Net received' ? usd(value) : String(value))
  const view = (i: number) => {
    const { start, end, contacts, closed, paid } = series[i]
    const title = metric + ' · ' + shortDate(start) + (start !== end ? ' – ' + shortDate(end) : '')
    inspect(
      metric === 'New leads'
        ? { title, people: contacts }
        : metric === 'Closings'
          ? { title, deals: closed, mode: 'price' }
          : { title, deals: paid, mode: 'paid' },
    )
  }
  return (
    <section className="rr-card rr-trend">
      <div className="rr-head">
        <h2>Performance</h2>
        <select
          aria-label="Chart metric"
          value={metric}
          onChange={(e) => set(e.target.value as (typeof trends)[number])}
        >
          {trends.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </div>
      <div className="rr-chartnote" aria-live="polite">
        {selected
          ? shortDate(selected.start) +
            (selected.start !== selected.end ? ' – ' + shortDate(selected.end) : '') +
            ' · ' +
            label(selected.value)
          : metric +
            ' · ' +
            label(
              metric === 'Net received'
                ? report.received
                : metric === 'New leads'
                  ? report.contacts.length
                  : report.closed.length,
            )}
      </div>
      <div className="rr-bars" onMouseLeave={() => pick(-1)}>
        {series.map(({ start, end, value, label: date }, i) => (
          <button
            key={start}
            aria-label={start + ' to ' + end + ', ' + label(value)}
            title={label(value)}
            onFocus={() => pick(i)}
            onMouseEnter={() => pick(i)}
            aria-pressed={active === i}
            onClick={() => view(i)}
          >
            <span>
              <i style={{ height: Math.max(value ? 3 : 0, (100 * value) / max) + '%' }} />
            </span>
            <em>{date}</em>
          </button>
        ))}
      </div>
    </section>
  )
}

export function Reports({ focus }: { focus?: string } = {}) {
  const [marketing, switchView] = useState(focus === 'marketing')
  return (
    <>
      <div className="rr-choices rr-reportmode" role="group" aria-label="Report view">
        <button aria-pressed={!marketing} onClick={() => switchView(false)}>
          Overview
        </button>
        <button aria-pressed={marketing} onClick={() => switchView(true)}>
          Marketing
        </button>
      </div>
      {marketing ? <Pilot /> : <Overview />}
    </>
  )
}

function Pilot() {
  const { data, open } = useDesk()
  const [detail, inspect] = useState<ReportDetail | null>(null)
  const campaigns = pilotResults(data)
  return (
    <>
      <Marketing
        results={new Map(campaigns.map(({ code, figures }) => [code, figures]))}
        plan={(channel, offer) =>
          open({ kind: 'schedule', seed: { kind: 'Advertising', title: channel.name + ' · ' + offer.name } })
        }
        spend={(channel, offer) => open({ kind: 'spend', source: channel.source, campaign: offer.code })}
        inspect={(code, metric) => {
          const row = campaigns.find((c) => c.code === code)!
          if (metric === 'leads') inspect({ title: 'New contacts', people: row.people })
          if (metric === 'held') inspect({ title: 'Met with Russ', people: row.consultations })
          if (metric === 'closed') inspect({ title: 'Closed deals', deals: row.deals, mode: 'price' })
          if (metric === 'received') inspect({ title: 'Net received', deals: row.payments, mode: 'paid' })
        }}
      />
      {detail && <Details detail={detail} close={() => inspect(null)} />}
    </>
  )
}

function Overview() {
  const { today, open, data } = useDesk()
  const [period, choose] = useState('Month')
  const [a, start] = useState(monthStart(today))
  const [b, end] = useState(today)
  const [campaign, toggle] = useState(false)
  const [detail, inspect] = useState<ReportDetail | null>(null)
  const last = period === 'Last month'
  const from =
    period === 'Custom'
      ? a
      : last
        ? monthStart(today, -1)
        : period === 'Quarter'
          ? monthStart(today, -((Number(today.slice(5, 7)) - 1) % 3))
          : period === 'Year'
            ? today.slice(0, 4) + '-01-01'
            : monthStart(today)
  const to = period === 'Custom' ? b : last ? shiftDay(monthStart(today), -1) : today
  const valid = from.length === 10 && to.length === 10 && from >= '1900-01-01' && from <= to && to <= today
  const r = summarize(data, from, to)
  const sources = breakdown(r, data.people, campaign)
  function stat(
    label: string,
    value: string | number,
    detail?: Omit<ReportDetail, 'title'>,
    sub?: ReactNode,
  ) {
    const contents = (
      <>
        <span>{label}</span>
        <b>{value}</b>
        {sub && <small>{sub}</small>}
        {detail && <ChevronRight />}
      </>
    )
    return detail ? (
      <button onClick={() => inspect({ title: label, ...detail })}>{contents}</button>
    ) : (
      <div>{contents}</div>
    )
  }
  const missing = r.closed.filter((d) => d.gross === null).length
  const unpaid = r.outstanding.filter((d) => d.gross !== null)
  const projected = r.pending.filter((d) => d.gross !== null)
  return (
    <>
      <div className="rr-filters">
        <select value={period} aria-label="Reporting period" onChange={(e) => choose(e.target.value)}>
          <option value="Month">This month</option>
          <option>Last month</option>
          <option value="Quarter">This quarter</option>
          <option value="Year">Year to date</option>
          <option>Custom</option>
        </select>
        {period === 'Custom' ? (
          <div className="rr-pair">
            <label>
              From
              <input
                type="date"
                value={a}
                max={today}
                min="1900-01-01"
                onChange={(e) => start(e.target.value)}
              />
            </label>
            <label>
              Through
              <input type="date" value={b} max={today} min={a} onChange={(e) => end(e.target.value)} />
            </label>
          </div>
        ) : (
          <span className="rr-subtle">
            {shortDate(from)} – {shortDate(to)}, {to.slice(0, 4)}
          </span>
        )}
      </div>
      {!valid ? (
        <p role="alert">Select a date range ending by today.</p>
      ) : (
        <>
          <div className="rr-stats rr-primary">
            {stat(
              'Net received',
              usd(r.received),
              { deals: r.payments, mode: 'paid' },
              r.payments.length + ' payments',
            )}
            {stat(
              'Sales volume',
              usd(r.volume),
              { deals: r.closed, mode: 'price' },
              r.closed.length + ' closed deals',
            )}
            {stat('New leads', r.contacts.length, { people: r.contacts }, r.replies + ' contacted')}
            {stat(
              'Conversion',
              r.conversion === null ? '—' : r.conversion + '%',
              { people: r.converted },
              'New leads who closed',
            )}
          </div>
          <div className="rr-columns">
            <Trend report={r} from={from} to={to} inspect={inspect} />
            <section className="rr-card rr-ledger">
              <div className="rr-head">
                <h2>Closed business</h2>
              </div>
              <button onClick={() => inspect({ title: 'Gross commission', deals: r.closed, mode: 'gross' })}>
                Gross commission <b>{usd(r.gross)}</b>
              </button>
              <div>
                Splits, referrals & fees<b>− {usd(r.deductions)}</b>
              </div>
              <button
                className="rr-total"
                onClick={() => inspect({ title: 'Net at closing', deals: r.closed, mode: 'net' })}
              >
                Net at closing<b>{usd(r.gross - r.deductions)}</b>
              </button>
              <p>
                {missing > 0 ? missing + ' closings missing commission. ' : ''}Closing totals use the closing
                date. Net received uses the payment date.
              </p>
            </section>
          </div>
          <section className="rr-card">
            <div className="rr-head">
              <h2>Lead sources</h2>
              <button className="rr-link" onClick={() => open({ kind: 'spend' })}>
                <Plus />
                Ad spend
              </button>
            </div>
            <div className="rr-caption">
              <div className="rr-choices">
                <button aria-pressed={!campaign} onClick={() => toggle(false)}>
                  Source
                </button>
                <button aria-pressed={campaign} onClick={() => toggle(true)}>
                  Campaign
                </button>
              </div>
            </div>
            {!sources.length ? (
              <NoRows title="No activity for these dates">
                Inquiries, closings and ad spend will appear here.
              </NoRows>
            ) : (
              <>
                <div className="rr-channel rr-labels">
                  <span>{campaign ? 'Campaign' : 'Source'}</span>
                  <span>Leads</span>
                  <span>Closed</span>
                  <span>Received</span>
                  <span>Spent</span>
                  <span>Cost / lead</span>
                  <span>Cost / close</span>
                </div>
                {sources.map((row) => (
                  <div className="rr-channel" key={row.label}>
                    <b>{row.label}</b>
                    <button
                      data-label="Leads"
                      onClick={() => inspect({ title: row.label + ' leads', people: row.contacts })}
                    >
                      {row.contacts.length}
                    </button>
                    <button
                      data-label="Closed"
                      onClick={() =>
                        inspect({ title: row.label + ' closed', deals: row.closed, mode: 'price' })
                      }
                    >
                      {row.closed.length}
                    </button>
                    <button
                      data-label="Received"
                      onClick={() =>
                        inspect({ title: row.label + ' received', deals: row.payments, mode: 'paid' })
                      }
                    >
                      {usd(row.earned)}
                    </button>
                    <span data-label="Spent">{dollars(row.spent)}</span>
                    <span data-label="Cost / lead">{dollars(row.perLead)}</span>
                    <span data-label="Cost / close">{dollars(row.perClose)}</span>
                  </div>
                ))}
                <small className="rr-caption">
                  First recorded source. Costs use manually entered spend and results in this period. A dash
                  means there isn’t enough data.
                </small>
              </>
            )}
          </section>
          <div className="rr-stats">
            {stat('Avg. response', duration(r.response), undefined, 'Logged replies only')}
            {stat(
              'Appointments',
              r.appointments.length,
              {
                people: [...new Set(r.appointments.map((t) => t.person))].map(
                  (id) => data.people.find((p) => p.id === id)!,
                ),
              },
              'By scheduled date',
            )}
            {stat('Avg. sale', dollars(r.average))}
            {stat('Avg. days to close', r.days ?? '—')}
          </div>
          <section className="rr-card">
            <div className="rr-head">
              <h2>Open business</h2>
              <span className="rr-subtle">As of today</span>
            </div>
            <div className="rr-stats">
              {stat(
                'Under contract',
                usd(r.underContract),
                { deals: r.pending, mode: 'price' },
                r.pending.length + ' deals',
              )}
              {stat(
                'Expected net',
                usd(r.expected),
                { deals: [...projected, ...unpaid], mode: 'net' },
                'Contracted + unpaid',
              )}
              {stat(
                'Awaiting payment',
                usd(unpaid.reduce((n, d) => n + net(d)!, 0)),
                { deals: unpaid, mode: 'net' },
                'Closed deals',
              )}
              {stat(
                'Missing commission',
                r.outstanding.length + r.pending.length - unpaid.length - projected.length,
                { deals: [...r.outstanding, ...r.pending].filter((d) => d.gross === null), mode: 'net' },
              )}
            </div>
          </section>
        </>
      )}
      {detail && <Details detail={detail} close={() => inspect(null)} />}
    </>
  )
}

export function SpendSheet({ source = 'Google', campaign = '' }: { source?: string; campaign?: string }) {
  const { today, data, save, busy } = useDesk()
  const [notice, tell] = useState('')
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const el = e.currentTarget
    const f = new FormData(el)
    if (
      await save('crm/spend', {
        day: read(f, 'day'),
        source: read(f, 'source'),
        campaign: read(f, 'campaign'),
        cents: cents(read(f, 'total')),
      })
    ) {
      el.reset()
      tell('Spend saved.')
    }
  }
  return (
    <Sheet title="Ad spend">
      <form onSubmit={submit}>
        <fieldset disabled={busy}>
          <div className="rr-pair">
            <label>
              Source
              <select name="source" defaultValue={source}>
                {sources.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label>
              Campaign
              <input name="campaign" defaultValue={campaign} maxLength={60} placeholder="Optional tag" />
            </label>
          </div>
          <div className="rr-pair">
            <label>
              Date
              <input type="date" name="day" required defaultValue={today} max={today} />
            </label>
            <label>
              Spend ($)
              <input inputMode="decimal" name="total" required maxLength={16} />
            </label>
          </div>
          <small>Use the same campaign tag as the ad. Enter one total per source, campaign and date.</small>
          <div className="rr-actions">
            <button className="rr-btn gold">Save spend</button>
            <small role="status">{notice}</small>
          </div>
        </fieldset>
      </form>
      {data.spend.length > 0 && (
        <div className="rr-section">
          <h3>All entries</h3>
          {data.spend.map((s) => (
            <div className="rr-line" key={s.id}>
              <div>
                {s.source}
                {s.campaign ? ' · ' + s.campaign : ''}
                <small>{s.day}</small>
              </div>
              <div className="rr-actions">
                {usd(s.cents)}
                <button
                  className="rr-icon"
                  aria-label={'Remove ' + s.source + ' spend on ' + s.day}
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm('Remove this spend entry?'))
                      void save('crm/remove-spend', { id: s.id })
                  }}
                >
                  <Trash2 />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </Sheet>
  )
}
