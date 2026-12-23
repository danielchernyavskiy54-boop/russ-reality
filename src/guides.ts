import { money } from './data.ts'
import { defaults, estimate, paymentBreakdown } from './math.ts'
import snapshot from './market.json' with { type: 'json' }
import { formatDay, type Survey, withRate, surveyUrl } from './rates.ts'

const costs = {
  label: 'CFPB · Planning a down payment',
  url: 'https://www.consumerfinance.gov/owning-a-home/prepare/determine-your-down-payment/',
}
const prep = {
  label: 'CFPB · Exploring loan choices',
  url: 'https://www.consumerfinance.gov/owning-a-home/explore/',
}
const assistance = {
  label: 'Missouri Housing Development Commission · Homebuyer programs',
  url: 'https://www.mhdc.com/services/homebuyer-programs/',
}
const contract = {
  label: 'National Association of REALTORS® · Contract contingencies',
  url: 'https://www.nar.realtor/the-facts/consumer-guide-real-estate-contract-contingencies',
}
const market = {
  label: 'Greater Springfield Board of REALTORS® · County market reports',
  url: 'https://gsbor.com/market-statistics/',
}
type Source = typeof costs
function guide(
  id: string,
  title: string,
  category: string,
  excerpt: string,
  image: string,
  sections: [string, string][],
  sources: Source[],
) {
  return {
    id,
    title,
    category,
    excerpt,
    image: '/assets/' + image + '.jpg',
    readTime:
      sections
        .map(([, text]) => text)
        .join(' ')
        .split(/\s+/).length > 200
        ? '2 min read'
        : '1 min read',
    sections: sections.map(([heading, text]) => ({ heading, text })),
    sources,
  }
}
export function paymentGuide(survey: Survey) {
  const terms = withRate(defaults, survey)
  const example = estimate(terms)
  const parts = paymentBreakdown(example)
  return guide(
    '250k-monthly-payment',
    'What does a $250,000 home cost per month?',
    'Financing',
    'See what you’d pay upfront, what you’d borrow and how taxes and insurance affect the monthly total.',
    'home-3',
    [
      [
        'What you pay upfront',
        `A ${defaults.percent}% down payment means you pay ${money(example.down)} of the price yourself and borrow ${money(example.loan)}. Allow another ${defaults.closing}% of the price for closing costs. Together, that’s about ${money(example.cash)} upfront, before deposits, credits or other adjustments.`,
      ],
      [
        'What you pay each month',
        `On ${formatDay(survey.date)}, Freddie Mac’s U.S. average was ${terms.rate}% for a ${terms.years}-year fixed loan. At that rate, about ${money(parts.pi)} goes toward repaying the loan and paying interest each month. Add ${money(parts.tax)} for property tax, ${money(parts.insurance)} for home insurance and ${money(parts.mi)} for mortgage insurance. That’s ${money(example.monthly)} a month. This example assumes no homeowners association dues.`,
      ],
      [
        'Try it for a home you like',
        'Replace the calculator’s estimates with the home’s tax bill, an insurance quote and the interest rate your lender offers. Leave room in your budget for utilities, repairs and upkeep.',
      ],
    ],
    [
      { label: 'Freddie Mac · Weekly U.S. mortgage rates', url: surveyUrl },
      costs,
      {
        label: 'CFPB · Monthly home costs',
        url: 'https://www.consumerfinance.gov/owning-a-home/prepare/figure-out-how-much-you-want-to-spend/',
      },
      {
        label: 'Greene County · Property tax levies',
        url: 'https://greenecountymo.gov/county_clerk/tax/levy.php',
      },
      {
        label: 'Missouri · Home insurance questions',
        url: 'https://insurance.mo.gov/consumer-faqs/homeowners-insurance-faqs',
      },
      {
        label: 'Freddie Mac · Mortgage insurance',
        url: 'https://myhome.freddiemac.com/buying/breaking-down-pmi',
      },
    ],
  )
}

