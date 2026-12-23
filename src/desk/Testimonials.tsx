import { useId, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, Pencil, Trash2 } from 'lucide-react'
import { QuotePanel } from '../ClientVoices'
import { hasContactDetails, nameLimit, quoteLimit, type Testimonial } from '../testimonials'
import { Sheet, useDesk } from './shared'
import './testimonials.css'

function ReviewEditor({ entry }: { entry?: Testimonial }) {
  const { data, save, open, busy, flash, offline } = useDesk()
  const [name, setName] = useState(entry?.byline ?? '')
  const [words, setWords] = useState(entry?.quote ?? '')
  const field = useRef<HTMLTextAreaElement>(null)
  const id = useId()
  const quote = words.trim()
  const byline = name.trim()
  const published = entry && entry.position !== null
  const changed = quote !== (entry?.quote ?? '') || byline !== (entry?.byline ?? '')
  const stale = entry && data.testimonials.find((row) => row.id === entry.id)?.revision !== entry.revision
  const nameTooLong = byline.length > nameLimit
  const tooLong = quote.length > quoteLimit
  const contact = hasContactDetails(quote + ' ' + byline)
  const valid = !!quote && !tooLong && !nameTooLong
  const permission = published
    ? 'By saving, you confirm the client approved these changes.'
    : 'By publishing, you confirm the client approved this review and name.'

  const close = () => {
    if (!changed || window.confirm('Discard your changes?')) open(null)
  }
  async function submit(publish: boolean) {
    if (!valid || stale || busy || offline || (publish && (!byline || contact))) return
    const fields = { id: entry?.id, revision: entry?.revision, quote, byline }
    const saved = await save('crm/testimonial', { ...fields, publish, approved: publish })
    if (!saved) return
    if (entry) open(null)
    else {
      setName('')
      setWords('')
    }
    flash(
      publish ? (published ? 'Review updated' : 'Published on the homepage and About page') : 'Draft saved',
    )
  }
  const editor = (
    <div className="tq-compose">
      <fieldset
        className="tq-editor"
        disabled={busy || !!stale}
        aria-label={entry ? 'Edit review' : 'Add a review'}
      >
        {stale && <p role="alert">Someone changed this review. Reopen it to see the latest version.</p>}
        <div className="tq-field">
          <label htmlFor={id + '-name'}>Client name</label>
          <input
            id={id + '-name'}
            data-start
            autoComplete="off"
            placeholder="Name or initials"
            value={name}
            aria-invalid={nameTooLong}
            onChange={(e) => setName(e.target.value)}
            enterKeyHint="next"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                e.preventDefault()
                field.current?.focus()
              }
            }}
          />
        </div>
        {nameTooLong && <small role="alert">Use {nameLimit} characters or fewer for the name.</small>}
        <div className="tq-field">
          <label htmlFor={id + '-review'}>Review</label>
          <textarea
            id={id + '-review'}
            ref={field}
            rows={5}
            placeholder="Paste the client’s review here"
            value={words}
            aria-invalid={tooLong}
            onChange={(e) => setWords(e.target.value)}
          />
        </div>
        {tooLong ? (
          <small role="alert">
            The review is {quote.length - quoteLimit} characters over the {quoteLimit.toLocaleString('en-US')}
            -character limit.
          </small>
        ) : contact ? (
          <small role="alert">Remove phone numbers, email addresses and links before publishing.</small>
        ) : null}
        <small id={id}>{quote && !byline ? 'Enter a name or initials to publish.' : permission}</small>
        <div className="tq-save">
          <button
            className="rr-btn gold"
            type="button"
            aria-describedby={id}
            disabled={!valid || !byline || contact || offline || (published && !changed)}
            onClick={() => submit(true)}
          >
            {published ? 'Save changes' : 'Publish review'}
          </button>
          {published ? (
            <button className="rr-link" type="button" onClick={close}>
              Cancel
            </button>
          ) : (
            <button
              className="rr-link"
              type="button"
              disabled={!valid || !changed || offline}
              onClick={() => submit(false)}
            >
              Save draft
            </button>
          )}
        </div>
      </fieldset>
      <div className={'tq-preview' + (quote ? '' : ' tq-blank')}>
        <h2>Website preview</h2>
        <QuotePanel
          preview
          items={[
            { quote: quote || 'Your client’s words will appear here.', byline: byline || 'Client name' },
          ]}
        />
      </div>
    </div>
  )
  if (!entry) return editor
  return (
    <Sheet title="Edit review" close={close}>
      {editor}
    </Sheet>
  )
}

export function TestimonialSheet({ entry }: { entry: Testimonial }) {
  return <ReviewEditor key={entry.id} entry={entry} />
}

function Reviews({ items, published }: { items: Testimonial[]; published: boolean }) {
  const { save, flash, open, busy, offline } = useDesk()
  if (!items.length) return null
  const disabled = busy || offline
  async function move(row: Testimonial, direction: 'up' | 'down', neighbor: Testimonial) {
    const result = await save('crm/move-testimonial', {
      id: row.id,
      revision: row.revision,
      direction,
      neighbor: neighbor.id,
    })
    if (result) flash('Website order updated')
  }
  async function remove(row: Testimonial) {
    if (!published && !window.confirm('Delete this draft permanently?')) return
    const saved = await save(published ? 'crm/hide-testimonial' : 'crm/remove-testimonial', {
      id: row.id,
      revision: row.revision,
    })
    if (saved) flash(published ? 'Hidden from the website and saved in drafts' : 'Draft deleted')
  }
  return (
    <section className="tq-list">
      <h2>
        {published ? 'Published' : 'Drafts'} <span>{items.length}</span>
      </h2>
      {items.map((item, i) => (
        <article key={item.id} className="tq-row" aria-label={item.byline || 'Unnamed draft'}>
          <div>
            <strong>{item.byline || 'Unnamed draft'}</strong>
            <p>{item.quote}</p>
          </div>
          <div className="tq-actions">
            <button
              className="rr-btn"
              disabled={busy}
              onClick={() => open({ kind: 'testimonial', entry: item })}
            >
              <Pencil aria-hidden />
              Edit
            </button>
            <button
              className={published ? 'rr-link' : 'rr-danger'}
              disabled={disabled}
              onClick={() => remove(item)}
            >
              {published ? (
                'Hide'
              ) : (
                <>
                  <Trash2 aria-hidden />
                  Delete
                </>
              )}
            </button>
            {published && items.length > 1 && (
              <div className="tq-sort">
                <button
                  className="rr-icon"
                  disabled={disabled || i === 0}
                  aria-label="Move review up"
                  onClick={() => move(item, 'up', items[i - 1])}
                >
                  <ArrowUp aria-hidden />
                </button>
                <button
                  className="rr-icon"
                  disabled={disabled || i === items.length - 1}
                  aria-label="Move review down"
                  onClick={() => move(item, 'down', items[i + 1])}
                >
                  <ArrowDown aria-hidden />
                </button>
              </div>
            )}
          </div>
        </article>
      ))}
    </section>
  )
}

export function Testimonials() {
  const { data } = useDesk()
  const items = data.testimonials
  return (
    <div className="tq-layout">
      <ReviewEditor />
      <Reviews items={items.filter((item) => item.position !== null)} published />
      <Reviews items={items.filter((item) => item.position === null)} published={false} />
    </div>
  )
}
