import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronRight,
  CircleOff,
  Copy,
  Handshake,
  Link2,
  LockKeyhole,
  Mail,
  MailCheck,
  MessageSquare,
  NotebookPen,
  Pencil,
  RefreshCw,
  Search,
  Send,
  Users,
} from 'lucide-react'
import { officeRequest, OfficeError } from '../officeApi'
import { Sheet, useDesk, NoRows, initials, read, matchesContact } from './shared'
import { when, stamp, usd, shiftDay } from './model'
import {
  guides,
  stages,
  dueNow,
  inactive,
  needsReview,
  partnerLink,
  partnerResults,
  introduction,
  signature,
  type Partner,
  type PartnerDetail,
  type PartnerEvent,
  type PartnerMailbox,
  type PartnerStage,
} from './partners'
import { scheduleWindow } from './schedule'
import './partners.css'

type Results = ReturnType<typeof partnerResults>
type Business = { p: Partner }
type Close = { close: () => void }
const version = (p: Partner) => ({ id: p.id, revision: p.revision })
const safeError = (e: unknown) =>
  e instanceof OfficeError ? e.message : 'Unable to reach the office. Please try again.'
export const matchesPartner = (p: Partner, q: string) =>
  [p.name, p.contact, p.email, p.phone, p.category, p.campaign]
    .join(' ')
    .toLowerCase()
    .includes(q.toLowerCase().trim())
function preview(p: Partner, d: PartnerDetail, actor: string) {
  if (d.draft) return d.draft
  const prior = d.events.find((e) => e.status === 'Sent')
  if (prior) return { subject: 'Re: ' + prior.subject.replace(/^re:\s*/i, ''), body: '' }
  return { subject: d.subject, body: introduction(p, d, actor) }
}

export function PartnerEditor({ entry: p }: { entry?: Partner }) {
  const { save, open, go, busy, offline, flash } = useDesk()
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    const edited =
      p &&
      (p.email !== read(f, 'email').toLowerCase() ||
        p.name !== read(f, 'name') ||
        p.contact !== read(f, 'contact'))
    if (
      edited &&
      !window.confirm('Changing the recipient clears saved drafts and the original introduction. Continue?')
    )
      return
    void save(
      p ? 'partners/edit' : 'partners/add',
      { ...(p && version(p)), ...Object.fromEntries(f) },
      (result) => {
        open(null)
        if (!p)
          go(
            'Partners',
            'All',
            String(result.partners.find((item) => item.email === read(f, 'email').toLowerCase())!.id),
          )
        flash(p ? 'Business updated' : 'Partner added')
      },
    )
  }
  return (
    <Sheet title={p ? 'Edit partner' : 'Add partner'}>
      <form onSubmit={submit}>
        <fieldset disabled={busy || offline}>
          <label>
            Business name
            <input name="name" required data-start defaultValue={p?.name} maxLength={100} />
          </label>
          <label>
            Contact name
            <input name="contact" placeholder="First name or team" defaultValue={p?.contact} maxLength={80} />
          </label>
          <label>
            Business email
            <input
              type="email"
              required
              readOnly={!!p?.owner}
              name="email"
              defaultValue={p?.email}
              maxLength={180}
            />
          </label>
          {!!p?.owner && <small>The address stays with this conversation.</small>}
          <div className="rr-pair">
            <label>
              Business type
              <input
                name="category"
                placeholder="Builder, mover…"
                defaultValue={p?.category}
                maxLength={60}
              />
            </label>
            <label>
              Phone
              <input name="phone" type="tel" defaultValue={p?.phone} maxLength={32} />
            </label>
          </div>
          <label>
            Contact page
            <input
              name="sourceUrl"
              type="url"
              placeholder="https://"
              defaultValue={p?.sourceUrl}
              maxLength={400}
            />
          </label>
          <label>
            Guide to share
            <select name="guide" defaultValue={p?.guide}>
              {Object.entries(guides).map(([k, title]) => (
                <option key={k} value={k}>
                  {title}
                </option>
              ))}
            </select>
          </label>
          <div className="rr-actions">
            <button className="rr-btn gold">{p ? 'Save changes' : 'Add partner'}</button>
            <button type="button" className="rr-btn" onClick={() => open(null)}>
              Cancel
            </button>
          </div>
        </fieldset>
      </form>
    </Sheet>
  )
}

