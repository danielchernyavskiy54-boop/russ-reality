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
    readTime: '1 min read',
    sections: sections.map(([heading, text]) => ({ heading, text })),
    sources,
  }
}
export const citiesForGuides = ['Springfield', 'Nixa', 'Ozark']
export const moreGuides = [
  guide(
    'low-down-payment',
    'Can you buy with a small down payment?',
    'Financing',
    'Compare two paths to the same home and see what changes when you keep more cash on hand.',
    'interior',
    [
      [
        'Start with the dollars',
        'On a $250,000 home, 5% down is $12,500. At 10%, it’s $25,000. The smaller down payment leaves $12,500 available for other costs but increases what you borrow.',
      ],
      [
        'Ask for two written estimates',
        'Use the same address and loan term. Compare upfront cash, monthly mortgage insurance, interest rate and total borrowing costs. Tell the lender what you need to keep for moving and emergency repairs.',
      ],
      [
        'Explore help in Missouri',
        'Ask a certified lender whether First Place or Next Step might fit. Find out how assistance would change both estimates.',
      ],
    ],
    [costs, assistance],
  ),
  guide(
    'missouri-down-payment',
    'How does Missouri down payment assistance work?',
    'Buying',
    'Ask a certified lender for two estimates, one with assistance and one without.',
    'home-2',
    [
      [
        'Start with the program',
        'The Missouri Housing Development Commission offers First Place and Next Step through certified lenders. Ask which programs are available for your household, purchase price and property location.',
      ],
      [
        'Compare the terms',
        'Write down how much cash each option requires at closing, the interest rate and the full monthly payment. Ask whether assistance creates a second loan and what happens if you refinance, sell or move.',
      ],
      [
        'Keep your offer realistic',
        'Ask how long approval could take before you set a closing date. Verify availability with the lender before counting assistance in your budget.',
      ],
    ],
    [assistance, { label: 'MHDC · Certified lender search', url: 'https://lenders.mhdc.com/' }],
  ),
  guide(
    '250k-monthly-payment',
    'What does a $250,000 home cost per month?',
    'Financing',
    'Follow a single example from the down payment to the full monthly estimate.',
    'home-3',
    [
      [
        'At closing',
        'At 5% down you would put $12,500 toward the price and borrow $237,500. With an illustrative 3% in closing costs, plan on about $20,000 upfront before adjustments, deposits or credits.',
      ],
      [
        'Each month',
        'At an example fixed 6.5% over 30 years, principal and interest come to about $1,501. Add $250 for taxes, $150 for home insurance and $110 for mortgage insurance. That brings the estimate to $2,011 per month with no HOA dues.',
      ],
      [
        'Replace the assumptions',
        'This is an illustration. Enter a lender’s rate and estimates for the specific property, then budget separately for utilities, repairs and maintenance.',
      ],
    ],
    [
      costs,
      {
        label: 'CFPB · Monthly home costs',
        url: 'https://www.consumerfinance.gov/owning-a-home/prepare/figure-out-how-much-you-want-to-spend/',
      },
    ],
  ),
  guide(
    'after-preapproval',
    'What happens after mortgage preapproval?',
    'Buying',
    'A preapproval letter is a starting point. Here’s what to confirm before you start making offers.',
    'home-1',
    [
      [
        'Read the letter',
        'Check the expiration date, assumptions and documents the lender still needs. A preapproval is conditional. Ask what could change the loan terms.',
      ],
      [
        'Choose your own limit',
        'Request a monthly estimate including taxes and insurance. Compare that figure with your budget and the cash you want left after moving. Set your search limit accordingly.',
      ],
      [
        'When you find a home',
        'Share the address with the lender. Ask Russ about recent comparable sales, offer deadlines and inspections. Compare lender estimates promptly if the seller accepts.',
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
    'Know what to ask about representation and compensation before touring homes.',
    'kitchen',
    [
      [
        'Start with the agreement',
        'Ask who the agent represents, which services are included, what you owe and when payment is due. Fees are negotiable. Read the written agreement with your agent before touring together.',
      ],
      [
        'Ask about the difference',
        'Missouri allows several sources of brokerage compensation. A seller or listing brokerage may agree to contribute. Ask how much you would owe under your agreement if that contribution is smaller than the agreed fee or is zero.',
      ],
      [
        'Get the terms in writing',
        'Confirm the arrangement before making an offer. A listing on a search page tells you about a property, not what the seller has agreed to pay your agent.',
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
    'A short checklist to take from your first tour to the offer conversation.',
    'hero',
    [
      [
        'On the tour',
        'Look around windows and below sinks for signs of water. Ask about the age of the roof and mechanical systems, past repairs and which appliances stay. Use a professional inspection for a closer assessment.',
      ],
      [
        'Compare the cost',
        'Ask for recent comparable sales, association dues, insurance quotes and tax information. Get a first repair estimate for anything that would change your offer.',
      ],
      [
        'Discuss the contract',
        'Ask what happens if financing falls through or an inspection uncovers a problem. Review deadlines, deposits and any contingencies with your agent before signing.',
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
    'Put both closing dates and the money moving between them on one timeline.',
    'interior',
    [
      [
        'Work backward from moving day',
        'Write down the latest day you can leave and the earliest day you can get the new keys. Price a backup plan for storage and a short stay if the dates move apart.',
      ],
      [
        'Estimate what you’ll keep',
        'Ask for a pricing review and a mortgage payoff figure. Subtract estimated selling costs, repairs and the payoff before treating any proceeds as money for your next home.',
      ],
      [
        'Compare the schedules',
        'Ask your lender what you can carry if your sale is delayed. Discuss a home-sale or closing contingency with your agent and review the deadlines before signing.',
      ],
    ],
    [contract, prep],
  ),
  guide(
    'springfield-buyer-guide',
    'Buying a home in Springfield, Missouri',
    'Local guides',
    'Check the address, compare nearby sales and budget for repairs before choosing a home.',
    'home-2',
    [
      [
        'Start with the map',
        'Use Springfield’s city map resources to check city boundaries and street connections. Confirm the utilities and services for the exact address. Drive the routes you expect to use most.',
      ],
      [
        'Compare similar homes',
        'A finished basement, garage or recent roof replacement can change how two homes compare. Ask for a list of updates with dates, then compare similar homes nearby.',
      ],
      [
        'A county reference point',
        'The November 2026 median residential sale price in Greene County was $273,500. That covers the county. For a particular Springfield home, ask for recent sales close by with similar size and condition.',
      ],
    ],
    [
      market,
      {
        label: 'City of Springfield · Maps and local data',
        url: 'https://maps.springfieldmo.gov/About.html',
      },
    ],
  ),
  guide(
    'nixa-buyer-guide',
    'Buying a home in Nixa, Missouri',
    'Local guides',
    'Estimate utilities and compare what’s included in the advertised price.',
    'home-3',
    [
      [
        'Ask for a year of bills',
        'For an address served by Nixa Utilities, compare the city’s electric, water and sewer rates with recent bills. Check summer usage, especially if the property has irrigation or a pool.',
      ],
      [
        'Compare lots and dues',
        'Walk the boundaries with a survey if available. Ask who maintains shared areas, whether there are association dues and whether a fence or workshop would require approval.',
      ],
      [
        'Start local',
        'Christian County’s median residential sale price was $352,500 in November 2026. The figure includes areas outside Nixa. Ask for comparable sales on similar lots before deciding what to offer.',
      ],
    ],
    [market, { label: 'City of Nixa · Utility rates', url: 'https://www.nixa.com/utility-rates/' }],
  ),
  guide(
    'ozark-buyer-guide',
    'Buying a home in Ozark, Missouri',
    'Local guides',
    'Look into renovations, building records and service connections before you make an offer.',
    'home-1',
    [
      [
        'Check what changed',
        'If a home has a finished basement or an addition, ask when it was completed and request permits and inspection records. For properties inside city limits, the Ozark Building Department can help identify which permits apply.',
      ],
      [
        'Confirm service',
        'Ask which providers handle water, sewer and trash. Check the city’s new customer instructions for a property with municipal service. For a private system, request maintenance and inspection records.',
      ],
      [
        'Compare the right properties',
        'The November 2026 median residential sale price across Christian County was $352,500. For an Ozark home, ask Russ to compare sales with similar finished space, age and lot size.',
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
