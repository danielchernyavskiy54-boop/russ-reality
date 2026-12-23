import test from 'node:test'
import assert from 'node:assert/strict'
import { cropRect, fullView, photoFocus, photoQuality } from '../src/desk/photoFocus.ts'

test('the crop stays inside the original, includes the tapped edge and never enlarges a small photo', () => {
  assert.deepEqual(cropRect(2400, 1200, fullView), {
    left: 0,
    top: 0,
    width: 2400,
    height: 1200,
    outputWidth: 800,
    outputHeight: 400,
  })
  const right = photoFocus(1200, 800, fullView, 1, 0.25)
  assert.deepEqual(cropRect(1200, 800, right), {
    left: 600,
    top: 0,
    width: 600,
    height: 400,
    outputWidth: 600,
    outputHeight: 400,
  })
  const moved = photoFocus(1200, 800, right, 0, 1)
  assert.deepEqual(cropRect(1200, 800, moved), {
    left: 300,
    top: 200,
    width: 600,
    height: 400,
    outputWidth: 600,
    outputHeight: 400,
  })
  for (const [w, h] of [
    [1999, 137],
    [201, 1340],
    [2400, 2400],
    [1, 1],
    [13, 14],
  ]) {
    for (const x of [0, 0.5, 1])
      for (const y of [0, 0.5, 1])
        for (const zoom of [1, 2, 3] as const) {
          const box = cropRect(w, h, { x, y, zoom })
          assert.ok(box.left >= 0 && box.left + box.width <= w)
          assert.ok(box.top >= 0 && box.top + box.height <= h)
          assert.ok(box.outputWidth > 0 && box.outputHeight > 0)
          assert.ok(Math.max(box.outputWidth, box.outputHeight) <= 800)
        }
  }
})

test('input quality feedback addresses exposure, contrast and resolution only', () => {
  const pixels = (...values: number[]) => new Uint8ClampedArray(values.flatMap((x) => [x, x, x, 255]))
  assert.match(photoQuality(800, 400, pixels(8, 20)), /dark/)
  assert.match(photoQuality(800, 400, pixels(255, 245)), /bright/)
  assert.match(photoQuality(800, 400, pixels(106, 111)), /contrast/)
  assert.match(photoQuality(170, 100, pixels(6, 90, 210)), /Zoom out/)
  assert.equal(photoQuality(700, 500, pixels(20, 55, 90, 120, 165, 220)), '')
})
