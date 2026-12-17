import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowUpRight,
  ChevronRight,
  Inbox,
  LogOut,
  Plus,
  House,
  ClipboardCheck,
  KeyRound,
} from 'lucide-react'
import type { PreviewRow } from './Inventory'
import { Brand, Modal } from './ui'
import { homes, money, photo } from './data'
import { officeRequest, OfficeError } from './officeApi'
import './office.css'

type Inquiry = {
  id: number
  topic: string
  stage: string
  source: string
  home: string | null
  followup: string
  created: string
  note: string
  revision: number
}
type Workspace = {
  actor: string
  canReview: boolean
  topics: string[]
  stages: string[]
  properties: PreviewRow[]
  inquiries: Inquiry[]
  launch: { item: string; checkedBy: string; updated: string }[]
  activity: { actor: string; action: string; at: string }[]
}
type Save = (action: string, data: object) => Promise<boolean>
const checks = [
  ['broker', 'Confirm active SOMO membership and the designated broker’s details'],
  ['brand', 'Review the team name, logo, office attribution and phone with the broker'],
  ['domain', 'Confirm the final domain and the staging address'],
  ['agreement', 'Complete the vendor, agent and broker signatures and get MLS approval'],
  ['fees', 'Confirm setup and recurring costs and finalize the subscription'],
  ['disclosures', 'Approve listing credits, IDX artwork and copyright notices'],
  ['testing', 'Verify data updates, opt-outs, removals and security on staging'],
  ['consent', 'Test lead consent, private delivery and retention before advertising'],
]
const dateText = (value: string) =>
  new Date(value.length === 10 ? value + 'T12:00:00Z' : value).toLocaleDateString('en-US', {
    timeZone: 'America/Chicago',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
const lookup = (id: string | null) => homes.find((h) => h.id === id)
function Failure({ issue }: { issue: string }) {
  return issue ? (
    <p className="officeError" role="alert">
      {issue}
    </p>
  ) : null
}
export default function Office() {
  const [data, set] = useState<Workspace | null>(null),
    [busy, working] = useState(true),
    [issue, error] = useState(''),
    [tab, select] = useState('Inbox')
  const [edit, open] = useState<Inquiry | PreviewRow | 'sample' | null>(null)
  const [filter, show] = useState('Active')
  const clear = () => {
    set(null)
    open(null)
    select('Inbox')
    show('Active')
  }
  useEffect(() => {
    let live = true
    async function load() {
      try {
        const status = await officeRequest<{ signedIn: boolean }>('session')
        if (status.signedIn) {
          const state = await officeRequest<Workspace>('')
          if (live) set(state)
        } else if (live) clear()
      } catch {
        if (live) {
          clear()
          error('Office unavailable. Please reload to try again.')
        }
      } finally {
        if (live) working(false)
      }
    }
    void load()
    const reload = (e: PageTransitionEvent) => {
      if (e.persisted) location.reload()
    }
    window.addEventListener('pageshow', reload)
    return () => {
      live = false
      window.removeEventListener('pageshow', reload)
    }
  }, [])
  useEffect(() => {
    if (!data) return
    let active = true
    const check = async () => {
      try {
        const s = await officeRequest<{ signedIn: boolean }>('session')
        if (active && !s.signedIn) {
          clear()
          error('Sign in again to continue.')
        }
      } catch {
        if (active) {
          clear()
          error('Session unavailable. Please reconnect.')
        }
      }
    }
    const timer = setInterval(check, 60000)
    window.addEventListener('focus', check)
    return () => {
      active = false
      clearInterval(timer)
      window.removeEventListener('focus', check)
    }
  }, [data])
  const save: Save = async (action, values) => {
    working(true)
    error('')
    try {
      const result = await officeRequest<Workspace>(action, values)
      if (action === 'logout') clear()
      else {
        set(result)
        open(null)
        if (action === 'sample') show('Active')
      }
      return true
    } catch (e) {
      if (e instanceof OfficeError && e.status === 401) clear()
      error(e instanceof OfficeError ? e.message : 'Unable to reach the office. Please retry.')
      return false
    } finally {
      working(false)
    }
  }
  if (!data)
    return (
      <main className="officeGate">
        <div className="officePhoto">
          <Brand />
        </div>
        <div className="officeForm">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const form = e.currentTarget
              const code = new FormData(form).get('code')
              form.reset()
              void save('login', { code })
            }}
          >
            <div className="eyebrow">Private preview</div>
            <h1>Office sign-in</h1>
            <label>
              Personal access code
              <input name="code" type="password" required autoComplete="current-password" maxLength={80} />
            </label>
            <Failure issue={issue} />
            <button className="btn ink" disabled={busy}>
              <KeyRound size={17} /> {busy ? 'Checking access…' : 'Sign in'}
            </button>
            <Link className="lineLink" to="/">
              Return to the website
            </Link>
          </form>
        </div>
      </main>
    )
  const today = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Chicago' })
  const active = data.inquiries.filter((i) => !['Closed', 'Archived'].includes(i.stage))
  const due = active.filter((i) => i.followup && i.followup <= today)
  const filtered =
    filter === 'Active'
      ? active
      : filter === 'Due'
        ? due
        : filter === 'All'
          ? data.inquiries
          : data.inquiries.filter((i) => i.stage === filter)
  const property = edit && edit !== 'sample' && 'slot' in edit ? edit : null
  const lead = edit && edit !== 'sample' && 'stage' in edit ? edit : null
  const close = () => {
    if (!busy) {
      open(null)
      error('')
    }
  }
  const title = tab === 'Homes' ? 'Preview homes' : tab === 'Launch' ? 'Launch checklist' : 'Inquiries'
  return (
    <main className="office">
      <div className="night">
        <div className="wrap officeBar">
          <Brand />
          <div className="officeUser">
            <span>{data.actor}</span>
            <button disabled={busy} onClick={() => save('logout', {})}>
              <LogOut size={16} /> Sign out
            </button>
          </div>
        </div>
      </div>
      <div className="wrap">
        <nav className="officeTabs" aria-label="Office">
          {(
            [
              ['Inbox', Inbox],
              ['Homes', House],
              ['Launch', ClipboardCheck],
            ] as const
          ).map(([name, Icon]) => (
            <button
              key={name}
              onClick={() => {
                select(name)
                error('')
              }}
              aria-pressed={tab === name}
            >
              <Icon size={18} />
              {name}
            </button>
          ))}
          <a href="/" target="_blank" rel="noreferrer">
            View site <ArrowUpRight size={17} />
          </a>
        </nav>
        <div className="officeIntro">
          <div>
            <div className="eyebrow">Practice workspace · {data.actor}</div>
            <h1>{title}</h1>
          </div>
          {tab === 'Inbox' && (
            <button className="btn ink" onClick={() => open('sample')}>
              <Plus size={18} /> Add sample
            </button>
          )}
          {tab === 'Homes' && (
            <a className="lineLink" href="/" target="_blank" rel="noreferrer">
              See featured homes
            </a>
          )}
        </div>
        {!edit && <Failure issue={issue} />}
        {tab === 'Inbox' && (
          <>
            <div className="officeFilters">
              {(
                [
                  ['Active', active.length],
                  ['New', active.filter((i) => i.stage === 'New').length],
                  ['Due', due.length],
                  ['All', data.inquiries.length],
                ] as const
              ).map(([key, n]) => (
                <button key={key} aria-pressed={filter === key} onClick={() => show(key)}>
                  {key} <b>{n}</b>
                </button>
              ))}
            </div>
            {!filtered.length ? (
              <div className="officeEmpty">
                <Inbox size={28} />
                <h2>{data.inquiries.length ? 'No inquiries in this view' : 'Try a practice inquiry'}</h2>
                {data.inquiries.length ? (
                  <button className="lineLink" onClick={() => show('All')}>
                    View all inquiries
                  </button>
                ) : (
                  <>
                    <p>
                      Open a sample home and select “Ask about touring similar homes”. Expand “Office
                      practice” and choose “Add sample to inbox” to practice a follow-up here.
                    </p>
                    <Link className="lineLink" to="/buy">
                      Choose a home
                    </Link>
                  </>
                )}
              </div>
            ) : (
              filtered.map((i) => (
                <button key={i.id} className="officeItem" onClick={() => open(i)}>
                  <span>
                    <strong>
                      {i.topic} · #{i.id}
                    </strong>
                    <small>
                      {lookup(i.home)?.name || 'General'} · {i.source} · {dateText(i.created)}
                    </small>
                  </span>
                  <span>
                    <b>{i.stage}</b>
                    {i.followup && <small>Follow up {dateText(i.followup)}</small>}
                  </span>
                  <ChevronRight size={18} />
                </button>
              ))
            )}
            <p className="officeHint">
              Practice records only. The public form sends no contact information. Follow-ups are private
              reminders and do not book appointments.
            </p>
          </>
        )}
        {tab === 'Homes' && (
          <>
            <p className="officeHint">
              Changes appear on the shared preview. Choose a home to edit its example price or homepage
              position.
            </p>
            {data.properties
              .slice()
              .sort((a, b) => (a.slot || 4) - (b.slot || 4))
              .map((row) => {
                const h = lookup(row.id)!
                return (
                  <button className="officeItem propertyEditor" key={row.id} onClick={() => open(row)}>
                    <img src={photo(h)} alt="" />
                    <span>
                      <strong>{h.name}</strong>
                      <small>
                        {h.city} · {money(row.price)}
                      </small>
                    </span>
                    <b>{row.slot ? 'Featured ' + row.slot : row.visible ? 'Listed' : 'Hidden'}</b>
                    <ChevronRight size={18} />
                  </button>
                )
              })}
          </>
        )}
        {tab === 'Launch' && (
          <div className="launchGrid">
            <section>
              <h2>
                {data.launch.length} of {checks.length} reviewed
              </h2>
              <progress aria-label="Launch review" value={data.launch.length} max={checks.length} />
              {checks.map(([item, title]) => {
                const record = data.launch.find((v) => v.item === item)
                return (
                  <label className="officeCheck" key={item}>
                    <input
                      type="checkbox"
                      checked={!!record}
                      disabled={busy || !data.canReview}
                      onChange={(e) => save('check', { item, checked: e.target.checked })}
                    />
                    <span>
                      {title}
                      {record && (
                        <small>
                          {record.checkedBy} · {dateText(record.updated)}
                        </small>
                      )}
                    </span>
                  </label>
                )
              })}
            </section>
            <aside>
              <h3>Preview only</h3>
              <p>
                No MLS feed or live lead delivery. The administrator records checks manually. Checking a box
                cannot publish data or authorize a purchase.
              </p>
              <a className="lineLink" href="https://gsbor.com/mls/" target="_blank" rel="noreferrer">
                Springfield MLS instructions
              </a>
              <br />
              <a
                className="lineLink"
                href="https://www.mlsgrid.com/resources"
                target="_blank"
                rel="noreferrer"
              >
                MLS Grid agreements
              </a>
              {data.actor && (
                <p>
                  <a
                    className="lineLink"
                    href="https://drive.google.com/file/d/1AudKXmnwK6lD0yrw58lX2fMgp34Aq_IY/view"
                    target="_blank"
                    rel="noreferrer"
                  >
                    Local display rules
                  </a>
                </p>
              )}
              {data.activity.length > 0 && (
                <>
                  <h3>Recent changes</h3>
                  {data.activity.map((a, i) => (
                    <div key={i}>
                      {a.action}
                      <small>
                        {a.actor} · {dateText(a.at)}
                      </small>
                    </div>
                  ))}
                </>
              )}
            </aside>
          </div>
        )}
      </div>
      {edit && (
        <Modal
          close={close}
          title={
            property
              ? lookup(property.id)!.name
              : lead
                ? lead.topic + ' · #' + lead.id
                : 'New practice inquiry'
          }
        >
          <div className="editor">
            <Failure issue={issue} />
            {property ? (
              <PropertyForm item={property} save={save} busy={busy} />
            ) : lead ? (
              <LeadForm item={lead} stages={data.stages} save={save} busy={busy} />
            ) : (
              <Sample data={data} save={save} busy={busy} />
            )}
          </div>
        </Modal>
      )}
    </main>
  )
}
type FormProps = { save: Save; busy: boolean }
function Sample({ data, save, busy }: FormProps & { data: Workspace }) {
  const [topic, set] = useState('Showing')
  const needsHome = topic === 'Showing' || topic === 'Property'
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const values = new FormData(e.currentTarget)
        void save('sample', { topic, home: values.get('home') || null, source: values.get('source') })
      }}
    >
      <label>
        Request
        <select value={topic} onChange={(e) => set(e.target.value)}>
          {data.topics.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </label>
      <label>
        Sample property
        <select required={needsHome} name="home">
          {!needsHome && <option value="">No specific home</option>}
          {data.properties
            .filter((h) => h.visible)
            .map((h) => (
              <option value={h.id} key={h.id}>
                {lookup(h.id)?.name}
              </option>
            ))}
        </select>
      </label>
      <label>
        Example source
        <select name="source">
          <option>Preview</option>
          <option>Google</option>
          <option>Facebook</option>
        </select>
      </label>
      <button className="btn ink" disabled={busy}>
        Add to inbox
      </button>
    </form>
  )
}
function PropertyForm({ item, save, busy }: FormProps & { item: PreviewRow }) {
  const [visible, show] = useState(item.visible)
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const values = new FormData(e.currentTarget)
        void save('property', {
          id: item.id,
          revision: item.revision,
          price: Number(values.get('price')),
          slot: Number(values.get('slot')) || null,
          visible,
        })
      }}
    >
      <label>
        Sample asking price ($)
        <input
          type="number"
          name="price"
          required
          min="1"
          max="100000000"
          step="1"
          defaultValue={item.price}
        />
      </label>
      <label className="officeCheck">
        <input type="checkbox" checked={visible} onChange={(e) => show(e.target.checked)} />
        Visible in the preview
      </label>
      <label>
        Homepage position
        <select name="slot" disabled={!visible} defaultValue={item.slot ?? ''}>
          <option value="">Not featured</option>
          {[1, 2, 3].map((n) => (
            <option key={n} value={n}>
              Featured {n}
            </option>
          ))}
        </select>
      </label>
      <small>
        Choosing an occupied position swaps the two homes. Refresh any open preview to see the change.
      </small>
      <button className="btn ink" disabled={busy}>
        Save to preview
      </button>
    </form>
  )
}
function LeadForm({ item, save, stages, busy }: FormProps & { item: Inquiry; stages: string[] }) {
  const [confirm, ask] = useState(false)
  const key = { id: item.id, revision: item.revision }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        void save('inquiry', { ...key, ...Object.fromEntries(new FormData(e.currentTarget)) })
      }}
    >
      <small>
        {lookup(item.home)?.name || 'General'} · {item.source} · {dateText(item.created)}
      </small>
      <label>
        Stage
        <select name="stage" defaultValue={item.stage}>
          {stages.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </label>
      <label>
        Follow-up date
        <input type="date" name="followup" defaultValue={item.followup} />
      </label>
      <label>
        Practice notes
        <textarea
          name="note"
          maxLength={1000}
          rows={3}
          defaultValue={item.note}
          placeholder="Use fictional details only"
        />
      </label>
      <button className="btn ink" disabled={busy}>
        Save inquiry
      </button>
      {confirm ? (
        <div className="actions">
          <button className="lineLink" type="button" disabled={busy} onClick={() => save('remove', key)}>
            Confirm removal
          </button>
          <button type="button" onClick={() => ask(false)}>
            Keep inquiry
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => ask(true)}>
          Remove sample
        </button>
      )}
    </form>
  )
}
