import { useContext, useEffect, useState, useRef } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Mail, Phone, Copy } from 'lucide-react'
import { useJourney } from './Journey'
import { sellerSummary, proceedsSummary } from './proceeds'
import { useInventory } from './Inventory'
import { publicId } from './idxSearch'
import { licensed } from './staging'
import { base as siteRoot } from './data'
import { campaign } from './entry'
import { articles } from './editorial'
import { needs } from './funding'
import { money } from './data'
import { estimate, upfrontBreakdown } from './math'
import { describeBuyer } from './buyer'
import { savedContext } from './ui'
import { staging } from './staging'

const topics: Record<string, string> = {
  Consultation: 'My next move',
  Buying: 'Buying a home',
  Showing: 'Planning a tour',
  Property: 'A specific home',
  Financing: 'Loans and down payments',
  Valuation: 'Pricing my home',
  Investment: 'Investment property',
}

const email = 'russ@yourpropertyagency.com'
const prompts: Record<string, string> = {
  Consultation: 'What would you like to ask Russ?',
  Buying: 'Where are you looking and what matters most to you?',
  Showing: 'Which home would you like to see? What days work for you?',
  Property: 'What would you like to know about this property?',
  Financing: 'What would you like to understand about paying for a home?',
  Valuation: 'What have you updated, and when are you thinking of selling?',
  Investment: 'What kind of property are you considering?',
  Both: 'When would you like to move? Do you need to sell first?',
}

