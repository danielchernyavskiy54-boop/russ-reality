import { licensed } from '../staging'
import { IdxStatus } from './IdxStatus'
import { IdxFeatured } from './IdxFeatured'
import { prepareJpeg } from './prepareJpeg'
import { useEffect, useState, type FormEvent } from 'react'
import {
  CalendarPlus,
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Calculator,
  Check,
  ChevronRight,
  GripVertical,
  ImagePlus,
  Plus,
  X,
} from 'lucide-react'
import { homes, types, photo, money } from '../data'
import { officeRequest, OfficeError } from '../officeApi'
import { useDesk, NoRows, Sheet, useMove } from './shared'
import { shortDate, type Story } from './model'
import type { PreviewRow } from '../Inventory'

const featured = (rows: PreviewRow[]) =>
  rows
    .filter((h) => h.slot && h.visible)
    .sort((a, b) => a.slot! - b.slot!)
    .map((h) => h.id)
const homeFor = (id: string) => homes.find((h) => h.id === id)!

function Proof({ rows, ids }: { rows: PreviewRow[]; ids: string[] }) {
  return (
    <div className="rr-proof">
      {ids.map((id, i) => {
        const h = homeFor(id)
        return (
          <div key={id}>
            <img src={photo(h)} alt={h.name} />
            <span>{i + 1}</span>
            <b>{money(rows.find((r) => r.id === id)!.price)}</b>
            <small>
              {h.name} · {h.city}
            </small>
          </div>
        )
      })}
    </div>
  )
}

