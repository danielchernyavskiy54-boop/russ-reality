import { useEffect, useState, useRef } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { Mail, Phone, Copy } from 'lucide-react'
import { useJourney } from './Journey'
import { sellerSummary } from './Plan'
import { useInventory } from './Inventory'
import { officeRequest } from './officeApi'
import { campaignLabel } from './entry'
import { articles } from './editorial'
import { money } from './data'
import { estimate } from './math'
import { describeBuyer } from './buyer'
import { Intro } from './ui'

const topics: Record<string, string> = {
  Consultation: 'General consultation',
  Buying: 'Buying a home',
  Showing: 'Planning a tour',
  Property: 'Question about a home',
  Financing: 'Financing options',
  Valuation: 'Home valuation',
  Investment: 'Investment property',
}

const email = 'russ@yourpropertyagency.com'
const questions: Record<string, string> = {
  Consultation: 'Could we talk about my next move?',
  Buying: 'Could we go over my buying plan and what to do first?',
  Showing: 'What would I need to arrange a tour of a similar home?',
  Property: 'What should I check before making an offer?',
  Financing: 'What should I ask a lender about costs before I start touring?',
  Valuation: 'Could we compare my home with recent nearby sales?',
  Investment: 'What expenses should I factor into my property search?',
}
export function Contact() {
  const [params] = useSearchParams(),
    location = useLocation()
  const topic: string = Object.hasOwn(topics, params.get('topic') || '')
    ? params.get('topic')!
    : 'Consultation'
  const { buyer, step, seller, calculation } = useJourney()
  const source = params.get('from')
  const plan = source === 'plan' && step === 8 ? describeBuyer(buyer) : null
  const sale = source === 'seller' && seller.answers.length ? sellerSummary(seller.answers) : null
  const loan = source === 'calculator' ? calculation : null
  const costs = loan && estimate(loan)
  const financial =
    plan?.privateDetails ??
    (loan && costs
      ? {
          'Example price': money(loan.price),
          'Down payment': money(costs.down),
          'Monthly estimate': money(costs.monthly),
          'Upfront estimate': money(costs.cash),
          Term: loan.years + ' years at ' + loan.rate + '%',
        }
      : null)
  const article = articles.find((a) => a.id === params.get('article'))
  const { homes } = useInventory(),
    home = homes.find((h) => h.id === params.get('home'))
  const context = plan?.general ?? sale ?? (article ? { Guide: article.title } : location.state?.summary)
  const [address, setAddress] = useState('')
  const [message, write] = useState(
    plan
      ? buyer.mode === 'Cash purchase'
        ? 'Could we go over the costs and timing of a cash offer?'
        : buyer.stage === 'Preapproved'
          ? 'Which homes should I look at first, and what should I check before a tour?'
          : 'Could we review what I should ask a lender before I start looking?'
      : questions[topic],
  )
  const [include, includeContext] = useState(!!context)
  const [addBudget, allow] = useState(false)
  const [notice, say] = useState('')
  const draftEl = useRef<HTMLTextAreaElement>(null)
  const rows = (data: Record<string, string>) =>
    Object.entries(data)
      .filter(([, v]) => v)
      .map(([k, v]) => k + ' — ' + v)
      .join('\n')
  const body = [
    'Hi Russ,',
    message.trim(),
    address.trim() ? 'Property — ' + address.trim() : '',
    home ? 'Illustrative example — ' + home.name + ', ' + home.city + ' (website preview)' : '',
    include && context ? rows(context) : '',
    addBudget && financial ? rows(financial) : '',
  ]
    .filter(Boolean)
    .join('\n\n')
  useEffect(() => say(''), [body])
  const subject = 'Question about ' + topics[topic].toLowerCase()
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(body)
      say('Message copied. Paste it into your email app.')
    } catch {
      draftEl.current?.select()
      say('Select and copy the draft, then paste it into your email app.')
    }
  }
  const navigate = useNavigate()
  const [staff, setStaff] = useState(false),
    [pending, setPending] = useState(false),
    [issue, error] = useState('')
  useEffect(() => {
    officeRequest<{ signedIn: boolean }>('session')
      .then((s) => setStaff(s.signedIn))
      .catch(() => setStaff(false))
  }, [])
  async function practice() {
    setPending(true)
    try {
      const origin = campaignLabel().split(' / ')[0]?.toLowerCase()
      await officeRequest('sample', {
        topic,
        home: home?.id ?? null,
        source: origin === 'google' ? 'Google' : origin === 'facebook' ? 'Facebook' : 'Preview',
      })
      navigate('/admin', { replace: true })
    } catch {
      error('Could not add a practice record. Check your office session.')
      setPending(false)
    }
  }

  return (
    <div className="wrap page contact compose">
      <div>
        <Intro tag="Contact" title="Talk to Russ">
          <p>
            Call Russ or prepare an email. He can help you compare homes, plan a tour or work out what to
            ask a lender.
          </p>
        </Intro>
        <div className="stack">
          <a href="tel:+14175015311">
            <Phone size={18} />
            417-501-5311
          </a>
          <a href={'mailto:' + email}>
            <Mail size={18} />
            {email}
          </a>
        </div>
        <p>
          The Agency Real Estate · <a href="tel:+14175072877">417-507-2877</a>
        </p>
        {plan && (
          <Link className="lineLink" to="/plan">
            Back to my plan
          </Link>
        )}
        {sale && (
          <Link className="lineLink" to="/valuation">
            Back to my pricing review
          </Link>
        )}
        <details>
          <summary>
            What happens next?<span>+</span>
          </summary>
          <p>
            Your email app opens a draft. Review it and press Send there. Russ can reply to the address you
            use. No appointment is booked and no message goes to the site’s dashboard.
          </p>
        </details>
      </div>
      <div className="sheet">
        <h2>
          {plan
            ? 'Share your plan'
            : sale
              ? 'Request a pricing review'
              : topic === 'Property' && !home
                ? 'Ask about a home'
                : 'Prepare a message'}
        </h2>
        {home && (
          <p>
            {home.name} is a sample home. Ask about similar homes available in {home.city}.
          </p>
        )}
        {!home && (
          <label>
            Property address or listing link (optional)
            <input
              type="text"
              value={address}
              autoComplete="off"
              maxLength={400}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Paste an address or link"
            />
          </label>
        )}
        <label>
          Your question
          <textarea rows={3} maxLength={600} value={message} onChange={(e) => write(e.target.value)} />
        </label>
        {context && (
          <label className="tick">
            <input type="checkbox" checked={include} onChange={(e) => includeContext(e.target.checked)} />
            {plan
              ? 'Include my home preferences'
              : sale
                ? 'Include my property details'
                : 'Include what I was reading'}
          </label>
        )}
        {financial && (
          <label className="tick">
            <input type="checkbox" checked={addBudget} onChange={(e) => allow(e.target.checked)} /> Include
            budget and financing details
          </label>
        )}
        <label>
          Review your draft
          <textarea
            className="draft"
            ref={draftEl}
            rows={Math.min(14, body.split('\n').length + 1)}
            readOnly
            value={body}
          />
        </label>
        <small>
          Only you can send this in your email app. Leave out account numbers and private documents.
        </small>
        <div className="actions">
          <button
            className="btn ink"
            onClick={() => {
              window.location.href =
                'mailto:' +
                email +
                '?subject=' +
                encodeURIComponent(subject) +
                '&body=' +
                encodeURIComponent(body)
              say('If your email app didn’t open, copy the message and email ' + email + '.')
            }}
          >
            <Mail size={17} />
            Open email draft
          </button>
          <button className="btn outline" onClick={copy}>
            <Copy size={16} />
            Copy message
          </button>
        </div>
        <small role="status">{notice}</small>
        {staff && (
          <details>
            <summary>
              Office practice<span>+</span>
            </summary>
            <p>Only the topic, sample home and campaign source will be saved.</p>
            <button className="btn outline" disabled={pending} onClick={practice}>
              Add sample to inbox
            </button>
            {issue && <p role="alert">{issue}</p>}
          </details>
        )}
      </div>
    </div>
  )
}
