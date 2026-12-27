import { useState, type FormEvent } from 'react'
import type { Partner } from './partners'
import {
  Plus,
  GripVertical,
  ChevronRight,
  Check,
  Columns3,
  List,
  Search,
  Pencil,
  Trash2,
  ArrowLeft,
  CalendarPlus,
} from 'lucide-react'
import {
  useDesk,
  useMove,
  Quick,
  Avatar,
  Sheet,
  NoRows,
  phoneText,
  matchesContact,
  read,
  type Filter,
} from './shared'
import {
  stages,
  intents,
  sources,
  stamp,
  when,
  usd,
  isActive,
  shiftDay,
  touches,
  tasks,
  type Activity,
  type Lead,
  type Deal,
  type Stage,
} from './model'
import { scheduleWindow } from './schedule'
import { DealForm, OpenLoop } from './DealForm'

const filters: Record<Filter, string> = {
  All: 'All leads',
  Replies: 'Needs reply',
  Due: 'Tasks due',
  Appointments: 'Appointments today',
  Active: 'Active deals',
  Closed: 'Closed',
  Lost: 'Lost',
  Archived: 'Archived',
}
const sideOptions = ['All', 'Buyers', 'Sellers'] as const
export function Leads({ filter, choose }: { filter: Filter; choose: (f: Filter) => void }) {
  const { people, show, today, open, save, busy, flash } = useDesk()
  const [view, setView] = useState('List')
  const [side, setSide] = useState<string>('All')
  const [query, queryFor] = useState('')
  const drag = useMove<Deal>((d, to) => {
    if (stages.some((s) => s === to)) void move(d, to as Stage)
  })
  function qualifies(p: Lead) {
    if (!matchesContact(p, query)) return false
    if (filter === 'Replies' && !p.unanswered) return false
    if (
      filter === 'Due' &&
      !p.next.some((t) => t.due.slice(0, 10) < today || (t.kind === 'Follow-up' && t.due.startsWith(today)))
    )
      return false
    if (filter === 'Appointments' && !p.next.some((t) => t.kind === 'Appointment' && t.due.startsWith(today)))
      return false
    return true
  }
  const rows = people
    .filter(qualifies)
    .map((p) => ({
      p,
      items: p.items.filter(
        (d) =>
          (side === 'All' || side === d.side + 's') &&
          (filter === 'Active'
            ? isActive(d)
            : ['Closed', 'Lost', 'Archived'].includes(filter)
              ? d.stage === filter
              : true),
      ),
    }))
    .filter((row) => row.items.length)
  rows.sort(
    (a, b) =>
      Number(b.p.unanswered) - Number(a.p.unanswered) ||
      (a.p.next[0]?.due || 'z').localeCompare(b.p.next[0]?.due || 'z') ||
      b.p.id - a.p.id,
  )
  const cards = rows.flatMap((row) => row.items.map((d) => ({ p: row.p, d })))
  async function move(d: Deal, stage: Stage) {
    if (busy || d.stage === stage) return
    if (stage === 'Closed' || d.stage === 'Closed') return show(d.person, { ...d, stage })
    if (await save('crm/deal', { ...d, stage })) flash('Moved to ' + stage)
  }
  return (
    <>
      <div className="rr-filters">
        <div className="rr-choices">
          {sideOptions.map((label) => (
            <button key={label} aria-pressed={side === label} onClick={() => setSide(label)}>
              {label}
            </button>
          ))}
        </div>
        <select aria-label="Filter leads" value={filter} onChange={(e) => choose(e.target.value as Filter)}>
          {Object.entries(filters).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <div className="rr-search">
          <Search />
          <input
            aria-label="Filter by name, contact or property"
            type="search"
            placeholder="Find a lead"
            value={query}
            onChange={(e) => queryFor(e.target.value)}
          />
        </div>
        <div className="rr-choices">
          {['List', 'Board'].map((m) => (
            <button key={m} aria-pressed={view === m} onClick={() => setView(m)}>
              {m === 'List' ? <List /> : <Columns3 />}
              {m}
            </button>
          ))}
        </div>
      </div>
      {!rows.length ? (
        <section className="rr-card">
          <NoRows title={people.length ? 'No matching leads' : 'No leads yet'}>
            {people.length ? (
              <button
                className="rr-link"
                onClick={() => {
                  setSide('All')
                  choose('All')
                  queryFor('')
                }}
              >
                Clear filters
              </button>
            ) : (
              <>
                Website inquiries arrive here.{' '}
                <button className="rr-link" onClick={() => open({ kind: 'new' })}>
                  Add a lead
                </button>
              </>
            )}
          </NoRows>
        </section>
      ) : view === 'List' ? (
        <div className="rr-card rr-list">
          <div className="rr-row rr-labels">
            <span>Contact · {rows.length}</span>
            <span>Deal stage</span>
            <span>Next step</span>
            <span>Source</span>
            <span>Contact</span>
          </div>
          {rows.map(({ p, items }) => (
            <div className="rr-row" key={p.id}>
              <button className="rr-name" onClick={() => show(p.id)}>
                <Avatar person={p} />
                <span>
                  <b>{p.name}</b>
                  <small>{phoneText(p.phone) || p.email}</small>
                </span>
              </button>
              <div className="rr-tags">
                {items.slice(0, 2).map((d) => (
                  <button className="rr-tag" data-stage={d.stage} key={d.id} onClick={() => show(p.id, d)}>
                    {d.side} · {d.stage}
                  </button>
                ))}
                {items.length > 2 && (
                  <button className="rr-link" onClick={() => show(p.id)}>
                    +{items.length - 2} more
                  </button>
                )}
              </div>
              <button className="rr-next" onClick={() => show(p.id)}>
                {p.unanswered ? (
                  <span className="rr-warn">Needs reply</span>
                ) : p.next.length ? (
                  p.next[0].kind
                ) : (
                  'Add follow-up'
                )}
                <small>
                  {p.unanswered
                    ? stamp(p.request!.created)
                    : p.next.length
                      ? when(p.next[0].due)
                      : p.lastTouch
                        ? 'Last · ' + stamp(p.lastTouch.created)
                        : ''}
                </small>
              </button>
              <span className="rr-source">
                {p.source}
                <small>{p.campaign}</small>
              </span>
              <Quick p={p} />
            </div>
          ))}
        </div>
      ) : (
        <div className="rr-board">
          {stages.map((stage) => {
            const column = cards.filter((c) => c.d.stage === stage)
            return (
              <section key={stage} className={drag.over === stage ? 'over' : ''} data-drop={stage}>
                <div className="rr-line">
                  <b>{stage}</b>
                  <span>{column.length}</span>
                </div>
                {column.map(({ p, d }) => (
                  <div key={d.id} className="rr-deal" {...drag.bind(d, stage)}>
                    <span className="rr-grip">
                      <GripVertical />
                    </span>
                    <button className="rr-cardname" onClick={() => show(p.id)}>
                      <b>{p.name}</b>
                      <small>
                        {d.side}
                        {d.value ? ' · ' + usd(d.value) : ''}
                      </small>
                      <small>{d.property}</small>
                    </button>
                    <select
                      aria-label={'Stage for ' + p.name + ' ' + d.side}
                      value={d.stage}
                      disabled={busy}
                      onChange={(e) => move(d, e.target.value as Stage)}
                    >
                      {stages.map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                ))}
              </section>
            )
          })}
        </div>
      )}
    </>
  )
}

function DetailsForm({ person, back, referral }: { person?: Lead; back: () => void; referral?: Partner }) {
  const { busy, save, show, open } = useDesk()
  // Freeze the revision with the form. A refresh in another tab must not rebase an old edit.
  const [prior] = useState(person)
  const [remove, confirm] = useState(false)
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const values = { id: prior?.id, revision: prior?.revision, ...Object.fromEntries(f.entries()) }
    if (
      (await save('crm/person', values, (result) => {
        if (!prior) show(result.people[0].id)
      })) &&
      prior
    )
      back()
  }
  return (
    <form onSubmit={submit}>
      <fieldset disabled={busy}>
        {referral && <p>Referred by {referral.name}</p>}
        <label>
          Full name
          <input
            required
            name="name"
            data-start
            autoComplete="off"
            defaultValue={prior?.name}
            maxLength={90}
          />
        </label>
        <div className="rr-pair">
          <label>
            Phone
            <input
              name="phone"
              type="tel"
              autoComplete="off"
              maxLength={32}
              defaultValue={phoneText(prior?.phone || '')}
            />
          </label>
          <label>
            Email
            <input name="email" type="email" autoComplete="off" maxLength={180} defaultValue={prior?.email} />
          </label>
        </div>
        <small>Enter a phone number or email address.</small>
        {!prior && (
          <label>
            Interest
            <select name="intent" defaultValue="Buyer">
              {intents.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
        )}
        <div className="rr-pair">
          <label>
            Source
            <select name="source" defaultValue={prior?.source || 'Referral'}>
              {sources.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label>
            Campaign
            <input
              name="campaign"
              placeholder="Optional"
              maxLength={60}
              defaultValue={prior?.campaign ?? referral?.campaign}
              readOnly={!!referral}
            />
          </label>
        </div>
        {!prior && (
          <>
            <label>
              Property or area
              <input name="property" maxLength={200} />
            </label>
            <label>
              Notes
              <textarea rows={3} name="message" placeholder="What do they need?" maxLength={1800} />
            </label>
          </>
        )}
        <div className="rr-actions">
          <button className="rr-btn gold">{prior ? 'Save changes' : 'Add lead'}</button>
          <button type="button" className="rr-btn" onClick={back}>
            Cancel
          </button>
        </div>
        {prior && !prior.items.some((d) => d.stage === 'Closed') && (
          <div className="rr-section">
            {!remove ? (
              <button type="button" className="rr-danger" onClick={() => confirm(true)}>
                <Trash2 />
                Remove contact
              </button>
            ) : (
              <>
                <p>Permanently remove {prior.name}, their notes, requests and associated deals?</p>
                <div className="rr-actions">
                  <button
                    type="button"
                    className="rr-danger"
                    onClick={async () => {
                      if (await save('crm/forget', { id: prior.id, revision: prior.revision })) open(null)
                    }}
                  >
                    Yes, delete
                  </button>
                  <button type="button" className="rr-btn" onClick={() => confirm(false)}>
                    Keep contact
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </fieldset>
    </form>
  )
}

function Log({ p }: { p: Lead }) {
  const { today, now, busy, save } = useDesk()
  const [kind, set] = useState('Note')
  const [saved, tell] = useState('')
  const scheduled = tasks.some((k) => k === kind)
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const el = e.currentTarget
    const f = new FormData(el)
    if (await save('crm/activity', { person: p.id, kind, body: read(f, 'body'), due: read(f, 'due') })) {
      el.reset()
      tell(kind === 'Replied' ? 'Marked as replied.' : kind + ' saved.')
      set('Note')
    }
  }
  return (
    <div className="rr-section">
      <div className="rr-line">
        <h3>Log activity</h3>
        {p.unanswered && (
          <button
            className="rr-link"
            disabled={busy}
            onClick={() => save('crm/activity', { person: p.id, kind: 'Replied' })}
          >
            <Check />
            Mark replied
          </button>
        )}
      </div>
      <form onSubmit={submit}>
        <fieldset disabled={busy}>
          <div className="rr-pair">
            <label>
              Activity
              <select
                value={kind}
                onChange={(e) => {
                  set(e.target.value)
                  tell('')
                }}
              >
                {['Note', ...tasks, ...touches].map((k) => (
                  <option key={k}>{k}</option>
                ))}
              </select>
            </label>
            {scheduled && (
              <label>
                When · Central
                <input
                  required
                  type="datetime-local"
                  name="due"
                  defaultValue={
                    shiftDay(today, now.slice(11) >= '16:00' ? 1 : 0) +
                    'T' +
                    (now.slice(11) >= '16:00' ? '09:00' : '16:00')
                  }
                />
              </label>
            )}
          </div>
          <textarea
            name="body"
            rows={2}
            aria-label="Activity notes"
            placeholder={scheduled ? 'What’s planned?' : 'Add a note'}
            required={kind === 'Note'}
            maxLength={1800}
            onChange={() => tell('')}
          />
          <div className="rr-actions">
            <button className="rr-btn">
              {scheduled ? 'Schedule' : 'Log'} {kind.toLowerCase()}
            </button>
            <small role="status">{saved}</small>
          </div>
        </fieldset>
      </form>
    </div>
  )
}
function UpcomingTask({ item }: { item: Activity }) {
  const { save, busy } = useDesk()
  const [original, edit] = useState('')
  const act = async (action: string, due?: string) => {
    if (await save('crm/' + action, { id: item.id, original: original || item.due, due })) edit('')
  }
  if (original)
    return (
      <form
        className="rr-task"
        onSubmit={(e) => {
          e.preventDefault()
          void act('reschedule', read(new FormData(e.currentTarget), 'due'))
        }}
      >
        <fieldset disabled={busy}>
          <label>
            {item.kind} · Central
            <input type="datetime-local" required defaultValue={original} name="due" />
          </label>
          <div className="rr-actions">
            <button className="rr-btn">Reschedule</button>
            <button className="rr-link" type="button" onClick={() => edit('')}>
              Back
            </button>
            <button
              type="button"
              className="rr-danger"
              onClick={() => {
                if (window.confirm('Cancel this ' + item.kind.toLowerCase() + '?')) void act('cancel')
              }}
            >
              Cancel task
            </button>
          </div>
        </fieldset>
      </form>
    )
  return (
    <div className="rr-task rr-line">
      <div>
        <b>
          {item.kind} · {when(item.due)}
        </b>
        <small>{item.body}</small>
      </div>
      <div className="rr-actions">
        <button
          className="rr-icon"
          aria-label={'Reschedule ' + item.kind}
          disabled={busy}
          onClick={() => edit(item.due)}
        >
          <Pencil />
        </button>
        <button className="rr-link" disabled={busy} onClick={() => act('complete')}>
          <Check />
          Done
        </button>
      </div>
    </div>
  )
}
function Timeline({ item }: { item: Activity }) {
  const { busy, save } = useDesk()
  return (
    <div className="rr-history">
      <div className="rr-line">
        <b>{item.kind}</b>
        <small>
          {item.byName} · {stamp(item.created)}
        </small>
      </div>
      {item.body && <p>{item.body}</p>}
      {item.due && (
        <div className="rr-line">
          <small>{when(item.due)} · CT</small>
          {item.done ? (
            <small>Done</small>
          ) : (
            <button
              className="rr-link"
              disabled={busy}
              onClick={() => save('crm/complete', { id: item.id, original: item.due })}
            >
              <Check />
              Done
            </button>
          )}
        </div>
      )}
    </div>
  )
}
export function PersonSheet({
  person: p,
  initial,
  adding,
  referral,
}: {
  person?: Lead
  initial?: Deal
  adding: boolean
  referral?: Partner
}) {
  const { open, dismiss, data, today } = useDesk()
  const [edit, set] = useState<Deal | 'new' | 'profile' | null>(initial ?? null)
  const [more, all] = useState(false)
  const back = () => {
    dismiss()
    set(null)
  }
  if (adding)
    return (
      <Sheet title="Add lead">
        <DetailsForm back={() => open(null)} referral={referral} />
      </Sheet>
    )
  if (!p)
    return (
      <Sheet title="Lead unavailable">
        <p>This lead has been removed.</p>
      </Sheet>
    )
  if (edit)
    return (
      <Sheet
        key="form"
        title={edit === 'profile' ? 'Edit contact' : edit === 'new' ? 'Add deal' : 'Edit deal'}
        close={back}
      >
        <button className="rr-link rr-back" onClick={back}>
          <ArrowLeft />
          {p.name}
        </button>
        {edit === 'profile' ? (
          <DetailsForm person={p} back={back} />
        ) : (
          <DealForm person={p} initial={edit === 'new' ? undefined : edit} back={back} />
        )}
      </Sheet>
    )
  return (
    <Sheet key="lead" title={p.name}>
      <div className="rr-line">
        <span>
          {p.label} · {[p.source, p.medium, p.campaign].filter(Boolean).join(' / ')}
        </span>
        <button className="rr-link" onClick={() => set('profile')}>
          <Pencil />
          Edit
        </button>
      </div>
      <div>
        {phoneText(p.phone)}
        {p.email && <small>{p.email}</small>}
      </div>
      <Quick p={p} labels />
      <button
        className="rr-link"
        onClick={() =>
          open({ kind: 'schedule', seed: { kind: 'Call', person: p.id, title: 'Call ' + p.name } })
        }
      >
        <CalendarPlus />
        Schedule an event
      </button>
      {scheduleWindow(data, today, shiftDay(today, 89))
        .filter((i) => !i.done && i.source === 'entry' && i.person === p.id)
        .slice(0, 3)
        .map((i) => (
          <button key={i.key} className="rr-task rr-line" onClick={() => open({ kind: 'event', item: i })}>
            <span>
              {i.kind} · {i.title}
              <small>{when(i.day + (i.time ? 'T' + i.time : ''))}</small>
            </span>
            <ChevronRight />
          </button>
        ))}
      {p.unanswered && (
        <div className="rr-request">
          <small>Needs reply · {stamp(p.request!.created)}</small>
          <p>{p.request!.body}</p>
        </div>
      )}
      {p.next.length > 0 && (
        <div>
          {p.next.map((t) => (
            <UpcomingTask key={t.id} item={t} />
          ))}
        </div>
      )}
      <div className="rr-section">
        <div className="rr-line">
          <h3>Deals</h3>
          <button className="rr-link" onClick={() => set('new')}>
            <Plus />
            Add deal
          </button>
        </div>
        {p.items.map((d) => (
          <div className="rr-deal-row" key={d.id}>
            <button className="rr-hit" onClick={() => set(d)}>
              <span>
                <b>
                  {d.side} · {d.stage}
                </b>
                <small>
                  {d.property || 'Set property or price'}
                  {d.value ? ' · ' + usd(d.value) : ''}
                </small>
              </span>
              <ChevronRight />
            </button>
            <OpenLoop deal={d} />
          </div>
        ))}
      </div>
      <Log p={p} />
      <div className="rr-section">
        <h3>History</h3>
        {p.history.slice(0, more ? undefined : 8).map((item) => (
          <Timeline key={item.id} item={item} />
        ))}
        {!more && p.history.length > 8 && (
          <button className="rr-link" onClick={() => all(true)}>
            Show full history
          </button>
        )}
      </div>
    </Sheet>
  )
}
