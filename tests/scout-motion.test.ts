import assert from 'node:assert/strict'
import test from 'node:test'
import type { Point } from '../src/desk/scouting.ts'
import { bounds, regionalPoint } from '../src/desk/region.ts'
import {
  frameView,
  gesture,
  moveFrame,
  moveCamera,
  pointAt,
  photoTiles,
  projectPoint,
  rememberView,
  sameView,
  unprojectPoint,
  worldSize,
  type CameraView,
} from '../src/desk/mapMotion.ts'
import { validTile } from '../server/scout-layers.mjs'

const home: CameraView = { center: [-93.2974, 37.0434], zoom: 13 }
const close = (actual: number, expected: number) =>
  assert.ok(Math.abs(actual - expected) < 1e-8, actual + ' vs ' + expected)
function near(a: Point, b: Point) {
  close(a[0], b[0])
  close(a[1], b[1])
}
test('one finger drags the photo in its own direction without changing the zoom', () => {
  const start = frameView(2)
  const drag = moveFrame(start, gesture([[0, 0]]), gesture([[64, -32]]), 320, 1, 4)
  assert.deepEqual(drag, { x: 400, y: 550, zoom: 2 })
  assert.deepEqual(start, { x: 500, y: 500, zoom: 2 })
  assert.deepEqual(moveFrame(frameView(1), gesture([[0, 0]]), gesture([[64, -32]]), 320, 1, 4), frameView(1))
})
test('pinch follows the same point as both fingers move, in either order', () => {
  const start = frameView(1.5)
  const a = gesture([
    [-10, 30],
    [50, 30],
  ])
  assert.deepEqual(
    a,
    gesture([
      [50, 30],
      [-10, 30],
    ]),
  )
  const b = gesture([
    [-20, 50],
    [100, 50],
  ])
  const next = moveFrame(start, a, b, 400, 1, 5)
  close(next.zoom, 3)
  close(start.x + (a.x * 1000) / 400 / start.zoom, next.x + (b.x * 1000) / 400 / next.zoom)
  close(start.y + (a.y * 1000) / 400 / start.zoom, next.y + (b.y * 1000) / 400 / next.zoom)
})
test('pinch and pan stop at the photo edges, including when fingers cross', () => {
  const a = gesture([
    [-5, 0],
    [5, 0],
  ])
  const b = gesture([
    [-1800, 1200],
    [0, 1200],
  ])
  assert.deepEqual(moveFrame(frameView(2), a, b, 360, 1, 4), { x: 875, y: 125, zoom: 4 })
  assert.deepEqual(
    moveFrame(
      frameView(2),
      a,
      gesture([
        [0, 0],
        [0, 0],
      ]),
      360,
      1,
      4,
    ),
    frameView(1),
  )
})
test('back history keeps recent views and skips resize jitter', () => {
  const first = rememberView([], home)
  const resize = { center: pointAt(home, 1, -1), zoom: 13.0001 }
  assert.ok(sameView(home, resize))
  assert.equal(rememberView(first, resize), first)
  assert.equal(sameView(home, { ...home, zoom: 13.04 }), false)
  assert.equal(sameView(home, { ...home, center: pointAt(home, 4, 0) }), false)
  let history = first
  for (let i = 1; i <= 30; i++) history = rememberView(history, { ...home, center: pointAt(home, 0, 5 * i) })
  assert.equal(history.length, 15)
  assert.equal(first.length, 1)
  near(history[0].center, pointAt(home, 0, 80))
  near(history[14].center, pointAt(home, 0, 150))
})
test('regional photo coordinates round trip and preserve the focal point during a pinch', () => {
  for (const point of [home.center, [bounds[0], bounds[1]], [bounds[2], bounds[3]]] as Point[])
    near(unprojectPoint(projectPoint(point)), point)
  const a = gesture([
    [-60, -45],
    [-20, -45],
  ])
  const b = gesture([
    [-100, -110],
    [10, -110],
  ])
  const view = moveCamera(home, a, b, bounds)
  near(pointAt(home, a.x, a.y), pointAt(view, b.x, b.y))
  close(worldSize(view.zoom) / worldSize(home.zoom), 2.75)
  const drag = moveCamera(home, gesture([[0, 0]]), gesture([[100, -40]]), bounds)
  near(pointAt(drag, 100, -40), home.center)
  assert.equal(drag.zoom, home.zoom)
})
test('even extreme gestures keep a photo center and server tiles inside regional coverage', () => {
  const origin = gesture([
    [-25, 0],
    [25, 0],
  ])
  const far = moveCamera(
    home,
    origin,
    gesture([
      [1e8, -1e8],
      [1e8, -1e8],
    ]),
    bounds,
  )
  assert.equal(far.zoom, 11)
  assert.ok(regionalPoint(far.center))
  const closeUp = moveCamera(
    home,
    origin,
    gesture([
      [-1e9, 1e9],
      [-2e9, 1e9],
    ]),
    bounds,
  )
  assert.equal(closeUp.zoom, 18)
  assert.ok(regionalPoint(closeUp.center))
  for (const v of [far, closeUp, home]) {
    const ids = photoTiles(v, 1536, 910, bounds)
    assert.ok(ids.length > 0)
    for (const { x, y, z } of ids) assert.ok(validTile(z, x, y, true))
    assert.equal(new Set(ids.map((c) => c.x + ',' + c.y)).size, ids.length)
  }
})
test('fallback tile set covers visible corners at fractional zoom and after a screen rotation', () => {
  for (const zoom of [11, 13.42, 15.98, 16, 18]) {
    const v = { ...home, zoom }
    for (const [width, height] of [
      [390, 842],
      [844, 390],
      [1920, 1080],
    ]) {
      const tiles = photoTiles(v, width, height, bounds)
      const n = 2 ** Math.floor(zoom)
      for (const dx of [-width / 2, width / 2])
        for (const dy of [-height / 2, height / 2]) {
          const [x, y] = projectPoint(pointAt(v, dx, dy))
          assert.ok(tiles.some((t) => t.x === Math.floor(x * n) && t.y === Math.floor(y * n)))
        }
      assert.ok(tiles.length <= 24)
    }
  }
})
