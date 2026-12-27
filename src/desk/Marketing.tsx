import { useRef, useState } from 'react'
import {
  ArrowUpRight,
  Check,
  ChevronRight,
  Copy,
  MapPin,
  Newspaper,
  Plus,
  Search,
  Megaphone,
} from 'lucide-react'
import { usd } from './model'
import {
  campaignURL,
  channels,
  combine,
  costPerMeeting,
  pilotCap,
  searchPerformance,
  type Figures,
  type Offer,
  type Channel,
} from './campaigns'
import './marketing.css'

const display = (n: number | null) => (n === null ? '—' : usd(n))
const icons = [Search, Megaphone, Newspaper, MapPin]
type Metric = 'leads' | 'held' | 'closed' | 'received'
type Props = {
  results: Map<string, Figures>
  plan?: (channel: Channel, offer: Offer) => void
  spend: (channel: Channel, offer: Offer) => void
  inspect?: (code: string, metric: Metric) => void
}

// All actions are local. Links are fixed destinations with a campaign
// label, never a contact identifier or a value from the calculator.
function Asset({
  channel,
  offer,
  row,
  spend,
  plan,
  inspect,
}: Pick<Props, 'spend' | 'inspect' | 'plan'> & { channel: Channel; offer: Offer; row: Figures }) {
  const [copied, setCopied] = useState<'ready' | 'copied' | 'manual'>('ready')
  const box = useRef<HTMLInputElement>(null)
  const link = campaignURL(channel, offer.code)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      setCopied('copied')
    } catch {
      box.current?.focus()
      box.current?.select()
      setCopied('manual')
    }
  }
  const metric = (id: Metric, label: string, number: string | number) => {
    const body = (
      <>
        <span>{label}</span>
        <b>
          {number}
          {inspect && <ChevronRight aria-hidden />}
        </b>
      </>
    )
    return inspect ? <button onClick={() => inspect(offer.code, id)}>{body}</button> : <div>{body}</div>
  }
  return (
    <>
      <div className="rr-mresults">
        {metric('leads', 'New contacts', row.leads)}
        {metric('held', 'Met with Russ', row.held)}
        {metric('closed', 'Closed deals', row.closed)}
        {metric('received', 'Net received', display(row.received))}
      </div>
      <div className="rr-mspend">
        <span>
          Campaign spend <b>{display(row.spend)}</b>
        </span>
        <button className="rr-link" onClick={() => spend(channel, offer)}>
          <Plus aria-hidden />
          {inspect ? 'Add spend' : 'Edit results'}
        </button>
      </div>
      <div className="rr-mlink">
        <label>
          Campaign link
          <input ref={box} readOnly value={link} onFocus={(e) => e.target.select()} />
        </label>
        <div className="rr-actions">
          <button className="rr-btn gold" onClick={copy}>
            {copied === 'copied' ? <Check aria-hidden /> : <Copy aria-hidden />}
            <span aria-live="polite">{copied === 'copied' ? 'Copied' : 'Copy link'}</span>
          </button>
          {plan && (
            <button className="rr-btn" onClick={() => plan(channel, offer)}>
              Schedule ad
            </button>
          )}
          <a className="rr-btn" target="_blank" rel="noopener noreferrer" href={link}>
            View page <ArrowUpRight aria-hidden />
          </a>
        </div>
        {copied === 'manual' && <p role="status">The link is selected. Use your device’s Copy command.</p>}
        <small>
          {channel.source} · {offer.code}
        </small>
      </div>
    </>
  )
}

