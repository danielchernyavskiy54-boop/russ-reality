import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  Search,
  Calculator,
  Plus,
  ArrowUpRight,
  House,
  Users,
  ChartNoAxesCombined,
  PanelsTopLeft,
  ChevronRight,
  Settings2,
  MapPinned,
  MessageSquareQuote,
  Handshake,
  CalendarDays,
  Ellipsis,
} from 'lucide-react'
import { Brand } from '../ui'
import { homes, type Home } from '../data'
import { clockOf, peopleView, central, type Deal } from './model'
import {
  Desk,
  Sheet,
  useDesk,
  tabs,
  type Tab,
  type Panel,
  type Filter,
  type Controls,
  Issue,
  Avatar,
  matchesContact,
  phoneText,
  NoRows,
} from './shared'
import { createCountyLoader } from './CountyMap'
import { Account } from './Account'
import { Tools } from './Tools'
import { licensed } from '../staging'
import { Today } from './Today'
import { Leads, PersonSheet } from './Leads'
import { Listings, StorySheet, FeatureSheet } from './Listings'
import { Reports, SpendSheet } from './Reports'
import { Scout, SiteSheet } from './Scout'
import { matchesSite } from './scouting'
import { Testimonials, TestimonialSheet } from './Testimonials'
import { Partners, PartnerEditor, matchesPartner } from './Partners'
import { Calendar, ScheduleSheet, EventSheet, GoogleCalendarSheet } from './Calendar'
import { validDay } from './schedule'
const icons = [
  PanelsTopLeft,
  Users,
  CalendarDays,
  House,
  MapPinned,
  Handshake,
  ChartNoAxesCombined,
  MessageSquareQuote,
]
const moreTabs: Tab[] = ['Scout', 'Reports', 'Testimonials']

