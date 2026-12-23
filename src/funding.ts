import { mhdc } from './assistance.ts'

// One set of requirements and source links for the guide, the finder
// and the calculator's existing /financing#… links.
export const groups = {
  standard: 'Traditional mortgages',
  small: 'Low down payment loans',
  state: 'Missouri assistance',
  local: 'Springfield & local help',
  deals: 'Other ways to buy',
  funds: 'Gifts, credits & points',
  special: 'Specialized loans',
  investment: 'Investing & cash purchases',
}
export type Group = keyof typeof groups
export type Path = {
  group: Group
  name: string
  summary: string
  upfront: string
  qualify: string
  property: string
  risk: string
  ask: string
  source: [string, string]
  phone?: string
  status?: string
  example?: 'payment' | 'three' | 'help' | 'investment' | 'cash' | 'FHA' | 'VA' | 'USDA Guaranteed'
}
const cfpb = 'https://www.consumerfinance.gov/'
const conventional = cfpb + 'owning-a-home/conventional-loans/'
const fnma = 'https://singlefamily.fanniemae.com/originating-underwriting/mortgage-products/'
const guide = 'https://selling-guide.fanniemae.com/sel/'
const freddie = 'https://sf.freddiemac.com/working-with-us/origination-underwriting/mortgage-products/'
const usda = 'https://www.rd.usda.gov/programs-services/single-family-housing-programs/single-family-housing-'
const credits =
  cfpb + 'ask-cfpb/how-should-i-use-lender-credits-and-points-also-called-discount-points-en-136/'
const stateTerms = {
  group: 'state',
  upfront:
    'A second loan can help with your down payment and closing costs. It’s 4% of your main mortgage, including any fees you borrow.',
  property:
    'Move into the Missouri home within 60 days. A certified lender checks the address, home type, income and price limits.',
  risk: 'The program can forgive the second loan if you live there and keep the original mortgage for 10 years. Selling or refinancing sooner may mean paying back the balance.',
  ask: 'Ask a lender certified by the Missouri Housing Development Commission (MHDC) to compare costs with and without help.',
  example: 'help',
} as const

