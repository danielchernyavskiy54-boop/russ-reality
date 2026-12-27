import { useMemo, useState, useEffect, useRef, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  ArrowUpRight,
  CalendarDays,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Link2,
  MapPin,
  Plus,
  RotateCcw,
  Search,
  TriangleAlert,
  Clock3,
  RefreshCw,
} from 'lucide-react'
import { Sheet, NoRows, Quick, useDesk, cents, read } from './shared'
import { shiftDay, shortDate, stamp, usd } from './model'
import {
  bill,
  calendarFile,
  calendarKinds,
  centralInstant,
  collides,
  overlapKeys,
  dateText,
  endsAt,
  googleEvent,
  googleLink,
  monthDays,
  repeats,
  scheduleWindow,
  shiftMonth,
  timeText,
  validDay,
  type CalendarKind,
  type CalendarSeed,
  type Occurrence,
  type ScheduleEntry,
} from './schedule'
import { officeRequest, OfficeError } from '../officeApi'
import './calendar.css'

const groups = [
  'All events',
  'Leads',
  'Calls',
  'Open houses',
  'Partners',
  'Advertising',
  'Money',
  'Scout',
  'Completed',
] as const
type CalendarGroup = (typeof groups)[number]
function matches(item: Occurrence, filter: CalendarGroup) {
  switch (filter) {
    case 'Leads':
      return !!item.person
    case 'Calls':
      return item.kind === 'Call'
    case 'Open houses':
      return item.kind === 'Open house'
    case 'Partners':
      return !!item.partner
    case 'Advertising':
      return ['Advertising', 'Ad spend'].includes(item.kind)
    case 'Money':
      return bill(item.kind) || item.kind === 'Commission' || item.kind === 'Ad spend'
    case 'Scout':
      return item.source === 'site'
    case 'Completed':
      return item.done
    default:
      return true
  }
}
function tone(item: Occurrence) {
  if (item.done) return 'complete'
  if (bill(item.kind)) return 'bill'
  if (item.kind === 'Advertising') return 'ad'
  if (item.kind === 'Closing' || item.kind === 'Open house' || item.kind === 'Showing') return 'home'
  if (item.kind === 'Scout' || item.partner) return 'partner'
  return 'lead'
}
function sentence(e: unknown) {
  return e instanceof OfficeError ? e.message : 'Calendar unavailable. Try again.'
}
const dayLabel = (day: string) => dateText(day, { month: 'long', day: 'numeric', weekday: 'long' })
function Row({ item, conflict }: { item: Occurrence; conflict?: boolean }) {
  const { open } = useDesk()
  return (
    <button className="rc-row" data-tone={tone(item)} onClick={() => open({ kind: 'event', item })}>
      <span>{timeText(item.time)}</span>
      <span>
        <small>
          {item.kind === 'Commission' ? 'Net received' : item.kind}
          {item.done ? ' · ' + (bill(item.kind) ? 'Paid' : 'Done') : ''}
          {conflict && <em> · Overlap</em>}
        </small>
        <strong>{item.title}</strong>
        {!!item.extra && <small>{item.extra}</small>}
      </span>
      {item.amount != null ? <b>{usd(item.amount)}</b> : <ChevronRight />}
    </button>
  )
}
export function Calendar({ day, choose }: { day: string; choose: (date: string) => void }) {
  const { open, today, data, flash, save } = useDesk()
  const [params, setParams] = useSearchParams()
  const oauth = useRef(false)
  const [view, setView] = useState<'Week' | 'Month' | 'Agenda'>(() =>
    window.matchMedia('(max-width:760px)').matches ? 'Week' : 'Month',
  )
  const [filter, group] = useState<CalendarGroup>('All events')
  const [query, search] = useState('')
  useEffect(() => {
    const state = params.get('state')
    if (!state?.startsWith('calendar-') || oauth.current) return
    oauth.current = true
    const code = params.get('code')
    setParams({ tab: 'calendar' }, { replace: true })
    if (!code) {
      flash('Google connection canceled')
      return
    }
    void save('calendar/authorize', { code, state }, () => {
      open({ kind: 'calendarGoogle' })
    })
  }, [params, setParams, save, flash, open])
  const changeDay = (next: string) => {
    if (!validDay(next) || next < '1901-01-01' || next > '2198-12-31') return
    choose(next)
    setParams({ tab: 'calendar', day: next }, { replace: true })
  }
  const month = view === 'Month'
  const week = view === 'Week'
  const first = shiftDay(day, -new Date(day + 'T12:00Z').getUTCDay())
  const days = week ? Array.from({ length: 7 }, (_, i) => shiftDay(first, i)) : monthDays(day)
  const from = month || week ? days[0] : day
  const to = month || week ? days.at(-1)! : shiftDay(day, 29)
  const items = useMemo(() => scheduleWindow(data, shiftDay(from, -1), shiftDay(to, 1)), [data, from, to])
  const overlaps = useMemo(() => overlapKeys(items), [items])
  const perDay = new Map<string, Occurrence[]>()
  for (const item of items) {
    if (
      item.day < from ||
      item.day > to ||
      !matches(item, filter) ||
      ![item.title, item.extra, item.kind].join(' ').toLowerCase().includes(query.trim().toLowerCase())
    )
      continue
    const list = perDay.get(item.day) || []
    list.push(item)
    perDay.set(item.day, list)
  }
  const schedule = (kind?: CalendarKind) => open({ kind: 'schedule', seed: { day, kind } })
  const move = (by: number) => changeDay(month ? shiftMonth(day, by) : shiftDay(day, (week ? 7 : 30) * by))
  const connected = data.calendarConnection?.connected
  const rows = (events: Occurrence[]) =>
    events.map((item) => <Row key={item.key} item={item} conflict={overlaps.has(item.key)} />)
  const filtered = filter !== 'All events' || !!query
  const reset = () => {
    group('All events')
    search('')
  }
  return (
    <div className="rc">
      <div className="rc-tools">
        <div className="rr-choices">
          {(['Month', 'Week', 'Agenda'] as const).map((v) => (
            <button key={v} aria-pressed={view === v} onClick={() => setView(v)}>
              {v}
            </button>
          ))}
        </div>
        <button className="rr-btn rc-google" onClick={() => open({ kind: 'calendarGoogle' })}>
          <CalendarDays />
          Google Calendar{connected && <Check aria-label="Connected" />}
        </button>
      </div>
      <div className="rc-filters">
        <div className="rc-dates">
          <button
            className="rr-icon"
            aria-label={month ? 'Previous month' : week ? 'Previous week' : 'Previous 30 days'}
            onClick={() => move(-1)}
          >
            <ChevronLeft />
          </button>
          <h2 aria-live="polite">
            {month
              ? dateText(day, { month: 'long', year: 'numeric' })
              : shortDate(day) + ' – ' + shortDate(to)}
          </h2>
          <button
            className="rr-icon"
            aria-label={month ? 'Next month' : week ? 'Next week' : 'Next 30 days'}
            onClick={() => move(1)}
          >
            <ChevronRight />
          </button>
          <button className="rr-btn" aria-label="Jump to today" onClick={() => changeDay(today)}>
            Today
          </button>
        </div>
        <div className="rc-select">
          <div className="rr-search">
            <Search />
            <input
              type="search"
              aria-label="Search calendar"
              placeholder="Find an event"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </div>
          <select
            aria-label="Calendar filter"
            value={filter}
            onChange={(e) => group(e.target.value as CalendarGroup)}
          >
            {groups.map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
        </div>
      </div>
      {month || week ? (
        <div className={'rc-grid' + (week ? ' rc-week-view' : '')}>
          <section className="rc-month" aria-label={view}>
            <div className="rc-week">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((w) => (
                <span key={w}>{w}</span>
              ))}
            </div>
            <div className="rc-days">
              {days.map((d) => {
                const list = perDay.get(d) || []
                return (
                  <button
                    key={d}
                    className={day.slice(0, 7) !== d.slice(0, 7) ? 'other' : ''}
                    aria-pressed={d === day}
                    aria-current={d === today ? 'date' : undefined}
                    aria-label={dayLabel(d) + ', ' + list.length + (list.length === 1 ? ' event' : ' events')}
                    onClick={() => changeDay(d)}
                  >
                    <b>{Number(d.slice(8))}</b>
                    <span>
                      {list.slice(0, 2).map((e) => (
                        <span key={e.key} className="rc-chip" data-tone={tone(e)}>
                          <i />
                          {e.title}
                        </span>
                      ))}
                      {list.length > 2 && <small>+{list.length - 2}</small>}
                    </span>
                  </button>
                )
              })}
            </div>
          </section>
          <section className="rc-day">
            <div className="rr-head">
              <div>
                <h3>{dayLabel(day)}</h3>
                <small>Central time</small>
              </div>
              <button className="rr-icon" aria-label="Add on this date" onClick={() => schedule()}>
                <Plus />
              </button>
            </div>
            {perDay.has(day) ? (
              rows(perDay.get(day)!)
            ) : filtered ? (
              <NoRows title="No matches on this day">
                <button className="rr-link" onClick={reset}>
                  Clear filters
                </button>
              </NoRows>
            ) : (
              <div className="rc-open">
                <CalendarPlus />
                <b>Nothing scheduled</b>
                <button className="rr-link" onClick={() => schedule()}>
                  Add to this day
                </button>
              </div>
            )}
            <div className="rc-quick">
              <small>Quick add</small>
              {(['Call', 'Appointment', 'Open house', 'Advertising', 'Payment', 'Subscription'] as const).map(
                (k) => (
                  <button key={k} onClick={() => schedule(k)}>
                    <Plus />
                    {k}
                  </button>
                ),
              )}
            </div>
          </section>
        </div>
      ) : (
        <section className="rc-day rc-agenda" aria-label="30 day agenda">
          {perDay.size ? (
            [...perDay].map(([d, events]) => (
              <div key={d}>
                <button
                  className="rr-link"
                  onClick={() => {
                    changeDay(d)
                    setView(window.matchMedia('(max-width:760px)').matches ? 'Week' : 'Month')
                  }}
                >
                  {dayLabel(d)} <ChevronRight />
                </button>
                {rows(events)}
              </div>
            ))
          ) : (
            <NoRows title={filtered ? 'No matching events' : 'No events in the next 30 days'}>
              <button className="rr-link" onClick={filtered ? reset : () => schedule()}>
                {filtered ? 'Clear filters' : 'Add an event'}
              </button>
            </NoRows>
          )}
        </section>
      )}
      <div className="rc-legend">
        <small>Central time</small>
        {[
          ['lead', 'Appointments & calls'],
          ['home', 'Properties'],
          ['partner', 'Partners & Scout'],
          ['ad', 'Advertising'],
          ['bill', 'Payments'],
        ].map(([color, label]) => (
          <small key={color} data-tone={color}>
            <i />
            {label}
          </small>
        ))}
      </div>
    </div>
  )
}

