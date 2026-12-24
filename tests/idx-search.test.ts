import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cluster, extent, packPins, inside, parseBox, type Point, type Located } from '../src/idxSearch.ts'
import { monthlyDues, planSearch } from '../src/idxFlow.ts'
import { kinds, priorities, newBuyer } from '../src/buyer.ts'
import type { Listing } from '../src/idxSearch.ts'

test('map pin packing keeps every property and separates overlapping prices on small screens', () => {
  const rows: Located[] = Array.from({ length: 10000 }, (_, n) => ({
    point: [-94 + (n % 100) / 50, 36 + Math.floor(n / 100) / 50],
    id: 'ID' + n,
    price: n + 200000,
  }))
  for (const compact of [true, false]) {
    const box = extent(rows)!
    const pins = cluster(rows, box, compact)
    assert.ok(pins.length <= (compact ? 45 : 81))
    const project = ([x, y]: Point): Point => [(x + 94) * (compact ? 140 : 320), (y - 36) * 245]
    const visible = packPins(pins, project)
    assert.equal(
      visible.reduce((a, p) => a + p.count, 0),
      10000,
    )
    assert.ok(visible.length > 1)
    for (let i = 0; i < visible.length; i++) {
      const a = visible[i]
      assert.ok(a.box && inside(a.point, a.box))
      assert.ok(!a.id && !a.price)
      const [x, y] = project(a.point)
      for (const b of visible.slice(i + 1)) {
        const [u, v] = project(b.point)
        assert.ok(Math.abs(x - u) >= 50 || Math.abs(y - v) >= 46)
      }
    }
  }
  const pair = rows.slice(0, 2)
  const pins = cluster(pair, extent(pair)!, true)
  const group = packPins(pins, ([x, y]) => [x * 100, y * 100])
  assert.deepEqual(group[0].box, extent(pair))
  assert.equal(group.length, 1)
  assert.equal(packPins(pins, ([x, y]) => [x * 10000, y * 10000]).length, 2)
  assert.equal(parseBox('0,0,0,0'), null)
  assert.equal(parseBox('0,0,1,91'), null)
  assert.equal(parseBox('0,0,10,20,30'), null)
  assert.deepEqual(parseBox('-94,36,-92,38'), [-94, 36, -92, 38])
})
test('labels clear the map controls and the screen edge without changing property coordinates', () => {
  for (const [width, height] of [
    [320, 340],
    [393, 540],
    [900, 650],
  ]) {
    const points: Point[] = [
      [1, 1],
      [width - 2, 1],
      [width - 4, height - 1],
      [0, height],
      [width - 49, 138],
      [width / 2, height / 2],
    ]
    const pins = points.map((point, i) => ({ id: String(i), price: 150000, count: 1, point }))
    const layout = packPins(pins, (point) => point, [width, height])
    assert.equal(
      layout.reduce((n, p) => n + p.count, 0),
      points.length,
    )
    assert.ok(layout.length >= 4)
    for (const [i, p] of layout.entries()) {
      const x = p.point[0] + p.offset[0],
        y = p.point[1] + p.offset[1]
      if (p.id) assert.deepEqual(p.point, points[Number(p.id)])
      assert.ok(x > 24 && x < width - 24 && y > 24 && y <= height - 55)
      assert.ok(x <= width - 86 || y >= 173)
      assert.ok(x >= 246 || y >= 80)
      for (const other of layout.slice(i + 1)) {
        assert.ok(
          Math.abs(x - other.point[0] - other.offset[0]) >= 50 ||
            Math.abs(y - other.point[1] - other.offset[1]) >= 46,
        )
      }
    }
  }
})
test('plans send only property filters to the local search and HOA estimates require known frequencies', () => {
  const buyer = { ...newBuyer(), city: 'Nixa', kind: kinds[3], wants: [priorities[0]] }
  const params = planSearch(buyer)
  assert.equal(params.get('city'), 'Nixa')
  assert.equal(params.get('homeOnly'), '1')
  assert.equal(params.get('land'), '1')
  assert.equal(params.get('sort'), 'Lowest price')
  assert.ok([...params.keys()].every((k) => ['max', 'sort', 'land', 'homeOnly', 'city'].includes(k)))
  assert.equal(planSearch({ ...buyer, kind: kinds[1] }).get('type'), 'Condo or townhome')
  assert.equal(planSearch({ ...buyer, kind: kinds[4] }).get('type'), 'Multifamily')
  assert.equal(planSearch({ ...buyer, kind: kinds[2], city: 'Still exploring' }).has('city'), false)
  assert.equal(monthlyDues({ fee: 600, frequency: 'Annually' } as Listing), 50)
  assert.equal(monthlyDues({ fee: 100, frequency: 'Quarterly' } as Listing), 33.33)
  assert.equal(monthlyDues({ fee: 300, frequency: 'Semi-Annually' } as Listing), 50)
  assert.equal(monthlyDues({ fee: 20, frequency: 'Unknown' } as Listing), undefined)
})