export const catalog = {
  conventional: {
    group: 'standard',
    name: 'Conventional mortgage',
    summary: 'A mortgage without government backing. A fixed rate keeps loan payments steady.',
    upfront:
      'Some buyers can put down 3% of the price. Allow for closing costs and any savings you’ll need to keep.',
    qualify: 'Your lender checks credit, income, debts and savings. Minimum scores vary by loan.',
    property: 'Rules differ for a main home, vacation home or rental. Tell the lender how you’ll use it.',
    risk: 'Below 20% down, expect to pay for mortgage insurance. Ask what it costs and when it can end.',
    ask: 'Ask for two quotes on the same home with different down payments.',
    source: ['CFPB loan guide', conventional],
    example: 'payment',
  },
  fha: {
    group: 'standard',
    name: 'FHA loan',
    example: 'FHA',
    summary: 'A small down payment with more flexible credit requirements.',
    upfront:
      'You borrow from a lender. The Federal Housing Administration (FHA) protects the lender if you can’t repay the loan. You may be able to put down as little as 3.5% of the home price. Closing costs are extra.',
    qualify:
      'Lenders check your credit, income and debts. A lower credit score can mean a larger down payment. Minimum scores vary by lender.',
    property:
      'You’ll need to live in the home. It must meet FHA standards, and you can’t borrow more than the FHA limit for that county.',
    risk: 'You pay mortgage insurance upfront and each month. If you add the upfront fee to the loan, you’ll pay interest on it. Monthly charges may last until you pay off the loan.',
    ask: 'Ask an FHA lender what each insurance charge will cost and whether the home needs repairs before closing.',
    source: ['CFPB on FHA loans', cfpb + 'owning-a-home/fha-loans/'],
  },
  va: {
    group: 'standard',
    name: 'VA purchase loan',
    example: 'VA',
    summary: 'Eligible veterans, service members and surviving spouses may qualify for no down payment.',
    upfront:
      'You may be able to put nothing down if your VA benefit and the home’s appraised value cover the price. You’ll still have closing costs.',
    qualify:
      'A Certificate of Eligibility shows your VA benefit. A lender checks your credit, debts and how much income you have left after expenses.',
    property: 'You’ll generally need to live in the home. A VA appraisal checks its value and condition.',
    risk: 'There’s no monthly mortgage insurance. A one-time funding fee may apply. Adding it to the loan means paying interest on it.',
    ask: 'Ask a VA lender if you’re exempt from the fee and what you’d owe if the appraisal comes in below the price.',
    source: [
      'VA purchase benefits',
      'https://www.va.gov/housing-assistance/home-loans/loan-types/purchase-loan/',
    ],
  },
  usda: {
    group: 'standard',
    name: 'USDA Guaranteed',
    example: 'USDA Guaranteed',
    summary: 'You may need no down payment at an eligible rural address.',
    upfront:
      'A USDA guarantee can let you borrow up to 100% of the price. Allow for closing costs and a one-time guarantee fee.',
    qualify:
      'A lender checks your credit and ability to repay. The usual household income limit is 115% of the area’s median income, adjusted for household size. The median is the midpoint of local incomes.',
    property:
      'The home must be your main home and meet USDA rules. Check the exact address on the rural eligibility map.',
    risk: 'The yearly guarantee fee adds to your monthly cost. Homes in the same ZIP code can have different eligibility.',
    ask: 'Ask a USDA-approved lender to check your address and household income together.',
    source: ['USDA Guaranteed program', usda + 'guaranteed-loan-program'],
  },
  'usda-direct': {
    group: 'standard',
    name: 'USDA Direct',
    summary: 'The U.S. Department of Agriculture lends directly and may help with monthly payments.',
    upfront: 'A down payment usually isn’t required. USDA may ask you to use some of your savings.',
    qualify:
      'This is for households with low or very low incomes that can’t get affordable financing elsewhere. USDA checks credit and ability to repay.',
    property: 'You must live in the home. It must be modest in size and cost and in an eligible rural area.',
    risk: 'Help can change as your income changes. You may have to repay some or all of it when you move out or transfer ownership.',
    ask: 'Ask USDA Rural Development in Missouri how to apply and whether funds are available.',
    source: ['USDA Direct in Missouri', usda + 'direct-home-loans/mo'],
  },
  jumbo: {
    group: 'standard',
    name: 'Jumbo mortgage',
    summary: 'For borrowing more than the local limit on a standard loan.',
    upfront: 'You may need a larger down payment and more savings left after closing.',
    qualify:
      'Lenders may require strong credit, detailed proof of income and savings, and smaller debt payments relative to your income.',
    property:
      'The limit depends on the county and the number of homes in the building. Compare it with the amount you plan to borrow.',
    risk: 'Rates and fees vary. Ask whether you’ll pay for a second appraisal.',
    ask: 'Ask two lenders how much cash you’ll need at closing and how much you’ll need left over.',
    source: ['CFPB on jumbo mortgages', conventional],
  },
  homeready: {
    group: 'small',
    name: 'Fannie Mae HomeReady',
    summary: 'A low down payment for first-time or repeat buyers.',
    upfront: 'You may be able to put down 3%. Ask what records you need before using a gift or grant.',
    qualify:
      'The usual income limit is 80% of the area’s median income, the midpoint of local incomes. Your lender checks your credit and debts and may require a homebuyer class.',
    property:
      'You must live in the home. Ask whether this type of property qualifies for the lowest down payment.',
    risk: 'Mortgage insurance may raise your monthly cost. The income limit depends on the home’s location.',
    ask: 'Ask for monthly totals for HomeReady and a standard conventional loan on the same home.',
    source: ['Fannie Mae HomeReady', fnma + 'homeready-mortgage'],
    example: 'three',
  },
  'home-possible': {
    group: 'small',
    name: 'Freddie Mac Home Possible',
    summary: 'You can use cash from several sources for a home you’ll live in.',
    upfront: 'Some buyers can put down 3%. Ask which gifts or grants your lender accepts.',
    qualify:
      'The income you use to qualify generally can’t exceed 80% of the area’s median income, the midpoint of local incomes. Your lender checks your credit, debts and whether you need a class.',
    property: 'You must live in the home. The type of property and number of units can change the terms.',
    risk: 'Budget for insurance and closing costs. Ask how much savings you’ll need to keep after closing.',
    ask: 'Ask how much of the down payment must come from your own money.',
    source: ['Freddie Mac Home Possible', freddie + 'home-possible'],
    example: 'three',
  },
  'conventional-97': {
    group: 'small',
    name: 'Conventional 97',
    summary: 'A first-home option without HomeReady’s income cap.',
    upfront:
      'For an eligible home, Fannie Mae’s standard option can allow 3% down. Closing costs are separate.',
    qualify:
      'At least one borrower must meet the first-time buyer rule. The lender checks credit, income and debts and may require a class.',
    property:
      'You’ll need a fixed-rate loan for a one-unit home you’ll live in. Some home types don’t qualify.',
    risk: 'Borrowing 97% of the price leaves you with a small ownership share at first. Mortgage insurance usually adds to the payment.',
    ask: 'Ask your lender to show the full monthly cost with 3% and 5% down, including insurance.',
    source: ['Fannie Mae 97% options', fnma + '97-loan-value-options'],
    example: 'three',
  },
  'first-place': {
    ...stateTerms,
    name: 'MHDC First Place',
    summary: 'First-time buyers and some veterans can get help in Missouri.',
    qualify:
      'You generally must go three years without owning your main home. Some veterans and buyers in designated areas are exempt. Income limits apply. The usual minimum credit score is 640, or 660 for a manufactured home. Lenders may require more.',
    risk:
      stateTerms.risk + ' Ask whether selling early could trigger a federal tax on the benefit you received.',
    source: ['Missouri First Place', mhdc.first],
  },
  'next-step': {
    ...stateTerms,
    name: 'MHDC Next Step',
    summary: 'Repeat buyers can apply. Higher income caps may help.',
    qualify:
      'Income limits depend on location and household size. The usual minimum credit score is 640, or 660 for a manufactured home. Lenders may require more.',
    source: ['Missouri Next Step', mhdc.next],
  },
  'targeted-areas': {
    group: 'state',
    name: 'MHDC targeted areas',
    summary: 'Some addresses qualify for different First Place rules.',
    upfront:
      'The address may change the income or price limit. It doesn’t increase the amount of assistance by itself.',
    qualify: 'Repeat buyers may qualify. Lenders still review credit, income and debts.',
    property: 'A certified lender checks whether the home is in an area designated by Missouri.',
    risk: 'Two homes in the same ZIP code can have different rules. Check what you’d owe if you moved or refinanced early.',
    ask: 'Ask an MHDC lender to check the exact address before you make an offer.',
    source: ['MHDC targeted areas', mhdc.manuals + 'targeted-areas/'],
  },
  'restore-sgf': {
    group: 'local',
    name: 'Restore SGF',
    summary: 'Down payment help in five Springfield neighborhoods.',
    status: 'Check the waitlist',
    upfront:
      'You could get up to $9,000 for the down payment or closing costs. You’ll need at least $2,000 of your own money.',
    qualify:
      'You must be a first-time buyer or have gone three years without owning a home. Household income must be above 80% and no more than 150% of the area’s median income, the midpoint of local incomes. You’ll need a buyer class and mortgage approval.',
    property:
      'The price limit is $250,000 in eligible parts of Doling Park East, Fassnight, Grant Beach, Meador Park East or Woodland Heights.',
    risk: 'If you sell or rent out the home within five years, you may have to repay the grant. Check availability before making an offer.',
    ask: 'Ask Restore SGF to check the address and tell you when applications reopen.',
    phone: '417-986-6970',
    source: ['Restore SGF requirements', 'https://www.restoresgf.com/downpayment'],
  },
  habitat: {
    group: 'local',
    name: 'Habitat for Humanity of Springfield',
    summary: 'Buy a home in Greene County through Habitat’s homeownership program.',
    status: 'Applications paused',
    upfront: 'Ask how much money and time you’ll need to contribute.',
    qualify:
      'You must live or work in Greene, Christian or Webster County. Habitat considers housing need, ability to pay and willingness to participate. Ask about credit and income requirements.',
    property: 'The local program builds or renovates the homes it offers in Greene County.',
    risk: 'Habitat says its program is full. New applications depend on future openings.',
    ask: 'Call Habitat at extension 114 to ask about the next application period.',
    phone: '417-829-4001',
    source: ['Habitat Springfield updates', 'https://habitatspringfieldmo.org/programs/homebuying-program/'],
  },
  homestart: {
    group: 'local',
    name: 'Home$tart',
    summary: 'A first-home grant through participating banks and credit unions.',
    status: 'October 2026 funds reserved',
    upfront:
      'The grant for an eligible Missouri purchase is $15,000. A participating lender must reserve the funds for you.',
    qualify:
      'You must meet first-time buyer and income rules and complete a homebuyer class. Your lender still has to approve your mortgage.',
    property: 'Ask a participating lender which homes qualify and how long you must live there.',
    risk: 'Funds from the October round were reserved. A sale or refinance within five years may require repayment.',
    ask: 'Ask your bank if it participates and whether cancellations have freed up any funds.',
    source: [
      'FHLB Des Moines funding status',
      'https://www.fhlbdm.com/products-services/affordable-housing/homestart/',
    ],
  },
  'land-trust': {
    group: 'local',
    name: 'Springfield Community Land Trust',
    summary: 'You buy the home and lease the land from a nonprofit.',
    status: 'Check available homes',
    upfront:
      'Buying just the house can lower the price. Ask what you’ll pay at closing and how much it costs to lease the land.',
    qualify: 'Check the income limits with the trust. Ask which lenders can finance a home on leased land.',
    property: 'Only homes on land in the program qualify. Read the land agreement before making an offer.',
    risk: 'The trust uses a formula to limit how much of any increase in value you can keep when you sell.',
    ask: 'Ask Community Partnership of the Ozarks to show you an available home and an example of a future sale.',
    phone: '417-888-2020',
    source: [
      'Springfield Community Land Trust',
      'https://cpozarks.org/programs/springfield-community-land-trust/',
    ],
  },
  'seller-financing': {
    group: 'deals',
    name: 'Seller financing',
    summary: 'You make payments to the seller for part or all of the purchase.',
    upfront:
      'Agree on the down payment, interest rate and closing costs in writing. Have a title company check ownership and debts against the home.',
    qualify:
      'The seller may check your credit and income. Ask a real estate attorney which lending rules apply.',
    property:
      'Confirm who owns the home, which debts are still attached to it, who keeps the deed and who records the sale.',
    risk: 'A large final payment may come due before you can get a new loan. Check the deadline, late fees and what happens if you miss a payment.',
    ask: 'Have your own attorney review the terms before you pay.',
    source: ['Bankrate on owner financing', 'https://www.bankrate.com/mortgages/owner-financing/'],
  },
  assumption: {
    group: 'deals',
    name: 'Assumable mortgage',
    summary: 'Take over the seller’s loan at its current rate if approved.',
    upfront:
      'You still need to cover the difference between the price and the seller’s loan balance, plus fees. That can take more cash than a new loan.',
    qualify: 'The company managing the seller’s loan checks the loan rules, your credit, income and debts.',
    property:
      'Only some loans allow this. Check who must live in the home. Get the rate, balance and time left on the loan in writing.',
    risk: 'The seller should confirm in writing when their responsibility ends. Some VA benefits may stay tied to the loan.',
    ask: 'Ask the company managing the loan how long approval takes and when it releases the seller from the debt.',
    source: ['VA assumption example', 'https://www.va.gov/resources/va-backed-home-loan-assumption/'],
  },
  'rent-to-own': {
    group: 'deals',
    name: 'Rent-to-own',
    summary: 'Rent first. The contract says whether you can choose to buy later or must buy.',
    upfront:
      'You may pay a fee for the right to buy, plus extra rent. Check how much counts toward the price.',
    qualify:
      'The owner sets the initial screening rules. You may still need to qualify for a mortgage before the deadline.',
    property:
      'Verify ownership and inspect the home. Get the agreement on repairs, taxes and insurance in writing.',
    risk: 'If you miss the deadline or can’t get a loan, you could lose fees and any rent paid toward the purchase.',
    ask: 'Ask a housing counselor and your own attorney to read the agreement before you sign.',
    source: [
      'FTC rent-to-own risks',
      'https://consumer.ftc.gov/consumer-alerts/2016/11/what-you-need-know-about-rent-own-home-deals',
    ],
  },
  'contract-for-deed': {
    group: 'deals',
    name: 'Contract for deed',
    summary: 'You pay over time. The seller keeps the deed until you meet the contract terms.',
    upfront:
      'Check what’s due today, the regular payment, the interest rate and whether there’s a large final payment.',
    qualify:
      'Credit and income checks vary. Get independent advice on whether you can afford every payment, including the last one.',
    property:
      'Check who owns the home, which debts are tied to it and who records the contract. You may owe taxes and repairs before you get the deed.',
    risk: 'A missed payment could put the home and money you’ve already paid at risk. Ask what protections you have.',
    ask: 'Have a Missouri real estate attorney review the full contract before you sign.',
    source: ['CFPB contract for deed guide', cfpb + 'ask-cfpb/what-is-a-contract-for-deed-en-2149/'],
  },
  gifts: {
    group: 'funds',
    name: 'Gift funds',
    summary: 'Someone helps with cash at closing and expects no repayment.',
    upfront: 'An eligible gift can cover some or all of the down payment or closing costs.',
    qualify:
      'Lenders still check income and credit. They may ask for a gift letter and records showing where the money came from and how it reached you.',
    property:
      'Who can give and how much you must contribute depend on the loan and how you use the home. Some investment loans exclude gifts.',
    risk: 'If you have to pay the money back, tell the lender. A new debt can change how much you can borrow.',
    ask: 'Get the lender’s instructions before anyone moves money.',
    source: ['Fannie Mae gift rules', guide + 'b3-4.3-04/personal-gifts'],
  },
  'seller-credits': {
    group: 'funds',
    name: 'Seller concessions',
    summary: 'Ask the seller to pay some of your closing costs.',
    upfront:
      'A seller credit reduces what you bring to closing for approved expenses. You generally still need your own down payment.',
    qualify:
      'You must qualify for the loan. Your lender checks the maximum credit against your actual costs.',
    property: 'The limit depends on your loan, the home’s value and how you’ll use it.',
    risk: 'Offering a higher price to get a credit could mean borrowing more. If the appraisal is low, you may need extra cash.',
    ask: 'Ask your lender how much the seller can contribute before Russ writes the offer.',
    source: ['Fannie Mae seller credit rules', guide + 'b3-4.1-02/interested-party-contributions-ipcs'],
  },
  'lender-credits': {
    group: 'funds',
    name: 'Lender credits',
    summary: 'A higher interest rate can mean less cash due at closing.',
    upfront: 'The credit reduces what you owe at closing. Check the exact amount on the lender’s estimate.',
    qualify: 'Your lender checks your credit and debts to see if you can afford the higher payment.',
    property: 'Compare offers for the same home, loan type, down payment and date.',
    risk: 'Over time, the higher payment can cost more than you saved at closing.',
    ask: 'Ask for two written Loan Estimates, one with the credit and one without.',
    source: ['CFPB on points and credits', credits],
  },
  employer: {
    group: 'funds',
    name: 'Employer assistance',
    summary: 'Your workplace may help cover part of the cost of buying a home.',
    upfront:
      'Find out whether the benefit is a grant, a loan you repay or a loan that can be forgiven over time.',
    qualify:
      'Ask your benefits team who qualifies. Your mortgage lender will check your income, credit and any payments you’ll owe.',
    property: 'You may have to live in the home, buy in a specific area or stay for a minimum time.',
    risk: 'If you change jobs or move, you may have to repay the benefit. Get the policy in writing.',
    ask: 'Get a benefits letter from HR and show it to your lender.',
    source: ['Fannie Mae employer assistance', guide + 'b3-4.3-08/employer-assistance'],
  },
  points: {
    group: 'funds',
    name: 'Discount points',
    summary: 'Pay a fee at closing to reduce the interest rate.',
    upfront: 'One point costs 1% of the amount you borrow. Ask how much it would lower your rate.',
    qualify:
      'You must still qualify for the loan. Check how much savings you’ll have left after paying for points.',
    property: 'Get quotes for the same home and loan on the same day. Change only the points.',
    risk: 'Divide the fee by your monthly savings to see how many months it takes to earn it back. Selling or refinancing sooner could cost you more.',
    ask: 'Ask for a quote with no points so you can compare.',
    source: ['CFPB on discount points', credits],
    example: 'payment',
  },
  construction: {
    group: 'special',
    name: 'Construction loan',
    summary: 'Pay for construction in stages as work is completed.',
    upfront:
      'Ask how much you need down, whether the land you own counts and what to set aside for inspections and extra costs.',
    qualify:
      'The lender checks your income, credit and current housing costs, along with the builder’s plans and budget.',
    property: 'Expect a review of the land, permits, contractor, schedule and the home’s value once built.',
    risk: 'Delays can add costs. Ask whether the loan becomes a regular mortgage or you’ll need to qualify and pay closing costs again.',
    ask: 'Ask when the lender pays the builder and what you’ll owe during construction.',
    source: ['CFPB construction loans', cfpb + 'ask-cfpb/what-is-a-construction-loan-en-108/'],
  },
  renovation: {
    group: 'special',
    name: 'Renovation mortgage',
    summary: 'Finance the purchase and approved repairs together.',
    upfront:
      'Plan for the down payment, inspections and a cushion for extra repairs. Ask which costs you can borrow.',
    qualify:
      'The lender checks that you can afford the full loan. Get detailed contractor bids before you commit.',
    property:
      'Ask about HomeStyle Renovation or FHA 203(k). Expect a review of the work, contractor, timeline and finished value.',
    risk: 'Delays can mean extra expenses or a temporary place to live. Check whether you can use other assistance with the loan.',
    ask: 'Ask which repairs qualify and when your lender pays the contractor.',
    source: ['Fannie Mae HomeStyle', fnma + 'homestyle-renovation'],
  },
  manufactured: {
    group: 'special',
    name: 'Manufactured home',
    summary: 'Your loan options depend on whether you buy the land with the home.',
    upfront:
      'Budget for delivery, getting the site ready, utility connections and land, plus your down payment.',
    qualify:
      'A lender checks credit, income and how you’ll own the home. Financing a home alone can differ from financing it with land.',
    property:
      'Confirm the foundation, build date and certification labels. If you’ll lease the lot, read the lease.',
    risk: 'A loan on the home alone may have a shorter term, higher costs and different protections. Lot rent can rise.',
    ask: 'Compare the full cost of each loan, including the site and any lot rent.',
    source: [
      'CFPB manufactured home financing',
      cfpb + 'data-research/research-reports/manufactured-housing-finance-new-insights-hmda/',
    ],
  },
  bridge: {
    group: 'special',
    name: 'Bridge loan',
    summary: 'Use equity in your home to buy before it sells.',
    upfront:
      'Ask how much of your current home’s value you can borrow against after fees and what you still owe.',
    qualify:
      'A lender checks credit, debts and whether you have enough income or savings to cover both homes and the short-term loan.',
    property: 'Your current home usually secures the loan. Ask when it must be appraised and sold.',
    risk: 'A slow sale or a lower price could leave you covering both homes or owing a large payment.',
    ask: 'Ask what you’d pay if your home took six months longer to sell.',
    source: ['Fannie Mae bridge loan rules', guide + 'b3-4.3-14/bridgeswing-loans'],
  },
  investment: {
    group: 'investment',
    name: 'Conventional investment loan',
    summary: 'Use a mortgage to buy a rental property.',
    upfront: 'Rentals can require more money down and more savings after closing than a home you’ll live in.',
    qualify:
      'Lenders check your credit, debts, income and savings. They may count only part of the rent you expect to collect.',
    property:
      'Some one-to-four-unit rentals qualify. Tell the lender whether you’ll live in any part of the property.',
    risk: 'Budget for vacancies, repairs, taxes and landlord insurance. Help for a main home won’t cover a rental you don’t live in.',
    ask: 'Ask how much rent the lender will count and how much savings you’ll need to keep.',
    source: ['Freddie Mac investment loans', freddie + 'investment-property-mortgages'],
    example: 'investment',
  },
  dscr: {
    group: 'investment',
    name: 'DSCR rental loan',
    summary: 'The lender checks how much of the loan payment the rent covers.',
    upfront: 'Ask for the down payment, loan fees, appraisal cost and required savings in writing.',
    qualify:
      'The debt service coverage ratio (DSCR) compares income from the property with debt payments. The formula varies. Credit, savings and experience can matter too.',
    property: 'A lender may ask for signed leases or an appraiser’s estimate of the rent.',
    risk: 'Even if the loan qualifies, the rental can lose money. Allow for vacancies, repairs and any fee for paying off the loan early.',
    ask: 'Ask the lender to show you which income and costs it counts.',
    source: ['How one bank evaluates DSCR', 'https://dart.bank/mortgage/purchase/dscr-loan/'],
  },
  private: {
    group: 'investment',
    name: 'Private financing',
    summary: 'Borrow from an individual or a private investor.',
    upfront: 'Agree on the cash you’ll put in, fees, payment dates and what property secures the loan.',
    qualify:
      'The lender may check your credit, income or assets. Put the loan in writing and tell other lenders about the debt.',
    property: 'Ask a title company to verify ownership and check for claims against the property.',
    risk: 'Missed payments can put the property you pledged at risk. Unclear terms can strain personal relationships.',
    ask: 'Ask an attorney what happens if you miss a payment or can’t pay off the loan on time.',
    source: [
      'CFPB on private arrangements',
      cfpb +
        'consumer-tools/educator-tools/adult-financial-education/tips-for-managing-family-lending-and-borrowing/',
    ],
  },
  'hard-money': {
    group: 'investment',
    name: 'Hard money loan',
    summary: 'Short-term borrowing backed by an investment property.',
    upfront:
      'You may need a large down payment or to own a large share of the property already. Allow for repairs, fees and interest.',
    qualify:
      'A lender looks at what the property is worth and how you’ll repay the loan. Credit, income and experience may also matter.',
    property: 'Check which purchases and repairs the lender will cover and what inspections it requires.',
    risk: 'High fees and a short deadline make delays expensive. If you can’t sell or refinance in time, you could lose the property.',
    ask: 'Have an attorney check the due date, fees for extra time and what happens if you miss a payment.',
    source: [
      'Experian on hard money',
      'https://www.experian.com/blogs/ask-experian/how-do-hard-money-loans-work/',
    ],
  },
  cash: {
    group: 'investment',
    name: 'Cash purchase',
    summary: 'Pay the full price without a mortgage.',
    upfront:
      'You’ll need the purchase price and closing costs. Set aside money for inspections, insurance, taxes and repairs.',
    qualify:
      'There’s no mortgage approval. The seller may ask for proof you have the money, and the closing company will verify payment.',
    property:
      'Arrange your own checks on ownership, condition and value. A lender won’t order an appraisal for you.',
    risk: 'Keep enough savings for other expenses. Before wiring money, call the closing company at a number you’ve verified independently.',
    ask: 'Ask the closing company for the final amount due and your title insurance options.',
    source: ['Buying with cash', 'https://www.rocketmortgage.com/learn/buying-a-house-with-cash'],
    example: 'cash',
  },
} satisfies Record<string, Path>