export function Marketing({ results, spend, inspect, plan }: Props) {
  const [index, choose] = useState(0)
  const [target, pick] = useState(0)
  const channel = channels[index]
  const offer = channel.offers[target] ?? channel.offers[0]
  const rows = channels.map((c) => combine(c.offers.map((item) => results.get(item.code)!)))
  const all = combine(rows)
  const remaining = pilotCap - (all.spend ?? 0)
  const unit = costPerMeeting(all)
  return (
    <section className="rr-marketing" aria-label="Southwest Missouri marketing">
      <div className="rr-mheading">
        <div>
          <h2>Southwest Missouri</h2>
          <small>First $500 test · All dates</small>
        </div>
        <span>Manual spend</span>
      </div>
      <div className="rr-msummary rr-card">
        <div className="rr-mbudget">
          <span>Recorded spend</span>
          <strong>
            {display(all.spend)} <em>of {usd(pilotCap)}</em>
          </strong>
          <div className="rr-mbar" aria-hidden>
            {rows.map((row, i) => (
              <i
                key={i}
                style={{ width: ((row.spend ?? 0) / Math.max(pilotCap, all.spend ?? 0)) * 100 + '%' }}
              />
            ))}
          </div>
          <small className={remaining < 0 ? 'rr-mover' : ''}>
            {all.spend === null
              ? 'No costs entered yet'
              : usd(Math.abs(remaining)) + (remaining < 0 ? ' over plan' : ' left in plan')}
          </small>
        </div>
        <div>
          <span>New contacts</span>
          <strong>{all.leads}</strong>
          <small>First recorded source</small>
        </div>
        <div>
          <span>Met with Russ</span>
          <strong>{all.held}</strong>
          <small>{unit === null ? 'Distinct contacts' : usd(unit) + ' per meeting'}</small>
        </div>
        <div>
          <span>Net received</span>
          <strong>{display(all.received)}</strong>
          <small>
            {all.closed} closed {all.closed === 1 ? 'deal' : 'deals'}
            {all.received !== null && all.spend !== null && (
              <span className="rr-mafter">{usd(all.received - all.spend)} after spend</span>
            )}
          </small>
        </div>
      </div>
      <div className="rr-mgrid">
        <section className="rr-card rr-mchannels">
          <h3>Where the money goes</h3>
          {channels.map((c, i) => {
            const Icon = icons[i],
              row = rows[i],
              cost = row.spend ?? 0,
              unit = costPerMeeting(row)
            return (
              <button
                key={c.name}
                aria-pressed={index === i}
                onClick={() => {
                  if (i !== index) {
                    choose(i)
                    pick(0)
                  }
                }}
              >
                <span className="rr-micon">
                  <Icon aria-hidden />
                </span>
                <span className="rr-mchannel">
                  <b>{c.name}</b>
                  <small>
                    {row.leads} {row.leads === 1 ? 'contact' : 'contacts'} · {row.held} met
                  </small>
                  {unit !== null && <small className="rr-meach">{usd(unit)} per meeting</small>}
                </span>
                <span className="rr-mamount">
                  <b>{display(row.spend)}</b>
                  <small className={cost > c.budget ? 'rr-mover' : ''}>
                    {cost > c.budget
                      ? usd(cost - c.budget) + ' over'
                      : (row.spend === null ? 'Plan ' : 'of ') + usd(c.budget)}
                  </small>
                </span>
                <ChevronRight aria-hidden />
              </button>
            )
          })}
        </section>
        <section className="rr-card rr-masset" aria-label="Selected campaign">
          <div className="rr-moffer">
            <h3>{channel.name}</h3>
            {channel.offers.length > 1 ? (
              <select aria-label="Campaign" value={target} onChange={(e) => pick(Number(e.target.value))}>
                {channel.offers.map((o, i) => (
                  <option key={o.code} value={i}>
                    {o.name}
                  </option>
                ))}
              </select>
            ) : (
              <span>{offer.name}</span>
            )}
          </div>
          <Asset
            key={offer.code}
            channel={channel}
            offer={offer}
            row={results.get(offer.code)!}
            spend={spend}
            plan={plan}
            inspect={inspect}
          />
        </section>
      </div>
      <section className="rr-mheading">
        <div>
          <h3>Unpaid Google searches</h3>
          <small>See search terms, clicks and pages. Sign in with a Google account that has access.</small>
        </div>
        <a className="rr-btn" href={searchPerformance} target="_blank" rel="noopener noreferrer">
          Open Search Console <ArrowUpRight aria-hidden />
        </a>
      </section>
      <details className="rr-mnote">
        <summary>How these numbers work</summary>
        <p>
          Only the seven campaign links in this test count. A form submission can create a contact. Clicks and
          scans alone don’t count. Repeat inquiries can retain the original source.
        </p>
        <p>
          After a consultation, log a Meeting in Leads. Each person counts once, even if they attend twice.
          Scheduled appointments are separate. Net received includes paid, closed deals after deductions,
          before marketing costs.
        </p>
        <p>
          Only recorded figures are included. A dash means there’s no entry yet. Check spend against receipts.
          No ad account is connected or controlled here.
        </p>
      </details>
    </section>
  )
}
