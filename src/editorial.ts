import { moreGuides } from './guides.ts'
export const researchedAt = '2026-12-17'

export const programs = [
  {
    id: 'conventional',
    title: 'Conventional',
    summary:
      'A familiar starting point for home financing, with options for different down payments and loan terms.',
    goodToKnow:
      'Conventional loans are not insured by a specific government loan program. Mortgage insurance is typically required with less than 20% down. Your lender can explain the costs and requirements for your situation.',
    source: 'https://www.consumerfinance.gov/owning-a-home/conventional-loans/',
    sourceLabel: 'CFPB · Conventional loans',
  },
  {
    id: 'fha',
    title: 'FHA',
    summary:
      'Government-insured financing that can offer a lower down payment and more flexible credit requirements.',
    goodToKnow:
      'Some eligible borrowers can put as little as 3.5% down. FHA loans require mortgage insurance and have loan limits that vary by county. Compare the full cost with conventional options before choosing.',
    source: 'https://www.consumerfinance.gov/owning-a-home/fha-loans/',
    sourceLabel: 'CFPB · FHA loans',
  },
  {
    id: 'va',
    title: 'VA',
    summary:
      'A home financing benefit for eligible Veterans, service members, and certain surviving spouses.',
    goodToKnow:
      'VA purchase loans often allow no down payment and do not require monthly mortgage insurance. Eligibility, lender approval, occupancy rules, and appraisal requirements apply. Ask about the VA funding fee and possible exemptions.',
    source: 'https://www.va.gov/housing-assistance/home-loans/loan-types/purchase-loan/',
    sourceLabel: 'VA · Purchase loan benefits and eligibility',
  },
  {
    id: 'usda',
    title: 'USDA',
    summary:
      'Financing for eligible primary residences in qualifying rural areas, including some communities beyond the city.',
    goodToKnow:
      'The USDA Guaranteed program can offer 100% financing for eligible borrowers. Both household income and the property location matter. No down payment does not mean no closing costs; ask a participating lender for the complete estimate.',
    source:
      'https://www.rd.usda.gov/programs-services/single-family-housing-programs/single-family-housing-guaranteed-loan-program',
    sourceLabel: 'USDA · Single Family Housing Guaranteed Loan Program',
  },
  {
    id: 'jumbo',
    title: 'Jumbo',
    summary: 'An option when the amount you need to borrow exceeds the applicable conforming loan limit.',
    goodToKnow:
      'Jumbo lending requirements and pricing vary by lender. Compare down payment, available cash reserves, closing costs, and payment terms. Confirm the current loan limit for the property location with your lender.',
    source: 'https://www.consumerfinance.gov/owning-a-home/conventional-loans/',
    sourceLabel: 'CFPB · Conventional and jumbo loans',
  },
  {
    id: 'assistance',
    title: 'Missouri buyer assistance',
    summary:
      'Explore Missouri Housing Development Commission programs that may help eligible buyers with upfront costs.',
    goodToKnow:
      'MHDC offers First Place and Next Step through certified lenders. Eligibility and assistance terms vary. Ask whether assistance must be repaid and how it changes your rate, monthly payment, and total cost.',
    source: 'https://www.mhdc.com/services/homebuyer-programs/',
    sourceLabel: 'MHDC · Missouri homebuyer programs',
  },
  {
    id: 'investment',
    title: 'Investment property',
    summary:
      'Financing for a property you plan to rent out requires a different conversation from financing your own home.',
    goodToKnow:
      'Some conventional programs support one- to four-unit investment properties. Tell your lender how the property will be used and ask about down payment, reserves, rental-income documentation, and property restrictions.',
    source:
      'https://sf.freddiemac.com/working-with-us/origination-underwriting/mortgage-products/investment-property-mortgages',
    sourceLabel: 'Freddie Mac · Investment Property Mortgages',
  },
]

