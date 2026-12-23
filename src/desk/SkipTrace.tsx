import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Check, ChevronRight, FileUp, LockKeyhole, RefreshCw, X } from 'lucide-react'
import { officeRequest, OfficeError } from '../officeApi'
import { useDesk } from './shared'
import {
  nextBatch,
  parseAddresses,
  streetLine,
  traceCents,
  traceLimit,
  tracePrice,
  type TraceJob,
  type TraceView,
} from './tracing'
import './trace.css'

const api = (action: object) => officeRequest<TraceView>('scout/trace', action)
const statuses = { uncertain: 'Check Tracerfy', queued: 'Queued', ready: 'Ready', empty: 'No matches' }
const date = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  timeZone: 'America/Chicago',
})
const timestamp = (job: TraceJob) => date.format(job.created) + ' CT'

function BatchResults({
  job,
  view,
  check,
  busy,
}: {
  job: TraceJob
  view: TraceView
  check: () => void
  busy: boolean
}) {
  const [now, tick] = useState(Date.now)
  const until = view.nextCheck || 0
  useEffect(() => {
    if (until <= Date.now()) {
      tick(Date.now())
      return
    }
    const timer = setInterval(() => {
      tick(Date.now())
      if (Date.now() >= until) clearInterval(timer)
    }, 1000)
    return () => clearInterval(timer)
  }, [until])
  const wait = Math.max(0, Math.ceil((until - now) / 1000))
  const rows = view.selected === job.id ? view.results : undefined
  const ready = job.status === 'ready'
  const matches = rows?.filter((r) => r.result === 'match').length || 0
  return (
    <section className="rr-card st-panel" aria-label="Batch details">
      <div className="st-bar">
        <h2>{statuses[job.status]}</h2>
        <small>{timestamp(job)}</small>
      </div>
      <p>
        {job.count} addresses{job.queue ? ' · Job ' + job.queue : ''}
        {job.credits != null ? ' · ' + job.credits + ' credits used' : ''}
      </p>
      {job.status === 'uncertain' ? (
        <p role="alert">
          Scout didn’t get a complete receipt. Check the job in Tracerfy before submitting again.
        </p>
      ) : job.status === 'empty' ? (
        <p>No owner matches came back for this batch.</p>
      ) : !rows ? (
        <>
          <p>
            {ready
              ? 'Review the possible matches privately.'
              : 'Tracerfy is processing the batch. Check back when the timer ends.'}
          </p>
          <button className="rr-btn gold" onClick={check} disabled={busy || wait > 0}>
            <RefreshCw />
            {busy
              ? 'Checking…'
              : (ready ? 'View matches' : 'Check status') + (wait ? ' in ' + wait + 's' : '')}
          </button>
        </>
      ) : (
        <>
          <p>
            {matches} possible {matches === 1 ? 'match' : 'matches'}. Verify the owner and contact details. Do
            Not Call checks are separate.
          </p>
          <ul className="st-results">
            {rows.map((r, i) => (
              <li key={i}>
                <b>{r.site}</b>
                {r.result === 'match' ? (
                  <dl>
                    {Object.entries({
                      'Possible owner': r.name,
                      'Mailing address': r.mailing,
                      'Possible phone': r.phone,
                      'Possible email': r.email,
                    }).map(([k, v]) =>
                      v ? (
                        <div key={k}>
                          <dt>{k}</dt>
                          <dd>{v}</dd>
                        </div>
                      ) : null,
                    )}
                  </dl>
                ) : (
                  <small>
                    {r.result === 'missing'
                      ? 'No match'
                      : 'Couldn’t verify this row. Check the original in Tracerfy.'}
                  </small>
                )}
              </li>
            ))}
          </ul>
          <small>
            For internal owner research only. No resale, screening or unauthorized outreach. A match does not
            give permission to contact someone.
          </small>
        </>
      )}
    </section>
  )
}

