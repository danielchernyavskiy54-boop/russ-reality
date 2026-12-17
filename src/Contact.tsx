import { useInventory } from './Inventory'
import { campaignLabel } from './entry'
import { officeRequest } from './officeApi'
import { useState, useEffect } from 'react'
import { useNavigate, useLocation, useSearchParams, Link } from 'react-router-dom'
import { Phone, Mail, CheckCircle2 } from 'lucide-react'
import { homes } from './data'
import { articles } from './editorial'
import { Intro } from './ui'
const topics: Record<string, string> = {
  Consultation: 'General consultation',
  Buying: 'Buying a home',
  Showing: 'Schedule a showing',
  Property: 'Question about a home',
  Financing: 'Financing options',
  Valuation: 'Home valuation',
  Investment: 'Investment property',
}
export function Contact() {
  const [params] = useSearchParams(),
    location = useLocation()
  const [topic, choose] = useState(
    Object.hasOwn(topics, params.get('topic') || '') ? params.get('topic')! : 'Consultation',
  )
  const [id, setId] = useState(params.get('home') || '')
  const [review, setReview] = useState<Record<string, string> | null>(null)
  const [done, finish] = useState(false)
  const navigate = useNavigate()
  const [staff, setStaff] = useState(false),
    [pending, setPending] = useState(false),
    [issue, error] = useState('')
  useEffect(() => {
    if (!review) return
    officeRequest<{ signedIn: boolean }>('session')
      .then((s) => setStaff(s.signedIn))
      .catch(() => setStaff(false))
  }, [review])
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
  const article = articles.find((a) => a.id === params.get('article'))
  const context: Record<string, string> =
    location.state?.summary || (article ? { Article: article.title } : {})
  const { homes } = useInventory()
  const home = homes.find((h) => h.id === id),
    showing = topic === 'Showing'
  const today = new Date()
  const date = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
  const filled = Object.entries(context).length > 0
  const top = () => window.scrollTo({ top: 0, behavior: 'instant' })
  return (
    <div className="wrap page contact">
      <div>
        <Intro tag="Contact" title="Talk to Russ">
          <p>Call or email Russ directly. If you’re asking about a home, include the address.</p>
        </Intro>
        <div className="stack">
          <a href="tel:+14175015311">
            <Phone size={19} />
            417-501-5311
          </a>
          <a href="mailto:russ@yourpropertyagency.com">
            <Mail size={19} />
            russ@yourpropertyagency.com
          </a>
        </div>
        <p>
          The Agency Real Estate
          <br />
          <a href="tel:+14175072877">417-507-2877</a>
        </p>
      </div>
      <div className="sheet">
        {done ? (
          <div role="status">
            <CheckCircle2 size={38} />
            <h2>Preview complete</h2>
            <p>No message was sent or appointment booked. Your contact details have been discarded.</p>
            <Link className="btn ink" to="/buy">
              Explore homes
            </Link>
          </div>
        ) : (
          <>
            <div className="eyebrow">Demo only</div>
            <h2>{review ? 'Review your request' : 'Request a consultation'}</h2>
            <p className="muted">Use sample details. Your contact information stays on this page.</p>
            <form
              hidden={!!review}
              autoComplete="off"
              onSubmit={(e) => {
                e.preventDefault()
                const values = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>
                const campaign = campaignLabel()
                setReview({ ...values, ...context, ...(campaign ? { Campaign: campaign } : {}) })
                top()
              }}
            >
              <label>
                I'm interested in
                <select
                  name="Request"
                  value={topics[topic]}
                  onChange={(e) => choose(Object.keys(topics).find((k) => topics[k] === e.target.value)!)}
                >
                  {Object.values(topics).map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              </label>
              {(home || showing || topic === 'Property' || params.has('home')) && (
                <label>
                  Sample property
                  <select value={id} onChange={(e) => setId(e.target.value)} required>
                    <option value="">Choose a property</option>
                    {homes.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name} · {h.city}
                      </option>
                    ))}
                  </select>
                  <input type="hidden" name="Home" value={home ? home.name + ' · ' + home.city : ''} />
                </label>
              )}
              {filled && (
                <details>
                  <summary>Included with your request</summary>
                  <Summary values={context} />
                </details>
              )}
              <button
                type="button"
                className="lineLink"
                onClick={(e) => {
                  const form = e.currentTarget.form!
                  for (const [name, value] of Object.entries({
                    Name: 'Sample Buyer',
                    Email: 'sample@example.com',
                    Phone: '417-555-0100',
                  }))
                    (form.elements.namedItem(name) as HTMLInputElement).value = value
                }}
              >
                Fill sample details
              </button>
              <label>
                Name
                <input required name="Name" pattern=".*\S.*" maxLength={60} placeholder="Sample name" />
              </label>
              <div className="fields">
                <label>
                  Email
                  <input
                    required
                    type="email"
                    name="Email"
                    placeholder="name@example.com"
                    maxLength={100}
                  />
                </label>
                <label>
                  Phone (optional)
                  <input
                    type="tel"
                    name="Phone"
                    placeholder="417-555-0100"
                    pattern="[0-9 \(\)+.\-]{7,24}"
                  />
                </label>
              </div>
              <div className="fields">
                <label>
                  Preferred date{!showing && ' (optional)'}
                  <input type="date" name="Date" suppressHydrationWarning min={date} required={showing} />
                </label>
                <label>
                  Preferred time
                  <select name="Time">
                    <option>Flexible</option>
                    <option>Morning</option>
                    <option>Afternoon</option>
                    <option>Evening</option>
                  </select>
                </label>
              </div>
              <label>
                Questions (optional)
                <textarea name="Message" rows={3} maxLength={600} />
              </label>
              <button className="btn ink">Preview request</button>
            </form>
            {review && (
              <>
                <Summary values={review} />
                {staff && (
                  <div>
                    <p className="muted">
                      Office practice saves only the topic, sample property and source category. Contact
                      details and answers stay here.
                    </p>
                    <button type="button" disabled={pending} className="btn ink" onClick={practice}>
                      Add sample to inbox
                    </button>
                    {issue && <p role="alert">{issue}</p>}
                  </div>
                )}
                <div className="actions">
                  <button className="btn outline" disabled={pending} onClick={() => setReview(null)}>
                    Edit
                  </button>
                  <button
                    className="btn ink"
                    onClick={() => {
                      finish(true)
                      setReview(null)
                      top()
                    }}
                  >
                    Finish demo
                  </button>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </div>
  )
}
function Summary({ values }: { values: Record<string, string> }) {
  return (
    <dl>
      {Object.entries(values)
        .filter(([, v]) => v)
        .map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
    </dl>
  )
}