function Mailbox({ box, close }: { box: PartnerMailbox } & Close) {
  const { busy, offline, data, save } = useDesk()
  const [starting, start] = useState(false)
  const [message, error] = useState('')
  async function connect() {
    start(true)
    try {
      const { url } = await officeRequest<{ url: string }>('partners/connect', {})
      if (new URL(url).origin !== 'https://accounts.google.com') throw Error()
      location.assign(url)
    } catch (e) {
      start(false)
      error(safeError(e))
    }
  }
  return (
    <Sheet title="Partner email" close={close}>
      <h3>{box.sender || 'Mailbox setup needed'}</h3>
      <p>
        {box.connected
          ? 'Gmail is connected.'
          : box.configured
            ? 'Connect the Gmail account assigned to ' + data.actor + '.'
            : 'The server needs a Google connection for ' +
              data.actor +
              '. You can edit introductions, save drafts and record referrals now.'}
      </p>
      {box.configured && (
        <>
          <small>
            Google grants permission to send and read mail. Partners only checks threads started here. Both
            staff members can see sent emails and matching replies. Drafts are private to the writer.
          </small>
          <button className="rr-btn" disabled={starting || busy || offline} onClick={connect}>
            {box.connected ? 'Reconnect Gmail' : 'Connect Gmail'}
          </button>
          {box.connected && (
            <button
              className="rr-danger"
              disabled={busy || offline}
              onClick={() => {
                if (
                  window.confirm(
                    'Remove this mailbox from Partners? Existing conversations will stay in the dashboard.',
                  )
                )
                  void save('partners/disconnect', {}, close)
              }}
            >
              Disconnect mailbox
            </button>
          )}
        </>
      )}
      <div className="rr-section">
        <h3>{box.enabled ? 'Individual sending available' : 'Sending is off'}</h3>
        <p>{box.address || 'A confirmed brokerage mailing address is needed before sending.'}</p>
        <small>Every email needs a final review. Follow-up dates are reminders only.</small>
      </div>
      {message && <p role="alert">{message}</p>}
    </Sheet>
  )
}

