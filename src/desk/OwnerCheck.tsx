import { useMemo, useRef, useState, type FormEvent } from 'react'
import { ArrowRight, Check, ChevronRight, Clipboard, FileUp, LockKeyhole, Search, X } from 'lucide-react'
import { useDesk } from './shared'
import { draftFor } from './scouting'
import { emptyNotes } from './research'
import { MapSources, useCountyIndex } from './CountyMap'
import {
  countyAdvice,
  uniqueAddresses,
  type CountyAdvice,
  type CountyIndex,
  type LocalCounty,
} from './county'
import { checkOwner, ownerIndex, outcomes, type Outcome, type OwnerCheck as Comparison } from './ownerMatch'
import {
  countyName,
  emptyOwner,
  locationFields,
  maxOwnerBytes,
  ownerFile,
  ownerHeader,
  ownerLimits,
  type FileKind,
  type OwnerRow,
} from './ownerRecords'
import './owners.css'

const example = [
  {
    ...emptyOwner,
    owner: 'Lane, Robin A.',
    address: '101 Sample Lane',
    city: 'Nixa',
    county: 'Christian',
    parcel: 'DEMO-01',
  },
  {
    ...emptyOwner,
    owner: 'Estate of Taylor Reed',
    address: '102 Sample Lane',
    city: 'Nixa',
    county: 'Christian',
    parcel: 'DEMO-02',
  },
  {
    ...emptyOwner,
    owner: 'Alex North',
    address: '103 Sample Lane',
    city: 'Nixa',
    county: 'Christian',
    parcel: 'DEMO-03',
  },
]
const trials = [
  { ...example[0], owner: 'Robin A Lane', address: '101 Sample Ln', parcel: '' },
  { ...example[1], owner: 'Taylor Reed' },
  { ...example[2], owner: 'Jamie West' },
  { ...emptyOwner, owner: 'Lee Brook', address: '104 Sample Lane', city: 'Nixa' },
]
const displayCount = (n: number) => n.toLocaleString('en-US')
const label = (r: OwnerRow) =>
  [r.address, r.city, r.address && r.city && r.zip && 'MO ' + r.zip].filter(Boolean).join(', ') ||
  [r.county && r.county + ' County', r.parcel].filter(Boolean).join(' · ')
const parcelText = (r: OwnerRow) =>
  [r.county && r.county + ' County', r.parcel && 'Parcel ' + r.parcel].filter(Boolean).join(' · ')

function RecordForm({
  source = false,
  onCheck,
  onEdit,
  sample = false,
}: {
  source?: boolean
  onCheck: (r: OwnerRow) => void
  onEdit?: () => void
  sample?: boolean
}) {
  const [byParcel, mode] = useState(false)
  const [owner, name] = useState(sample ? 'Robin A Lane' : '')
  const [where, locate] = useState(sample ? '101 Sample Ln, Nixa' : '')
  const [county, place] = useState('')
  const [error, warn] = useState('')
  const reset = () => {
    warn('')
    onEdit?.()
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const q = { ...emptyOwner, owner: owner.trim(), county: countyName(county) }
    if (byParcel) q.parcel = where.trim()
    else Object.assign(q, locationFields(where.trim()))
    if ((source || q.owner) && !/\p{L}/u.test(q.owner)) return warn('Enter the name on the record.')
    if (!q.address && !q.parcel && (source || !q.owner)) return warn('Enter a property location.')
    if (byParcel && q.parcel && !q.county) return warn('Enter the county for this parcel.')
    if (!byParcel && q.address && source && !q.city) return warn('Include the city after a comma.')
    if (!q.address && !q.parcel && !/\s/.test(q.owner))
      return warn('Use a full name or enter the property location.')
    if (/^[=@+]/.test(q.owner) || /^[=@+]/.test(where) || /^[=@+]/.test(county))
      return warn('Enter plain text only.')
    warn('')
    onCheck(q)
  }
  return (
    <form className="oc-stack" onSubmit={submit} autoComplete="off">
      <label>
        {source ? 'Recorded owner' : 'Name to check'}
        <input
          value={owner}
          placeholder="First and last name"
          maxLength={120}
          spellCheck={false}
          onChange={(e) => {
            reset()
            name(e.target.value)
          }}
        />
      </label>
      <div className="oc-stack oc-location">
        <div className="oc-row">
          <label htmlFor={source ? 'oc-source' : 'oc-location'}>
            {byParcel ? 'Parcel number' : 'Street, city'}
          </label>
          <button
            type="button"
            className="rr-link"
            onClick={() => {
              reset()
              mode(!byParcel)
              locate('')
              place('')
            }}
          >
            {byParcel ? 'Use address' : 'Use parcel'}
          </button>
        </div>
        <input
          id={source ? 'oc-source' : 'oc-location'}
          value={where}
          maxLength={byParcel ? 60 : 150}
          placeholder={byParcel ? 'Include leading zeroes' : '123 Main St, Nixa'}
          spellCheck={false}
          onChange={(e) => {
            reset()
            locate(e.target.value)
          }}
        />
        {byParcel && (
          <label>
            County
            <input
              value={county}
              maxLength={60}
              placeholder="Christian"
              spellCheck={false}
              onChange={(e) => {
                reset()
                place(e.target.value)
              }}
            />
          </label>
        )}
      </div>
      {!source && <small>Use either field to look up a record. Enter both to compare.</small>}
      {error && (
        <div className="rr-issue" role="alert">
          {error}
        </div>
      )}
      <button type="submit" className="rr-btn gold">
        {source ? (
          <>
            <Check />
            Use this record
          </>
        ) : (
          <>
            <Search />
            Check records
          </>
        )}
      </button>
    </form>
  )
}

