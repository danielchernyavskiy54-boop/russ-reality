import { useId, useRef, useState, type RefObject } from 'react'
import { MapPin } from 'lucide-react'
import { useIdx } from './useIdx'
import type { ResponseMeta } from './idxSearch'

type Places = ResponseMeta & { choices: { value: string; hint: string }[] }

export function LocationInput({
  initial,
  inputRef,
  placeholder,
}: {
  initial?: string
  inputRef?: RefObject<HTMLInputElement | null>
  placeholder: string
}) {
  const own = useRef<HTMLInputElement>(null)
  const field = inputRef || own
  const menu = useId()
  const [prefix, change] = useState('')
  const [active, select] = useState(-1)
  const { data } = useIdx<Places>(prefix ? 'locations?' + new URLSearchParams({ q: prefix }) : '')
  const choices = data?.choices || []
  const selected = choices[active]
  function suggest(value: string) {
    const q = value.trim()
    const valid =
      /^(?:\d{2,5}|[\p{L}][\p{L} .’'-]{1,39})$/u.test(q) && q.replace(/[^0-9\p{L}]/gu, '').length >= 2
    change(valid ? q : '')
    select(-1)
  }
  function choose(value: string) {
    const el = field.current
    if (!el) return
    el.value = value
    suggest('')
    el.blur()
    el.form?.requestSubmit()
  }
  return (
    <>
      <input
        type="search"
        name="q"
        ref={field}
        role="combobox"
        aria-label="City, ZIP, address or MLS number"
        aria-expanded={choices.length > 0}
        aria-controls={choices.length ? menu : undefined}
        aria-autocomplete="list"
        aria-activedescendant={selected ? menu + '-' + active : undefined}
        autoComplete="off"
        placeholder={placeholder}
        defaultValue={initial}
        maxLength={96}
        onChange={(e) => suggest(e.currentTarget.value)}
        onBlur={() => suggest('')}
        onKeyDown={(e) => {
          if (!choices.length || e.nativeEvent.isComposing) return
          if (e.key === 'Escape') {
            e.preventDefault()
            suggest('')
          } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            const i =
              e.key === 'ArrowDown'
                ? (active + 1) % choices.length
                : active <= 0
                  ? choices.length - 1
                  : active - 1
            select(i)
            document.getElementById(menu + '-' + i)?.scrollIntoView({ block: 'nearest' })
          } else if (e.key === 'Enter' && selected) {
            e.preventDefault()
            choose(selected.value)
          }
        }}
      />
      {choices.length > 0 && (
        <ul role="listbox" id={menu} aria-label="Places with properties for sale" className="idxPlaces">
          {choices.map(({ value, hint }, i) => (
            <li
              role="option"
              id={menu + '-' + i}
              key={value}
              aria-selected={i === active}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => choose(value)}
            >
              <MapPin size={16} aria-hidden="true" />
              <strong>{value}</strong>
              <span>{hint}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
