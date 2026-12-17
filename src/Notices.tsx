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
        or clear site data to forget them. Calculations, questionnaire answers and sample contact details
        stay in the open page. Finish the demo or close the page to discard your request.
      </p>
      <h2>What reaches the server</h2>
      <p>
        Visiting the site sends network details such as your IP address and requested URL to our host and
        Cloudflare to deliver and protect the site. URLs may include search filters or campaign labels.
        Avoid putting personal information in a search or link.
      </p>
      <p>
        The public preview has no live lead form or ad pixels. Use fictional details only. The office area
        uses a sign-in cookie and stores demonstration tasks and staff notes separately. Staff can create a
        sample inquiry from a topic and a sample home without sending the contact fields.
      </p>
      <h2>Calling or emailing Russ</h2>
      <p>
        Phone and email links open your own apps. If you call or send an email, the recipient will receive
        the information you share. Other websites you visit through these links have their own privacy
        practices.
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
        properties. There is no live listing feed. A preview request does not book a showing or establish
        representation.
      </p>
      <h2>Estimates and local data</h2>
      <p>
        Payment examples depend on the assumptions you enter. Confirm rates, fees and program eligibility
        with a lender. Area trends describe a market and cannot determine an individual property’s value.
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