function ImportRows({
  kind,
  accept,
  clear,
  addressFirst = false,
}: {
  kind: FileKind
  accept: (rows: OwnerRow[]) => void
  clear: () => void
  addressFirst?: boolean
}) {
  const file = useRef<HTMLInputElement>(null)
  const [paste, show] = useState(false)
  const [raw, edit] = useState('')
  const [problem, warn] = useState('')
  const [busy, working] = useState(false)
  const source = kind === 'records'
  function read(text: string) {
    try {
      const rows = ownerFile(text, kind)
      accept(rows)
      warn('')
      edit('')
      show(false)
    } catch (e) {
      warn(e instanceof Error ? e.message : 'Check your file and try again.')
    }
  }
  async function load(f?: File) {
    if (!f) return
    clear()
    if (f.size > maxOwnerBytes || !/\.(csv|tsv|txt)$/i.test(f.name))
      return warn('Choose a CSV, TSV or text file up to 5 MB.')
    working(true)
    try {
      const text = await f.text()
      if (file.current) read(text)
    } catch {
      warn('Couldn’t read this file. Try pasting the rows.')
    } finally {
      working(false)
    }
  }
  return (
    <div className="oc-stack">
      {!paste && (
        <div className="rr-actions">
          <input
            type="file"
            ref={file}
            accept=".csv,.txt,.tsv"
            hidden
            aria-label={source ? 'Property records file' : 'Comparison file'}
            onChange={(e) => {
              void load(e.target.files?.[0])
              e.target.value = ''
            }}
          />
          <button
            className={'rr-btn ' + (source ? 'gold' : '')}
            disabled={busy}
            onClick={() => file.current?.click()}
          >
            <FileUp />
            {busy
              ? 'Reading…'
              : source
                ? 'Open owner file'
                : addressFirst
                  ? 'Open address list'
                  : 'Open second file'}
          </button>
          <button
            className="rr-link"
            disabled={busy}
            onClick={() => {
              clear()
              show(true)
              warn('')
            }}
          >
            <Clipboard />
            {addressFirst ? 'Paste addresses' : source ? 'Paste owners' : 'Paste rows'}
          </button>
        </div>
      )}
      {paste && (
        <>
          <label>
            {source ? 'Paste rows with column names' : 'Paste addresses or spreadsheet rows'}
            <textarea
              spellCheck={false}
              autoComplete="off"
              rows={4}
              maxLength={maxOwnerBytes}
              value={raw}
              placeholder={source ? ownerHeader : '123 Main St, Nixa, MO'}
              onChange={(e) => {
                edit(e.target.value)
                warn('')
              }}
            />
          </label>
          <div className="rr-actions">
            <button className="rr-btn gold" disabled={!raw.trim()} onClick={() => read(raw)}>
              {source ? 'Use records' : addressFirst ? 'Check addresses' : 'Compare rows'}
            </button>
            <button
              className="rr-link"
              onClick={() => {
                edit('')
                show(false)
                warn('')
              }}
            >
              Cancel
            </button>
          </div>
        </>
      )}
      {problem && (
        <div role="alert" className="rr-issue">
          {problem}
        </div>
      )}
      <details className="oc-guide">
        <summary>File format and blank template</summary>
        <p>
          CSV or TSV · Up to {displayCount(ownerLimits[kind])} rows. Include Address and City, or Parcel and
          County. {source ? 'Include the recorded owner.' : 'Owner is optional.'} Keep unit numbers. Use
          Missouri properties only.
        </p>
        <a
          className="rr-link"
          href={'data:text/csv;charset=utf-8,' + encodeURIComponent(ownerHeader + '\r\n')}
          download="Scout-owner-template.csv"
        >
          Download blank CSV
        </a>
      </details>
    </div>
  )
}