type Review = { from: string; to: string; subject: string; text: string; token: string }
function Compose({ p, detail, close }: Business & { detail: PartnerDetail } & Close) {
  const { save, busy, offline, data, flash, dismiss } = useDesk()
  const { actor, partnerMailbox: box } = data
  const [initial, saved] = useState(() => preview(p, detail, actor))
  const [subject, setSubject] = useState(initial.subject)
  const [body, setBody] = useState(initial.body)
  const [review, setReview] = useState<Review>()
  const [message, error] = useState('')
  const [checking, check] = useState(false)
  const locked = busy || checking || offline
  const changed = subject !== initial.subject || body !== initial.body
  const [ref, setRef] = useState(() => version(p))
  const stale = data.partners.find((x) => x.id === p.id)?.revision !== ref.revision
  const closeSheet = () => {
    if (!checking && (!changed || review || window.confirm('Discard unsaved edits?'))) close()
  }
  async function saveMessage(toReview = false) {
    if (locked || stale || !subject.trim() || !body.trim()) return
    const payload = { ...ref, subject, body }
    if (new TextEncoder().encode(JSON.stringify(payload)).length > 8192) {
      error('Shorten this message before saving.')
      return
    }
    error('')
    check(true)
    try {
      let updated = ref
      const ok = await save('partners/draft', payload, (result) => {
        updated = version(result.partners.find((x) => x.id === p.id)!)
        setRef(updated)
        saved({ subject, body })
      })
      if (!ok) return
      if (!toReview) {
        close()
        flash('Draft saved')
        return
      }
      const result = await officeRequest<Review>('partners/review', updated)
      setReview(result)
    } catch (e) {
      error(safeError(e))
    } finally {
      check(false)
    }
  }
  const insertGuide = () => {
    const link = partnerLink(p)
    setBody((current) =>
      [current.trim() || detail.response || 'Here’s the guide we discussed.', link].join('\n\n'),
    )
  }
  return (
    <Sheet wide title={review ? 'Review email' : p.sent ? 'Write a reply' : 'Write email'} close={closeSheet}>
      <div className="rp-address">
        <div>
          <small>From</small>
          <span>
            {actor}
            {review ? ' · ' + review.from : box.connected ? ' · ' + box.sender : ' · No mailbox connected'}
          </span>
        </div>
        <div>
          <small>To</small>
          <span>
            {p.name} · {review?.to || p.email}
          </span>
        </div>
      </div>
      {stale && (
        <div role="alert" className="rr-issue">
          This conversation changed. Copy any edits and reopen it.
        </div>
      )}
      {message && (
        <div role="alert" className="rr-issue">
          {message}
        </div>
      )}
      {review ? (
        <>
          <h3>{review.subject}</h3>
          <div className="rp-text">{review.text}</div>
          <div className="rr-actions">
            <button
              className="rr-btn gold"
              disabled={locked || stale || !box.enabled}
              onClick={async () => {
                const ok = await save('partners/send', { ...ref, token: review.token })
                if (ok) {
                  close()
                  flash('Sent to ' + p.name)
                } else setReview(undefined)
              }}
            >
              <Send /> Send to {review.to}
            </button>
            <button
              className="rr-btn"
              disabled={locked}
              onClick={() => {
                dismiss()
                setReview(undefined)
              }}
            >
              Edit
            </button>
          </div>
        </>
      ) : (
        <>
          <fieldset disabled={locked}>
            <label>
              Subject
              <input
                value={subject}
                readOnly={!!p.sent}
                maxLength={160}
                onChange={(e) => setSubject(e.target.value)}
              />
            </label>
            <label>
              Message
              <textarea value={body} rows={9} maxLength={3200} onChange={(e) => setBody(e.target.value)} />
            </label>
            <div className="rr-line">
              <button className="rr-link" disabled={body.includes(partnerLink(p))} onClick={insertGuide}>
                <Link2 /> {body.includes(partnerLink(p)) ? 'Guide added' : 'Add guide link'}
              </button>
              <small>{body.length.toLocaleString()} / 3,200</small>
            </div>
            <small className="rp-text">{signature(actor, box.address)}</small>
            {!box.enabled && (
              <p className="rp-lock">
                <LockKeyhole /> Sending is off. You can still save this draft.
              </p>
            )}
            <div className="rr-actions">
              <button
                className={'rr-btn' + (box.enabled ? '' : ' gold')}
                disabled={stale || !body.trim() || !subject.trim()}
                onClick={() => saveMessage()}
              >
                Save draft
              </button>
              {box.enabled && (
                <button
                  className="rr-btn gold"
                  disabled={stale || !body.trim() || !subject.trim()}
                  onClick={() => saveMessage(true)}
                >
                  Review email <ChevronRight />
                </button>
              )}
              {detail.draft && (
                <button
                  className="rr-danger"
                  disabled={stale}
                  onClick={() => {
                    if (window.confirm('Discard this saved draft?')) void save('partners/discard', ref, close)
                  }}
                >
                  Discard draft
                </button>
              )}
            </div>
          </fieldset>
        </>
      )}
    </Sheet>
  )
}

