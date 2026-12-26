import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  cluster,
  extent,
  packPrices,
  mapHomes,
  inside,
  parseBox,
  openingArea,
  type Point,
  type Located,
  type Listing,
} from '../src/idxSearch.ts'
import { areaBox, areaFilter, parseArea, traceArea } from '../src/idxArea.ts'
import { cardSummary, monthlyDues, planSearch } from '../src/idxFlow.ts'
import { kinds, priorities, newBuyer } from '../src/buyer.ts'

test('homepage thumbnails keep only short, complete listing facts and the price', () => {
  const home = {
    price: 275000,
    city: 'Ozark',
    address: '123 Example Ln',
    state: 'MO',
    zip: '65721',
    type: 'Residential',
    beds: 3,
    fullBaths: 2,
    halfBaths: 1,
    acres: 0.25,
  } as Listing
  assert.deepEqual(cardSummary(home, true), {
    price: '$275,000',
    location: '123 Example Ln, Ozark, MO 65721',
    details: '3 beds · 2 full baths · 1 half bath',
  })
  const lot = { price: 45000, city: 'Nixa', type: 'Land', acres: 1 } as Listing
  assert.equal(cardSummary(lot, true).details, 'Land · 1 acre')
  assert.equal(cardSummary(lot, false).details, '1 acre')
  const long = { ...home, address: '123 ' + 'Example '.repeat(26) + 'Rd' }
  assert.equal(cardSummary(long, true).location, home.city)
  assert.ok(cardSummary(long, false).location.includes(long.address))
  assert.equal(cardSummary({ ...home, address: 'A'.repeat(130) }, true).details, '')
  for (const address of ['A'.repeat(131), 'X'.repeat(201), '🏡'.repeat(120)]) {
    for (const city of [home.city, 'Y'.repeat(220)]) {
      const preview = cardSummary({ ...home, address, city }, true)
      assert.ok(
        ['Photo unavailable', preview.price, preview.location, preview.details].join(' ').length <= 200,
      )
      assert.equal(preview.price, '$275,000')
    }
  }
})

test('default map fits Springfield and its neighbors at phone and desktop ratios', () => {
  for (const [w, h] of [
    [393, 520],
    [850, 704],
    [320, 490],
  ]) {
    const b = openingArea(w, h)
    assert.deepEqual(parseBox(b.join(',')), b)
    for (const point of [
      [-93.292, 37.209],
      [-93.297, 37.043],
      [-93.211, 37.02],
      [-93.48, 37.12],
    ] as Point[])
      assert.ok(inside(point, b))
    assert.ok(!inside([-94.584, 39.1], b))
    const mercator = (lat: number) => (Math.asinh(Math.tan((lat * Math.PI) / 180)) * 180) / Math.PI
    assert.ok(Math.abs((b[2] - b[0]) / (mercator(b[3]) - mercator(b[1])) - w / h) < 0.00001)
  }
  assert.equal(parseBox('0,0,0,0'), null)
  assert.equal(parseBox('0,0,1,91'), null)
  assert.equal(parseBox('0,0,10,20,30'), null)
  assert.deepEqual(parseBox('-94,36,-92,38'), [-94, 36, -92, 38])
})
test('full inventory is counted and map prices point only to actual properties, with priority for visible cards', () => {
  const rows = Array.from({ length: 10000 }, (_, n) => ({
    point: [-94 + (n % 100) / 50, 36 + Math.floor(n / 100) / 50] as Point,
    price: n + 200000,
    id: 'ID' + n,
    secret: 'never put this on a map',
  }))
  const page = rows.slice(-12).map((r) => r.id)
  const box = extent(rows)!
  for (const compact of [true, false]) {
    const pins = cluster(rows, box, compact, page)
    assert.deepEqual(cluster(rows.slice().reverse(), box, compact, page), pins)
    assert.equal(
      pins.reduce((n, p) => n + p.count, 0),
      rows.length,
    )
    assert.ok(pins.length <= (compact ? 45 : 60))
    const markers = mapHomes(pins)
    assert.ok(markers.length <= 81 && markers.length >= page.length)
    assert.equal(new Set(markers.map((p) => p.id)).size, markers.length)
    assert.ok(page.every((id) => markers.some((p) => p.id === id)))
    assert.ok(!JSON.stringify(pins).includes('secret'))
    for (const p of markers) {
      const { id, price, point } = rows[Number(p.id.slice(2))]
      assert.deepEqual(p, { id, price, point })
    }
  }
  const neighbors: Located[] = [
    { point: [-93.00001, 37], price: 123000, id: 'a' },
    { point: [-92.99999, 37], price: 234000, id: 'b' },
  ]
  const together = cluster(neighbors, [-94, 36, -92, 38], true)
  assert.equal(together.length, 1)
  assert.deepEqual(mapHomes(together), neighbors)
})
test('price tags give way to dots near other homes, with clear controls and town labels', () => {
  for (const [w, h] of [
    [320, 340],
    [393, 540],
    [900, 650],
  ]) {
    const homes: Located[] = Array.from({ length: 81 }, (_, i) => ({
      id: String(i),
      price: 198000 + i,
      point: [(w * ((i % 9) + 0.5)) / 9, (h * (Math.floor(i / 9) + 0.5)) / 9],
    }))
    const town = { x: w / 2, y: h / 2, w: 96, h: 22 }
    const center = homes[40]
    const pack = (focus = '') => packPrices(homes, (p) => p, [w, h], focus, [town])
    const visible = pack()
    assert.ok(visible.some((p) => p.tag))
    assert.ok(visible.some((p) => !p.tag))
    assert.ok(!visible.some((p) => p.id === center.id))
    assert.ok(pack(center.id).find((p) => p.id === center.id)?.tag)
    const targets = visible.map((p) => {
      assert.deepEqual(p.point, homes[Number(p.id)].point)
      const x = p.point[0] + p.offset[0],
        y = p.point[1] + p.offset[1],
        rw = p.tag ? 34 : 12,
        rh = p.tag ? 16 : 12
      assert.ok(x >= rw && x <= w - rw && y >= rh && y <= h - rh)
      assert.ok(x + rw < w - 62 || y - rh >= 162)
      assert.ok(x - rw >= 204 || y - rh >= 56)
      assert.ok(Math.abs(x - town.x) >= rw + 48 || Math.abs(y - town.y) >= rh + 11)
      return { x, y, rw, rh }
    })
    for (const [i, a] of targets.entries())
      for (const b of targets.slice(i + 1)) {
        assert.ok(Math.abs(a.x - b.x) >= a.rw + b.rw || Math.abs(a.y - b.y) >= a.rh + b.rh)
      }
  }
  const same: Located[] = ['a', 'b', 'c'].map((id) => ({ id, price: 400000, point: [205, 216] }))
  const visible = packPrices(same, (p) => p, [410, 500], 'b')
  assert.equal(visible.length, 1)
  assert.equal(visible[0].id, 'b')
  assert.equal(visible[0].stack, 3)
})

