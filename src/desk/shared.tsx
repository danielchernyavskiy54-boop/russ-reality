import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from 'react'
import { Mail, MessageSquare, Phone, X } from 'lucide-react'
import type { Deal, Lead, Person, Save, Workspace } from './model'
import type { CountyIndex } from './county'
import type { Home } from '../data'
import type { Testimonial } from '../testimonials'
import type { ScoutDraft, Site } from './scouting'
import type { CalendarSeed, Occurrence } from './schedule'
import type { Partner } from './partners'
export const tabs = [
  'Today',
  'Leads',
  'Calendar',
  'Listings',
  'Scout',
  'Partners',
  'Reports',
  'Testimonials',
] as const
export type Tab = (typeof tabs)[number]
export type Filter = 'All' | 'Replies' | 'Due' | 'Appointments' | 'Active' | 'Closed' | 'Lost' | 'Archived'
export type Panel =
  | { kind: 'account' | 'search' }
  | { kind: 'new'; referral?: Partner }
  | { kind: 'spend'; source?: string; campaign?: string }
  | { kind: 'lead'; id: number; edit?: Deal }
  | {
      kind: 'site'
      draft: ScoutDraft | Site
      coordinates?: string
      question?: string
      section?: 'condition' | 'records'
    }
  | { kind: 'story'; deal: number }
  | { kind: 'testimonial'; entry: Testimonial }
  | { kind: 'partner'; entry?: Partner }
  | { kind: 'feature' }
  | { kind: 'schedule'; seed?: CalendarSeed; entry?: Occurrence }
  | { kind: 'event'; item: Occurrence }
  | { kind: 'calendarGoogle' }
  | { kind: 'more' }
export type Controls = {
  data: Workspace
  busy: boolean
  issue: string
  offline: boolean
  save: Save
  dismiss: () => void
  access: ReactNode
}
export const Desk = createContext<
  | (Controls & {
      loadCounties?: () => Promise<CountyIndex | null>
      people: Lead[]
      byId: Map<number, Lead>
      now: string
      today: string
      go: (where: Tab, filter?: Filter, focus?: string) => void
      open: (p: Panel | null) => void
      show: (id: number, edit?: Deal) => void
      tools: (h?: Home) => void
      flash: (s: string) => void
    })
  | null
>(null)
export const useDesk = () => useContext(Desk)!
export const initials = (name: string) =>
  name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((t) => t[0])
    .join('')
    .toUpperCase()
export const phoneText = (phone: string) =>
  phone ? phone.slice(0, 3) + '-' + phone.slice(3, 6) + '-' + phone.slice(6) : ''
export const read = (form: FormData, k: string) => String(form.get(k) || '').trim()
export function cents(raw: string) {
  const n = raw.trim().replace(/[$,]/g, '')
  return n === '' ? null : /^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(n) ? Math.round(Number(n) * 100) : -1
}
export function matchesContact(p: Lead, q: string) {
  const search = q.trim().toLowerCase()
  const digits = search.replace(/\D/g, '')
  return (
    [p.name, p.email, p.phone, p.source, p.campaign, ...p.items.map((d) => d.property)]
      .join(' ')
      .toLowerCase()
      .includes(search) ||
    (digits.length >= 3 && p.phone.includes(digits.replace(/^1(?=\d{10}$)/, '')))
  )
}
export function Quick({ p, labels = false }: { p: Person; labels?: boolean }) {
  return (
    <div className={'rr-quick' + (labels ? ' full' : '')}>
      {p.phone && (
        <>
          <a title={'Call ' + p.name} aria-label={'Call ' + p.name} href={'tel:+1' + p.phone}>
            <Phone />
            {labels && 'Call'}
          </a>
          <a title={'Text ' + p.name} aria-label={'Text ' + p.name} href={'sms:+1' + p.phone}>
            <MessageSquare />
            {labels && 'Text'}
          </a>
        </>
      )}
      {p.email && (
        <a
          title={'Email ' + p.name}
          aria-label={'Email ' + p.name}
          href={'mailto:' + encodeURIComponent(p.email).replace('%40', '@')}
        >
          <Mail />
          {labels && 'Email'}
        </a>
      )}
    </div>
  )
}
export function Avatar({ person }: { person: Person }) {
  return (
    <span aria-hidden className="rr-avatar">
      {initials(person.name)}
    </span>
  )
}
export function Issue() {
  const { issue, dismiss } = useDesk()
  return issue ? (
    <div className="rr-issue" role="alert">
      {issue}
      <button type="button" className="rr-icon" aria-label="Dismiss" onClick={dismiss}>
        <X />
      </button>
    </div>
  ) : null
}
export function Sheet({
  title,
  children,
  close,
  wide = false,
}: {
  title: string
  children: ReactNode
  close?: () => void
  wide?: boolean
}) {
  const { busy, open } = useDesk()
  const ref = useRef<HTMLDialogElement>(null)
  const leave = () => {
    if (!busy) close ? close() : open(null)
  }
  useEffect(() => {
    const d = ref.current!
    d.showModal()
    d.querySelector<HTMLElement>('[data-start]')?.focus()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={'rr-sheet' + (wide ? ' wide' : '')}
      onCancel={(e) => {
        e.preventDefault()
        leave()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && e.clientX < e.currentTarget.getBoundingClientRect().left) leave()
      }}
    >
      <div className="rr-sheetbar">
        <div className="rr-line">
          <h2>{title}</h2>
          <button className="rr-icon" disabled={busy} aria-label="Close panel" onClick={leave}>
            <X />
          </button>
        </div>
        <Issue />
      </div>
      <div className="rr-form">{children}</div>
    </dialog>
  )
}
export function NoRows({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rr-empty">
      <strong>{title}</strong>
      {children && <p>{children}</p>}
    </div>
  )
}

// Pointer capture keeps a drag working when the pointer passes over a select or thumbnail.
// Buttons and menus remain a complete keyboard alternative.
export function useMove<T>(move: (item: T, destination: string) => void) {
  const ref = useRef<{ item: T; from: string; id: number } | null>(null)
  const [over, set] = useState('')
  const target = (e: PointerEvent) =>
    document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-drop]')?.dataset.drop || ''
  const clear = () => {
    ref.current = null
    set('')
  }
  return {
    over,
    bind: (item: T, from: string) => ({
      onPointerDown(e: PointerEvent<HTMLElement>) {
        if (
          !e.isPrimary ||
          e.button !== 0 ||
          ref.current ||
          (e.target as Element).closest('button,select,input,a,label')
        )
          return
        if (e.pointerType === 'touch' && !(e.target as Element).closest('.rr-grip')) return
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        ref.current = { item, from, id: e.pointerId }
      },
      onPointerMove(e: PointerEvent<HTMLElement>) {
        if (ref.current?.id === e.pointerId) set(target(e))
      },
      onPointerUp(e: PointerEvent<HTMLElement>) {
        const current = ref.current
        if (current?.id !== e.pointerId) return
        const to = target(e)
        clear()
        if (to && to !== current.from) move(current.item, to)
      },
      onLostPointerCapture: clear,
      onPointerCancel: clear,
    }),
  }
}