export const citiesForGuides = ['Springfield', 'Nixa', 'Ozark']
export const moreGuides = [
  guide(
    'low-down-payment',
    'Can you buy with a small down payment?',
    'Financing',
    'A smaller down payment can leave more for moving and repairs. It also means borrowing more.',
    'interior',
    [
      [
        'Compare the same home',
        'On a $250,000 home, 5% down is $12,500. At 10%, it’s $25,000. With the smaller down payment, you keep $12,500 in savings and borrow that much more.',
      ],
      [
        'Ask for two written estimates',
        'Ask a lender to use the same address and loan length for both offers. Compare the cash due at closing, monthly payment, interest rate and total cost of borrowing. Check whether either loan requires mortgage insurance and what it costs.',
      ],
      [
        'Explore help in Missouri',
        'Ask a lender certified by the Missouri Housing Development Commission about First Place and Next Step. How much less would you need upfront? Would your monthly payment change?',
      ],
    ],
    [costs, assistance],
  ),
  guide(
    'missouri-down-payment',
    'How does Missouri down payment assistance work?',
    'Buying',
    'First Place and Next Step can lower what you bring to closing in Missouri. Ask for two estimates to see what the help would cost over time.',
    'home-2',
    [
      [
        'First Place or Next Step?',
        'First Place helps first-time buyers and qualifying veterans. If you’ve owned a home before or earn too much for First Place, ask about Next Step. A lender certified by the Missouri Housing Development Commission (MHDC) can check both programs for your household and the county where you want to buy.',
      ],
      [
        'Compare offers with and without help',
        'Give the lender one price and one address. Ask for a written estimate with assistance and another without it. Circle “Cash to Close” on both. That difference is what you could keep in savings today. Now compare the total monthly payments, including insurance and taxes.',
      ],
      [
        'What if you move sooner than planned?',
        'MHDC cash assistance comes as a second loan. Ask the lender to write down when it can be forgiven and what you’d owe if you sold, moved out or refinanced early. If you plan to move in five years, ask to see the balance at that point.',
      ],
      [
        'Check the timing',
        'Before you agree to a closing date, ask how long approval takes. Wait for the lender to confirm funds are available before you count on them.',
      ],
    ],
    [
      { label: 'MHDC · First Place', url: 'https://mhdc.com/services/homebuyer-programs/first-place/' },
      { label: 'MHDC · Next Step', url: 'https://mhdc.com/services/homebuyer-programs/next-step/' },
      {
        label: 'MHDC · Program manuals and repayment terms',
        url: 'https://mhdc.com/services/lender-resources/',
      },
      { label: 'MHDC · Certified lender search', url: 'https://lenders.mhdc.com/' },
    ],
  ),
  paymentGuide(snapshot.pmms),
  guide(
    'after-preapproval',
    'What happens after mortgage preapproval?',
    'Buying',
    'A preapproval tells you what a lender may let you borrow. You still get to decide what you’re comfortable spending.',
    'home-1',
    [
      [
        'Read the letter',
        'Check when the letter expires and which documents the lender still needs. Final approval comes later. Ask what could change your rate or the amount you can borrow.',
      ],
      [
        'Choose your own limit',
        'Ask what the monthly payment would be with taxes and insurance included. Decide how much you want left in savings after closing and moving. Use both amounts to narrow your search.',
      ],
      [
        'When you find a home',
        'Give the lender the address so they can refine the estimate. Ask Russ what similar homes sold for and when offers are due. If the seller accepts, check your inspection and financing deadlines and compare written loan offers.',
      ],
    ],
    [
      prep,
      {
        label: 'CFPB · Get a preapproval letter',
        url: 'https://www.consumerfinance.gov/owning-a-home/explore/get-a-preapproval-letter/',
      },
    ],
  ),
  guide(
    'agent-fees',
    'Who pays my real estate agent?',
    'Buying',
    'Before you tour with an agent, agree on the services, the fee and who will pay it.',
    'kitchen',
    [
      [
        'Read the buyer agreement',
        'Ask who the agent represents, what they’ll do for you and when payment is due. Fees are negotiable. Review the written agreement together before you tour.',
      ],
      [
        'What if the seller pays part of the fee?',
        'In Missouri, the seller or the seller’s brokerage may agree to cover some or all of your agent’s fee. Ask how much you would owe under your agreement if they pay only part of it or nothing at all.',
      ],
      [
        'Get the terms in writing',
        'Check your agreement before you make an offer. A home’s online listing alone can’t tell you whether the seller will cover your agent’s fee. Get any contribution in writing.',
      ],
    ],
    [
      {
        label: 'Missouri · Broker compensation',
        url: 'https://revisor.mo.gov/main/OneSection.aspx?section=339.800',
      },
      {
        label: 'Missouri · Written agreements',
        url: 'https://revisor.mo.gov/main/OneSection.aspx?section=339.780',
      },
      {
        label: 'NAR · Written buyer agreements',
        url: 'https://www.nar.realtor/the-facts/consumer-guide-to-written-buyer-agreements',
      },
    ],
  ),
  guide(
    'before-an-offer',
    'What should I check before making an offer?',
    'Buying',
    'Look for repairs, check the monthly costs and find out what happens if the inspection uncovers a problem.',
    'hero',
    [
      [
        'On the tour',
        'Look for water stains around windows and under sinks. Ask how old the roof, furnace and air conditioner are, what’s been repaired and which appliances stay. A professional inspection can uncover problems you can’t see on a tour.',
      ],
      [
        'Check the price and monthly costs',
        'Ask what similar homes nearby sold for. Check the tax bill, get an insurance quote and ask about association dues. If a repair could change your offer, get an estimate first.',
      ],
      [
        'Know your deadlines',
        'A contingency is a condition in your contract. Ask what your options are if a loan falls through or an inspection reveals a problem. Check when you must act and what happens to your deposit before you sign.',
      ],
    ],
    [
      contract,
      {
        label: 'CFPB · Inspection and closing',
        url: 'https://www.consumerfinance.gov/owning-a-home/close/',
      },
    ],
  ),
  guide(
    'buy-and-sell',
    'How do I buy a home while selling mine?',
    'Selling',
    'Start with the date you need the new keys and the money you expect to have from your sale.',
    'interior',
    [
      [
        'Work backward from moving day',
        'Mark when you must move out and when you can move in. If there’s a gap, check what storage and a temporary place to stay would cost.',
      ],
      [
        'Estimate what you’ll keep',
        'Ask Russ for a likely sale price and your lender for the amount needed to pay off your mortgage. Subtract that payoff, selling costs and any repairs. What’s left could go toward your next home.',
      ],
      [
        'Plan for a delay',
        'Ask your lender whether you could afford both payments if the sale took longer. Ask your agent about making the purchase depend on selling your current home. Review the dates and conditions before you sign.',
      ],
    ],
    [contract, prep],
  ),
  guide(
    'springfield-buyer-guide',
    'Buying a home in Springfield, Missouri',
    'Local guides',
    'Use the street address to check Springfield city limits, look up the Greene County tax bill and see which down payment programs to ask about.',
    'home-2',
    [
      [
        'Is the house inside Springfield city limits?',
        'A Springfield mailing address alone doesn’t answer that. Find the home on the city’s boundary map. Confirm which office handles permits and which utilities serve the address. If two homes are close together but on different sides of the line, check both.',
      ],
      [
        'What was the last tax bill?',
        'For a home in Greene County, open “Statements & Receipts” on the county collector’s site. Check that the parcel and tax year match the property you toured. In the mortgage calculator, tap the property tax amount, choose Yearly and enter the full bill. If it only covers a vacant lot, ask for an estimate that includes the finished home.',
      ],
      [
        'Could this address qualify for down payment help?',
        'Restore SGF limits its program to specific parts of Springfield. Check the program map, then ask whether applications are open and money is available for your closing date. If the address falls outside the boundary, ask a lender about statewide Missouri programs.',
      ],
      [
        'Compare similar homes',
        'If two houses on the same street cost about the same, ask when each roof was replaced and whether the basement is finished. Get an insurance quote for each address. The home with the lower price can still cost more each month.',
      ],
      [
        'What did nearby homes sell for?',
        'In November 2026, the median home sale price in Greene County was $273,500. Half sold for more and half for less. To judge a Springfield asking price, start with nearby sales of homes in similar condition and of similar size.',
      ],
    ],
    [
      market,
      {
        label: 'City of Springfield · Maps and local data',
        url: 'https://maps.springfieldmo.gov/About.html',
      },
      {
        label: 'Greene County Collector · Tax statements and receipts',
        url: 'https://greenecountymo.gov/collector/',
      },
      {
        label: 'Restore SGF · Program map and application status',
        url: 'https://www.restoresgf.com/downpayment',
      },
    ],
  ),
  guide(
    'nixa-buyer-guide',
    'Buying a home in Nixa, Missouri',
    'Local guides',
    'Compare a year of Nixa utility bills, check permits for a deck or pool and ask about neighborhood dues before you make an offer.',
    'home-3',
    [
      [
        'Ask for a year of bills',
        'Nixa Utilities provides electric, water and sewer service. Ask which services the home uses and request a year of bills from the seller with account details covered. Add the bills and divide by 12 for a monthly average. Keep the highest bill next to it so you can see how much room you’ll need in a busy month.',
      ],
      [
        'What does the pool cost to run?',
        'Look at summer water and electric use. Was the pool open? Were the sprinklers running? Compare usage with the city’s current rates. A low bill from a month when the house stood empty can make a home look cheaper to run than it is.',
      ],
      [
        'Check additions before you count on them',
        'For a deck, shed, pool or storm shelter inside Nixa, ask the city which permits and inspections applied when it was built. Request a copy of the final inspection from the seller. If you’re planning a new fence, check the survey and any neighborhood rules first.',
      ],
      [
        'Check the lot and shared costs',
        'Ask who maintains the common areas and what the dues cover. If you pay once a year, divide that amount by 12 before you enter monthly association dues in the mortgage calculator. Budget separately for utilities.',
      ],
      [
        'Compare prices in Nixa',
        'Christian County’s median home sale price was $352,500 in November 2026. That’s the midpoint of sales across the county, including homes outside Nixa. Ask Russ what nearby homes on similar lots sold for.',
      ],
    ],
    [
      market,
      { label: 'City of Nixa · Utility rates', url: 'https://www.nixa.com/utility-rates/' },
      {
        label: 'City of Nixa · Building permits and inspections',
        url: 'https://www.nixa.com/building-permits/',
      },
    ],
  ),
  guide(
    'ozark-buyer-guide',
    'Buying a home in Ozark, Missouri',
    'Local guides',
    'Check Ozark permit records, compare homes with finished basements and find out which utilities you’ll need to set up before closing.',
    'home-1',
    [
      [
        'Did the seller add a garage, deck or pool?',
        'The City of Ozark lists detached garages, pools and deck additions or replacements among the projects it permits. Ask when the work was done. For a house inside city limits, check with Planning and Development about the permits and final inspections on file for that address.',
      ],
      [
        'Compare the space you’ll actually use',
        'Two homes can show the same total square footage even if one has most of its bedrooms downstairs. Ask how much space is finished above and below ground. Walk the basement after rain if you can. Ask about past leaks, drainage work and any warranties that transfer.',
      ],
      [
        'Who turns on the water?',
        'The Ozark Water Office handles new accounts for city water, sewer and trash. Check which services reach your address, the current homeowner deposit and when service can begin. Confirm electric service separately. If the house uses a private well or septic system, ask for water tests and service records before your inspection deadline.',
      ],
      [
        'Find similar homes in Ozark',
        'In November 2026, Christian County’s median home sale price was $352,500. That’s the midpoint for the whole county. For an Ozark address, ask Russ about recent sales with similar finished space, age and lot size.',
      ],
    ],
    [
      market,
      {
        label: 'City of Ozark · Residential permits',
        url: 'https://ozarkmissouri.com/115/Permits-Required-for-Residential-Propert',
      },
      {
        label: 'City of Ozark · New utility customers',
        url: 'https://ozarkmissouri.com/387/New-Customer-Information',
      },
    ],
  ),
]
