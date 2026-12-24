import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { Pencil, X } from 'lucide-react'
import { traceArea } from './idxArea'
import type { Point } from './idxSearch'

type Props = {
  outline: Point[] | null
  onOutline: (s: string) => void
  attachedTo: HTMLElement
  project: (p: Point) => Point
  locate: (p: Point) => Point
  onMove?: (paint: () => void) => () => void
}

export default function MapOutline({ outline, onOutline, attachedTo, project, locate, onMove }: Props) {
  const [active, draw] = useState(false)
  const [invalid, retry] = useState(false)
  const ring = useRef<SVGPolygonElement>(null)
  const stroke = useRef<SVGPolygonElement>(null)
  const pointer = useRef<number | null>(null)
  const path = useRef<Point[]>([])
  const button = useRef<HTMLButtonElement>(null)
  const cancel = () => {
    pointer.current = null
    draw(false)
    retry(false)
    button.current?.focus({ preventScroll: true })
  }
  useLayoutEffect(() => {
    if (!active) return
    const stop = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation()
        cancel()
      }
    }
    document.addEventListener('keydown', stop, true)
    return () => document.removeEventListener('keydown', stop, true)
  }, [active])
  useLayoutEffect(() => {
    if (!outline || active) return
    const paint = () => ring.current?.setAttribute('points', outline.map(project).join(' '))
    paint()
    return onMove?.(paint)
  }, [outline, project, onMove, active])
  const add = (e: PointerEvent<SVGSVGElement>) => {
    if (pointer.current !== e.pointerId) return
    const b = e.currentTarget.getBoundingClientRect()
    const x = Math.min(b.width, Math.max(0, e.clientX - b.left))
    const y = Math.min(b.height, Math.max(0, e.clientY - b.top))
    const last = path.current.at(-1)
    if (last && Math.hypot(last[0] - x, last[1] - y) < 2) return
    if (path.current.length >= 1800) path.current = path.current.filter((_, i) => i % 2 === 0)
    path.current.push([x, y])
    stroke.current?.setAttribute('points', path.current.join(' '))
  }
  const abortStroke = () => {
    pointer.current = null
    stroke.current?.removeAttribute('points')
  }
  return (
    <>
      <button
        type="button"
        ref={button}
        className="idxDraw"
        aria-label={outline ? 'Redraw search area' : 'Draw search area'}
        onClick={() => draw(true)}
      >
        <Pencil size={16} />
        {outline ? 'Redraw' : 'Draw'}
      </button>
      {outline &&
        !active &&
        createPortal(
          <svg className="idxOutline" aria-hidden="true">
            <polygon fillRule="evenodd" ref={ring} />
          </svg>,
          attachedTo,
        )}
      {active && (
        <div className="idxSketch">
          <svg
            aria-label="Draw a search boundary"
            onPointerDown={(e) => {
              if (pointer.current !== null || e.button !== 0) return
              e.currentTarget.setPointerCapture(e.pointerId)
              pointer.current = e.pointerId
              path.current = []
              retry(false)
              add(e)
            }}
            onPointerMove={add}
            onPointerCancel={abortStroke}
            onLostPointerCapture={abortStroke}
            onPointerUp={(e) => {
              if (pointer.current !== e.pointerId) return
              add(e)
              const result = traceArea(path.current, locate)
              abortStroke()
              if (!result) {
                retry(true)
                return
              }
              cancel()
              onOutline(result)
            }}
          >
            <polygon ref={stroke} fillRule="evenodd" />
          </svg>
          <div className="idxDrawHint">
            <span role="status">{invalid ? 'Try a larger circle.' : 'Draw around the area you want.'}</span>
            <button type="button" autoFocus onClick={cancel}>
              Cancel
              <X size={16} />
            </button>
          </div>
        </div>
      )}
    </>
  )
}