export const articles = [
  {
    id: 'payment-beyond-the-rate',
    title: 'What goes into a monthly mortgage payment?',
    category: 'Financing',
    excerpt:
      'A comfortable home budget starts with the whole payment. Here is what to include before you fall in love with a price.',
    image: '/assets/interior.jpg',
    readTime: '2 min read',
    sections: [
      {
        heading: 'Start with the whole monthly cost',
        text: 'Principal and interest are only part of the picture. Property taxes, homeowners insurance, and any mortgage insurance can add to the payment. Association dues may be paid separately. When you compare homes, use realistic estimates for each address, then leave room in your monthly budget for utilities, routine maintenance, and unexpected repairs.',
      },
      {
        heading: 'Understand what the rate leaves out',
        text: 'The interest rate describes the cost of borrowing before certain fees. APR includes the rate and additional borrowing charges, so it offers a broader comparison. Neither number alone tells you whether a loan fits your plans. A lower rate can come with points paid upfront; ask how much cash that requires and how long the monthly savings would take to recover that cost.',
      },
      {
        heading: 'Check what could change',
        text: 'A fixed interest rate does not freeze taxes or insurance premiums. An adjustable rate can also change the principal and interest payment. Read the projected payments on the Loan Estimate and ask the lender which amounts can change, when they can change, and what payment to plan for. Use a calculator to explore scenarios, then replace its assumptions with a lender estimate and property-specific numbers.',
      },
    ],
    sources: [
      {
        label: 'CFPB · What is included in a mortgage payment?',
        url: 'https://www.consumerfinance.gov/ask-cfpb/on-a-mortgage-whats-the-difference-between-my-principal-and-interest-payment-and-my-total-monthly-payment-en-1941/',
      },
      {
        label: 'CFPB · Interest rate and APR',
        url: 'https://www.consumerfinance.gov/ask-cfpb/what-is-the-difference-between-a-mortgage-interest-rate-and-an-apr-en-135/',
      },
      {
        label: 'CFPB · What costs come with a mortgage?',
        url: 'https://www.consumerfinance.gov/ask-cfpb/what-costs-come-with-taking-out-a-mortgage-en-153/',
      },
    ],
  },
  {
    id: 'first-home-cash-costs',
    title: 'How much cash do you need to buy a home in Missouri?',
    category: 'Buying',
    excerpt:
      'A practical way to organize the money you may need before closing, at the table, and after move-in.',
    image: '/assets/home-2.jpg',
    readTime: '2 min read',
    sections: [
      {
        heading: 'Before closing',
        text: 'Build a simple timeline of expenses. An earnest money deposit, inspection, and appraisal may be due before closing day. Earnest money can usually be credited toward your down payment or closing costs when the purchase closes; it is not necessarily an additional charge on top of those amounts. Ask your agent and lender when each payment is due and who receives it.',
      },
      {
        heading: 'At the closing table',
        text: 'Your cash to close combines more than the down payment. It can include lender and title charges, prepaid insurance or interest, and the initial deposit into an escrow account, reduced by applicable deposits and credits. The Loan Estimate organizes these costs. Review it early, then compare the Closing Disclosure with your latest estimate and ask about anything you do not recognize.',
      },
      {
        heading: 'After the keys',
        text: 'Keep part of your savings available for the move and the first months of ownership. Utility setup, moving help, essential furniture, and a repair reserve belong in the plan. Ask about assistance programs before assuming you must use every dollar for a down payment. If assistance is available, have the lender explain repayment terms and its effect on the full loan cost.',
      },
    ],
    sources: [
      {
        label: 'Freddie Mac · Budgeting for upfront homebuying costs',
        url: 'https://myhome.freddiemac.com/blog/homebuying/budgeting-upfront-homebuying-costs',
      },
      {
        label: 'CFPB · Loan Estimate explainer',
        url: 'https://www.consumerfinance.gov/owning-a-home/loan-estimate/',
      },
      {
        label: 'MHDC · Missouri homebuyer programs',
        url: 'https://www.mhdc.com/services/homebuyer-programs/',
      },
    ],
  },
  {
    id: 'buying-acreage',
    title: 'What to check before buying acreage in Missouri',
    category: 'Land & acreage',
    excerpt:
      'Buying acreage means understanding the land, access, water, and wastewater systems as well as the home.',
    image: '/assets/hero.jpg',
    readTime: '3 min read',
    sections: [
      {
        heading: 'Put your plans on paper',
        text: 'Begin with how you want to use the property: a residence, garden, workshop, animals, or a future building. Make those plans part of your questions for the agent, lender, and local planning office. Ask the title professional or surveyor to help you understand boundaries, recorded access, easements, and restrictions. A fence line or an online parcel outline is a starting point for questions, not proof that a use or boundary is approved.',
      },
      {
        heading: 'Understand the systems beneath the scenery',
        text: 'If the home has a private well, request records and discuss testing and condition with qualified professionals. The owner is responsible for ongoing well care. For septic or lagoon systems, ask about the system type, service history, and a licensed inspection. Missouri requirements can differ by county, and soil and site conditions affect wastewater options. Check locally before assuming an existing system can serve an addition or a new home.',
      },
      {
        heading: 'Check the practical details early',
        text: 'Use FEMA flood information as one part of your review and ask your insurer about coverage and cost for the specific property. Confirm power, internet availability, road maintenance arrangements, and any extension costs directly with the relevant providers. Share unusual acreage, outbuildings, or agricultural uses with your lender early. Keep a written list of unanswered questions and resolve the important ones during the purchase contract’s review period with the appropriate professionals.',
      },
    ],
    sources: [
      {
        label: 'Missouri DNR · Well protection and maintenance',
        url: 'https://dnr.mo.gov/land-geology/businesses-landowners-permittees/wells-drilling/protection-maintenance',
      },
      {
        label: 'Missouri DHSS · Onsite wastewater questions',
        url: 'https://health.mo.gov/business-professionals/onsite-wastewater-treatment/frequently-asked-questions',
      },
      {
        label: 'FEMA · Finding official flood maps',
        url: 'https://emilms.fema.gov/is_0273/groups/173.html',
      },
      {
        label: 'CFPB · Loans for properties with unusual features',
        url: 'https://www.consumerfinance.gov/owning-a-home/conventional-loans/',
      },
    ],
  },
  {
    id: 'prepare-to-sell',
    title: 'How to prepare your home for listing photos',
    category: 'Selling',
    excerpt:
      'Thoughtful preparation helps buyers see the space clearly. Start with a focused plan before spending on improvements.',
    image: '/assets/home-1.jpg',
    readTime: '2 min read',
    sections: [
      {
        heading: 'Start with a walk-through',
        text: 'Walk through your home and make a preparation list. Begin with cleaning, small maintenance issues, and the entrance buyers will see first. Working lights and a cared-for yard help the visit feel welcoming. Set a budget and ask your agent which items deserve attention before starting larger projects.',
      },
      {
        heading: 'Help the rooms speak for themselves',
        text: 'Clear counters and walkways, reduce excess furniture, and organize storage so buyers can understand the space. Removing some photographs and collections can help visitors imagine their own home here. Arrange furniture around a clear purpose for each room and use consistent, comfortable lighting.',
      },
      {
        heading: 'Make the plan manageable',
        text: 'Finish preparation before photography so the listing reflects the home buyers will visit. Create a quick showing routine for surfaces, dishes, lighting, and outdoor areas. Keep the priorities realistic: the goal is a clean, welcoming presentation that suits the property and your budget. Preparation can improve how a home presents, but it does not guarantee a price or a sale timeline.',
      },
    ],
    sources: [
      {
        label: 'Freddie Mac · Preparing your home to sell',
        url: 'https://myhome.freddiemac.com/selling/preparing-to-sell-your-home',
      },
    ],
  },
  {
    id: 'compare-financing',
    title: 'How to compare two mortgage offers',
    category: 'Financing',
    excerpt:
      'Use the same assumptions, read the complete estimate, and ask questions that make each offer easier to understand.',
    image: '/assets/home-3.jpg',
    readTime: '2 min read',
    sections: [
      {
        heading: 'Give each lender the same starting point',
        text: 'For a useful comparison, ask lenders to quote the same purchase price, down payment, loan amount, and loan term. Be clear about your intended occupancy and the property type. If one lender suggests another program, ask for an estimate for that option as well. Comparing a different down payment or term without noticing it can make an offer appear cheaper than it is.',
      },
      {
        heading: 'Compare cash, payment, and borrowing costs',
        text: 'Put the Loan Estimates beside each other. Review the rate and lock status, principal and interest, mortgage insurance, upfront lender charges, points or credits, and estimated cash to close. Check that tax and insurance assumptions are consistent. APR helps compare borrowing costs, but examine the loan features too, especially when one offer has a fixed rate and another has an adjustable rate.',
      },
      {
        heading: 'Ask for the explanation in plain language',
        text: 'Useful questions include: What am I paying to obtain this rate? Which costs can change? Does this loan fit how long I expect to own the home? Can you show an option with different points or credits? A Loan Estimate is not a final loan approval. Take time to understand the differences, request corrections, and consider a HUD-certified housing counselor if you want help reviewing the offers.',
      },
    ],
    sources: [
      {
        label: 'CFPB · Request and review multiple Loan Estimates',
        url: 'https://www.consumerfinance.gov/owning-a-home/compare/request-and-review-multiple-loan-estimates/',
      },
      {
        label: 'CFPB · Fine-tune your loan offers',
        url: 'https://www.consumerfinance.gov/owning-a-home/compare/fine-tune-loan-offers/',
      },
      {
        label: 'CFPB · Interest rate and APR',
        url: 'https://www.consumerfinance.gov/ask-cfpb/what-is-the-difference-between-a-mortgage-interest-rate-and-an-apr-en-135/',
      },
    ],
  },
  ...moreGuides,
]
