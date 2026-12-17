import { homes, photo, base } from './data.ts'
import { articles } from './editorial.ts'

const sections: Record<string, [string, string, string?]> = {
  '/': [
    'Southwest Missouri Real Estate',
    'Search sample homes in Springfield, Nixa, Ozark and nearby communities. Compare monthly costs and plan your next step with Russ at The Agency Real Estate.',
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
    'Prepare for a pricing conversation with Russ. Share your home’s condition, recent work and preferred sale date.',
    'kitchen.jpg',
  ],
  '/sold': [
    'Sold Homes Portfolio Preview',
    'See how Russ at The Agency Real Estate could present a sold home. All properties in the preview are illustrative.',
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
    'Meet Russ at The Agency Real Estate and find his contact information in Southwest Missouri.',
  ],
  '/insights': [
    'Springfield, MO Housing Market and Home Prices',
    'Follow Springfield metro home price trends and local home values with sources, dates and guides to buying and selling.',
    'home-3.jpg',
  ],
  '/contact': [
    'Contact Russ at The Agency Real Estate',
    'Call Russ at 417-501-5311 for questions about buying, selling or investing in Southwest Missouri.',
  ],
  '/plan': [
    'Build a Home Buying Plan',
    'Answer seven questions to compare example properties and monthly payment options. No email required.',
    'home-2.jpg',
  ],
  '/valuation': [
    'Prepare for a Missouri Home Pricing Review',
    'Describe property features and improvements to prepare for a comparable sales review with Russ.',
    'kitchen.jpg',
  ],
  '/saved': ['Saved Homes', 'Revisit your favorite example homes on this device.'],
  '/privacy': ['Privacy', 'How this preview handles saved homes, calculators and sample requests.'],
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
        : ['Page unavailable', 'Russ at The Agency Real Estate', undefined])
  const url = base + path
  const image = base + (home ? photo(home) : article?.image || '/assets/' + (img || 'ozarks.webp'))
  const title = name + ' | Russ at The Agency Real Estate'
  return { name, url, title, description, image, article: !!article }
}