function FollowUp({ p, close }: Business & Close) {
  const { busy, offline, save, flash } = useDesk()
  const [stage, change] = useState(p.stage)
  const [due, schedule] = useState(p.due)
  const block = stage === 'Do not contact'
  return (
    <Sheet title="Next step" close={close}>
      <div>
        <h3>{p.name}</h3>
        <small>{p.email}</small>
      </div>
      <fieldset disabled={busy || offline}>
        <label>
          Status
          <select value={stage} onChange={(e) => change(e.target.value as PartnerStage)}>
            {stages.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        {!inactive(stage) && (
          <>
            <label>
              Follow up on
              <input type="date" value={due} onChange={(e) => schedule(e.target.value)} />
            </label>
            <small>Appears in Today. No email goes out on this date.</small>
            {due && (
              <button className="rr-link" onClick={() => schedule('')}>
                Clear reminder
              </button>
            )}
          </>
        )}
        {block && (
          <p role="alert">
            This permanently blocks partner email to {p.email} and clears drafts and reminders.
          </p>
        )}
        <div className="rr-actions">
          <button
            className={block ? 'rr-btn rr-danger' : 'rr-btn gold'}
            onClick={() => {
              if (!block || window.confirm('Block future email to this business?'))
                void save('partners/plan', { ...version(p), stage, due }, () => {
                  close()
                  flash(block ? 'Email blocked' : 'Next step saved')
                })
            }}
          >
            {block ? 'Block email' : 'Save next step'}
          </button>
          {!block && (
            <button className="rr-danger" onClick={() => change('Do not contact')}>
              <CircleOff /> Do not contact
            </button>
          )}
        </div>
      </fieldset>
    </Sheet>
  )
}
function Activity({ p, close }: Business & Close) {
  const { busy, offline, save, flash } = useDesk()
  return (
    <Sheet title="Log activity" close={close}>
      <h3>{p.name}</h3>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void save(
            'partners/activity',
            { ...version(p), ...Object.fromEntries(new FormData(e.currentTarget)) },
            () => {
              close()
              flash('Activity saved')
            },
          )
        }}
      >
        <fieldset disabled={busy || offline}>
          <label>
            Activity
            <select name="kind">
              <option>Note</option>
              <option>Call</option>
              <option>Meeting</option>
            </select>
          </label>
          <label>
            Notes
            <textarea
              name="body"
              rows={6}
              data-start
              required
              maxLength={1800}
              placeholder="What did you discuss?"
            />
          </label>
          <button className="rr-btn gold">Save activity</button>
        </fieldset>
      </form>
    </Sheet>
  )
}
function Referrals({ p, results, close }: Business & { results: Results } & Close) {
  const { people, show, save, open, busy, offline } = useDesk()
  const [q, search] = useState('')
  const row = results.totals.get(p.id)!
  const available = q.trim()
    ? people.filter((x) => !results.matched.has(x.id) && matchesContact(x, q)).slice(0, 8)
    : []
  return (
    <Sheet title="Referrals" close={close}>
      <h3>{p.name}</h3>
      <p>
        {row.leads.length} leads · {row.closed} closed · {usd(row.earned)} net received
      </p>
      {row.leads.map((lead) => (
        <div className="rr-line" key={lead.id}>
          <button
            className="rr-link"
            onClick={() => {
              close()
              show(lead.id)
            }}
          >
            {lead.name} <ChevronRight />
          </button>
          {p.referrals.includes(lead.id) ? (
            <button
              className="rr-danger"
              disabled={busy || offline}
              onClick={() => save('partners/unlink', { ...version(p), person: lead.id }, close)}
            >
              Unlink
            </button>
          ) : (
            <small>From link</small>
          )}
        </div>
      ))}
      <div className="rr-section">
        <label>
          Link an existing lead
          <input
            value={q}
            type="search"
            placeholder="Name, phone or email"
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <small>
          Search for a lead who came through this business. Their original source stays in Reports.
        </small>
        {available.map((lead) => (
          <button
            className="rr-hit"
            key={lead.id}
            disabled={busy || offline}
            onClick={() => save('partners/link', { ...version(p), person: lead.id }, close)}
          >
            <Link2 />
            <span>
              {lead.name}
              <small>{lead.email || lead.phone}</small>
            </span>
            Link
          </button>
        ))}
        {q.trim() && !available.length && <small>No unlinked leads found.</small>}
        <button
          className="rr-btn"
          onClick={() => {
            close()
            open({ kind: 'new', referral: p })
          }}
        >
          Add a new referred lead
        </button>
      </div>
    </Sheet>
  )
}