export type OptionId = keyof typeof catalog
export const optionIds = Object.keys(catalog) as OptionId[]
export const groupsInOrder = Object.keys(groups) as Group[]
export function pathFor(id: OptionId): Path {
  return catalog[id]
}

export const goals = {
  'down-payment': {
    label: 'Down payment help',
    need: 'I need help with the down payment',
    options: ['first-place', 'next-step', 'usda', 'va', 'homeready', 'seller-credits'],
  },
  monthly: {
    label: 'Lower payments',
    need: 'I want a lower monthly payment',
    options: ['conventional', 'points', 'usda-direct', 'assumption'],
  },
  'first-home': {
    label: 'First home',
    need: 'I’m buying my first home',
    options: ['first-place', 'conventional-97', 'homeready', 'fha', 'restore-sgf', 'homestart'],
  },
  credit: {
    label: 'Credit questions',
    need: 'I have questions about credit',
    options: ['fha', 'usda-direct', 'habitat'],
  },
  rural: {
    label: 'Outside the city',
    need: 'I’m looking outside the city',
    options: ['usda', 'usda-direct', 'manufactured', 'construction'],
  },
  investment: {
    label: 'Investment',
    need: 'I’m buying an investment property',
    options: ['investment', 'dscr', 'private', 'hard-money', 'cash'],
  },
} satisfies Record<string, { label: string; need: string; options: OptionId[] }>
export type Goal = keyof typeof goals
export const goalIds = Object.keys(goals) as Goal[]
export const needs = goalIds.map((id) => [id, goals[id].need])

