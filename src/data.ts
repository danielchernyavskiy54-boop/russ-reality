export const base = 'https://russrealty417.com'
export const money = (n: number) =>
  n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })
export const number = (n: number) => n.toLocaleString('en-US')
export const types = ['House', 'Townhome', 'Condo']
export const flags = ['New construction', 'Investment', 'Recently listed', 'Price reduced', 'Open house']
export const ranges = [
  'Under $200,000',
  '$200,000 – $300,000',
  '$300,000 – $400,000',
  '$400,000 – $500,000',
  '$500,000 – $750,000',
  '$750,000+',
]
export function priceBand(price: number) {
  const index = [200000, 300000, 400000, 500000, 750000, Infinity].findIndex((limit) => price < limit)
  return ranges[index]
}
// Illustrative only. Do not import as brokerage inventory.
export const homes = [
  {
    id: 'willow-bend',
    name: 'Willow Bend',
    city: 'Springfield',
    zip: '65809',
    price: 489000,
    beds: 4,
    baths: 3,
    area: 2640,
    land: 0.46,
    garage: 2,
    year: 2018,
    img: 'home-2',
    type: 0,
    flags: [2, 4],
    x: 56,
    y: 37,
    hoa: 35,
    copy: 'Living room windows look out over the trees. The kitchen opens onto a covered terrace. The main-floor suite sits away from the living areas.',
    inside: 'Vaulted great room, stone fireplace, walk-in pantry',
    outside: 'Covered terrace and a tree-lined lawn',
  },
  {
    id: 'ridgeview',
    name: 'Ridgeview',
    city: 'Ozark',
    zip: '65721',
    price: 635000,
    beds: 5,
    baths: 3.5,
    area: 3390,
    land: 0.8,
    garage: 3,
    year: 2026,
    img: 'home-1',
    type: 0,
    flags: [0, 2],
    x: 68,
    y: 63,
    hoa: 55,
    copy: 'Tall windows bring morning light into the kitchen. A study sits just off the entry. Upstairs, four bedrooms open onto a shared loft.',
    inside: 'Oak floors, kitchen island, upstairs loft',
    outside: 'Brick exterior, garden beds and a covered patio',
  },
  {
    id: 'clover-field',
    name: 'Clover Field',
    city: 'Nixa',
    zip: '65714',
    price: 375000,
    beds: 3,
    baths: 2,
    area: 1910,
    land: 2.4,
    garage: 2,
    year: 2014,
    img: 'home-3',
    type: 0,
    flags: [3],
    x: 42,
    y: 58,
    hoa: 0,
    copy: 'The wraparound porch overlooks open pasture. The kitchen, dining room and living room share one level. A mudroom by the garage gives you a place to leave boots and coats.',
    inside: 'Split bedrooms, mudroom and breakfast nook',
    outside: 'Wraparound porch, open pasture and storage shed',
  },
  {
    id: 'orchard-lane',
    name: 'Orchard Lane',
    city: 'Bolivar',
    zip: '65613',
    price: 265000,
    beds: 4,
    baths: 2,
    area: 2300,
    land: 3.1,
    garage: 1,
    year: 1912,
    img: 'home-4',
    type: 0,
    flags: [1, 3],
    x: 34,
    y: 15,
    hoa: 0,
    copy: 'This brick farmhouse still has its original trim and tall ceilings. There’s room for a vegetable garden outside. Ask about the condition of the roof, heating and cooling systems.',
    inside: 'Original woodwork and formal dining room',
    outside: 'Brick facade and detached garage',
  },
  {
    id: 'oak-terrace',
    name: 'Oak Terrace',
    city: 'Republic',
    zip: '65738',
    price: 225000,
    beds: 2,
    baths: 2,
    area: 1270,
    land: 0.09,
    garage: 1,
    year: 2017,
    img: 'hero',
    type: 1,
    flags: [1, 2],
    x: 20,
    y: 45,
    hoa: 95,
    copy: 'Both bedrooms and the laundry are upstairs. The open living area and a private courtyard are on the ground floor.',
    inside: 'Upstairs laundry and an open kitchen',
    outside: 'Private courtyard and attached garage',
  },
  {
    id: 'lantern-court',
    name: 'Lantern Court',
    city: 'Branson',
    zip: '65616',
    price: 189000,
    beds: 2,
    baths: 1,
    area: 990,
    land: 0,
    garage: 0,
    year: 2009,
    img: 'home-5',
    type: 2,
    flags: [1, 4],
    x: 56,
    y: 86,
    hoa: 165,
    copy: 'This ground-floor condo opens to a shaded patio. The second bedroom could serve as a study. Ask what the condo dues cover and whether the association allows rentals.',
    inside: 'Large windows and built-in storage',
    outside: 'Shaded patio and shared grounds',
  },
  {
    id: 'stone-hollow',
    name: 'Stone Hollow',
    city: 'Springfield',
    zip: '65804',
    price: 895000,
    beds: 5,
    baths: 4,
    area: 4200,
    land: 4.5,
    garage: 3,
    year: 2025,
    img: 'ozarks',
    type: 0,
    flags: [0],
    x: 75,
    y: 43,
    hoa: 0,
    copy: 'The two-story living room pairs timber and limestone with tall windows. You can see the woods from the entry. A guest suite and a separate workshop sit off the garage.',
    inside: 'Double-height windows, fireplace and guest suite',
    outside: 'Stone steps, lit walkway and wooded acreage',
  },
]
export type Home = (typeof homes)[number]
export const photo = (h: Home) => '/assets/' + h.img + (h.img === 'ozarks' ? '.webp' : '.jpg')
export const cities = Array.from(new Set(homes.map((h) => h.city))).sort()
export function matches(h: Home, q: URLSearchParams) {
  const term = q.get('q')?.toLowerCase().trim() || ''
  const min = (s: string) => Number(q.get(s)) || 0
  return (
    (h.city + ' ' + h.zip + ' ' + h.name).toLowerCase().includes(term) &&
    (!q.get('range') || priceBand(h.price) === q.get('range')) &&
    h.price >= min('min') &&
    (!q.get('max') || h.price <= min('max')) &&
    h.beds >= min('beds') &&
    h.baths >= min('baths') &&
    h.area >= min('area') &&
    h.land >= min('land') &&
    h.garage >= min('garage') &&
    (!q.get('type') || types[h.type] === q.get('type')) &&
    flags.every((_, i) => !q.has('f' + i) || h.flags.includes(i))
  )
}
