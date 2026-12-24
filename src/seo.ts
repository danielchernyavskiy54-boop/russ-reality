import { homes, photo, base } from './data.ts'
import { articles, publishedGuides } from './editorial.ts'

const sections: Record<string, [string, string, string?]> = {
  '/': [
    'Southwest Missouri Real Estate',
    'Compare sample homes in Springfield, Nixa and Ozark. Estimate your monthly payment or ask Russ what similar homes near you sold for.',
  ],
  '/buy': [
    'Homes for Sale in Southwest Missouri',
    'Browse sample homes by city, ZIP code, price or acreage. Compare monthly costs and ask Russ which similar homes are for sale.',
    'home-2.jpg',
  ],
  '/invest': [
    'Southwest Missouri Investment Properties',
    'Compare sample investment properties in Southwest Missouri. Estimate monthly costs and see which questions to ask before you buy.',
    'hero.jpg',
  ],
  '/sell': [
    'Missouri Home Sale Proceeds Calculator',
    'Selling in Southwest Missouri? Compare two offers and estimate what you’d keep after your mortgage payoff, repairs, fees and closing costs.',
    'home-3.jpg',
  ],
  '/sold': [
    'Sold Homes in Southwest Missouri',
    'Ask Russ about recent home sales in Southwest Missouri and how a home’s location, size and condition can affect the price.',
    'interior.jpg',
  ],
  '/financing': [
    'Missouri Mortgage Calculator with Taxes & Insurance',
    'Estimate your monthly payment and cash to close. Enter your own tax bill, insurance and HOA dues, then compare costs with and without Missouri assistance.',
    'kitchen.jpg',
  ],
  '/funding': [
    'Missouri Home Loans & Down Payment Assistance',
    'Compare FHA, VA, USDA and conventional loans. See how Missouri’s First Place and Next Step programs could help with a down payment or closing costs.',
    'interior.jpg',
  ],
  '/about': [
    'Ruslan “Russ” Prisyazhnyuk, Southwest Missouri Agent',
    'Meet Russ, a real estate agent with The Agency Real Estate. Learn how his experience owning rentals shapes his advice to buyers and sellers in Southwest Missouri.',
  ],
  '/insights': [
    'Southwest Missouri Buyer and Seller Guides',
    'Buying or selling near Springfield, Nixa or Ozark? Check local prices, compare mortgage offers and learn what to look for before you sign.',
    'home-3.jpg',
  ],
  '/contact': [
    'Contact Russ in Southwest Missouri',
    'Call Russ at 417-501-5311 or send a question about buying, selling or investing in Springfield, Nixa, Ozark and the surrounding area.',
  ],
  '/plan': [
    'Build a Home Buying Plan',
    'Enter your monthly budget and savings to estimate a home price. See sample homes that fit and three steps to take next. No email required.',
    'home-2.jpg',
  ],
  '/valuation': [
    'Prepare for a Missouri Home Pricing Review',
    'Tell us about your property, recent work and timing. Get a three-step selling plan and see what to bring to a pricing review with Russ.',
    'kitchen.jpg',
  ],
  '/saved': [
    'Compare Saved Homes',
    'Compare two homes saved in this browser. See the price, monthly costs, cash upfront and features side by side.',
  ],
  '/privacy': ['Privacy', 'See what stays in your browser and what Russ receives when you send a question.'],
  '/terms': [
    'Terms and copyright',
    'How to use sample homes, cost estimates and local data, and where to send a correction or copyright question.',
  ],
  '/admin': ['Office sign-in', 'Private workspace for Russ and the site administrator.'],
  '/credits': [
    'Image Credits',
    'Photo credits and information about the home illustrations in this preview.',
  ],
}
export const paths = [
  ...Object.keys(sections),
  ...homes.map((h) => '/homes/' + h.id),
  ...articles.map((a) => '/insights/' + a.id),
]
// New pages, sample listings and personal plans are excluded unless explicitly reviewed.
export const indexablePaths = [
  '/financing',
  '/funding',
  '/sell',
  '/about',
  '/contact',
  '/insights',
  ...Object.keys(publishedGuides).map((slug) => '/insights/' + slug),
]
export const siteRobots = 'User-agent: *\nAllow: /\nSitemap: ' + base + '/sitemap.xml\n'
export const privateRobots = 'noindex,nofollow,noarchive'
const liveDescriptions: Record<string, string> = {
  '/': 'Explore homes for sale in Springfield, Nixa, Ozark and across Southwest Missouri. Search the map, estimate your payment or talk with Russ about selling.',
  '/buy':
    'Search Southwest Missouri homes for sale by city, ZIP code or address. See photos, compare prices and ask Russ about a tour.',
  '/invest':
    'Find Southwest Missouri investment properties on the map. Compare prices, acreage and property details.',
  '/saved': 'View saved properties on this device and compare their prices and features.',
  '/plan':
    'Estimate a home price from your budget and savings. See properties that match your plan and your next steps.',
  '/terms':
    'How to use property listings, cost estimates and local data, and how to report a copyright issue.',
  '/credits': 'Sources and credits for illustrations, photography and property listings.',
}
export function metadata(path: string, preview = false, search = '', licensed = false) {
  const home = !licensed && homes.find((h) => path === '/homes/' + h.id)
  const article = articles.find((a) => path === '/insights/' + a.id)
  const canIndex =
    !preview &&
    indexablePaths.includes(path) &&
    paths.includes(path) &&
    !new URLSearchParams(search).has('home')
  const robots =
    preview || path === '/admin'
      ? privateRobots
      : canIndex
        ? 'index,follow,max-image-preview:large'
        : 'noindex,follow'
  const [name, summary, img] =
    (Object.hasOwn(sections, path) && sections[path]) ||
    (home
      ? [home.name + ' in ' + home.city + ', MO', 'Sample home. ' + home.copy.split('. ')[0] + '.', undefined]
      : article
        ? [article.title, article.excerpt, undefined]
        : ['Page unavailable', 'Russ Realty Group', undefined])
  const description = licensed && Object.hasOwn(liveDescriptions, path) ? liveDescriptions[path] : summary
  const url = base + path
  const image = base + (home ? photo(home) : article?.image || '/assets/' + (img || 'ozarks.webp'))
  const title = name + ' | Russ Realty Group'
  const info = { name, url, title, description, image, article: !!article }
  return { ...info, robots, json: canIndex ? structuredData(path, info) : null }
}