// Search the phrases buyers actually use, including common names and
// abbreviations. Match words so that "VA" does not also return "private".
const terms: Partial<Record<OptionId, string>> = {
  va: 'military veterans service zero down no money down 0 down',
  usda: 'rural zero down no money down 0 down',
  'usda-direct': 'rural low income zero down no money down 0 down',
  fha: 'credit score low credit',
  'first-place': 'down payment help assistance DPA first time buyers',
  'next-step': 'down payment help assistance DPA repeat buyers',
  'restore-sgf': 'down payment assistance DPA grants first time buyers',
  homestart: 'down payment assistance DPA grants first time buyers home start',
  renovation: '203k 203 k fixer upper rehabilitation HomeStyle',
  'conventional-97': 'first time buyers',
  'rent-to-own': 'lease option lease purchase',
  'seller-financing': 'owner financing',
  'seller-credits': 'seller credits',
  investment: 'rental property investor',
  dscr: 'debt service coverage ratio cash flow investor',
}
function words(text: string) {
  return text
    .toLowerCase()
    .replaceAll('$', 's')
    .replaceAll('downpayment', 'down payment')
    .replaceAll('homebuyer', 'home buyer')
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
}
const searchIndex = optionIds.map((id) => {
  const p = catalog[id]
  return { id, words: words([p.name, p.summary, groups[p.group], id, terms[id]].join(' ')) }
})
export function searchOptions(query: string) {
  const tokens = words(query)
  return searchIndex
    .filter((row) => tokens.every((token) => row.words.some((word) => word.startsWith(token))))
    .map((row) => row.id)
}
