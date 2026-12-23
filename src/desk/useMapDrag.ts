import { useRef, useState, type PointerEvent, type MouseEvent, type KeyboardEvent } from 'react'
import type { Point } from './scouting'
import { clamp, frameView, gesture, moveFrame, type Gesture, type FrameView } from './mapMotion'

// Touch and mouse share one gesture. Capture the actual path or marker so a
// stationary tap still reaches it. A drag or pinch must never select the lot.
export function useMapDrag(move: (from: Gesture, to: Gesture, size: number) => void, finish?: () => void) {
  const fingers = useRef(new Map<number, Point>())
  const dragged = useRef(false)
  const read = () => gesture([...fingers.current.values()])
  const offset = (e: PointerEvent | MouseEvent): Point => {
    const box = e.currentTarget.getBoundingClientRect()
    return [e.clientX - box.left - box.width / 2, e.clientY - box.top - box.height / 2]
  }
  const size = (e: PointerEvent | MouseEvent) =>
    Math.max(e.currentTarget.clientWidth, e.currentTarget.clientHeight)
  function down(e: PointerEvent) {
    const el = e.target as Element
    const points = fingers.current
    if (e.button !== 0 || points.size >= 2 || el.closest('input,a,button:not([data-map-marker])')) return
    el.setPointerCapture(e.pointerId)
    dragged.current = points.size > 0
    points.set(e.pointerId, offset(e))
  }
  function drag(e: PointerEvent) {
    const points = fingers.current
    const orig = points.get(e.pointerId)
    if (!orig) return
    const point = offset(e)
    if (!dragged.current && Math.hypot(point[0] - orig[0], point[1] - orig[1]) < 5) return
    dragged.current = true
    const from = read()
    points.set(e.pointerId, point)
    move(from, read(), size(e))
  }
  function end(e: PointerEvent) {
    if (!fingers.current.delete(e.pointerId)) return
    if (!fingers.current.size && dragged.current) finish?.()
  }
  const suppress = (e: MouseEvent) => {
    if (dragged.current && e.detail && !(e.target as Element).closest('button:not([data-map-marker])')) {
      e.preventDefault()
      e.stopPropagation()
    }
  }
  function magnify(e: MouseEvent) {
    if (dragged.current || (e.target as Element).closest('button,input,a')) return
    const [x, y] = offset(e)
    move({ x, y, span: 1 }, { x, y, span: 2 }, size(e))
    finish?.()
  }
  return {
    onPointerDown: down,
    onPointerMove: drag,
    onPointerUp: end,
    onPointerCancel: end,
    onLostPointerCapture: end,
    onClickCapture: suppress,
    onDoubleClick: magnify,
  }
}

export function useFrame(initial: FrameView, max: number) {
  const [view, set] = useState(initial)
  const drag = useMapDrag((from, to, size) => set((v) => moveFrame(v, from, to, size, 1, max)))
  const step = (by: number) => set((v) => frameView(clamp(v.zoom * by, 1, max), v.x, v.y))
  const keys = (e: KeyboardEvent) => {
    if (e.target !== e.currentTarget) return
    const { x, y, zoom } = view
    const by = 100 / zoom
    switch (e.key) {
      case 'ArrowUp':
        set(frameView(zoom, x, y - by))
        break
      case 'ArrowDown':
        set(frameView(zoom, x, y + by))
        break
      case 'ArrowLeft':
        set(frameView(zoom, x - by, y))
        break
      case 'ArrowRight':
        set(frameView(zoom, x + by, y))
        break
      case '+':
      case '=':
        step(2)
        break
      case '-':
        step(0.5)
        break
      case 'Home':
        set(initial)
        break
      default:
        return
    }
    e.preventDefault()
  }
  return { view, set, step, reset: () => set(initial), events: { ...drag, onKeyDown: keys, tabIndex: 0 } }
}