function structuredData(
  path: string,
  {
    name,
    url,
    description,
    image,
    article,
  }: { name: string; url: string; description: string; image: string; article: boolean },
) {
  const publisher = {
    '@type': 'Organization',
    '@id': base + '/about#organization',
    name: 'Russ Realty Group',
    url: base + '/about',
    telephone: '+14175015311',
    email: 'russ@yourpropertyagency.com',
  }
  const type =
    path === '/about'
      ? 'AboutPage'
      : path === '/contact'
        ? 'ContactPage'
        : path === '/insights'
          ? 'CollectionPage'
          : 'WebPage'
  return {
    '@context': 'https://schema.org',
    '@type': type,
    '@id': url + '#page',
    url,
    name,
    description,
    inLanguage: 'en-US',
    publisher,
    ...(path === '/about' || path === '/contact'
      ? {
          mainEntity: {
            '@type': 'Person',
            '@id': base + '/about#russ',
            name: 'Ruslan Prisyazhnyuk',
            alternateName: 'Russ',
            url: base + '/about',
            jobTitle: 'Real estate agent',
            worksFor: {
              '@type': 'Organization',
              name: 'The Agency Real Estate',
              url: 'https://yourpropertyagency.com/',
            },
          },
        }
      : {}),
    ...(article
      ? {
          mainEntity: {
            '@type': 'Article',
            '@id': url + '#article',
            mainEntityOfPage: { '@id': url + '#page' },
            headline: name,
            description,
            image,
            url,
            author: { '@id': publisher['@id'] },
            publisher: { '@id': publisher['@id'] },
          },
          breadcrumb: {
            '@type': 'BreadcrumbList',
            itemListElement: [
              { '@type': 'ListItem', position: 1, name: 'Buyer and seller guides', item: base + '/insights' },
              { '@type': 'ListItem', position: 2, name },
            ],
          },
        }
      : {}),
  }
}
