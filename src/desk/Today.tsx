import { useMemo, useState } from 'react'
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock3,
  Inbox,
  BriefcaseBusiness,
  Plus,
  MapPin,
  Handshake,
} from 'lucide-react'
import { licensed } from '../staging'
import { money, photo, homes } from '../data'
import { useDesk, Avatar, Quick, NoRows, type Filter } from './shared'
import { dueSites } from './scouting'
import { scheduleWindow, timeText } from './schedule'
import { dueNow } from './partners'
import {
  agenda,
  moneyMonths,
  usd,
  stamp,
  shiftDay,
  when,
  shortDate,
  isActive,
  type Activity,
  type Lead,
} from './model'

function Attention({ p, item }: { p: Lead; item?: Activity }) {
  const { now, show, busy, save } = useDesk()
  return (
    <div className="rr-person">
      <button className="rr-name" onClick={() => show(p.id)}>
        <Avatar person={p} />
        <span>
          <b>{p.name}</b>
          <small>{item ? item.body || item.kind : p.label + ' · ' + p.source}</small>
        </span>
      </button>
      <button className="rr-deadline" onClick={() => show(p.id)}>
        <span className={item && item.due < now ? 'late' : ''}>{item ? item.kind : 'Needs reply'}</span>
        <small>{item ? when(item.due) : stamp(p.request!.created)}</small>
      </button>
      {item ? (
        <button
          disabled={busy}
          className="rr-icon rr-complete"
          title="Mark done"
          aria-label={'Complete ' + item.kind + ' for ' + p.name}
          onClick={() => save('crm/complete', { id: item.id, original: item.due })}
        >
          <Check />
        </button>
      ) : (
        <Quick p={p} />
      )}
    </div>
  )
}
function Commission() {
  const { today, data, go } = useDesk()
  const series = moneyMonths(data.deals, today)
  const [index, pick] = useState(5)
  const highest = Math.max(1, ...series.map((b) => b.value))
  const active = series[index]
  return (
    <section className="rr-card rr-comm">
      <div className="rr-head">
        <h2>Net received</h2>
        <button className="rr-link" onClick={() => go('Reports')}>
          Reports
          <ArrowUpRight />
        </button>
      </div>
      <div className="rr-tally" aria-live="polite">
        <strong>{usd(active.value)}</strong>
        <span>
          {index === 5
            ? 'This month'
            : shortDate(active.start).split(' ')[0] + ' ' + active.start.slice(0, 4)}
        </span>
      </div>
      <div className="rr-bars">
        {series.map(({ start, value }, i) => {
          const label = shortDate(start).split(' ')[0]
          return (
            <button
              key={start}
              title={label + ' · ' + usd(value)}
              aria-label={label + ' net ' + usd(value)}
              aria-pressed={index === i}
              onClick={() => pick(i)}
            >
              <span>
                <i style={{ height: Math.max(value ? 4 : 0, (value / highest) * 100) + '%' }} />
              </span>
              {label}
            </button>
          )
        })}
      </div>
    </section>
  )
}
function Upcoming() {
  const { today, open, data, go } = useDesk()
  const calendar = useMemo(
    () =>
      scheduleWindow(data, today, shiftDay(today, 365)).filter(
        (i) =>
          !i.done &&
          (i.day > today ||
            i.kind === 'Appointment' ||
            i.kind === 'Closing' ||
            (i.source === 'entry' && i.time)),
      ),
    [data, today],
  )
  return (
    <section className="rr-card">
      <div className="rr-head">
        <h2>Coming up</h2>
        <button className="rr-link" onClick={() => go('Calendar')}>
          Calendar <ArrowUpRight />
        </button>
      </div>
      {!calendar.length ? (
        <NoRows title="Calendar clear">
          <button className="rr-link" onClick={() => open({ kind: 'schedule' })}>
            Add an event
          </button>
        </NoRows>
      ) : (
        calendar.slice(0, 5).map((i) => (
          <button key={i.key} className="rr-event" onClick={() => open({ kind: 'event', item: i })}>
            <span className="rr-datebox">
              {shortDate(i.day).split(' ')[0]}
              <b>{Number(i.day.slice(8))}</b>
            </span>
            <span>
              <b>{i.title}</b>
              <small>
                {i.kind} · {i.time ? timeText(i.time) + ' CT' : 'All day'}
                {i.extra ? ' · ' + i.extra : ''}
              </small>
            </span>
            <ChevronRight />
          </button>
        ))
      )}
    </section>
  )
}
export function Today() {
  const { go, open, people, data, today, show, byId } = useDesk()
  const { due, overdue, replies, meetings } = agenda(people, today)
  const tasks = [...overdue, ...due].sort((a, b) => a.item.due.localeCompare(b.item.due))
  const active = data.deals.filter(isActive)
  const [expanded, expand] = useState(false)
  const metrics = [
    { Icon: Inbox, label: 'Needs reply', n: replies.length, f: 'Replies' },
    { Icon: Clock3, label: 'Tasks due', n: tasks.length, f: 'Due' },
    { Icon: CalendarDays, label: 'Appointments today', n: meetings.length, f: 'Appointments' },
    { Icon: BriefcaseBusiness, label: 'Active deals', n: active.length, f: 'Active' },
  ] as const
  const featured = data.properties.filter((r) => r.slot && r.visible).sort((a, b) => a.slot! - b.slot!)
  const rows = [
    ...replies.map((p) => <Attention key={'p' + p.id} p={p} />),
    ...tasks.map(({ item, p }) => <Attention key={'a' + item.id} p={p} item={item} />),
    ...scheduleWindow(data, shiftDay(today, -30), today)
      .filter((i) => i.source === 'entry' && !i.done && (i.day < today || !i.time))
      .map((i) => (
        <button key={i.key} className="rr-event" onClick={() => open({ kind: 'event', item: i })}>
          <span className="rr-datebox">
            <CalendarDays />
          </span>
          <span>
            <b>{i.title}</b>
            <small>
              {i.kind} · <span className={i.day < today ? 'late' : ''}>{when(i.day, today)}</span>
            </small>
          </span>
          <ChevronRight />
        </button>
      )),
    ...(data.partners || [])
      .filter((p) => p.replyDue || dueNow(p, today) || p.delivery === 'Uncertain')
      .map((p) => (
        <button
          className="rr-event"
          key={'partner' + p.id}
          onClick={() => go('Partners', 'All', String(p.id))}
        >
          <span className="rr-datebox">
            <Handshake />
          </span>
          <span>
            <b>{p.name}</b>
            <small>
              Partner ·{' '}
              {p.delivery === 'Uncertain'
                ? 'Check sent email'
                : p.replyDue
                  ? 'Needs reply'
                  : 'Follow up ' + when(p.due, today)}
            </small>
          </span>
          <ChevronRight />
        </button>
      )),
    ...dueSites(data.sites || [], today).map((s) => (
      <button key={'s' + s.id} className="rr-event" onClick={() => open({ kind: 'site', draft: s })}>
        <span className="rr-datebox">
          <MapPin />
        </span>
        <span>
          <b>{s.title}</b>
          <small>
            {s.step} · <span className={s.due < today ? 'late' : ''}>{when(s.due, today)}</span>
          </small>
        </span>
        <ChevronRight />
      </button>
    )),
  ]
  return (
    <>
      <div className="rr-metrics">
        {metrics.map(({ Icon, label, n, f }) => (
          <button key={label} onClick={() => go('Leads', f as Filter)}>
            <span>
              <Icon />
              {label}
            </span>
            <b>{n}</b>
            <ChevronRight />
          </button>
        ))}
      </div>
      <div className="rr-columns">
        <div className="rr-stack">
          <section className="rr-card rr-attention">
            <div className="rr-head">
              <h2>Needs attention</h2>
              <button className="rr-link" onClick={() => go('Leads')}>
                All leads <ArrowUpRight />
              </button>
            </div>
            {rows.length ? (
              expanded ? (
                rows
              ) : (
                rows.slice(0, 5)
              )
            ) : (
              <div className="rr-clear">
                <CheckCircle2 />
                <div>
                  <b>You’re caught up</b>
                  <p>New inquiries and due tasks will appear here.</p>
                </div>
                <button className="rr-link" onClick={() => open({ kind: 'new' })}>
                  <Plus />
                  Add lead
                </button>
              </div>
            )}
            {rows.length > 5 && (
              <button className="rr-link rr-more" onClick={() => expand(!expanded)}>
                {expanded ? 'Show fewer' : 'See all ' + rows.length}
              </button>
            )}
          </section>
          {licensed ? (
            <section className="rr-card">
              <div className="rr-head">
                <h2>Properties for sale</h2>
                <button className="rr-link" onClick={() => go('Listings')}>
                  Listing status <ChevronRight />
                </button>
              </div>
              <a className="rr-hit" href="/buy" target="_blank" rel="noreferrer">
                <MapPin />
                <span>
                  Search the map<small>Open the same search buyers see.</small>
                </span>
                <ArrowUpRight />
              </a>
            </section>
          ) : (
            <section className="rr-card rr-photos">
              <div className="rr-head">
                <h2>Featured homes</h2>
                <button className="rr-link" onClick={() => open({ kind: 'feature' })}>
                  Arrange <ArrowUpRight />
                </button>
              </div>
              <div className="rr-film">
                {featured.map((r) => {
                  const home = homes.find((h) => h.id === r.id)!
                  return (
                    <button key={r.id} onClick={() => go('Listings', 'All', r.id)}>
                      <img src={photo(home)} alt="" />
                      <span>
                        <b>{home.name}</b>
                        <small>{money(r.price)}</small>
                      </span>
                    </button>
                  )
                })}
              </div>
              <small className="rr-caption">Website preview · Illustrative homes</small>
            </section>
          )}
        </div>
        <div className="rr-stack">
          <Commission />
          <Upcoming />
        </div>
      </div>
      {data.events.length > 0 && (
        <section className="rr-card rr-recent">
          <div className="rr-head">
            <h2>Latest activity</h2>
          </div>
          {data.events.slice(0, 5).map((a) => (
            <button key={a.id} onClick={() => show(a.person)}>
              <b>{byId.get(a.person)?.name}</b>
              <span>
                {a.kind} · {a.byName}
              </span>
              <small>{stamp(a.created)}</small>
              <ChevronRight />
            </button>
          ))}
        </section>
      )}
    </>
  )
}