function ReviewButton({
  r,
  lookup = false,
  suggestion,
}: {
  r: OwnerRow
  lookup?: boolean
  suggestion?: LocalCounty
}) {
  const { data, open } = useDesk()
  function inspect() {
    const prior = data.sites.find((s) => s.id === r.siteId)
    if (prior) return open({ kind: 'site', draft: prior, section: 'records' })
    // A user must review and explicitly save a site. Never import the queried
    // name, an inferred relationship, a contact, or a verification date.
    const county = /^(Greene|Christian)$/i.test(r.county)
      ? /^Greene$/i.test(r.county)
        ? 'Greene'
        : 'Christian'
      : r.county
        ? 'Other'
        : ''
    open({
      kind: 'site',
      draft: {
        ...draftFor(),
        title: label(r).slice(0, 100),
        step: 'Check county records',
        study: {
          ...emptyNotes,
          county: county || (lookup ? suggestion : undefined) || '',
          parcel: county ? r.parcel : '',
          owner: county && !lookup ? r.owner : '',
        },
      },
      section: 'records',
    })
  }
  return (
    <button className="rr-link" onClick={inspect}>
      {r.siteId ? 'Open site' : lookup ? 'Check county records' : 'Review site'}
      <ChevronRight />
    </button>
  )
}

function RecordCard({ r, sample }: { r: OwnerRow; sample: boolean }) {
  return (
    <div className="oc-record">
      <div>
        <small>
          {sample ? 'Example' : r.source || 'Owner file'}
          {r.asOf ? ' · ' + r.asOf : ''}
        </small>
        <b>{r.owner}</b>
        <div>{label(r)}</div>
        {r.address && parcelText(r) && <small>{parcelText(r)}</small>}
      </div>
      {!sample && <ReviewButton r={r} />}
    </div>
  )
}

function EstateRecords({ rows, sample }: { rows: OwnerRow[]; sample: boolean }) {
  const [limit, more] = useState(20)
  return (
    <section className="rr-card oc-card oc-reports" aria-label="Estate records">
      <h2>Recorded under an estate</h2>
      <p>
        These owner names contain estate wording. Check the deed for current ownership. These records don’t
        tell you when someone died.
      </p>
      <div>
        {rows.slice(0, limit).map((r, i) => (
          <RecordCard key={i} sample={sample} r={r} />
        ))}
      </div>
      {rows.length > limit && (
        <button className="rr-btn" onClick={() => more((n) => n + 20)}>
          Show more
        </button>
      )}
    </section>
  )
}