const startTime = (now: string, day: string) => {
  if (day !== now.slice(0, 10)) return '09:00'
  const hour = Number(now.slice(11, 13)) + 1
  return hour < 24 ? String(hour).padStart(2, '0') + ':00' : '23:55'
}
const durationOf = (kind: string) =>
  kind === 'Open house' ? 120 : kind === 'Call' || kind === 'Follow-up' ? 15 : 60
const allDayKind = (kind: string) => bill(kind) || kind === 'Advertising' || kind === 'Closing'
const repeatOf = (kind: string) => (kind === 'Subscription' ? 'Monthly' : 'Once')
type EditorProps = { seed?: CalendarSeed; item?: Occurrence; pickDay: (v: string) => void }
export function ScheduleSheet({ seed, item, pickDay }: EditorProps) {
  const { open, data, save, busy, offline, now, today, flash } = useDesk()
  const prior = item?.entry
  const draft = prior || seed
  const [kind, setKind] = useState<CalendarKind>(draft?.kind || 'Appointment')
  const [day, choose] = useState(draft?.day || today)
  const [time, pick] = useState(draft?.time || startTime(now, day))
  const [allDay, all] = useState(prior ? !prior.time : allDayKind(kind))
  const [length, minutes] = useState(prior?.duration || durationOf(kind))
  const [repeat, frequency] = useState<ScheduleEntry['repeat']>(prior?.repeat || repeatOf(kind))
  const [reminder, alertAt] = useState(prior?.reminder ?? (allDay ? 900 : 15))
  const [linked, link] = useState(
    draft?.person ? 'lead-' + draft.person : draft?.partner ? 'partner-' + draft.partner : '',
  )
  const person = linked.startsWith('lead-') ? Number(linked.slice(5)) : null
  const partner = linked.startsWith('partner-') ? Number(linked.slice(8)) : null
  const native = !!person && !prior && (kind === 'Appointment' || kind === 'Follow-up')
  const timed = native || !allDay
  const duration = native ? durationOf(kind) : timed ? length : 0
  const [problem, error] = useState('')
  const setAll = (value: boolean) => {
    all(value)
    alertAt(value ? 900 : 15)
  }
  function changeKind(newKind: CalendarKind) {
    setKind(newKind)
    if (prior) return
    frequency(repeatOf(newKind))
    minutes(durationOf(newKind))
    setAll(allDayKind(newKind))
  }
  const financial = bill(kind) || kind === 'Advertising'
  const preview: Occurrence = {
    day,
    time: timed ? time : '',
    duration,
    kind,
    source: 'entry',
    key: item?.key || 'new',
    title: '',
    id: prior?.id || 0,
    reminder,
  }
  const nearby = useMemo(
    () => (validDay(day) ? scheduleWindow(data, shiftDay(day, -1), shiftDay(day, 1)) : []),
    [day, data],
  )
  const conflicts = collides(
    preview,
    nearby.filter((x) => !prior || x.entry?.id !== prior.id),
  )
  const end = endsAt(preview)
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (offline || busy) return
    const f = new FormData(e.currentTarget)
    const title = read(f, 'title')
    const location = read(f, 'location')
    const notes = read(f, 'notes')
    const amount = financial ? cents(read(f, 'amount')) : null
    if (!title) return error('Give this event a title.')
    if (amount === -1) return error('Enter an amount in dollars and cents.')
    if (timed && !centralInstant(day, time))
      return error('That time does not exist in Central time. Choose another time.')
    if (prior && prior.repeat !== 'Once' && !window.confirm('Apply these changes to the whole series?'))
      return
    const values = native
      ? { person, kind, due: day + 'T' + time, body: [title, location, notes].filter(Boolean).join('\n') }
      : {
          id: prior?.id,
          revision: prior?.revision,
          kind,
          title,
          day,
          time: timed ? time : '',
          duration,
          repeat,
          until: repeat === 'Once' ? '' : read(f, 'until'),
          reminder,
          location,
          notes,
          amount,
          person,
          partner,
        }
    error('')
    const ok = await save(native ? 'crm/activity' : prior ? 'calendar/edit' : 'calendar/add', values)
    if (ok) {
      pickDay(prior?.repeat && prior.repeat !== 'Once' && item ? item.day : day)
      open(null)
      flash(prior ? 'Calendar updated' : 'Scheduled for ' + shortDate(day))
    }
  }
  return (
    <Sheet title={prior ? (prior.repeat === 'Once' ? 'Edit event' : 'Edit series') : 'Add event'}>
      <form onSubmit={submit} className="rc-edit">
        <fieldset disabled={busy || offline}>
          <label>
            Event type
            <select name="kind" value={kind} onChange={(e) => changeKind(e.target.value as CalendarKind)}>
              {calendarKinds.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <label>
            Title
            <input
              required
              name="title"
              data-start
              defaultValue={draft?.title}
              maxLength={120}
              placeholder={
                kind === 'Subscription'
                  ? 'Service name'
                  : kind === 'Open house'
                    ? 'Open house location'
                    : kind === 'Advertising'
                      ? 'Campaign or post'
                      : kind === 'Call'
                        ? 'Who are you calling?'
                        : 'What’s planned?'
              }
            />
          </label>
          <label>
            Link to a lead or partner
            <select value={linked} name="link" onChange={(e) => link(e.target.value)}>
              <option value="">None</option>
              {!!data.people.length && (
                <optgroup label="Leads">
                  {data.people.map((p) => (
                    <option key={p.id} value={'lead-' + p.id}>
                      {p.name}
                    </option>
                  ))}
                </optgroup>
              )}
              {!!data.partners?.length && (
                <optgroup label="Partners">
                  {data.partners.map((p) => (
                    <option key={p.id} value={'partner-' + p.id}>
                      {p.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </label>
          <div className="rr-pair">
            <label>
              {repeat !== 'Once' && !native ? 'First date' : 'Date'}
              <input
                type="date"
                name="day"
                required
                value={day}
                min="1901-01-01"
                max="2198-12-31"
                onChange={(e) => choose(e.target.value)}
              />
            </label>
            {!native && (
              <label className="rc-check">
                <input type="checkbox" checked={allDay} onChange={(e) => setAll(e.target.checked)} />
                All day
              </label>
            )}
            {native && (
              <label>
                Time · Central
                <input type="time" required name="time" value={time} onChange={(e) => pick(e.target.value)} />
              </label>
            )}
          </div>
          {timed && !native && (
            <div className="rr-pair">
              <label>
                Time · Central
                <input type="time" required name="time" value={time} onChange={(e) => pick(e.target.value)} />
              </label>
              <label>
                Duration (min)
                <input
                  name="duration"
                  type="number"
                  min="5"
                  max="1440"
                  step="1"
                  required
                  value={length || ''}
                  onChange={(e) => minutes(Number(e.target.value))}
                />
              </label>
            </div>
          )}
          {timed && end && (
            <small>
              Ends at {timeText(end.slice(11))}
              {end.slice(0, 10) !== day ? ' tomorrow' : ''} CT
            </small>
          )}
          {conflicts.length > 0 && (
            <p className="rc-overlap" role="status">
              <TriangleAlert />
              Overlaps {conflicts[0].title} at {timeText(conflicts[0].time)} CT
              {conflicts.length > 1 ? ' and ' + (conflicts.length - 1) + ' more' : ''}.
            </p>
          )}
          {native ? (
            <small>This also appears in the lead’s schedule. Edit it from either place.</small>
          ) : (
            <>
              <div className="rr-pair">
                <label>
                  Repeat
                  <select
                    name="repeat"
                    value={repeat}
                    onChange={(e) => frequency(e.target.value as ScheduleEntry['repeat'])}
                  >
                    {repeats.map((r) => (
                      <option key={r}>{r}</option>
                    ))}
                  </select>
                </label>
                {repeat !== 'Once' && (
                  <label>
                    End date (optional)
                    <input type="date" min={day} max="2198-12-31" name="until" defaultValue={prior?.until} />
                  </label>
                )}
              </div>
              <label>
                Google reminder
                <select name="reminder" value={reminder} onChange={(e) => alertAt(Number(e.target.value))}>
                  <option value="-1">None</option>
                  {timed ? (
                    <>
                      <option value="0">At the start</option>
                      <option value="15">15 minutes before</option>
                      <option value="30">30 minutes before</option>
                      <option value="60">1 hour before</option>
                      <option value="1440">1 day before</option>
                      <option value="10080">1 week before</option>
                    </>
                  ) : (
                    <>
                      <option value="900">9 AM the day before</option>
                      <option value="9540">9 AM a week before</option>
                    </>
                  )}
                </select>
              </label>
            </>
          )}
          {financial && (
            <>
              <label>
                {kind === 'Advertising' ? 'Planned budget' : 'Amount'} ($, optional)
                <input
                  name="amount"
                  inputMode="decimal"
                  placeholder="0.00"
                  defaultValue={prior?.amount != null ? String(prior.amount / 100) : ''}
                />
              </label>
              <small>
                {kind === 'Advertising'
                  ? 'This plans a campaign. Record actual spending in Reports.'
                  : 'Reminder only. No payments are made or added to Reports.'}
              </small>
            </>
          )}
          {!financial && (
            <label>
              Location (optional)
              <input maxLength={180} name="location" defaultValue={draft?.location} />
            </label>
          )}
          <label>
            Office notes
            <textarea name="notes" maxLength={1200} rows={2} defaultValue={prior?.notes} />
          </label>
          <small>Shared with the office. Google reminders apply after sync. No invitations are sent.</small>
          {problem && (
            <p className="rr-issue" role="alert">
              {problem}
            </p>
          )}
          <div className="rr-actions">
            <button className="rr-btn gold">
              {prior ? (prior.repeat === 'Once' ? 'Save changes' : 'Save series') : 'Save event'}
            </button>
            <button className="rr-btn" type="button" onClick={() => open(null)}>
              Cancel
            </button>
          </div>
        </fieldset>
      </form>
    </Sheet>
  )
}

function saveFile(items: Occurrence[], titles: boolean) {
  const href = URL.createObjectURL(
    new Blob([calendarFile(items, titles)], { type: 'text/calendar;charset=utf-8' }),
  )
  const anchor = document.createElement('a')
  anchor.href = href
  anchor.download = 'Russ-Realty-' + items[0].day + '.ics'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(href), 2000)
}

function CopyTitles({
  on,
  toggle,
  single = false,
}: {
  on: boolean
  toggle: (v: boolean) => void
  single?: boolean
}) {
  return (
    <label className="rc-check">
      <input type="checkbox" checked={on} onChange={(e) => toggle(e.target.checked)} />
      Include {single ? 'the title' : 'titles'}
      {single ? '' : ' (may contain client names)'}
    </label>
  )
}

export function EventSheet({ item }: { item: Occurrence }) {
  const { open, save, busy, offline, data, go, show, byId, flash } = useDesk()
  const [edit, editing] = useState(false)
  const [titles, include] = useState(false)
  const [date, newDate] = useState(item.day + 'T' + item.time)
  const e = item.entry
  const repeating = e && e.repeat !== 'Once'
  const person = item.person ? byId.get(item.person) : null
  const site = item.source === 'site' ? data.sites.find((s) => s.id === item.id) : null
  const deal =
    item.source === 'closing' || item.source === 'commission'
      ? data.deals.find((d) => d.id === item.id)
      : null
  const task = item.source === 'task'
  const fullDay = dateText(item.day, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })
  const end = endsAt(item)
  const current = scheduleWindow(data, item.day, item.day).find((x) => x.key === item.key)
  const stale =
    !current ||
    current.entry?.revision !== e?.revision ||
    current.time !== item.time ||
    current.done !== item.done
  const disabled = busy || offline || stale
  const close = () => open(null)
  async function change(
    action: 'complete' | 'cancel' | 'reschedule' | 'remove' | 'Done' | 'Skipped' | 'Open',
  ) {
    if (disabled) return
    if (
      action === 'remove' &&
      !window.confirm(repeating ? 'Delete the whole series, including past reminders?' : 'Delete this event?')
    )
      return
    if (
      action === 'Skipped' &&
      !window.confirm('Skip this date? The rest of the series will stay on the calendar.')
    )
      return
    if (action === 'cancel' && !window.confirm('Cancel this task on the lead and calendar?')) return
    const ok = task
      ? await save('crm/' + action, { id: item.id, original: item.day + 'T' + item.time, due: date })
      : await save('calendar/' + (action === 'remove' ? 'remove' : 'mark'), {
          id: item.id,
          revision: e!.revision,
          day: item.day,
          status: action,
        })
    if (ok) {
      close()
      flash(action === 'Done' && bill(item.kind) ? 'Marked paid in Calendar' : 'Schedule updated')
    }
  }
  return (
    <Sheet title={item.kind}>
      <div className="rc-details">
        <h2>{item.title}</h2>
        <span>
          <CalendarDays />
          {fullDay}
        </span>
        <span>
          <Clock3 />
          {timeText(item.time)}
          {end &&
            ' – ' + timeText(end.slice(11)) + (end.slice(0, 10) !== item.day ? ' tomorrow' : '') + ' CT'}
        </span>
        {e?.location && (
          <span>
            <MapPin />
            {e.location}
          </span>
        )}
        {repeating && (
          <small>
            {e.repeat}
            {e.until ? ' through ' + dayLabel(e.until) : ''}
          </small>
        )}
        {item.amount != null && <strong>{usd(item.amount)}</strong>}
        {e ? (
          <>
            {e.notes && <p>{e.notes}</p>}
            <small>Saved by {e.actor}</small>
          </>
        ) : (
          item.extra && <p>{item.extra}</p>
        )}
        {bill(item.kind) && (
          <small>
            {item.done ? 'Marked paid in Calendar. ' : ''}This reminder does not move money or change reports.
          </small>
        )}
        {stale && (
          <p className="rr-issue" role="alert">
            This event changed. Reopen it for the latest details.
          </p>
        )}
        {person && (
          <div className="rr-line">
            <button className="rr-link" onClick={() => show(person.id, deal ?? undefined)}>
              {deal ? 'View deal' : person.name}
              <ChevronRight />
            </button>
            <Quick p={person} />
          </div>
        )}
        {item.partner && (
          <button className="rr-link" onClick={() => go('Partners', 'All', String(item.partner))}>
            Open partner
            <ChevronRight />
          </button>
        )}
        {site && (
          <button className="rr-link" onClick={() => open({ kind: 'site', draft: site })}>
            Open Scout
            <ChevronRight />
          </button>
        )}
        {(item.source === 'spend' || item.kind === 'Advertising') && (
          <button className="rr-link" onClick={() => go('Reports', 'All', 'marketing')}>
            Open marketing
            <ChevronRight />
          </button>
        )}
        <div className="rr-actions">
          {e && (
            <>
              <button
                className="rr-btn gold"
                disabled={disabled}
                onClick={() => change(item.done ? 'Open' : 'Done')}
              >
                {item.done ? (
                  <>
                    <RotateCcw />
                    Reopen
                  </>
                ) : (
                  <>
                    <Check />
                    {bill(item.kind) ? 'Mark paid' : 'Mark done'}
                  </>
                )}
              </button>
              <button
                className="rr-btn"
                disabled={disabled}
                onClick={() => open({ kind: 'schedule', entry: item })}
              >
                {repeating ? 'Edit series' : 'Edit event'}
              </button>
              {repeating && !item.done && (
                <button className="rr-btn" disabled={disabled} onClick={() => change('Skipped')}>
                  Skip this date
                </button>
              )}
            </>
          )}
          {task && !item.done && (
            <>
              <button className="rr-btn gold" disabled={disabled} onClick={() => change('complete')}>
                <Check />
                Mark done
              </button>
              <button className="rr-btn" disabled={disabled} onClick={() => editing(!edit)}>
                Reschedule
              </button>
            </>
          )}
        </div>
        {edit && (
          <form
            onSubmit={(ev) => {
              ev.preventDefault()
              void change('reschedule')
            }}
          >
            <label>
              New date and time · Central
              <input
                type="datetime-local"
                required
                value={date}
                onChange={(ev) => newDate(ev.target.value)}
              />
            </label>
            <button
              className="rr-btn gold"
              disabled={disabled || !centralInstant(date.slice(0, 10), date.slice(11))}
            >
              Save new time
            </button>
          </form>
        )}
        {!item.done && !stale && (!item.time || end) && (
          <div className="rr-section">
            <h3>Save a copy</h3>
            <small>
              Google opens a draft. Check the reminder and save it there. This copy won’t follow dashboard
              changes.
            </small>
            <CopyTitles single on={titles} toggle={include} />
            <p>{googleEvent(item, titles).summary}</p>
            <div className="rr-actions">
              <a href={googleLink(item, titles)} target="_blank" rel="noopener noreferrer" className="rr-btn">
                <ArrowUpRight />
                Add to Google Calendar
              </a>
              <button className="rr-link" onClick={() => saveFile([item], titles)}>
                <Download />
                .ics
              </button>
            </div>
          </div>
        )}
        {e && (
          <button className="rr-danger" disabled={disabled} onClick={() => change('remove')}>
            {repeating ? 'Delete series' : 'Delete event'}
          </button>
        )}
        {task && !item.done && (
          <button className="rr-danger" disabled={disabled} onClick={() => change('cancel')}>
            Cancel task
          </button>
        )}
      </div>
    </Sheet>
  )
}

type Review = { token: string; count: number; start: string; through: string }
export function GoogleCalendarSheet() {
  const { data, today, open, offline, busy, save, flash } = useDesk()
  const box = data.calendarConnection
  const [titles, include] = useState(false)
  const [working, wait] = useState(false)
  const [problem, error] = useState('')
  const [ready, review] = useState<Review>()
  const disabled = offline || busy || working
  const items = useMemo(
    () => scheduleWindow(data, today, shiftDay(today, 89)).filter((x) => !x.done),
    [data, today],
  )
  const invalid = items.some((i) => i.time && !centralInstant(i.day, i.time))
  async function run(action: 'connect' | 'preview' | 'sync' | 'disconnect') {
    if (disabled) return
    wait(true)
    error('')
    try {
      if (action === 'connect') {
        const { url } = await officeRequest<{ url: string }>('calendar/connect', {})
        if (new URL(url).origin !== 'https://accounts.google.com') throw Error()
        location.assign(url)
      } else if (action === 'preview') {
        review(await officeRequest<Review>('calendar/preview', { titles }))
      } else if (action === 'sync' && ready) {
        review(undefined)
        const ok = await save('calendar/sync', { titles, token: ready.token })
        if (ok) flash('Calendar sync finished')
      } else if (
        action === 'disconnect' &&
        window.confirm('Disconnect Calendar? Existing Google copies will remain.')
      ) {
        review(undefined)
        await save('calendar/disconnect', {})
      }
    } catch (e) {
      error(sentence(e))
    } finally {
      wait(false)
    }
  }
  const connection = box?.connected
  return (
    <Sheet
      title="Google Calendar"
      close={() => {
        if (!working) open(null)
      }}
    >
      <div className="rc-details">
        <h3>{connection ? box.email : 'Your work calendar'}</h3>
        <p>
          {connection
            ? 'Sync adds, updates or removes office copies in “Russ Realty · Office”. Make changes here, then sync again. Google edits stay in Google.'
            : box?.configured
              ? 'Connect ' +
                box.email +
                ' to use a separate work calendar. Connecting alone won’t add events.'
              : 'You can open any event and choose Add to Google Calendar. To sync the full schedule, the office needs a Google Calendar connection.'}
        </p>
        {box?.configured && (
          <small>
            Access is limited to calendars this app creates. No personal calendar access or guest invitations.
          </small>
        )}
        {connection && box.lastSync && (
          <div className="rc-result" role="status">
            <b>Last sync · {stamp(box.lastSync)} CT</b>
            <small>{box.lastResult}</small>
          </div>
        )}
        <div className="rr-section">
          <h3>
            {items.length} upcoming {items.length === 1 ? 'event' : 'events'}
          </h3>
          <small>
            Next 90 days · {shortDate(today)} through {shortDate(shiftDay(today, 89))}
          </small>
          <p>
            Only the event type, date, time and a link to the office are included by default. Notes, locations
            and dollar fields stay here.
          </p>
          <CopyTitles
            on={titles}
            toggle={(v) => {
              review(undefined)
              include(v)
            }}
          />
          {items.length > 0 && (
            <details className="rc-preview">
              <summary>Preview Google titles</summary>
              {items.map((i) => (
                <small key={i.key}>
                  {shortDate(i.day)} · {i.kind} · {titles ? i.title : 'Russ Realty'}
                </small>
              ))}
            </details>
          )}
          {invalid && (
            <p role="alert">Reschedule the event in the missing daylight saving hour before exporting.</p>
          )}
          {problem && (
            <p className="rr-issue" role="alert">
              {problem}
            </p>
          )}
          {connection &&
            (ready ? (
              <>
                <p>
                  Sync {ready.count} upcoming events to {box.email}? Office copies you canceled or completed
                  in this period will be removed.
                </p>
                <div className="rr-actions">
                  <button className="rr-btn gold" disabled={disabled} onClick={() => run('sync')}>
                    Sync now
                  </button>
                  <button disabled={disabled} className="rr-btn" onClick={() => review(undefined)}>
                    Back
                  </button>
                </div>
              </>
            ) : (
              <button className="rr-btn gold" disabled={disabled || invalid} onClick={() => run('preview')}>
                <RefreshCw />
                Review sync
              </button>
            ))}
          {box?.configured && !ready && (
            <div className="rr-actions">
              <button
                disabled={disabled}
                className={connection ? 'rr-link' : 'rr-btn gold'}
                onClick={() => run('connect')}
              >
                <Link2 />
                {connection ? 'Reconnect' : 'Connect Google Calendar'}
              </button>
              {connection && (
                <button className="rr-danger" disabled={disabled} onClick={() => run('disconnect')}>
                  Disconnect
                </button>
              )}
            </div>
          )}
          {busy && <small role="status">Updating Calendar…</small>}
        </div>
        {items.length > 0 && (
          <div className="rr-section">
            <button className="rr-btn" disabled={invalid || disabled} onClick={() => saveFile(items, titles)}>
              <Download />
              Download calendar (.ics)
            </button>
            <small>One-time copy. Importing the same dates twice can create duplicates.</small>
          </div>
        )}
      </div>
    </Sheet>
  )
}
