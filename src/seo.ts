import { homes, photo, base } from './data.ts'
import { articles } from './editorial.ts'

const sections: Record<string, [string, string, string?]> = {
  '/': [
    'Southwest Missouri Real Estate',
    'Search sample homes in Springfield, Nixa, Ozark and nearby communities. Compare monthly costs and plan your next step with Russ Realty Group.',
  ],
  '/buy': [
    'Homes for Sale in Southwest Missouri',
    'Search by city, ZIP code, price or acreage. Explore illustrative properties and estimate payments for each home.',
    'home-2.jpg',
  ],
  '/invest': [
    'Southwest Missouri Investment Properties',
    'Explore sample investment properties and compare expected monthly housing expenses.',
    'hero.jpg',
  ],
  '/sell': [
    'Selling a Home in Southwest Missouri',
    'Build a selling plan, estimate net proceeds and compare offers. Ask Russ to review nearby sales for your Southwest Missouri home.',
    'home-3.jpg',
  ],
  '/sold': [
    'Sold Homes Portfolio Preview',
    'See how Russ Realty Group could present a sold home. All properties in the preview are illustrative.',
    'interior.jpg',
  ],
  '/financing': [
    'Mortgage Calculator for Missouri Homebuyers',
    'Compare fixed loan terms, cash at closing and monthly costs including taxes, insurance and HOA fees.',
    'kitchen.jpg',
  ],
  '/funding': [
    'Missouri Down Payment Help for Homebuyers',
    'Explore Missouri First Place and Next Step assistance, local housing counseling and the costs of buying a first home.',
    'interior.jpg',
  ],
  '/about': [
    'Meet Russ in Southwest Missouri',
    'Learn about Russ Realty Group, its affiliation with The Agency Real Estate and how to reach Russ.',
  ],
  '/insights': [
    'Southwest Missouri Homebuyer Guides & Springfield Market',
    'Follow Springfield metro home price trends and local home values with sources, dates and guides to buying and selling.',
    'home-3.jpg',
  ],
  '/contact': [
    'Contact Russ Realty Group',
    'Call Russ at 417-501-5311 for questions about buying, selling or investing in Southwest Missouri.',
  ],
  '/plan': [
    'Build a Home Buying Plan',
    'Compare a monthly budget with upfront costs, see matching Southwest Missouri home examples and plan your next three steps. No email required.',
    'home-2.jpg',
  ],
  '/valuation': [
    'Prepare for a Missouri Home Pricing Review',
    'Plan a sale in three steps. Get a checklist based on your property, timing and priorities and prepare for a pricing review with Russ.',
    'kitchen.jpg',
  ],
  '/saved': [
    'Compare Saved Homes',
    'Compare two saved homes by monthly estimate, upfront costs, dues and features on this device.',
  ],
  '/privacy': ['Privacy', 'How this preview handles saved homes, calculators and email drafts.'],
  '/terms': ['Terms and copyright', 'Preview terms, property information and copyright concerns.'],
  '/admin': ['Office sign-in', 'Private preview workspace for Russ and the site administrator.'],
  '/credits': ['Image Credits', 'Sources for the illustrative home photography used in this preview.'],
}
export const paths = [
  ...Object.keys(sections),
  ...homes.map((h) => '/homes/' + h.id),
  ...articles.map((a) => '/insights/' + a.id),
]
export function metadata(path: string) {
  const home = homes.find((h) => path === '/homes/' + h.id)
  const article = articles.find((a) => path === '/insights/' + a.id)
  const [name, description, img] =
    sections[path] ||
    (home
      ? [
          home.name + ' in ' + home.city + ', MO',
          'Illustrative listing. ' + home.copy.split('. ')[0] + '.',
          undefined,
        ]
      : article
        ? [article.title, article.excerpt, undefined]
        : ['Page unavailable', 'Russ Realty Group', undefined])
  const url = base + path
  const image = base + (home ? photo(home) : article?.image || '/assets/' + (img || 'ozarks.webp'))
  const title = name + ' | Russ Realty Group'
  return { name, url, title, description, image, article: !!article }
}
