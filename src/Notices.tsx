import { Link } from 'react-router-dom'
import { licensed } from './staging'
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
      <Intro tag={licensed ? 'Russ Realty Group' : 'Website preview'} title="Privacy" />
      <h2>What stays on your device</h2>
      <p>
        This browser remembers the homes you save. To remove one, tap its heart on{' '}
        <Link to="/saved">Saved homes</Link> or clear this site’s data to remove them all. Your plans,
        financing answers and estimates stay in this tab until you refresh. You choose which details to
        include with a question. Leaving the contact page clears your unsent draft.
      </p>
      <h2>What the site receives</h2>
      <p>
        Our host and Cloudflare receive your IP address and the web address you visit so they can deliver and
        protect the site. A web address can include search filters or labels that identify an ad. Keep
        personal information out of searches and links.
      </p>
      <p>
        When you select “Send to Russ,” the office saves your name, contact details, question, topic and
        permission to reply. You choose whether to include property or plan details. Sharing a budget or cost
        estimate takes a separate checkmark. Campaign labels may show the office which ad led you here. This
        site uses no advertising pixels.
      </p>
      <p>
        Russ and the site administrator can open the private inbox to follow up and keep records. Alerts about
        new questions leave out your message and contact details. You can ask the office to show, correct or
        delete your information, or to stop contacting you. The office may need to keep some transaction
        records.
      </p>
      <p>
        Staff use passkeys and secure cookies to sign in. The office stores the public part of each passkey,
        sign-in history, optional alert subscriptions, contacts, notes, appointments and transaction records.
        The site never receives your fingerprint, face scan or device PIN.
      </p>
      <h2>Calling, texting or emailing Russ</h2>
      <p>
        You choose whether to include financial details. Opening a draft in your text or email app shares it
        with that app. Copying saves the text to your clipboard. When you call or send a message, the
        recipient gets the information you share. Other sites you visit through links here have their own
        privacy policies.
      </p>
      <h2>Questions about your information</h2>
      <Office />
    </article>
  )
}
export function Terms() {
  return (
    <article className="wrap page notice">
      <Intro tag={licensed ? 'Russ Realty Group' : 'Website preview'} title="Terms & copyright" />
      {licensed ? (
        <>
          <h2>Property search</h2>
          <p>
            Use the search for your personal home search. Confirm availability, details and boundaries with
            the listing office. Map pins are approximate. Sending a question does not book a tour or establish
            an agent–client relationship.
          </p>
        </>
      ) : (
        <>
          <h2>Property examples</h2>
          <p>
            The homes and prices in search are examples. Photos may show different properties. This preview
            has no live listings. Sending a question does not book a tour or establish an agent–client
            relationship.
          </p>
        </>
      )}
      <h2>Buyer agreements and brokerage fees</h2>
      <p>
        Before touring a home with Russ as your buyer’s agent, you’ll need a written agreement describing the
        services and how compensation is determined. Brokerage fees and commissions are not set by law and are
        fully negotiable.
      </p>
      <h2>Estimates and local data</h2>
      <p>
        Payment estimates change with the loan terms and costs you enter. Ask a lender to confirm rates, fees
        and which programs you qualify for. Sale estimates use your price, loan payoff and expenses. Check
        those amounts with your closing company. Local trends alone can’t tell you what a particular home is
        worth.
      </p>
      <h2>Images and corrections</h2>
      <p>
        See <Link to="/credits">image credits</Link> for sources. Each owner keeps their rights. To request a
        correction or report a copyright issue, send the office the page link, the work in question, a
        description of the issue and how to reach you.
      </p>
      <Office />
      <Link to="/privacy">How we handle your information</Link>
    </article>
  )
}
