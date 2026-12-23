import type { Point } from './scouting.ts'

export type CameraView = { center: Point; zoom: number }
export const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max))

// Ignore resize rounding and tiny shifts. A back step reverses a camera move,
// without changing which property or route is selected.
export function sameView(a: CameraView, b: CameraView) {
  if (Math.abs(a.zoom - b.zoom) > 0.025) return false
  const scale = (512 * 2 ** Math.min(a.zoom, b.zoom)) / 360
  const x = (a.center[0] - b.center[0]) * scale
  const y = ((a.center[1] - b.center[1]) * scale) / Math.cos((a.center[1] * Math.PI) / 180)
  return Math.hypot(x, y) < 3
}
export function rememberView(history: CameraView[], next: CameraView) {
  if (history.length && sameView(history[history.length - 1], next)) return history
  return [...history.slice(-14), next]
}

// Square aerials use coordinates from 0 to 1,000 in both directions.
export type FrameView = { x: number; y: number; zoom: number }
export function frameView(zoom: number, x = 500, y = 500): FrameView {
  const margin = 500 / zoom
  return { x: clamp(x, margin, 1000 - margin), y: clamp(y, margin, 1000 - margin), zoom }
}
export type Gesture = { x: number; y: number; span: number }
export function gesture(points: Point[]): Gesture {
  const [a, b = a] = points
  return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, span: Math.hypot(a[0] - b[0], a[1] - b[1]) }
}
export function moveFrame(
  view: FrameView,
  from: Gesture,
  to: Gesture,
  size: number,
  min: number,
  max: number,
) {
  const zoom = clamp(view.zoom * (from.span > 0 ? to.span / from.span : 1), min, max)
  const k = 1000 / size
  return frameView(
    zoom,
    view.x + k * (from.x / view.zoom - to.x / zoom),
    view.y + k * (from.y / view.zoom - to.y / zoom),
  )
}

// Normalized Web Mercator coordinates let the photo-only viewer use the same
// tile positions for the finger, the photo and the selected site at every zoom.
export function projectPoint([lng, lat]: Point): Point {
  return [(lng + 180) / 360, (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2]
}
export function unprojectPoint([x, y]: Point): Point {
  return [x * 360 - 180, (Math.atan(Math.sinh(Math.PI * (1 - y * 2))) * 180) / Math.PI]
}
export const worldSize = (zoom: number) => 512 * 2 ** zoom
export function pointAt(view: CameraView, dx: number, dy: number): Point {
  const [x, y] = projectPoint(view.center)
  const size = worldSize(view.zoom)
  return unprojectPoint([x + dx / size, y + dy / size])
}
export function moveCamera(
  view: CameraView,
  from: Gesture,
  to: Gesture,
  bounds: readonly [number, number, number, number],
  minZoom = 11,
): CameraView {
  const zoom = clamp(view.zoom + (from.span > 0 ? Math.log2(to.span / from.span) : 0), minZoom, 18)
  const factor = 2 ** (view.zoom - zoom)
  const [lng, lat] = pointAt(view, from.x - to.x * factor, from.y - to.y * factor)
  return { center: [clamp(lng, bounds[0], bounds[2]), clamp(lat, bounds[1], bounds[3])], zoom }
}
export function photoTiles(
  view: CameraView,
  width: number,
  height: number,
  bounds: readonly [number, number, number, number],
) {
  const z = Math.floor(view.zoom),
    n = 2 ** z
  const [cx, cy] = projectPoint(view.center)
  const [west, south] = projectPoint([bounds[0], bounds[1]])
  const [east, north] = projectPoint([bounds[2], bounds[3]])
  const padX = (width / 2 + 96) / worldSize(view.zoom)
  const padY = (height / 2 + 96) / worldSize(view.zoom)
  const tiles: { x: number; y: number; z: number }[] = []
  for (
    let x = Math.floor(Math.max(cx - padX, west) * n);
    x <= Math.floor(Math.min(cx + padX, east) * n);
    x++
  ) {
    for (
      let y = Math.floor(Math.max(cy - padY, north) * n);
      y <= Math.floor(Math.min(cy + padY, south) * n);
      y++
    ) {
      tiles.push({ x, y, z })
    }
  }
  return tiles
}
