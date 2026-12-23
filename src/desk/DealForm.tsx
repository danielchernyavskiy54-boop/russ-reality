import { useId, useState, type FormEvent } from 'react'
import { ArrowUpRight, Link2 } from 'lucide-react'
import { dayOf, dotloopUrl, stages, sides, usd, type Deal, type Lead, type Stage } from './model'
import { useDesk, read, cents } from './shared'
import { UnitAmount } from '../UnitAmount'
import { priced } from '../amounts'

const labels = {
  value: 'Property value',
  gross: 'Gross commission',
  split: 'Broker split',
  referral: 'Referral paid',
  fees: 'Other fees',
}
type Field = Exclude<keyof typeof labels, 'value'>
const display = (v?: number | null) => (v == null ? '' : String(v / 100))
export function OpenLoop({ deal }: { deal: Deal }) {
  const url = dotloopUrl(deal.loopUrl)
  if (!url) return null
  return (
    <a
      className="rr-link"
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={'Open in dotloop · ' + (deal.property || deal.side) + ' (new tab)'}
    >
      Open in dotloop <ArrowUpRight aria-hidden />
    </a>
  )
}

export function DealForm({ person, initial: d, back }: { person: Lead; initial?: Deal; back: () => void }) {
  const { today, save, busy, dismiss, data } = useDesk()
  const [stage, set] = useState<Stage>(d?.stage || 'New')
  const [paid, mark] = useState(!!d?.paid)
  const loopHint = useId()
  const saved = dotloopUrl(d?.loopUrl)
  const [loop, editLoop] = useState<string | null>(null)
  const invalid = loop?.trim() && !dotloopUrl(loop)
  const [rates, setRates] = useState<Partial<Record<Field, number>>>({})
  const [entry, update] = useState({
    value: display(d?.value),
    gross: display(d?.gross),
    split: display(d?.split || null),
    referral: display(d?.referral || null),
    fees: display(d?.fees || null),
  })
  const [problem, tell] = useState('')
  const closed = stage === 'Closed'
  const price = (cents(entry.value) ?? 0) / 100
  const commission = priced(entry.gross, rates.gross, price)
  const money = {
    value: entry.value,
    gross: commission,
    split: priced(entry.split, rates.split, +commission),
    referral: priced(entry.referral, rates.referral, +commission),
    fees: priced(entry.fees, rates.fees, +commission),
  }
  const gross = cents(money.gross)
  const deductions = (cents(money.split) ?? 0) + (cents(money.referral) ?? 0) + (cents(money.fees) ?? 0)
  const wasPaid = !!(d?.paid || data.deals.find((row) => row.id === d?.id)?.paid)
  const field = (k: Field) => (
    <UnitAmount
      label={labels[k]}
      base={k === 'gross' ? price : +commission}
      of={k === 'gross' ? 'property value' : 'gross commission'}
      missing={k === 'gross' ? 'Enter a price to use %.' : 'Enter commission to use %.'}
      placeholder={k === 'gross' ? 'Amount' : '0'}
      required={closed && paid && k === 'gross'}
      max={1000000000}
      value={money[k]}
      rate={rates[k]}
      onChange={(amount, rate) => {
        update({ ...entry, [k]: amount })
        setRates({ ...rates, [k]: rate })
        tell('')
      }}
    />
  )
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const invalidAmount = e.currentTarget.querySelector<HTMLInputElement>(
      '.unitAmount input[aria-invalid="true"]',
    )
    if (invalidAmount) {
      invalidAmount.focus()
      return tell('Check the highlighted amount before saving.')
    }
    const f = new FormData(e.currentTarget)
    if (Object.values(money).some((v) => cents(v) === -1))
      return tell('Use dollars with up to two decimal places.')
    if (rates.gross !== undefined && !commission)
      return tell('Enter the property value for the commission percentage.')
    if ([rates.split, rates.referral, rates.fees].some((rate) => rate !== undefined) && !(+commission > 0))
      return tell('Enter the gross commission for the percentage deductions.')
    if (deductions > (gross ?? 0)) return tell('Deductions exceed the gross commission.')
    if (wasPaid && (!closed || !paid) && !window.confirm('Remove this payment from net received?')) return
    if (
      await save('crm/deal', {
        person: person.id,
        id: d?.id,
        revision: d?.revision,
        stage,
        side: read(f, 'side'),
        property: read(f, 'property'),
        loopUrl: loop?.trim(),
        opened: read(f, 'opened'),
        closeDate: read(f, 'closeDate'),
        paid: closed && paid ? read(f, 'paid') : '',
        value: cents(money.value),
        gross,
        split: cents(money.split),
        referral: cents(money.referral),
        fees: cents(money.fees),
      })
    )
      back()
  }
  return (
    <form onSubmit={submit}>
      <fieldset disabled={busy}>
        <div className="rr-pair">
          <label>
            Side
            <select name="side" defaultValue={d?.side ?? (person.label === 'Buyer' ? 'Seller' : 'Buyer')}>
              {sides.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label>
            Stage
            <select
              name="stage"
              value={stage}
              onChange={(e) => {
                set(e.target.value as Stage)
                dismiss()
              }}
            >
              {stages.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
        </div>
        <label>
          Property or area
          <input name="property" defaultValue={d?.property} maxLength={200} />
        </label>
        <div className="rr-loop">
          {loop == null ? (
            <div className="rr-line">
              {d && <OpenLoop deal={d} />}
              <button type="button" className="rr-link" onClick={() => editLoop(saved || '')}>
                <Link2 aria-hidden />
                {saved ? 'Change link' : 'Link dotloop'}
              </button>
            </div>
          ) : (
            <>
              <div className="rr-line">
                <a
                  className="rr-link"
                  href="https://www.dotloop.com/"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Go to dotloop <ArrowUpRight aria-hidden />
                </a>
                <button type="button" className="rr-link" onClick={() => editLoop(null)}>
                  {saved ? 'Undo changes' : 'Cancel link'}
                </button>
              </div>
              <label>
                Private loop link
                <input
                  autoFocus
                  inputMode="url"
                  autoCapitalize="none"
                  autoComplete="off"
                  spellCheck={false}
                  aria-describedby={loopHint}
                  aria-invalid={!!invalid}
                  placeholder="Paste a dotloop.com link"
                  value={loop}
                  onChange={(e) => editLoop(e.target.value)}
                  onFocus={(e) => e.target.select()}
                />
              </label>
              <small id={loopHint} role="status" className={invalid ? 'rr-warn' : ''}>
                {invalid
                  ? 'Copy the loop address from your browser. File, signing and invitation links won’t work.'
                  : saved && !loop.trim()
                    ? 'Saving removes this shortcut. The loop stays in dotloop.'
                    : 'Copy the address from the open loop in your browser. Only you can see this shortcut.'}
              </small>
              {saved && loop.trim() && (
                <button type="button" className="rr-danger" onClick={() => editLoop('')}>
                  Remove link
                </button>
              )}
            </>
          )}
        </div>
        <label>
          {closed ? 'Final sale price' : labels.value} ($)
          <input
            inputMode="decimal"
            placeholder="Not entered"
            required={closed}
            maxLength={18}
            value={entry.value}
            onChange={(e) => {
              update({ ...entry, value: e.target.value })
              tell('')
            }}
          />
        </label>
        <div className="rr-pair">
          <label>
            Started
            <input
              name="opened"
              type="date"
              defaultValue={d ? dayOf(d.created) : today}
              required
              max={today}
            />
          </label>
          <label>
            {closed ? 'Closed' : 'Expected close'}
            <input
              type="date"
              name="closeDate"
              required={closed}
              defaultValue={d?.closeDate || ''}
              max={closed ? today : undefined}
            />
          </label>
        </div>
        <div className="rr-section">
          <h3>Commission</h3>
          <small>Private to Russ and Danny. Saved in dollars.</small>
          <div className="rr-pair">
            {field('gross')}
            {field('split')}
            {field('referral')}
            {field('fees')}
          </div>
          {closed && (
            <>
              <label className="rr-check">
                <input type="checkbox" checked={paid} onChange={(e) => mark(e.target.checked)} />
                Payment received
              </label>
              {paid && (
                <label>
                  Payment date
                  <input name="paid" type="date" required defaultValue={d?.paid || today} max={today} />
                </label>
              )}
            </>
          )}
          <div className="rr-sum">
            <span>{closed && paid ? 'Net received' : 'Estimated net'}</span>
            <b>{gross === null ? '—' : usd(gross - deductions)}</b>
          </div>
        </div>
        {problem && (
          <p role="alert" className="rr-warn">
            {problem}
          </p>
        )}
        <div className="rr-actions">
          <button className="rr-btn gold" disabled={!!invalid}>
            Save deal
          </button>
          <button className="rr-btn" type="button" onClick={back}>
            Cancel
          </button>
        </div>
      </fieldset>
    </form>
  )
}