function ComparisonRow({
  result,
  sample,
  many,
  advice,
}: {
  result: Comparison
  sample: boolean
  many: boolean
  advice: CountyAdvice
}) {
  const { query, status, reason, rows } = result
  const walk = !sample && !query.owner && status === 'missing' && query.address
  return (
    <article className="oc-result">
      <div className="oc-row">
        <strong>{query.owner || label(query)}</strong>
        <span className={'oc-status ' + status}>
          {walk ? (result.reviewSite ? 'Saved' : 'Owner unknown') : outcomes[status]}
        </span>
      </div>
      {query.owner && label(query) && <small>{label(query)}</small>}
      {advice.issue && <small className="oc-county-warning">{advice.issue}</small>}
      {advice.county && <small className="oc-county">Map suggests {advice.county} County</small>}
      {walk ? !advice.county && !advice.issue && <small>Choose the county by hand.</small> : <p>{reason}</p>}
      {!sample && status === 'missing' && (query.address || query.parcel) && (
        <ReviewButton r={{ ...query, siteId: result.reviewSite }} suggestion={advice.county} lookup />
      )}
      {rows.map((r, i) => (
        <RecordCard key={i} sample={sample} r={r} />
      ))}
      {!many && rows.length > 0 && (
        <small>
          Confirm the latest deed and who can sign. A match cannot confirm a death or who can sell.
        </small>
      )}
    </article>
  )
}

function Results({
  checks,
  sample,
  map,
  repeated,
}: {
  checks: Comparison[]
  sample: boolean
  map?: CountyIndex | null
  repeated: number
}) {
  const [filter, setFilter] = useState<Outcome | 'all'>('all')
  const [area, setArea] = useState('')
  const [limit, more] = useState(20)
  const counts = new Map<Outcome | 'all', number>([['all', checks.length]])
  for (const r of checks) counts.set(r.status, 1 + (counts.get(r.status) || 0))
  const selected = counts.has(filter) ? filter : 'all'
  const groups = new Map<string, number>()
  const locations = checks
    .filter((r) => r.status === selected || selected === 'all')
    .map((result) => {
      const eligible = !sample && result.status !== 'withheld' && !!result.query.address
      const advice = eligible ? countyAdvice(map, result.query) : {}
      const group = advice.county ? advice.county + ' County' : eligible ? 'Check manually' : ''
      if (group) groups.set(group, (groups.get(group) || 0) + 1)
      return { result, advice, group }
    })
  const county = groups.size > 1 && groups.has(area) ? area : ''
  const active = county ? locations.filter((r) => r.group === county) : locations
  return (
    <section className="rr-card oc-card oc-reports" aria-label="Check results">
      <h2 aria-live="polite">
        {checks.length === 1
          ? 'Result'
          : displayCount(checks.length) +
            (checks.every((c) => !c.query.owner && c.query.address) ? ' addresses' : ' records checked')}
      </h2>
      {repeated > 0 && <small>Repeated addresses skipped · {displayCount(repeated)}</small>}
      {checks.length > 1 && (
        <>
          {counts.size > 2 && (
            <div className="oc-filters">
              {Array.from(counts, ([key, n]) => (
                <button
                  key={key}
                  aria-pressed={key === selected}
                  onClick={() => {
                    setFilter(key)
                    setArea('')
                    more(20)
                  }}
                >
                  {key === 'all' ? 'All' : outcomes[key]} · {displayCount(n)}
                </button>
              ))}
            </div>
          )}
          {map && groups.size > 1 && (
            <select
              aria-label="Filter by suggested county"
              value={county}
              onChange={(e) => {
                setArea(e.target.value)
                more(20)
              }}
            >
              <option value="">All results · {displayCount(locations.length)}</option>
              {Array.from(groups, ([name, n]) => (
                <option key={name} value={name}>
                  {name} · {displayCount(n)}
                </option>
              ))}
            </select>
          )}
          <small>
            {checks.some((r) => r.query.owner)
              ? 'Compare the original documents. A name alone doesn’t establish ownership or a death.'
              : 'Open a property to check its owner. Save the record to update this list.'}
          </small>
        </>
      )}
      {groups.size > 0 && !map && (
        <small role="status">
          {map === null ? 'Map unavailable. Choose the county by hand.' : 'Checking the county map…'}
        </small>
      )}
      {active.slice(0, limit).map(({ result, advice }, i) => (
        <ComparisonRow key={i} sample={sample} result={result} advice={advice} many={checks.length > 1} />
      ))}
      {active.length > limit && (
        <button className="rr-btn" onClick={() => more((n) => n + 20)}>
          Show more
        </button>
      )}
      {groups.size > 0 && map && <MapSources index={map} />}
    </section>
  )
}