export function FeatureSheet() {
  const { data, busy, save, open, flash } = useDesk()
  const [rows] = useState(data.properties)
  const [ids, set] = useState(featured(rows))
  const [preview, review] = useState(false)
  const choices = rows.filter((r) => r.visible && !ids.includes(r.id))
  const move = (from: number, to: number) => {
    const next = ids.slice()
    next.splice(to, 0, ...next.splice(from, 1))
    set(next)
  }
  const drag = useMove<number>((from, to) => move(from, Number(to)))
  async function publish() {
    if (
      await save('featured', {
        slots: ids,
        revisions: Object.fromEntries(rows.map((h) => [h.id, h.revision])),
      })
    ) {
      open(null)
      flash('Homepage updated')
    }
  }
  return (
    <Sheet title={preview ? 'Homepage preview' : 'Arrange featured homes'} wide>
      {preview ? (
        <Proof ids={ids} rows={rows} />
      ) : (
        <>
          <p>Drag homes or use the arrows. Changes stay here until you publish.</p>
          {ids.map((id, i) => (
            <div
              className={'rr-slot' + (drag.over === String(i) ? ' over' : '')}
              key={id}
              data-drop={i}
              {...drag.bind(i, String(i))}
            >
              <span className="rr-grip">
                <GripVertical />
              </span>
              <img draggable={false} src={photo(homeFor(id))} alt="" />
              <label>
                Position {i + 1}
                <select
                  aria-label={'Home in position ' + (i + 1)}
                  value={id}
                  onChange={(e) => set(ids.map((v, j) => (j === i ? e.target.value : v)))}
                >
                  {[id, ...choices.map((r) => r.id)].map((v) => (
                    <option key={v} value={v}>
                      {homeFor(v).name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="rr-actions">
                <button
                  className="rr-icon"
                  aria-label={'Move ' + homeFor(id).name + ' up'}
                  disabled={i === 0}
                  onClick={() => move(i, i - 1)}
                >
                  <ArrowUp />
                </button>
                <button
                  className="rr-icon"
                  aria-label={'Move ' + homeFor(id).name + ' down'}
                  disabled={i === ids.length - 1}
                  onClick={() => move(i, i + 1)}
                >
                  <ArrowDown />
                </button>
                <button
                  className="rr-icon"
                  disabled={ids.length === 1}
                  aria-label={'Remove ' + homeFor(id).name + ' from featured'}
                  onClick={() => set(ids.filter((v) => v !== id))}
                >
                  <X />
                </button>
              </div>
            </div>
          ))}
          {ids.length < 3 && choices.length > 0 && (
            <button className="rr-link" onClick={() => set([...ids, choices[0].id])}>
              <Plus />
              Add position
            </button>
          )}
        </>
      )}
      <div className="rr-actions">
        <button
          className="rr-btn gold"
          disabled={busy || ids.join() === featured(rows).join()}
          onClick={() => (preview ? publish() : review(true))}
        >
          {preview ? 'Publish to homepage' : 'Preview changes'}
        </button>
        {preview && (
          <button className="rr-btn" disabled={busy} onClick={() => review(false)}>
            Keep editing
          </button>
        )}
      </div>
    </Sheet>
  )
}

function Example({ row, focused }: { row: PreviewRow; focused: boolean }) {
  const { tools, save, busy, flash } = useDesk()
  const [prior, edit] = useState<PreviewRow | null>(null)
  const h = homeFor(row.id)
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!prior) return
    const f = new FormData(e.currentTarget)
    const visible = f.has('visible')
    if (
      await save('property', {
        ...prior,
        price: Number(f.get('price')),
        visible,
        slot: visible ? prior.slot : null,
      })
    ) {
      edit(null)
      flash('Preview home updated')
    }
  }
  return (
    <div id={'preview-' + row.id} className={'rr-example' + (focused ? ' focus' : '')}>
      <div className="rr-home">
        <img src={photo(h)} alt="" />
        <div>
          <b>{h.name}</b>
          <small>
            {h.city} · {types[h.type]}
          </small>
        </div>
        <span>
          {money(row.price)}
          <small>{row.slot ? 'Featured #' + row.slot : row.visible ? 'Visible' : 'Hidden'}</small>
        </span>
        <button
          className="rr-icon"
          title="Calculate payments"
          aria-label={'Calculator for ' + h.name}
          onClick={() => tools({ ...h, price: row.price })}
        >
          <Calculator />
        </button>
        <button className="rr-link" onClick={() => edit(prior ? null : row)}>
          {prior ? 'Cancel' : 'Edit'}
        </button>
      </div>
      {prior && (
        <form className="rr-filters rr-inline" onSubmit={submit}>
          <label>
            Example price ($)
            <input
              type="number"
              name="price"
              defaultValue={prior.price}
              min="1"
              step="1"
              required
              max="100000000"
            />
          </label>
          <label className="rr-check">
            <input type="checkbox" name="visible" defaultChecked={prior.visible} />
            Show in search
          </label>
          <button className="rr-btn" disabled={busy}>
            Save example
          </button>
        </form>
      )}
    </div>
  )
}
export function Listings({ focus }: { focus: string }) {
  const { data, byId, open, go } = useDesk()
  const first = licensed ? 'For sale' : 'Featured homes'
  const [mode, set] = useState(first)
  useEffect(() => {
    if (focus && !licensed) {
      set('Featured homes')
      requestAnimationFrame(() =>
        document.getElementById('preview-' + focus)?.scrollIntoView({ block: 'center' }),
      )
    }
  }, [focus])
  const closed = data.deals
    .filter((d) => d.stage === 'Closed')
    .sort((a, b) => b.closeDate.localeCompare(a.closeDate))
  return (
    <>
      <div className="rr-filters">
        <div className="rr-choices">
          {[first, 'Sold stories'].map((m) => (
            <button key={m} aria-pressed={mode === m} onClick={() => set(m)}>
              {m}
            </button>
          ))}
        </div>
        {mode === first && (
          <button className="rr-btn" onClick={() => open({ kind: 'schedule', seed: { kind: 'Open house' } })}>
            <CalendarPlus />
            Schedule open house
          </button>
        )}
      </div>
      {mode === 'For sale' ? (
        <>
          <IdxFeatured />
          <IdxStatus />
        </>
      ) : mode === 'Featured homes' ? (
        <>
          <section className="rr-card">
            <div className="rr-head">
              <h2>Homepage order</h2>
              <button className="rr-link" onClick={() => open({ kind: 'feature' })}>
                Arrange <ArrowUpRight />
              </button>
            </div>
            <Proof rows={data.properties} ids={featured(data.properties)} />
            <small className="rr-caption">Illustrative homes only. MLS feed disconnected.</small>
          </section>
          <section className="rr-card">
            <div className="rr-head">
              <h2>Preview inventory</h2>
              <a className="rr-link" href="/buy" target="_blank" rel="noreferrer">
                View website <ArrowUpRight />
              </a>
            </div>
            {data.properties.map((row) => (
              <Example key={row.id} row={row} focused={focus === row.id} />
            ))}
          </section>
        </>
      ) : (
        <section className="rr-card">
          <div className="rr-head">
            <h2>Closed deals</h2>
            <a className="rr-link" href="/sold" target="_blank" rel="noreferrer">
              Public portfolio <ArrowUpRight />
            </a>
          </div>
          {!closed.length && (
            <NoRows title="No closed deals yet">
              Set a deal to Closed in{' '}
              <button className="rr-link" onClick={() => go('Leads')}>
                Leads
              </button>{' '}
              to start its story.
            </NoRows>
          )}
          {closed.map((d) => {
            const story = data.stories.find((s) => s.deal === d.id)
            return (
              <button
                className="rr-hit rr-sold"
                key={d.id}
                onClick={() => open({ kind: 'story', deal: d.id })}
              >
                {story ? <img src={'/api/office/photo/' + story.photo} alt="" /> : <ImagePlus />}
                <span>
                  <b>{story?.title || d.property || d.side + ' closing'}</b>
                  <small>
                    {byId.get(d.person)?.name} · {shortDate(d.closeDate)}, {d.closeDate.slice(0, 4)}
                  </small>
                </span>
                <span className="rr-link">
                  {story ? (story.published ? 'Published' : 'Draft') : 'Start story'}
                </span>
                <ChevronRight />
              </button>
            )
          })}
        </section>
      )}
    </>
  )
}

async function upload(file: File) {
  const bytes = await prepareJpeg(file)
  return (await officeRequest<{ photo: string }>('photo', bytes)).photo
}
export function StorySheet({ id }: { id: number }) {
  const { data, busy, open, save, flash } = useDesk()
  const [prior] = useState<Story | undefined>(data.stories.find((s) => s.deal === id))
  const d = data.deals.find((v) => v.id === id)
  const [values, set] = useState({
    title: prior?.title || '',
    city: prior?.city || '',
    kind: prior?.kind || '',
    description: prior?.description || '',
    photo: prior?.photo || '',
  })
  const [uploading, wait] = useState(false)
  const [issue, tell] = useState('')
  const [preview, review] = useState(false)
  const [approved, confirm] = useState(false)
  const store = async (published: boolean) => {
    if (
      await save('crm/story', {
        id: prior?.id,
        revision: prior?.revision,
        deal: id,
        ...values,
        published,
        approved,
      })
    ) {
      open(null)
      flash(
        published ? 'Story published' : prior?.published ? 'Unpublished and saved as draft' : 'Draft saved',
      )
    }
  }
  const change = (k: keyof typeof values, v: string) => {
    set({ ...values, [k]: v })
    confirm(false)
  }
  if (!d || d.stage !== 'Closed')
    return (
      <Sheet title="Unavailable">
        <p>This deal is no longer closed.</p>
      </Sheet>
    )
  return (
    <Sheet title={preview ? 'Review public story' : prior ? 'Edit sold story' : 'New sold story'} wide>
      {!preview ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (values.photo) review(true)
            else tell('Add a property photo.')
          }}
        >
          <fieldset disabled={busy || uploading}>
            <p>
              Write only what visitors may see. Leave out client details and use a photo you have permission
              to publish.
            </p>
            <label>
              Headline
              <input
                required
                value={values.title}
                onChange={(e) => change('title', e.target.value)}
                maxLength={90}
              />
            </label>
            <div className="rr-pair">
              <label>
                City
                <input
                  required
                  value={values.city}
                  onChange={(e) => change('city', e.target.value)}
                  maxLength={60}
                />
              </label>
              <label>
                Property type
                <input
                  required
                  value={values.kind}
                  onChange={(e) => change('kind', e.target.value)}
                  maxLength={45}
                />
              </label>
            </div>
            <label>
              Story
              <textarea
                rows={4}
                required
                maxLength={800}
                value={values.description}
                onChange={(e) => change('description', e.target.value)}
              />
            </label>
            <label>
              Photo · JPEG, PNG or WebP
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={async (e) => {
                  const file = e.target.files?.[0]
                  if (!file) return
                  e.target.value = ''
                  wait(true)
                  tell('')
                  try {
                    change('photo', await upload(file))
                  } catch (ex) {
                    tell(
                      ex instanceof OfficeError
                        ? ex.message
                        : 'Unable to save photo. Use a JPEG, PNG or WebP up to 16 MB.',
                    )
                  } finally {
                    wait(false)
                  }
                }}
              />
            </label>
            {uploading && <p role="status">Preparing photo…</p>}
            {issue && (
              <p role="alert" className="rr-warn">
                {issue}
              </p>
            )}
            {values.photo && (
              <img className="rr-photo" src={'/api/office/photo/' + values.photo} alt="Property preview" />
            )}
            <div className="rr-actions">
              <button className="rr-btn gold">Preview</button>
              {!prior?.published ? (
                <button className="rr-btn" type="button" onClick={() => store(false)}>
                  Save draft
                </button>
              ) : (
                <button
                  className="rr-danger"
                  type="button"
                  onClick={() => {
                    if (window.confirm('Remove this story from the website and save the current draft?'))
                      void store(false)
                  }}
                >
                  Unpublish
                </button>
              )}
            </div>
          </fieldset>
        </form>
      ) : (
        <>
          <div className="rr-story">
            <img className="rr-photo" src={'/api/office/photo/' + values.photo} alt={values.title} />
            <small>
              {values.city} · {values.kind} · Represented the {d.side.toLowerCase()}
            </small>
            <h2>{values.title}</h2>
            <p>{values.description}</p>
          </div>
          <label className="rr-check">
            <input type="checkbox" checked={approved} onChange={(e) => confirm(e.target.checked)} />I have
            approval to publish this story and photo.
          </label>
          <div className="rr-actions">
            <button className="rr-btn gold" disabled={busy || !approved} onClick={() => store(true)}>
              <Check />
              Publish story
            </button>
            <button className="rr-btn" disabled={busy} onClick={() => review(false)}>
              Edit
            </button>
          </div>
        </>
      )}
    </Sheet>
  )
}
