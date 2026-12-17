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
    copy: 'A wall of windows frames the trees beyond the living room. The kitchen opens onto a covered terrace, with a quiet main-floor suite tucked away from the gathering spaces.',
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
    copy: 'Tall windows bring morning light into the kitchen. A separate study near the entry makes space for work, and the upstairs loft opens off four bedrooms.',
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
    copy: 'A deep porch looks out over open ground. Inside, a single-level plan connects the kitchen, dining room and living area, while a mudroom keeps outdoor gear close to the garage.',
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
    copy: 'An old brick farmhouse with tall ceilings and original trim. The broad lot has room for a vegetable garden. A buyer would want to review the condition of the roof and mechanical systems.',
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
    copy: 'A two-story layout makes the most of a compact lot. Both bedrooms are upstairs, with an open living space and a private courtyard below.',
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
    copy: 'This ground-floor condo opens to a shaded patio. A flexible second bedroom doubles as a study. Ask to review the association budget, rental policy and common-area maintenance.',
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
    copy: 'Timber, limestone and glass frame a two-story living room. The entry opens toward the wooded grounds, with a guest suite and a separate workshop off the garage.',
    inside: 'Double-height windows, fireplace and guest suite',
    outside: 'Stone steps, lit walkway and wooded acreage',
  },
]
export type Home = (typeof homes)[number]
export const photo = (h: Home) => '/assets/' + h.img + (h.img === 'ozarks' ? '.webp' : '.jpg')
export const cities = Array.from(new Set(homes.map((h) => h.city))).sort()
export const sold = [
  {
    id: 'creekside',
    name: 'Creekside cottage',
    city: 'Ozark',
    type: 'House',
    image: '/assets/kitchen.jpg',
    description: 'A bright kitchen with a garden view, a breakfast bar and space for a dining table.',
  },
  {
    id: 'park-place',
    name: 'Park Place',
    city: 'Springfield',
    type: 'Condo',
    image: '/assets/interior.jpg',
    description: 'An open living room with floor-to-ceiling light and a quiet place to read.',
  },
  {
    id: 'west-gable',
    name: 'West Gable',
    city: 'Nixa',
    type: 'House',
    image: '/assets/home-3.jpg',
    description: 'A country house with a sheltered porch and open views across the lawn.',
  },
]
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