export default function SkipTrace() {
  const { offline } = useDesk()
  const [raw, setRaw] = useState('')
  const { rows: all, issues, duplicates } = useMemo(() => parseAddresses(raw), [raw])
  const { rows, rest, remaining } = useMemo(() => nextBatch(all), [all])
  const [view, setView] = useState<TraceView>()
  const [selected, select] = useState('')
  const [id, review] = useState('')
  const [allowed, authorize] = useState(false)
  const [notice, inform] = useState('')
  const [busy, work] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const sending = useRef(false)
  const top = useRef<HTMLElement>(null)
  const job = view?.jobs.find((j) => j.id === selected)
  const ready = !!view?.connected && !offline
  const count = rows.length
  const canReview = count >= 2 && !issues.length && !busy
  const price = tracePrice(count)
  const reset = (text: string) => {
    setRaw(text)
    review('')
    authorize(false)
    inform('')
  }
  function show(which = '') {
    select(which)
    inform('')
    review('')
    authorize(false)
    setView((v) => (v ? { ...v, results: undefined } : v))
    top.current?.focus({ preventScroll: true })
    top.current?.scrollIntoView({ block: 'nearest' })
  }
  useEffect(() => {
    let active = true
    api({ kind: 'list' })
      .then((r) => {
        if (active) setView(r)
      })
      .catch(() => {
        if (active) inform('Couldn’t check the connection. Refresh to try again.')
      })
    return () => {
      active = false
    }
  }, [])
  async function request(kind: 'list' | 'check' | 'submit') {
    if (sending.current || (kind === 'submit' && !(id && ready && allowed && canReview))) return
    sending.current = true
    work(true)
    inform('')
    try {
      const response = await api(
        kind === 'submit'
          ? { kind, id, rows, cents: count * traceCents, authorized: true }
          : kind === 'check'
            ? { kind, id: selected }
            : { kind },
      )
      if (kind === 'submit') reset(remaining)
      setView(response)
      select(response.selected || '')
      inform(response.warning || '')
      if (response.selected) top.current?.focus()
    } catch (err) {
      inform(
        err instanceof OfficeError
          ? err.message
          : kind === 'submit'
            ? 'Submission unconfirmed. Check recent batches before trying again.'
            : 'Unable to check Tracerfy. Try again shortly.',
      )
      authorize(false)
    } finally {
      work(false)
      sending.current = false
    }
  }
  async function choose(csv?: File) {
    if (!csv) return
    if (csv.size > 256000 || !/\.(csv|tsv|txt)$/i.test(csv.name)) {
      inform('Choose a CSV, TSV or text file under 250 KB, or paste just the address columns.')
      return
    }
    work(true)
    try {
      reset(await csv.text())
    } catch {
      inform('Couldn’t read the file. Paste the address columns instead.')
    } finally {
      work(false)
    }
  }
  return (
    <section ref={top} tabIndex={-1} className="st-layout" aria-label="Skip trace">
      <div className="st-stack">
        {notice && (
          <div role="alert" className="rr-issue">
            {notice}{' '}
            <button disabled={busy} className="rr-link" onClick={() => request('list')}>
              Refresh
            </button>
          </div>
        )}
        {job ? (
          <>
            <button className="rr-link" disabled={busy} onClick={() => show()}>
              <ArrowLeft />
              {raw ? 'Back to list · ' + all.length + ' left' : 'Back to list'}
            </button>
            {raw && (
              <small>
                Keep this tab open to keep the rest of your list. Only submitted batches are saved.
              </small>
            )}
            <BatchResults
              key={job.id}
              job={job}
              busy={busy || offline}
              view={view!}
              check={() => request('check')}
            />
          </>
        ) : (
          <div className="rr-card st-panel">
            <div className="st-bar">
              <h2>{id ? 'Review addresses' : 'Find property owners'}</h2>
              {!id && (
                <>
                  <input
                    type="file"
                    hidden
                    ref={file}
                    accept=".csv,.tsv,.txt"
                    aria-label="Address file"
                    onChange={(e) => {
                      void choose(e.target.files?.[0])
                      e.target.value = ''
                    }}
                  />
                  <button className="rr-link" disabled={busy} onClick={() => file.current?.click()}>
                    <FileUp />
                    Import CSV
                  </button>
                </>
              )}
            </div>
            {id ? (
              <>
                <p>
                  {ready
                    ? 'Only these addresses will go to Tracerfy. No messages will be sent.'
                    : 'Preview only. These addresses have not been sent to Tracerfy.'}
                </p>
                <ol className="st-preview">
                  {rows.map((r, i) => (
                    <li key={i}>{streetLine(r)}</li>
                  ))}
                </ol>
              </>
            ) : (
              <>
                <p>
                  {view && !view.connected && <span className="st-mode">Preview only. </span>}
                  Paste your own scouting addresses, one per line, or copy columns A–D from your property
                  sheet.
                </p>
                <label className="st-field">
                  Street and unit, city, state, ZIP (optional)
                  <textarea
                    value={raw}
                    disabled={busy}
                    spellCheck={false}
                    autoComplete="off"
                    rows={5}
                    maxLength={256000}
                    placeholder="Paste addresses here"
                    onChange={(e) => reset(e.target.value)}
                  />
                </label>
                {issues.length > 0 && (
                  <div role="alert" className="rr-issue">
                    {issues[0]}
                    {issues.length > 1 ? ' Check ' + (issues.length - 1) + ' more.' : ''}
                  </div>
                )}
                {count < 2 && !issues.length && (
                  <small>
                    {count
                      ? 'Add one more address to run a batch.'
                      : '2–' + traceLimit + ' per batch · Up to 1,000 per list'}
                  </small>
                )}
              </>
            )}
            {duplicates > 0 && (
              <small>
                {duplicates} duplicate {duplicates === 1 ? 'address' : 'addresses'} removed.
              </small>
            )}
            {rest.length > 0 && !issues.length && (
              <p>
                {all.length.toLocaleString('en-US')} addresses · Up to {tracePrice(all.length)} for the full
                list. Review the first {count} now. The other {rest.length} stay in this tab until you leave.
              </p>
            )}
            <div className="st-bar st-total" aria-live="polite">
              <span>
                {rest.length ? 'First ' : ''}
                {count} {count === 1 ? 'address' : 'addresses'}
                <small>{traceCents}¢ per match · 2 credits</small>
              </span>
              <span>
                {issues.length ? '—' : price}
                <small>Estimated maximum</small>
              </span>
            </div>
            {id && ready && (
              <label className="rr-check st-auth">
                <input
                  type="checkbox"
                  checked={allowed}
                  disabled={busy}
                  onChange={(e) => authorize(e.target.checked)}
                />
                <span>
                  I can share these addresses. I excluded MLS Grid, restricted records and do-not-contact
                  sites.
                </span>
              </label>
            )}
            <div className="st-bar">
              {id ? (
                <>
                  <button className="rr-link" disabled={busy} onClick={() => reset(raw)}>
                    <ArrowLeft />
                    Edit list
                  </button>
                  {ready && (
                    <button
                      className="rr-btn gold"
                      disabled={!allowed || busy}
                      onClick={() => request('submit')}
                    >
                      <Check />
                      {busy ? 'Submitting…' : 'Run batch · up to ' + price}
                    </button>
                  )}
                </>
              ) : (
                <>
                  <button
                    className="rr-btn gold"
                    disabled={!canReview}
                    onClick={() => {
                      review(crypto.randomUUID())
                      authorize(false)
                      inform('')
                    }}
                  >
                    Review batch <ChevronRight />
                  </button>
                  {raw && (
                    <button disabled={busy} className="rr-link" onClick={() => reset('')}>
                      <X /> Clear
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </div>
      <aside className="st-stack">
        <div className="rr-card st-panel">
          <h3>
            <LockKeyhole />{' '}
            {offline
              ? 'Office offline'
              : !view
                ? 'Checking connection…'
                : ready
                  ? 'Tracerfy connected'
                  : 'Preview only'}
          </h3>
          <p>
            {ready
              ? 'Review each batch before using prepaid credits. Matches appear here for you to verify.'
              : 'Check your list and estimated cost here. Paid searches are off.'}
          </p>
          {view && !view.connected && (
            <details>
              <summary>How to connect</summary>
              <p>
                Create a{' '}
                <a href="https://www.tracerfy.com/auth/sign-up/" target="_blank" rel="noreferrer">
                  Tracerfy account
                </a>
                . Keep automatic top-ups off. Set up the API key privately on the office server.
              </p>
            </details>
          )}
          <small>
            No automatic calls, texts or emails.{' '}
            <a target="_blank" rel="noreferrer" href="https://www.tracerfy.com/terms-of-service">
              Usage rules
            </a>
          </small>
        </div>
        {ready && (
          <div className="rr-card st-panel">
            <div className="st-bar">
              <h3>My batches</h3>
              <button
                className="rr-link"
                aria-label="Refresh batches"
                disabled={busy}
                onClick={() => request('list')}
              >
                <RefreshCw />
              </button>
            </div>
            {!view?.jobs.length ? (
              <p>Your submitted batches will appear here.</p>
            ) : (
              <div className="st-history">
                {view.jobs.map((j) => (
                  <button
                    key={j.id}
                    disabled={busy}
                    aria-pressed={j.id === selected}
                    onClick={() => show(j.id)}
                  >
                    <span>
                      {j.count} addresses<small>{timestamp(j)}</small>
                    </span>
                    <b>{statuses[j.status]}</b>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </aside>
    </section>
  )
}
