import { Link } from 'react-router-dom'
import { Intro } from './ui'

function Office() {
  return (
    <p>
      Contact The Agency Real Estate at <a href="tel:+14175072877">417-507-2877</a> or{' '}
      <a href="mailto:russ@yourpropertyagency.com">russ@yourpropertyagency.com</a>.
    </p>
  )
}
export function Privacy() {
  return (
    <article className="wrap page notice">
      <Intro tag="Website preview" title="Privacy" />
      <h2>What stays on your device</h2>
      <p>
        Saved homes use this browser’s local storage. Remove a heart on <Link to="/saved">Saved homes</Link>{' '}
        or clear site data to forget them. Buying plans, estimates and seller answers stay in memory while
        you browse. Refresh or leave the site to clear them. A draft is cleared when you leave the contact
        page.
      </p>
      <h2>What reaches the server</h2>
      <p>
        Visiting the site sends network details such as your IP address and requested URL to our host and
        Cloudflare to deliver and protect the site. URLs may include search filters or campaign labels.
        Avoid putting personal information in a search or link.
      </p>
      <p>
        The public preview has no live lead form or ad pixels. Contact links use your phone or email app.
        The office area uses a sign-in cookie and stores demonstration tasks and staff notes separately.
        Staff can create a sample inquiry from a topic, a sample home and a source category. The message and
        budget are excluded.
      </p>
      <h2>Calling or emailing Russ</h2>
      <p>
        You choose whether to include financial details. Opening a draft passes its text to your email app.
        Copying puts that text on your device’s clipboard. If you call or send an email, the recipient will
        receive the information you share. Other websites you visit through these links have their own
        privacy practices.
      </p>
      <h2>Questions about your information</h2>
      <Office />
    </article>
  )
}
export function Terms() {
  return (
    <article className="wrap page notice">
      <Intro tag="Website preview" title="Terms & copyright" />
      <h2>Property examples</h2>
      <p>
        The homes, asking prices, locations and sales shown here are examples. Photos may show different
        properties. There is no live listing feed. Preparing an email does not book a showing or establish
        representation.
      </p>
      <h2>Estimates and local data</h2>
      <p>
        Payment examples depend on the assumptions you enter. Confirm rates, fees and program eligibility
        with a lender. Seller estimates use the price, payoff and expenses you enter. Verify the figures
        with your closing company. Area trends describe a market and cannot determine an individual
        property’s value.
      </p>
      <h2>Images and corrections</h2>
      <p>
        See <Link to="/credits">image credits</Link> for sources. Rights belong to the respective owners.
        For a correction or copyright concern, please identify the work, the page URL, the specific issue
        and how to reach you. The office can route your request to the appropriate person.
      </p>
      <Office />
      <Link to="/privacy">How the preview handles information</Link>
    </article>
  )
}
