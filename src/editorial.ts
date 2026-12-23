import { moreGuides } from './guides.ts'

// Only reviewed guides belong here. Each entry points to two useful next questions.
export const publishedGuides: Record<string, [string, string]> = {
  'payment-beyond-the-rate': ['250k-monthly-payment', 'compare-financing'],
  'first-home-cash-costs': ['missouri-down-payment', 'agent-fees'],
  'buying-acreage': ['before-an-offer', 'ozark-buyer-guide'],
  'prepare-to-sell': ['buy-and-sell', 'before-an-offer'],
  'compare-financing': ['payment-beyond-the-rate', 'after-preapproval'],
  'low-down-payment': ['missouri-down-payment', '250k-monthly-payment'],
  'missouri-down-payment': ['first-home-cash-costs', 'compare-financing'],
  '250k-monthly-payment': ['low-down-payment', 'payment-beyond-the-rate'],
  'after-preapproval': ['before-an-offer', 'compare-financing'],
  'agent-fees': ['first-home-cash-costs', 'before-an-offer'],
  'before-an-offer': ['agent-fees', 'after-preapproval'],
  'buy-and-sell': ['prepare-to-sell', 'first-home-cash-costs'],
  'springfield-buyer-guide': ['missouri-down-payment', 'before-an-offer'],
  'nixa-buyer-guide': ['ozark-buyer-guide', '250k-monthly-payment'],
  'ozark-buyer-guide': ['nixa-buyer-guide', 'buying-acreage'],
}