function Timeline({ events }: { events: PartnerEvent[] }) {
  const [all, expand] = useState(false)
  const last = events.find((e) => e.kind === 'Reply' || e.kind === 'Email')
  return (
    <section className="rp-timeline">
      <h3>History</h3>
      {(all ? events : events.slice(0, 5)).map((item) => {
        const email = item.kind === 'Email' || item.kind === 'Reply'
        const heading = item.kind === 'Email' ? item.status : item.kind === 'Update' ? '' : item.kind
        const meta = (
          <span className="rp-meta">
            <span>
              {heading && <strong>{heading} · </strong>}
              {item.actor}
            </span>
            <time dateTime={item.at}>{stamp(item.at)}</time>
          </span>
        )
        return email ? (
          <details key={item.id} open={item.id === last?.id}>
            <summary>
              {meta}
              <b>{item.subject}</b>
              <ChevronRight />
            </summary>
            <small>
              {item.kind === 'Reply' ? 'From' : 'To'} {item.address}
            </small>
            <div className="rp-text">{item.body}</div>
          </details>
        ) : (
          <div key={item.id}>
            {meta}
            <div className="rp-text">{item.body}</div>
          </div>
        )
      })}
      {events.length > 5 && (
        <button className="rr-link" onClick={() => expand(!all)}>
          {all ? 'Show recent activity' : 'Show all ' + events.length + ' updates'}
        </button>
      )}
    </section>
  )
}