export function Contact() {
  const [params] = useSearchParams()
  const need = needs.find(([key]) => key === params.get('need'))?.[1]
  const [topic, chooseTopic] = useState(
    Object.hasOwn(topics, params.get('topic') || '') ? params.get('topic')! : 'Consultation',
  )
  const { buyer, step, seller, saleStep, saleCosts, alternative, comparison, calculation } = useJourney()
  const source = params.get('from')
  const plan = source === 'plan' && step === 8 ? describeBuyer(buyer) : null
  const sale = source === 'seller' && saleStep === 3 ? sellerSummary(seller) : null
  const net = source === 'proceeds' ? proceedsSummary(saleCosts, alternative) : null
  const loan = source === 'calculator' ? calculation?.loan : null
  const costs = loan && estimate(loan)
  const financial =
    plan?.privateDetails ??
    net ??
    (loan && costs
      ? {
          'Example price': money(loan.price),
          ...(loan.percent === 100 ? {} : { 'Down payment': money(costs.down) }),
          'Monthly estimate': money(costs.monthly),
          'Upfront estimate': money(costs.cash),
          'Closing costs': money(upfrontBreakdown(costs).closing),
          'Monthly HOA': money(loan.hoa),
          Term: loan.percent === 100 ? 'Cash purchase' : loan.years + ' years at ' + loan.rate + '%',
        }
      : null)
  const article = articles.find((a) => a.id === params.get('article'))
  const { homes } = useInventory(),
    home = homes.find((h) => h.id === params.get('home'))
  const { ids } = useContext(savedContext)
  const pair = comparison.map((id) => homes.find((h) => h.id === id && ids.includes(id)))
  const saved =
    source === 'saved' && pair.length === 2 && pair.every(Boolean)
      ? { 'Sample homes': pair.map((h) => h!.name + ' in ' + h!.city).join(' and ') }
      : null
  const context =
    plan?.general ?? sale ?? saved ?? (article ? { Guide: article.title } : need ? { Interest: need } : null)
  const showAddress =
    !home && !saved && !plan && !article && ['Valuation', 'Property', 'Showing'].includes(topic)
  const listing = params.get('listing') || ''
  const listingUrl = licensed && publicId.test(listing) ? '/buy?listing=' + listing : ''
  const [address, setAddress] = useState(listingUrl && topic === 'Showing' ? siteRoot + listingUrl : '')
  const [draft, write] = useState<string>()
  function suggestedMessage() {
    if (plan) {
      if (buyer.mode === 'Cash purchase') return 'Could we go over the costs and timing of a cash offer?'
      if (buyer.stage === 'Preapproved')
        return 'Which homes should I look at first, and what should I check before a tour?'
      return 'Could we review what I should ask a lender before I start looking?'
    }
    if (saved) return 'Can you help me find homes for sale like these two examples?'
    if (net) return 'Can you help me check my selling costs and what I might keep?'
    if (article) return 'Could we talk about how this guide applies to my move?'
    if (need) return 'Which financing options should I ask a lender about?'
    if (sale) return 'Could you review my home’s price against recent sales nearby?'
    if (loan) return 'Could we go over the monthly payment and what I’d need at closing?'
    if (topic === 'Showing' && (listingUrl || home)) return 'When could I tour this property?'
    return ''
  }
  const message = draft ?? suggestedMessage()

  const [include, includeContext] = useState(false)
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
    showAddress && address.trim() ? 'Property — ' + address.trim() : '',
    include && home ? 'Sample home — ' + home.name + ', ' + home.city + ' (website preview)' : '',
    include && context ? rows(context) : '',
    addBudget && financial ? rows(financial) : '',
  ]
    .filter(Boolean)
    .join('\n\n')
  useEffect(() => say(''), [body])
  const subject = 'A question for Russ about ' + topics[topic].toLowerCase()
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(body)
      say('Message copied. Paste it into your email app.')
    } catch {
      const preview = draftEl.current?.closest('details')
      if (preview) preview.open = true
      draftEl.current?.select()
      say('Select and copy the draft, then paste it into your email app.')
    }
  }
  const inferIntent = (key: string) =>
    key === 'Valuation' ? 'Seller' : key === 'Consultation' ? 'Unsure' : 'Buyer'
  const [intent, setIntent] = useState(inferIntent(topic))
  const hasContext = !!(source || home || article || need)
  const [pending, setPending] = useState(false)
  const [issue, error] = useState('')
  const [sent, setSent] = useState(false)
  const request = useRef({ id: '', data: '' })
  const success = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (sent) success.current?.focus()
  }, [sent])
  async function submit(form: HTMLFormElement) {
    if (pending) return
    const values = new FormData(form)
    const read = (key: string) => String(values.get(key) || '').trim()
    if (!read('phone') && !read('email')) {
      error('Enter an email address or phone number so Russ can respond.')
      form.querySelector<HTMLInputElement>('input[type=email]')?.focus()
      return
    }
    if (!message.trim()) {
      error('Enter a question for Russ.')
      return
    }
    if (staging) {
      setSent(true)
      return
    }
    error('')
    setPending(true)
    try {
      const input = {
        name: read('name'),
        email: read('email'),
        phone: read('phone'),
        company: read('company'),
        intent,
        topic,
        message: message.trim(),
        consent: read('permission'),
        ...campaign(),
        property: showAddress
          ? address.trim()
          : include && home
            ? 'Sample home — ' + home.name + ', ' + home.city
            : '',
        sharePlan: include,
        shareNumbers: addBudget,
        summary: include && context ? rows(context) : '',
        financial: addBudget && financial ? rows(financial) : '',
      }
      const data = JSON.stringify(input)
      if (request.current.data !== data) request.current = { id: crypto.randomUUID(), data }
      const response = await fetch('/api/inquiries', {
        method: 'POST',
        cache: 'no-store',
        credentials: 'omit',
        headers: { 'Content-Type': 'application/json', 'X-Russ-Inquiry': '1' },
        body: JSON.stringify({ ...input, requestId: request.current.id }),
        signal: AbortSignal.timeout(15000),
      })
      const result = await response.json()
      if (!response.ok || result.received !== true) {
        if (response.status === 409) request.current = { id: '', data: '' }
        error(result.error || 'Please try again or open the email draft below.')
        return
      }
      setSent(true)
    } catch {
      error('We couldn’t confirm delivery. Try again or use the email option below.')
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="wrap page contact compose">
      <div className="contactDirect">
        <h1>Ask Russ</h1>
        <div className="russDetails">
          <a href="tel:+14175015311">
            <Phone size={19} aria-hidden="true" />
            417-501-5311
          </a>
          <a href={'mailto:' + email}>
            <Mail size={17} aria-hidden="true" />
            {email}
          </a>
        </div>
        <small>
          Ruslan Prisyazhnyuk
          <br />
          The Agency Real Estate · <a href="tel:+14175072877">417-507-2877</a>
        </small>

        {plan && (
          <Link className="lineLink" to="/plan">
            Back to my plan
          </Link>
        )}
        {sale && (
          <Link className="lineLink" to="/valuation">
            Back to my selling plan
          </Link>
        )}
        {source === 'proceeds' && (
          <Link className="lineLink" to="/sell#proceeds">
            Back to my estimate
          </Link>
        )}
        {saved && (
          <Link className="lineLink" to="/saved">
            Back to saved homes
          </Link>
        )}
        {loan && (
          <Link className="lineLink" to={calculation!.backTo}>
            Back to the calculator
          </Link>
        )}
        {staging && (
          <p>Private review. Use sample details to test the form. Nothing will be sent or saved.</p>
        )}
      </div>
      {sent ? (
        <div className="sheet sentReceipt" role="status" ref={success} tabIndex={-1}>
          <h2>{staging ? 'Form test complete' : 'Message received'}</h2>
          <p>
            {staging
              ? 'No message was sent or saved.'
              : 'Your question is in Russ’s inbox. He can reply using the phone number or email you provided.'}
          </p>
          <Link className="lineLink" to="/">
            Return home
          </Link>
        </div>
      ) : (
        <form
          className="sheet"
          onSubmit={(e) => {
            e.preventDefault()
            void submit(e.currentTarget)
          }}
        >
          <fieldset className="contactFields" disabled={pending}>
            <h2>
              {plan
                ? 'Ask about your plan'
                : sale
                  ? 'Request a pricing review'
                  : saved
                    ? 'Compare saved homes'
                    : source === 'proceeds'
                      ? 'Check my selling costs'
                      : topic === 'Property' && !home
                        ? 'Ask about a home'
                        : listingUrl && topic === 'Showing'
                          ? 'Ask about a tour'
                          : 'Send a message'}
            </h2>
            {home && (
              <p>
                {home.name} is a sample home. Russ can help you look for similar homes in {home.city}.
              </p>
            )}

            {!hasContext && (
              <label>
                What do you need help with?
                <select
                  value={intent === 'Both' ? 'Both' : topic}
                  onChange={(e) => {
                    const both = e.target.value === 'Both'
                    const key = both ? 'Consultation' : e.target.value
                    setIntent(both ? 'Both' : inferIntent(key))
                    chooseTopic(key)
                  }}
                >
                  {Object.entries({
                    ...topics,
                    Valuation: 'Selling or pricing a home',
                    Both: 'Buying and selling',
                  }).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              Your name
              <input name="name" autoComplete="name" required maxLength={90} />
            </label>
            <div className="contactReply">
              <span>How can Russ reply? Enter an email, a phone number or both.</span>
              <div className="fields">
                <label>
                  Email
                  <input name="email" type="email" autoComplete="email" maxLength={180} />
                </label>
                <label>
                  Phone
                  <input name="phone" type="tel" autoComplete="tel" maxLength={32} />
                </label>
              </div>
            </div>
            {hasContext && (
              <label>
                I’m interested in
                <select value={intent} onChange={(e) => setIntent(e.target.value)}>
                  <option value="Buyer">Buying</option>
                  <option value="Seller">Selling</option>
                  <option value="Both">Buying and selling</option>
                  <option value="Unsure">Just exploring</option>
                </select>
              </label>
            )}
            <label hidden aria-hidden="true" style={{ display: 'none' }}>
              Company
              <input name="company" autoComplete="off" tabIndex={-1} />
            </label>
            {showAddress && (
              <label>
                {topic === 'Valuation'
                  ? 'Property address or parcel number (optional)'
                  : 'Property address or listing link (optional)'}
                <input
                  type="text"
                  value={address}
                  autoComplete="off"
                  maxLength={200}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Type or paste here"
                />
                {listingUrl && (
                  <Link className="lineLink" to={listingUrl}>
                    Back to property
                  </Link>
                )}
              </label>
            )}
            <label>
              Your question
              <textarea
                required
                rows={3}
                maxLength={600}
                placeholder={prompts[intent === 'Both' ? 'Both' : topic]}
                value={message}
                onChange={(e) => write(e.target.value)}
              />
            </label>
            {(context || home) && (
              <label className="tick">
                <input type="checkbox" checked={include} onChange={(e) => includeContext(e.target.checked)} />
                {plan
                  ? 'Include my home preferences'
                  : sale
                    ? 'Include my property details'
                    : saved
                      ? 'Include these sample homes'
                      : need
                        ? 'Include the financing topic I chose'
                        : home
                          ? 'Include this sample home'
                          : 'Include the guide title'}
              </label>
            )}
            {financial && (
              <label className="tick">
                <input type="checkbox" checked={addBudget} onChange={(e) => allow(e.target.checked)} />{' '}
                {net ? 'Include my sale estimate' : 'Include my budget and cost estimates'}
              </label>
            )}
            {(include || addBudget) && (
              <details className="draftReview">
                <summary>
                  See what I’m including<span>+</span>
                </summary>
                <p style={{ whiteSpace: 'pre-line' }}>
                  {[
                    include && home ? home.name + ' · ' + home.city : '',
                    include && context ? rows(context) : '',
                    addBudget && financial ? rows(financial) : '',
                  ]
                    .filter(Boolean)
                    .join('\n')}
                </p>
              </details>
            )}
            {(topic === 'Showing' || intent === 'Buyer' || intent === 'Both') && (
              <p className="tourNotice">
                Sending a message won’t book a tour or create an agreement. Before touring a home with Russ as
                your buyer’s agent, you’ll need a written agreement. Brokerage fees and commissions are fully
                negotiable and aren’t set by law.
              </p>
            )}
            <label className="tick">
              <input type="checkbox" required name="permission" value="contact-v1" />I agree that Russ’s
              office may contact me about this question.
            </label>
            <small>
              Leave out account numbers and sensitive documents.{' '}
              <Link className="lineLink" to="/privacy">
                Privacy
              </Link>
            </small>
            {issue && (
              <p role="alert" className="sendIssue">
                {issue}
              </p>
            )}
            <button className="btn ink" type="submit">
              {staging ? 'Test the form' : pending ? 'Sending…' : 'Send to Russ'}
            </button>
            {!staging && (
              <details className="draftReview">
                <summary>
                  Use your own email app<span>+</span>
                </summary>
                <textarea
                  aria-label="Email draft"
                  className="draft"
                  ref={draftEl}
                  rows={Math.min(14, body.split('\n').length + 1)}
                  readOnly
                  value={body}
                />
                <div className="actions">
                  <a
                    className="btn outline"
                    href={
                      'mailto:' +
                      email +
                      '?subject=' +
                      encodeURIComponent(subject) +
                      '&body=' +
                      encodeURIComponent(body)
                    }
                  >
                    <Mail size={17} />
                    Open email draft
                  </a>
                  <button className="btn outline" type="button" onClick={copy}>
                    <Copy size={16} />
                    Copy message
                  </button>
                </div>
                <small role="status">{notice}</small>
              </details>
            )}
          </fieldset>
        </form>
      )}
    </div>
  )
}
