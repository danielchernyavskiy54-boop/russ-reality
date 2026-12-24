import { inside, listingPoint, type Point, type Box } from './idxSearch.ts'
import { projectPoint } from './desk/mapMotion.ts'

// Bound request length and per-property work regardless of the pointer rate.
const vertexLimit = 40
export function areaBox(vertices: Point[]): Box {
  const xs = vertices.map((p) => p[0]),
    ys = vertices.map((p) => p[1])
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
}

function twiceArea(points: Point[]) {
  const [x, y] = points[0]
  let total = 0
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i],
      b = points[i + 1]
    total += (a[0] - x) * (b[1] - y) - (a[1] - y) * (b[0] - x)
  }
  return Math.abs(total)
}

export function parseArea(s: string | null): Point[] | null {
  if (!s || s.length > 880) return null
  const pairs = s.split(';')
  if (pairs.length < 3 || pairs.length > vertexLimit) return null
  const result: Point[] = []
  for (const pair of pairs) {
    if (!/^-\d{2}(?:\.\d{1,6})?,\d{2}(?:\.\d{1,6})?$/.test(pair)) return null
    const p = pair.split(',').map(Number)
    if (!listingPoint(p)) return null
    result.push(p)
  }
  return twiceArea(result) > 1e-12 ? result : null
}

// Match the straight segments buyers see on the flat street map. Test the
// smaller rectangle first and include homes exactly on the outline.
export function areaFilter(vertices: Point[]) {
  const bounds = areaBox(vertices)
  const screen = vertices.map(projectPoint)
  return (point: Point) => {
    if (!inside(point, bounds)) return false
    const [x, y] = projectPoint(point)
    let hit = false
    for (let i = 0, j = screen.length - 1; i < screen.length; j = i++) {
      const [ax, ay] = screen[j],
        [bx, by] = screen[i]
      const cross = (bx - ax) * (y - ay) - (by - ay) * (x - ax)
      if (
        Math.abs(cross) <= 1e-13 * (Math.abs(bx - ax) + Math.abs(by - ay)) &&
        x >= Math.min(ax, bx) &&
        x <= Math.max(ax, bx) &&
        y >= Math.min(ay, by) &&
        y <= Math.max(ay, by)
      )
        return true
      if (ay > y !== by > y && (by > ay ? cross > 0 : cross < 0)) hit = !hit
    }
    return hit
  }
}

function distanceToEdge([x, y]: Point, [ax, ay]: Point, [bx, by]: Point) {
  const dx = bx - ax,
    dy = by - ay
  const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(x - ax - t * dx, y - ay - t * dy)
}

// Keep the corners first. A slow circle and a quick one produce the same
// bounded search, and we only submit once, when the finger lifts.
export function traceArea(points: Point[], toLocation: (p: Point) => Point) {
  if (points.length < 3 || twiceArea(points) < 250) return null
  const ring = [...points, points[0]]
  const keep = [0, points.length]
  while (keep.length <= vertexLimit) {
    let best = 1.6,
      insert = 0,
      index = 0
    for (let j = 1; j < keep.length; j++) {
      const start = keep[j - 1],
        end = keep[j]
      for (let i = start + 1; i < end; i++) {
        const d = distanceToEdge(ring[i], ring[start], ring[end])
        if (d > best) {
          best = d
          insert = j
          index = i
        }
      }
    }
    if (!insert) break
    keep.splice(insert, 0, index)
  }
  const encoded = keep
    .slice(0, -1)
    .map((i) =>
      toLocation(ring[i])
        .map((n) => n.toFixed(6))
        .join(','),
    )
    .join(';')
  return parseArea(encoded) ? encoded : null
}