function Find() {
  const [q, set] = useState('')
  const { people, show, go, open, data } = useDesk()
  const sites = q.trim() ? (data.sites || []).filter((s) => matchesSite(s, q)).slice(0, 8) : []
  const matched = people.filter((p) => matchesContact(p, q)).slice(0, 12)
  const partners = q.trim() ? (data.partners || []).filter((p) => matchesPartner(p, q)).slice(0, 8) : []
  const properties =
    !licensed && q.trim()
      ? homes.filter((h) => [h.city, h.zip, h.name].join(' ').toLowerCase().includes(q.trim().toLowerCase()))
      : []
  return (
    <Sheet title="Search">
      <input
        data-start
        type="search"
        aria-label="Search leads, partners, homes or sites"
        placeholder="Name, business, email, phone or property"
        value={q}
        onChange={(e) => set(e.target.value)}
      />
      <div>
        <h3>{q ? 'Leads' : 'Recent leads'}</h3>
        {matched.map((p) => (
          <button key={p.id} className="rr-hit" onClick={() => show(p.id)}>
            <Avatar person={p} />
            <span>
              {p.name}
              <small>
                {p.label} · {phoneText(p.phone) || p.email}
              </small>
            </span>
            <ChevronRight />
          </button>
        ))}
      </div>
      {licensed && q.trim() && (
        <a className="rr-hit" href="/buy" target="_blank" rel="noreferrer">
          <House />
          <span>
            Open the public property map<small>Search by address, city or MLS number</small>
          </span>
          <ChevronRight />
        </a>
      )}
      {properties.length > 0 && (
        <div>
          <h3>Preview homes</h3>
          {properties.map((h) => (
            <button className="rr-hit" key={h.id} onClick={() => go('Listings', 'All', h.id)}>
              <House />
              <span>
                {h.name}
                <small>{h.city}</small>
              </span>
              <ChevronRight />
            </button>
          ))}
        </div>
      )}
      {sites.length > 0 && (
        <div>
          <h3>Saved sites</h3>
          {sites.map((s) => (
            <button key={s.id} className="rr-hit" onClick={() => open({ kind: 'site', draft: s })}>
              <MapPinned />
              <span>
                {s.title}
                <small>{s.done ? 'Finished' : s.step}</small>
              </span>
              <ChevronRight />
            </button>
          ))}
        </div>
      )}
      {partners.length > 0 && (
        <div>
          <h3>Partners</h3>
          {partners.map((p) => (
            <button key={p.id} className="rr-hit" onClick={() => go('Partners', 'All', String(p.id))}>
              <Handshake />
              <span>
                {p.name}
                <small>{p.email}</small>
              </span>
              <ChevronRight />
            </button>
          ))}
        </div>
      )}
      {!matched.length && !properties.length && !sites.length && !partners.length && (
        <NoRows title={q ? 'No matches' : 'No leads yet'} />
      )}
    </Sheet>
  )
}
export function Dashboard(props: Controls) {
  const { data, dismiss, offline } = props
  const loadCounties = useMemo(createCountyLoader, [])
  const [params, setParams] = useSearchParams()
  const scoutLink = params.get('tab') === 'scout'
  const testimonialLink = params.get('tab') === 'testimonials'
  const listingsLink = params.get('tab') === 'listings'
  const partnerLink = params.get('tab') === 'partners' || params.get('state')?.startsWith('partners-')
  const calendarLink = params.get('tab') === 'calendar' || params.get('state')?.startsWith('calendar-')
  const requestedDay = params.get('day')
  const [day, setDay] = useState(() =>
    calendarLink && validDay(requestedDay) ? requestedDay : clockOf().slice(0, 10),
  )
  const [tab, select] = useState<Tab>(
    calendarLink
      ? 'Calendar'
      : partnerLink
        ? 'Partners'
        : scoutLink
          ? 'Scout'
          : testimonialLink
            ? 'Testimonials'
            : listingsLink
              ? 'Listings'
              : 'Today',
  )
  const [filter, choose] = useState<Filter>('All')
  const [focus, highlight] = useState(
    scoutLink
      ? ['owners', 'trace'].includes(params.get('view') || '')
        ? 'owners'
        : params.get('view') === 'map'
          ? 'area'
          : params.get('view') === 'next'
            ? 'next'
            : params.get('view') === 'find'
              ? 'find'
              : params.get('view') === 'saved'
                ? 'saved'
                : ''
      : '',
  )
  const [scoutView, revisit] = useState(0)
  const [panel, display] = useState<Panel | null>(null)
  const [tool, calc] = useState<{ home?: Home } | null>(null)
  const [notice, flash] = useState('')
  const [now, tick] = useState(clockOf())
  const today = now.slice(0, 10)
  const people = useMemo(() => peopleView(data), [data])
  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people])
  const replies = people.filter((p) => p.unanswered).length
  const partnerReplies = data.partners?.filter((p) => p.replyDue).length || 0
  const open = (p: Panel | null) => {
    dismiss()
    display(p)
  }
  const go = (where: Tab, filter: Filter = 'All', focus = '') => {
    if (where === 'Scout') revisit((n) => n + 1)
    if (where === 'Calendar') setDay(validDay(focus) ? focus : today)
    if (
      (scoutLink && where !== 'Scout') ||
      testimonialLink ||
      listingsLink ||
      partnerLink ||
      calendarLink ||
      where === 'Calendar' ||
      where === 'Partners' ||
      where === 'Testimonials' ||
      where === 'Listings'
    ) {
      const next = new URLSearchParams(params)
      next.delete('day')
      if (where === 'Calendar') next.set('tab', 'calendar')
      else if (where === 'Listings') next.set('tab', 'listings')
      else if (where === 'Partners') next.set('tab', 'partners')
      else if (where === 'Testimonials') next.set('tab', 'testimonials')
      else next.delete('tab')
      if (scoutLink && ['map', 'trace', 'owners', 'next', 'find', 'saved'].includes(next.get('view') || ''))
        next.delete('view')
      setParams(next, { replace: true })
    }
    select(where)
    choose(filter)
    highlight(focus)
    open(null)
    window.scrollTo({ top: 0, behavior: 'instant' })
  }
  const tools = (home?: Home) => {
    open(null)
    calc({ home })
  }
  const show = (id: number, edit?: Deal) => open({ kind: 'lead', id, edit })
  useEffect(() => {
    const timer = setInterval(() => tick(clockOf()), 15000)
    return () => clearInterval(timer)
  }, [])
  useEffect(() => {
    if (notice) {
      const timer = setTimeout(() => flash(''), 3200)
      return () => clearTimeout(timer)
    }
  }, [notice])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        !tool &&
        !panel &&
        !document.querySelector('dialog[open]') &&
        e.key.toLowerCase() === 'k' &&
        (e.metaKey || e.ctrlKey)
      ) {
        e.preventDefault()
        open({ kind: 'search' })
      }
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [tool, panel])
  useEffect(() => {
    const prior = document.title
    document.title = (tool ? 'Calculator' : tab) + ' | Russ Realty Group'
    return () => {
      document.title = prior
    }
  }, [tab, tool])
  const date = new Date(today + 'T12:00:00Z').toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    timeZone: central,
  })
  return (
    <Desk.Provider value={{ ...props, loadCounties, people, byId, now, today, go, open, show, tools, flash }}>
      {tool && <Tools home={tool.home} close={() => calc(null)} />}
      <div className="rr" hidden={!!tool}>
        <aside className="rr-rail">
          <Brand />
          <nav aria-label="Office">
            {tabs.map((t, i) => {
              const Icon = icons[i]
              return (
                <button
                  key={t}
                  className={moreTabs.includes(t) ? 'rc-secondary' : undefined}
                  aria-current={t === tab ? 'page' : undefined}
                  onClick={() => go(t)}
                >
                  <Icon />
                  {t === 'Testimonials' ? (
                    <>
                      <span className="rr-nav-wide">Testimonials</span>
                      <span className="rr-nav-short">Reviews</span>
                    </>
                  ) : (
                    t
                  )}
                  {t === 'Leads' && replies > 0 && <span className="rr-replies">{replies}</span>}
                  {t === 'Partners' && partnerReplies > 0 && (
                    <span className="rr-replies">{partnerReplies}</span>
                  )}
                </button>
              )
            })}
            <button
              className="rc-more"
              aria-current={moreTabs.includes(tab) ? 'page' : undefined}
              onClick={() => open({ kind: 'more' })}
            >
              <Ellipsis />
              More
            </button>
          </nav>
          <a className="rr-out" href="/" target="_blank" rel="noreferrer">
            View website
            <ArrowUpRight />
          </a>
          <button
            className="rr-account"
            aria-label={data.actor + '’s account'}
            onClick={() => open({ kind: 'account' })}
          >
            <span className="rr-avatar">{data.actor[0]}</span>
            <span>
              {data.actor}
              <small>Account</small>
            </span>
            <Settings2 />
          </button>
        </aside>
        <main className="rr-page">
          <div className="rr-toolbar">
            <button
              className="rr-find"
              aria-label="Search leads, partners, homes or sites"
              onClick={() => open({ kind: 'search' })}
            >
              <Search />
              <span>Search the office</span>
              <kbd>{/Mac|iPad|iPhone/.test(navigator.platform) ? '⌘' : 'Ctrl'} K</kbd>
            </button>
            <button className="rr-btn rr-calc" aria-label="Calculator" onClick={() => tools()}>
              <Calculator />
              <span>Calculator</span>
            </button>
            {tab === 'Calendar' ? (
              <button className="rr-btn gold" onClick={() => open({ kind: 'schedule', seed: { day } })}>
                <Plus />
                Add event
              </button>
            ) : tab === 'Partners' ? (
              <button className="rr-btn gold" onClick={() => open({ kind: 'partner' })}>
                <Plus /> Add partner
              </button>
            ) : tab === 'Testimonials' ? (
              data.testimonials.some((t) => t.position !== null) && (
                <a className="rr-btn" href="/#testimonials" target="_blank" rel="noreferrer">
                  View on site <ArrowUpRight aria-hidden />
                </a>
              )
            ) : (
              <button className="rr-btn gold" onClick={() => open({ kind: 'new' })}>
                <Plus /> Add lead
              </button>
            )}
          </div>
          <div className="rr-body">
            {tab !== 'Scout' && (
              <div className="rr-title">
                <h1>{tab}</h1>
                {tab !== 'Testimonials' && <span>{date}</span>}
              </div>
            )}
            {offline && (
              <div className="rr-issue" role="alert">
                Offline. Waiting to reconnect…
              </div>
            )}
            {!panel && <Issue />}
            {tab === 'Today' ? (
              <Today />
            ) : tab === 'Leads' ? (
              <Leads filter={filter} choose={choose} />
            ) : tab === 'Calendar' ? (
              <Calendar day={day} choose={setDay} />
            ) : tab === 'Listings' ? (
              <Listings focus={focus} />
            ) : tab === 'Scout' ? (
              <Scout key={scoutView} focus={focus} />
            ) : tab === 'Testimonials' ? (
              <Testimonials />
            ) : tab === 'Partners' ? (
              <Partners key={focus} focus={focus} />
            ) : (
              <Reports focus={focus} />
            )}
          </div>
        </main>
        {panel?.kind === 'more' && (
          <Sheet title="More">
            {moreTabs.map((t) => {
              const Icon = icons[tabs.indexOf(t)]
              return (
                <button className="rr-event" key={t} onClick={() => go(t)}>
                  <Icon />
                  <span>{t}</span>
                  <ChevronRight />
                </button>
              )
            })}
          </Sheet>
        )}
        {panel?.kind === 'schedule' && (
          <ScheduleSheet
            seed={panel.seed}
            item={panel.entry}
            pickDay={(d) => {
              setDay(d)
              if (tab === 'Calendar') setParams({ tab: 'calendar', day: d }, { replace: true })
            }}
          />
        )}
        {panel?.kind === 'event' && <EventSheet key={panel.item.key} item={panel.item} />}
        {panel?.kind === 'calendarGoogle' && <GoogleCalendarSheet />}
        {panel?.kind === 'account' && <Account />}
        {panel?.kind === 'search' && <Find />}
        {panel?.kind === 'site' && (
          <SiteSheet
            key={'revision' in panel.draft ? panel.draft.id + '-' + panel.draft.revision : 'new'}
            {...panel}
          />
        )}
        {panel?.kind === 'feature' && <FeatureSheet />}
        {panel?.kind === 'story' && <StorySheet id={panel.deal} />}
        {panel?.kind === 'testimonial' && <TestimonialSheet entry={panel.entry} />}
        {panel?.kind === 'partner' && <PartnerEditor entry={panel.entry} />}
        {panel?.kind === 'spend' && <SpendSheet source={panel.source} campaign={panel.campaign} />}
        {(panel?.kind === 'new' || panel?.kind === 'lead') && (
          <PersonSheet
            key={panel.kind === 'lead' ? panel.id : 'new'}
            person={panel.kind === 'lead' ? byId.get(panel.id) : undefined}
            initial={panel.kind === 'lead' ? panel.edit : undefined}
            adding={panel.kind === 'new'}
            referral={panel.kind === 'new' ? panel.referral : undefined}
          />
        )}
        {notice && !panel && (
          <div className="rr-flash" role="status">
            {notice}
          </div>
        )}
      </div>
    </Desk.Provider>
  )
}