function BusinessView({
  p,
  results,
  back,
  pin,
}: Business & { results: Results; back: () => void; pin: () => void }) {
  const { open, busy, offline, today, data, save, flash, dismiss } = useDesk()
  const [panel, display] = useState<'compose' | 'activity' | 'plan' | 'referrals'>()
  const [detail, setDetail] = useState<PartnerDetail>()
  const [message, error] = useState('')
  const [retry, reload] = useState(0)
  const [copied, mark] = useState(false)
  const box = data.partnerMailbox
  const row = results.totals.get(p.id)!
  const blocked = p.stage === 'Do not contact'
  const other = !!p.owner && p.owner !== data.actor
  const view = detail?.revision === p.revision ? detail : undefined
  const sample = view ? preview(p, view, data.actor) : null
  const frozen = useRef(p)
  function close() {
    display(undefined)
    dismiss()
  }
  const modal = (kind: typeof panel) => {
    dismiss()
    pin()
    frozen.current = p
    display(kind)
  }
  useEffect(() => {
    let current = true
    error('')
    void officeRequest<PartnerDetail>('partners/' + p.id)
      .then((result) => {
        if (current) {
          if (result.revision === p.revision) setDetail(result)
          else error('This conversation has a newer version. Refresh the dashboard.')
        }
      })
      .catch((e) => {
        if (current) error(safeError(e))
      })
    return () => {
      current = false
    }
  }, [p.id, p.revision, retry])
  const snapshot = useRef<PartnerDetail | undefined>(undefined)
  const email = () => {
    snapshot.current = view
    modal('compose')
  }
  const canWrite = !inactive(p.stage) && !other && !needsReview(p)
  const hasEmail = !!p.sent || !!p.received
  return (
    <section className="rr-card rp-business" aria-label={'Partner · ' + p.name}>
      <button className="rr-link rp-back" onClick={back}>
        <ArrowLeft /> All partners
      </button>
      <div className="rp-profile" onClickCapture={pin}>
        <span className="rp-avatar">{initials(p.name)}</span>
        <div>
          <h2>{p.name}</h2>
          <p>{[p.contact, p.category].filter(Boolean).join(' · ')}</p>
        </div>
        {!blocked && (
          <button
            className="rr-icon"
            aria-label="Edit partner"
            onClick={() => open({ kind: 'partner', entry: p })}
          >
            <Pencil />
          </button>
        )}
      </div>
      <div className="rp-contact">
        <span>{p.email}</span>
        {p.phone && <span>{p.phone}</span>}
        {p.sourceUrl && (
          <a className="rr-link" href={p.sourceUrl} target="_blank" rel="noreferrer">
            Source <ArrowUpRight />
          </a>
        )}
      </div>
      <div className="rp-next">
        <button disabled={blocked} onClick={() => modal('plan')}>
          <CalendarDays />
          <span>
            {p.stage}
            <small className={dueNow(p, today) ? 'late' : ''}>
              {p.due ? 'Follow up ' + when(p.due, today) : blocked ? 'Email blocked' : 'Set next step'}
            </small>
          </span>
        </button>
        <button onClick={() => modal('referrals')}>
          <Users />
          <span>
            {row.leads.length === 1 ? '1 referral' : row.leads.length + ' referrals'}
            <small>{row.closed ? row.closed + ' closed · ' + usd(row.earned) + ' net' : 'Link a lead'}</small>
          </span>
        </button>
      </div>
      <div className="rp-actions" onClickCapture={pin}>
        {canWrite && (
          <button className="rr-btn gold" disabled={!view} onClick={email}>
            <Mail />
            {p.draft ? 'Edit draft' : hasEmail ? 'Write reply' : 'Write email'}
          </button>
        )}
        <button className="rr-btn" onClick={() => modal('activity')}>
          <NotebookPen /> Log activity
        </button>
        {!inactive(p.stage) && (
          <button
            className="rr-btn"
            onClick={() =>
              open({ kind: 'schedule', seed: { kind: 'Call', partner: p.id, title: 'Call ' + p.name } })
            }
          >
            <CalendarDays />
            Schedule
          </button>
        )}
        {p.replyDue && (
          <button
            className="rr-link"
            disabled={busy || offline}
            onClick={() => save('partners/handled', version(p))}
          >
            <Check /> Mark handled
          </button>
        )}
      </div>
      {scheduleWindow(data, today, shiftDay(today, 89))
        .filter((i) => !i.done && i.source === 'entry' && i.partner === p.id)
        .slice(0, 3)
        .map((i) => (
          <button key={i.key} className="rr-task rr-line" onClick={() => open({ kind: 'event', item: i })}>
            <span>
              {i.title}
              <small>{when(i.day + (i.time ? 'T' + i.time : ''))}</small>
            </span>
            <ChevronRight />
          </button>
        ))}
      {other && <p>{p.owner} owns this email thread.</p>}
      {p.delivery === 'Sending' && <p role="status">Waiting for Gmail to confirm…</p>}
      {p.delivery === 'Failed' && (
        <p role="status">Last email was not sent. Check the draft before trying again.</p>
      )}
      {p.delivery === 'Uncertain' && (
        <div className="rp-warning">
          <p>Delivery unconfirmed. Check the Sent folder before trying again.</p>
          {!other && box.connected && (
            <>
              <button
                disabled={busy || offline}
                className="rr-btn"
                onClick={() => save('partners/reconcile', version(p))}
              >
                Check Sent
              </button>
              <button
                disabled={busy || offline}
                className="rr-link"
                onClick={() => {
                  if (window.confirm('Only continue after checking Gmail. Is the email missing from Sent?'))
                    void save('partners/reconcile', { ...version(p), confirmMissing: true })
                }}
              >
                I checked Gmail and it wasn’t sent
              </button>
            </>
          )}
        </div>
      )}
      {message ? (
        <div role="alert">
          {message}{' '}
          <button className="rr-link" onClick={() => reload((x) => x + 1)}>
            Retry
          </button>
        </div>
      ) : (
        !view && <small>Loading conversation…</small>
      )}
      {sample && canWrite && (!hasEmail || p.draft) && (sample.subject || p.draft) && (
        <div className="rp-letter">
          <small>
            <Mail />
            {p.draft ? 'Your saved draft' : 'Suggested introduction'}
          </small>
          <h3>{sample.subject}</h3>
          <div className="rp-text">{sample.body}</div>
        </div>
      )}
      {!inactive(p.stage) && (
        <div className="rp-guide">
          <div>
            <small>Shareable guide</small>
            <a href={partnerLink(p).split('?')[0]} target="_blank" rel="noreferrer">
              {guides[p.guide]} <ArrowUpRight />
            </a>
          </div>
          <button
            className="rr-link"
            title="Copy this partner’s tracked link"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(partnerLink(p))
                mark(true)
                flash('Partner link copied')
              } catch {
                window.prompt('Copy this partner link', partnerLink(p))
              }
            }}
          >
            {copied ? <Check /> : <Copy />}
            {copied ? 'Copied' : 'Copy link'}
          </button>
        </div>
      )}
      {view && view.events.length > 0 && <Timeline events={view.events} />}
      {panel === 'compose' && snapshot.current && (
        <Compose p={frozen.current} detail={snapshot.current} close={close} />
      )}
      {panel === 'activity' && <Activity p={frozen.current} close={close} />}
      {panel === 'plan' && <FollowUp p={frozen.current} close={close} />}
      {panel === 'referrals' && <Referrals p={frozen.current} results={results} close={close} />}
    </section>
  )
}