export const articles = [
  {
    id: 'payment-beyond-the-rate',
    title: 'What goes into a monthly mortgage payment?',
    category: 'Financing',
    excerpt:
      'A mortgage quote may leave out taxes, insurance or neighborhood dues. Here’s how to check the full monthly cost.',
    image: '/assets/interior.jpg',
    readTime: '2 min read',
    sections: [
      {
        heading: 'Where your monthly payment goes',
        text: 'Principal is the money you borrowed. Interest is what it costs to borrow it. Each loan payment covers interest and pays down some principal. Your lender may also collect property taxes and home insurance with the payment. Add mortgage insurance if your loan requires it, plus any homeowners association dues you pay separately. Leave room for utilities and repairs.',
      },
      {
        heading: 'Interest rate or APR?',
        text: 'Use the interest rate to calculate the loan payment. The annual percentage rate (APR) includes interest and some loan fees. It helps you compare similar loans. If a lender offers a lower rate in exchange for an upfront fee called points, ask how long the monthly savings would take to cover that fee.',
      },
      {
        heading: 'Will the payment stay the same?',
        text: 'Even with a fixed interest rate, your taxes and insurance can change. With an adjustable rate, the loan payment can change too. Look for “Projected Payments” on the lender’s Loan Estimate. Ask which costs can rise and when. Then try those amounts in the calculator.',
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
      'Some bills come before closing day. Here’s when you may need cash and how to avoid counting your deposit twice.',
    image: '/assets/home-2.jpg',
    readTime: '2 min read',
    sections: [
      {
        heading: 'Before closing',
        text: 'Earnest money is a deposit that shows the seller you’re serious about buying. It can usually count toward your down payment or closing costs if the sale goes through. Ask when it’s due and when you could get it back. You may also need to pay for the inspection and the lender’s appraisal of the home’s value before closing.',
      },
      {
        heading: 'On closing day',
        text: 'Look for “Cash to Close” on your Loan Estimate. That’s what the lender expects you’ll need to bring after deposits and credits. It can include your down payment, loan and title fees, interest, insurance and money set aside for future bills in an escrow account. Before you sign, compare it with the final amount on your Closing Disclosure.',
      },
      {
        heading: 'After you move in',
        text: 'Keep money for the move, utility setup and unexpected repairs. If the down payment would use up your savings, ask about assistance early. Find out how it affects your monthly payment and whether you would need to pay it back.',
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
      'Before you buy land for a home, workshop or animals, check how you’ll reach it, what’s allowed and where the water comes from.',
    image: '/assets/hero.jpg',
    readTime: '3 min read',
    sections: [
      {
        heading: 'Can you use the land as planned?',
        text: 'Tell the local planning office what you want to build or keep on the property. Ask a surveyor to confirm the boundaries, even if there’s a fence. Have the title company check your legal access to the road and any easements that let others use part of the land. Check recorded restrictions before relying on a map or a listing description.',
      },
      {
        heading: 'Check the well and septic system',
        text: 'If you buy a home with a private well, its upkeep is yours. Ask for test results and service records. Have a qualified professional check the water and the system. For a septic tank or lagoon, ask about inspections and local requirements. If you plan to add a bedroom or build a home, check whether the system can handle it.',
      },
      {
        heading: 'What will it cost to live there?',
        text: 'Ask who maintains the road, which internet service reaches the house and what it would cost to bring power to a new building. Check FEMA’s flood maps and get an insurance quote for the address. Tell your lender about acreage, outbuildings and farm use early. Resolve these questions before the deadlines in your contract.',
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
      'Walk through the house with your phone first. A quick photo can show you what a buyer will notice from the doorway.',
    image: '/assets/home-1.jpg',
    readTime: '2 min read',
    sections: [
      {
        heading: 'Start at the curb',
        text: 'Take a picture from the street, then another from the front door. Look for the easy fixes first. Clear the path, trim back shrubs, clean the entry and replace burned-out bulbs. Before you pay for a bigger project, ask Russ whether buyers are likely to notice the difference.',
      },
      {
        heading: 'Check the view from each doorway',
        text: 'In the kitchen, clear enough counter space to show where someone could cook. In the living room, open a path between the furniture. If a spare room doubles as an office, decide which use the photo should show. Put away personal papers and family photos before the camera comes out.',
      },
      {
        heading: 'Get ready for the first showing',
        text: 'Finish the work before photo day so buyers see the same home when they visit. Keep a short routine for showings. Clear the sink, wipe the counters, check the lights and walk the front path. Good photos can show the space clearly, but they can’t guarantee a price or a quick sale.',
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
      'The lowest rate can cost more upfront. Put both offers side by side to see what you’d pay now and each month.',
    image: '/assets/home-3.jpg',
    readTime: '2 min read',
    sections: [
      {
        heading: 'Ask for the same loan',
        text: 'Give each lender the same home price, down payment, loan amount and loan length. Tell them what kind of property it is and whether you’ll live there. Ask for written Loan Estimates on the same day. If a lender suggests another loan, ask for a separate estimate so you can see what changes.',
      },
      {
        heading: 'Compare the money due now and later',
        text: 'Find “Cash to Close” and “Projected Payments” on each estimate. Are the lenders using similar amounts for taxes and insurance? Check mortgage insurance and fees too. The annual percentage rate (APR) includes interest and some fees. It’s most useful when the loans are alike. Check whether each rate is fixed or adjustable and how long the offer lasts.',
      },
      {
        heading: 'Ask how much a lower rate costs',
        text: 'Points are fees you pay upfront for a lower rate. Lender credits can reduce what you pay at closing in exchange for a higher rate. Ask to see the loan without either. How many months would it take for the savings to cover the extra cost? A Loan Estimate doesn’t guarantee approval. A HUD-certified housing counselor can help you compare the offers.',
      },
      {
        heading: 'Compare the first five years',
        text: 'Turn to page 3 of each Loan Estimate. Under “Comparisons,” find “In 5 years.” Subtract the amount of principal you’ll pay down from the total you’ll pay. The difference is what borrowing the money costs you in interest and fees over those five years. If you expect to move sooner, ask for the same comparison through your likely moving date.',
      },
    ],
    sources: [
      {
        label: 'CFPB · How to compare borrowing costs over five years',
        url: 'https://www.consumerfinance.gov/owning-a-home/compare/compare-loan-estimates/',
      },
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
