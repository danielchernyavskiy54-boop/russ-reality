// Required SOMO IDX text from §18.3.2 of the supplied November 2024 edition.
// Confirm against the current agreement before a live licensed display.
export const somoCopyright = '© 2019 Southern Missouri Regional MLS, LLC. All rights reserved.'
export const somoCopyrightInfo = 'https://www.somomls.com/'

export function somoDisclosure(displayingBroker: string): string {
  if (!displayingBroker.trim()) throw Error('A confirmed displaying brokerage name is required')
  return (
    'The data relating to real estate for sale on this web page comes in part from the Internet Data Exchange (IDX) of the ' +
    'Southern Missouri Regional MLS, LLC, Inc. Real estate listings held by Brokerage firms other than ' +
    displayingBroker.trim() +
    ' are marked with the IDX logo and detailed information about them includes the name of the listing Brokers. ' +
    'The information being provided is for consumers’ personal, noncommercial use and may not be used for any purpose other than ' +
    'to identify prospective properties consumers may be interested in purchasing. The information being provided is not ' +
    'guaranteed, and all information should be verified by the consumer. Any representation that a web site contains all listings ' +
    'shall only mean that the website contains all listing available to the public through the IDX data feed. ' +
    'There may be other properties offered through a REALTOR® that have not been displayed on this site. ' +
    somoCopyright
  )
}