export default function OwnerCheck() {
  const { data } = useDesk()
  const map = useCountyIndex()
  const [sample, demo] = useState(false)
  const [imported, replace] = useState<OwnerRow[]>([])
  const [manual, enter] = useState(false)
  const [batch, toggle] = useState(false)
  const [queries, compare] = useState<OwnerRow[]>([])
  const [revision, bump] = useState(0)
  const [session, resetSession] = useState(0)
  const [estates, showEstates] = useState(false)
  const [warning, notice] = useState('')
  const index = useMemo(
    () => ownerIndex(sample ? [] : data.sites || [], imported),
    [data.sites, imported, sample],
  )
  const unique = useMemo(() => uniqueAddresses(queries), [queries])
  const results = useMemo(() => unique.map((q) => checkOwner(index, q)), [unique, index])
  const ready = index.count > 0
  const addressFirst = !ready && batch && !imported.length
  const checking = !!queries.length || (ready && estates)
  function clearResults() {
    showEstates(false)
    compare([])
    notice('')
  }
  function start(records: OwnerRow[] = [], exampleMode = false) {
    resetSession((n) => n + 1)
    demo(exampleMode)
    replace(records)
    enter(false)
    toggle(exampleMode)
    clearResults()
    if (exampleMode) {
      compare(trials)
      scrollToResults()
    }
    bump((n) => n + 1)
  }
  function submit(rows: OwnerRow[]) {
    if (
      batch &&
      imported.length &&
      imported.length === rows.length &&
      rows.every((r, i) => JSON.stringify(r) === JSON.stringify(imported[i]))
    ) {
      notice('That’s the same file. Choose records from a separate source.')
      compare([])
      return
    }
    notice('')
    showEstates(false)
    compare(rows)
    bump((n) => n + 1)
    scrollToResults()
  }
  function scrollToResults() {
    requestAnimationFrame(() => {
      if (window.matchMedia('(max-width: 900px)').matches)
        document.querySelector('.oc-reports')?.scrollIntoView({ block: 'start' })
    })
  }
  return (
    <div className="oc-wrap">
      <div className="oc-head oc-row">
        <div>
          <h2>Owner check</h2>
          <small>
            <LockKeyhole aria-hidden="true" /> Local search · No lookup fees
          </small>
        </div>
        {sample ? (
          <button className="rr-btn" onClick={() => start()}>
            <X />
            Exit example
          </button>
        ) : imported.length || queries.length ? (
          <button className="rr-link" onClick={() => start()}>
            <X />
            Clear files
          </button>
        ) : (
          <button className="rr-link" onClick={() => start(example, true)}>
            Try example
            <ArrowRight />
          </button>
        )}
      </div>
      {sample && <p className="oc-sample">Fictional example · Your saved properties are separate.</p>}
      <div key={session} className={'oc-grid' + (checking ? ' oc-loaded' : '')}>
        <div className="oc-stack">
          {addressFirst ? (
            <section className="rr-card oc-card">
              <div className="oc-row">
                <h3>Your addresses</h3>
                <button className="rr-link" onClick={() => start()}>
                  Go back
                </button>
              </div>
              <p>
                Paste one street and city per line. Scout suggests a county when it finds one clear match on
                the map.
              </p>
              <ImportRows kind="checks" accept={submit} clear={clearResults} addressFirst />
            </section>
          ) : (
            <section className="rr-card oc-card">
              <div className="oc-row">
                <h3>
                  {ready
                    ? displayCount(index.count) + ' owner record' + (index.count === 1 ? '' : 's')
                    : 'Start with an owner record'}
                </h3>
                {!sample && !imported.length && (
                  <button
                    className="rr-link"
                    onClick={() => {
                      enter(!manual)
                      clearResults()
                    }}
                  >
                    {manual ? 'Use file' : 'Enter one'}
                  </button>
                )}
              </div>
              {ready && (
                <small>
                  {sample
                    ? 'Example only'
                    : displayCount(index.checked) +
                      ' saved in Scout · ' +
                      displayCount(index.count - index.checked) +
                      ' in this tab'}
                </small>
              )}
              {!sample &&
                !imported.length &&
                (manual ? (
                  <RecordForm source onCheck={(r) => start([{ ...r, source: 'Entered by hand' }])} />
                ) : (
                  <>
                    <p>
                      {ready
                        ? 'Add more properties from a file you can use.'
                        : 'Open a property file or enter an owner from a deed. Checked records from Saved appear here too.'}
                    </p>
                    <ImportRows kind="records" accept={start} clear={clearResults} />
                    {!ready && (
                      <button
                        className="rr-link oc-estates"
                        onClick={() => {
                          clearResults()
                          toggle(true)
                        }}
                      >
                        I only have addresses <ArrowRight />
                      </button>
                    )}
                  </>
                ))}
              {!!index.estates.length && (
                <button
                  className="rr-link oc-estates"
                  aria-expanded={estates}
                  onClick={() => {
                    clearResults()
                    if (!estates) {
                      showEstates(true)
                      scrollToResults()
                    }
                  }}
                >
                  {estates
                    ? 'Hide estate records'
                    : 'View estate records · ' + displayCount(index.estates.length)}
                  <ChevronRight />
                </button>
              )}
              {!!index.duplicates && <small>Repeated rows skipped · {displayCount(index.duplicates)}</small>}
              {!!index.skipped && (
                <small>Withheld for a possible do-not-contact match · {displayCount(index.skipped)}</small>
              )}
              {!ready && imported.length > 0 && (
                <button className="rr-link" onClick={() => start()}>
                  Choose a different file
                </button>
              )}
            </section>
          )}
          {ready && (
            <section className="rr-card oc-card">
              <div className="rr-choices oc-choices">
                <button
                  aria-pressed={!batch}
                  onClick={() => {
                    toggle(false)
                    clearResults()
                  }}
                >
                  Check one
                </button>
                <button
                  aria-pressed={batch}
                  onClick={() => {
                    toggle(true)
                    clearResults()
                  }}
                >
                  Compare lists
                </button>
              </div>
              {batch ? (
                <>
                  <p>
                    Paste a street and city on each line. To compare names, include an Owner column from a
                    separate source.
                  </p>
                  {!sample && <ImportRows kind="checks" accept={submit} clear={clearResults} />}
                  {sample && !queries.length && (
                    <button className="rr-btn gold" onClick={() => submit(trials)}>
                      Run example
                    </button>
                  )}
                  {warning && (
                    <div className="rr-issue" role="alert">
                      {warning}
                    </div>
                  )}
                </>
              ) : (
                <RecordForm
                  key={sample ? 'demo' : 'live'}
                  sample={sample}
                  onCheck={(r) => submit([r])}
                  onEdit={clearResults}
                />
              )}
            </section>
          )}
          <small>
            Use permitted records only. Exclude MLS Grid and contact details. Files stay on this device until
            you leave Owner check.
          </small>
        </div>
        {estates && index.estates.length ? (
          <EstateRecords rows={index.estates} sample={sample} />
        ) : checking ? (
          <Results
            key={revision}
            sample={sample}
            checks={results}
            map={map}
            repeated={queries.length - unique.length}
          />
        ) : (
          <aside className="oc-help">
            <h3>{ready ? 'What counts as a match?' : 'What can I check?'}</h3>
            <p>
              {ready
                ? 'Compare a full name with a street and city, or a parcel number and county. A name alone needs review.'
                : 'Look up a name or address, compare two lists, or review properties recorded under an estate.'}
            </p>
            <p>
              {ready
                ? 'Check the unit and the most recent deed if the record names an estate, trust or joint owner.'
                : 'Scout searches saved records and your files. It has no live death registry and sends no messages.'}
            </p>
          </aside>
        )}
      </div>
    </div>
  )
}