export function Partners({ focus }: { focus: string }) {
  const { data, save, offline, busy, dismiss, flash, today } = useDesk()
  const [params, setParams] = useSearchParams()
  const [query, search] = useState('')
  const [filter, choose] = useState('All')
  const [selected, select] = useState<number | null>(Number(focus) || null)
  const [mailbox, showBox] = useState(false)
  const [connecting, start] = useState(false)
  const oauth = useRef(false)
  const rows = data.partners || []
  const box = data.partnerMailbox
  const results = partnerResults(rows, data.people, data.deals)
  useEffect(() => {
    const state = params.get('state')
    if (!state?.startsWith('partners-') || oauth.current) return
    oauth.current = true
    const code = params.get('code')
    setParams({ tab: 'partners' }, { replace: true })
    if (!code) {
      flash('Mailbox connection canceled')
      return
    }
    start(true)
    void save('partners/authorize', { code, state }, () => flash('Gmail connected')).finally(() =>
      start(false),
    )
  }, [params, setParams, save, flash])
  if (!box)
    return <NoRows title="Partners is unavailable">The office server needs the Partners update.</NoRows>
  const filters: Record<string, (p: Partner) => boolean> = {
    All: (p) => p.stage !== 'Archived',
    New: (p) => p.stage === 'New' && !p.sent,
    Drafts: (p) => p.draft,
    Sent: (p) => !!p.sent,
    Replies: (p) => !!p.received,
    'Needs reply': (p) => p.replyDue,
    'Due now': (p) => dueNow(p, today),
    Referrals: (p) => !!results.totals.get(p.id)?.leads.length,
    Partners: (p) => p.stage === 'Partner',
    Interested: (p) => p.stage === 'Interested',
    'Not interested': (p) => p.stage === 'Not interested',
    'Do not contact': (p) => p.stage === 'Do not contact',
    Archived: (p) => p.stage === 'Archived',
  }
  const metrics = [
    { label: 'Emails sent', value: rows.reduce((n, p) => n + p.sent, 0), key: 'Sent', icon: Send },
    {
      label: 'Replies',
      value: rows.reduce((n, p) => n + p.received, 0),
      key: 'Replies',
      icon: MessageSquare,
    },
    { label: 'Due now', value: rows.filter(filters['Due now']).length, key: 'Due now', icon: CalendarDays },
    { label: 'Referrals', value: results.matched.size, key: 'Referrals', icon: Users },
  ]
  const priority = (p: Partner) =>
    p.delivery === 'Uncertain'
      ? 0
      : p.replyDue
        ? 1
        : dueNow(p, today)
          ? 2
          : p.draft
            ? 3
            : inactive(p.stage)
              ? 6
              : p.stage === 'New'
                ? 4
                : 5
  const visible = rows
    .filter((p) => matchesPartner(p, query) && filters[filter](p))
    .sort((a, b) => priority(a) - priority(b) || a.id - b.id)
  const active = rows.find((p) => p.id === selected) || visible[0]
  const filterBy = (key: string) => {
    select(null)
    search('')
    choose(key)
  }
  const selectBusiness = (id: number | null) => {
    select(id)
    dismiss()
    if (window.matchMedia('(max-width: 760px)').matches) window.scrollTo({ top: 0, behavior: 'instant' })
  }
  return (
    <div className={'rp' + (selected && active ? ' rp-selected' : '')}>
      <div className="rp-mailbar">
        <button
          className="rr-link"
          onClick={() => {
            dismiss()
            showBox(true)
          }}
        >
          {box.enabled ? <MailCheck /> : <LockKeyhole />}
          {connecting
            ? 'Connecting…'
            : box.connected
              ? box.sender
              : box.configured
                ? 'Connect Gmail'
                : 'Mailbox setup'}
          <ChevronRight />
        </button>
        {!box.enabled && <small>Sending off</small>}
        {box.connected && (
          <button
            className="rr-btn"
            disabled={busy || offline || !rows.some((p) => p.sent && p.owner === data.actor)}
            title={box.lastCheck ? 'Last checked ' + stamp(box.lastCheck) : 'Check sent conversations'}
            onClick={() =>
              save('partners/check', {}, (result) => {
                const before = rows.reduce((s, r) => s + r.received, 0)
                const n = result.partners.reduce((s, r) => s + r.received, 0) - before
                flash(n > 0 ? n + (n === 1 ? ' new reply' : ' new replies') : 'No new replies')
              })
            }
          >
            <RefreshCw />
            Check replies
          </button>
        )}
      </div>
      <div className="rp-counts" aria-label="Partner totals">
        {metrics.map(({ key, icon: Icon, value, label }) => (
          <button
            key={key}
            aria-pressed={filter === key}
            onClick={() => filterBy(filter === key ? 'All' : key)}
          >
            <Icon />
            <span>{label}</span>
            <b>{value}</b>
          </button>
        ))}
      </div>
      <div className="rp-layout">
        <section className="rr-card rp-list">
          <div className="rp-filters">
            <div className="rr-line">
              <h2>
                Businesses <span>{visible.length}</span>
              </h2>
              <select aria-label="Filter partners" value={filter} onChange={(e) => filterBy(e.target.value)}>
                {Object.keys(filters).map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </div>
            <label>
              <Search />
              <input
                aria-label="Search partners"
                type="search"
                value={query}
                placeholder="Business, name or email"
                onChange={(e) => {
                  search(e.target.value)
                  select(null)
                }}
              />
            </label>
          </div>
          <div className="rp-rows">
            {visible.map((p) => (
              <button
                key={p.id}
                aria-current={active?.id === p.id ? 'true' : undefined}
                onClick={() => selectBusiness(p.id)}
              >
                <span>
                  <b>{p.name}</b>
                  <small>{p.category || p.email}</small>
                </span>
                <span className={'rp-stage' + (priority(p) < 3 ? ' attention' : '')}>
                  {needsReview(p)
                    ? p.delivery
                    : p.replyDue
                      ? 'Needs reply'
                      : dueNow(p, today)
                        ? 'Due'
                        : p.draft
                          ? 'Draft'
                          : p.stage}
                </span>
                <ChevronRight />
              </button>
            ))}
            {!visible.length && (
              <NoRows title={rows.length ? 'No matches' : 'No businesses yet'}>
                {rows.length ? (
                  <button className="rr-link" onClick={() => filterBy('All')}>
                    Show all partners
                  </button>
                ) : (
                  'Use Add partner to save a business.'
                )}
              </NoRows>
            )}
          </div>
        </section>
        {active ? (
          <BusinessView
            key={active.id}
            p={active}
            results={results}
            pin={() => select(active.id)}
            back={() => selectBusiness(null)}
          />
        ) : (
          <div className="rp-empty">
            <Handshake />
            <span>Select a business to open its conversation.</span>
          </div>
        )}
      </div>
      {mailbox && (
        <Mailbox
          box={box}
          close={() => {
            dismiss()
            showBox(false)
          }}
        />
      )}
    </div>
  )
}