test('a drawn boundary uses the streets projection, including the outline and excluding the notch', () => {
  const shape = parseArea('-93.4,37;-93.2,37;-93.2,37.2;-93.3,37.2;-93.3,37.1;-93.4,37.1')!
  assert.deepEqual(areaBox(shape), [-93.4, 37, -93.2, 37.2])
  for (const vertices of [shape, shape.slice().reverse()]) {
    const inside = areaFilter(vertices)
    assert.ok(inside([-93.25, 37.15]))
    assert.ok(inside([-93.3, 37.15]))
    assert.ok(inside([-93.4, 37]))
    assert.ok(!inside([-93.300001, 37.15]))
    assert.ok(!inside([-93.35, 37.15]))
    assert.ok(!inside([-93.25, 37.25]))
  }
  for (const s of [
    '',
    '-93,37',
    '-93,37;-94,37;-95,37',
    '-99,37;-94,37;-94,38',
    '-93,37;-94,37;NaN,38',
    '-93,37;-93,38;-94,37,38',
    Array(42).fill('-93,37').join(';'),
  ])
    assert.equal(parseArea(s), null)
})
test('a long stroke keeps street corners with bounded URL size and taps do not submit', () => {
  const raw: Point[] = Array.from({ length: 1150 }, (_, i) => {
    const a = (i * Math.PI) / 575
    return [100 + 90 * Math.cos(a), 100 + 90 * Math.sin(a)]
  })
  const toLocation = ([x, y]: Point): Point => [-93.4 + x * 0.001, 37 + y * 0.001]
  const s = traceArea(raw, toLocation)!
  const points = parseArea(s)!
  assert.ok(points.length <= 40 && points.length >= 8)
  assert.ok(new URLSearchParams({ area: s }).toString().length < 1100)
  const matches = areaFilter(points)
  assert.ok(matches([-93.3, 37.1]))
  assert.ok(!matches([-93.22, 37.18]))
  assert.equal(
    traceArea(
      [
        [10, 10],
        [11, 10],
        [10, 11],
      ],
      toLocation,
    ),
    null,
  )
  assert.equal(
    traceArea(
      [
        [10, 10],
        [10, 45],
        [10, 80],
      ],
      toLocation,
    ),
    null,
  )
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
