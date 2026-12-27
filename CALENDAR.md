# Office calendar

[Open Calendar](https://russrealty417.com/admin?tab=calendar) with an office passkey. Danny and Russ share the office schedule. The phone view opens on the current week. On desktop it opens on the current month. Choose **Agenda** for 30 days starting on the selected date. All dates and times are in Central time.

## Everyday use

- Use **Add event** to schedule a call, appointment, showing, inspection, open house, closing, ad, bill or renewal. Attach a lead or partner if relevant. Timed entries show when another office event overlaps. This check covers the selected date and does not see personal calendars.
- **Leads → Schedule an event** and **Partners → Schedule** keep the contact attached. Appointments and follow-ups scheduled for leads use the existing CRM tasks. They have a 60 or 15 minute slot, respectively. A scheduled call does not count as a completed contact. Record the conversation after speaking with the lead.
- **Listings → Schedule open house** creates a private event. Enter the confirmed date and place yourself. This does not edit or publish MLS information. **Reports → Marketing → Schedule ad** plans a campaign. Enter actual spend separately in Reports.
- **Payment** and **Subscription** are reminders. Marking one occurrence paid does not move money, add an expense or change commissions. Subscriptions default to monthly. Dates that fall after the end of a short month use the last day and return to their original day when possible. Use **Skip this date** for one occurrence. **Edit series** changes the entire series. To change future terms without affecting prior reminders, give the current series an end date and create another starting on the new date.
- Closing dates, Scout tasks, partner reminders and lead activities come from the existing records. Update the original record to change these dates. Completed activities, recorded ad spend and commission receipts are available for reference and excluded from Google copies.
- On smaller screens, **More** opens Scout, Reports and Testimonials.

## Google Calendar

**For one event**, open the event, select **Add to Google Calendar**, review the calendar and reminder in Google and select **Save**. This is a [one-time copy](https://developers.google.com/workspace/calendar/api/concepts/inviting-attendees-to-events). **Download calendar (.ics)** exports unfinished events in the next 90 days. [Importing a file](https://support.google.com/calendar/answer/37118?hl=en) is also a one-time copy. Avoid importing the same dates again or mixing copies with sync.

**For ongoing updates**, use **Google Calendar → Connect Google Calendar** after server setup. Review the account, then use **Review sync → Sync now**. Connecting alone creates no events. Each signed-in person uses a separate account. The first nonempty sync creates a secondary calendar called *Russ Realty · Office*. Sync runs on request. Repeat after changing office events and as new dates enter the 90-day window.

- The office sends upcoming occurrences individually, including repeat dates through day 90. Past events stay in Google. Current and upcoming copies that are canceled or completed in the office are removed at the next sync. The office does not import Google events. An independently edited Google copy is left alone on a version conflict.
- Events are private and have no guests. Each copy contains the event type, date, time and a link back to the signed-in dashboard. Popup reminders apply to the connected calendar. Titles remain private to the office unless you select **Include titles**. Check the preview for names or confidential information before including them. The office omits notes, location fields, contact details and amount fields. Do not put those in a title you share.
- If the result is partial, review and sync again. Copies already accepted are tracked by ID. If a Google copy was independently edited, check it in Google. **Disconnect** removes the local Calendar grant but leaves existing copies. You can revoke access separately in your [Google account](https://myaccount.google.com/connections).

## One-time setup for the server owner

1. Choose a dedicated project in [Google Cloud](https://console.cloud.google.com/). [Enable the Google Calendar API](https://console.cloud.google.com/apis/library/calendar-json.googleapis.com). Configure [Google Auth Platform](https://developers.google.com/workspace/guides/configure-oauth-consent) for the authorized users. Select the appropriate audience and add the office accounts as test users if required. Review Google's verification and token lifetime requirements for that audience.
2. Create a [web application OAuth client](https://developers.google.com/workspace/guides/create-credentials#web) for Calendar. Register exactly `https://russrealty417.com/admin` as an authorized redirect URI. Download the JSON to an owner-only path outside the checkout. Never put it in chat, Git, public assets or a text field in the dashboard.
3. From the repository on the office host, run `bash deploy/calendar.sh --verify` to verify the service without installing it. Install with `bash deploy/calendar.sh --install /absolute/path/to/google-web-client.json`. The installer encrypts the web credentials for the local service. Protect or remove the original download.
4. Set the approved Google email addresses in the office host’s `private/calendar/settings.json` under `accounts.Danny` and `accounts.Russ`. Keep the generated client ID. Leave unassigned accounts blank and keep the file mode at 0600. Reload Calendar and connect as each approved user. Google will ask each user for consent. Connecting the Gmail provider or a chat integration does not authorize Calendar.

The [Google scopes](https://developers.google.com/workspace/calendar/api/auth) are `openid`, `email` and `https://www.googleapis.com/auth/calendar.app.created`. The relay checks the verified account against the server assignment. It does not request permissions for a personal calendar, email messages or sending invitations. The local office still uses Unix sockets only. The on-demand calendar service keeps encrypted grants and per-account sync IDs in `private/calendar/`, separate from Gmail. Back up this directory securely along with `private/clients.sqlite`. Avoid restoring stale sync IDs or deleting the state file, which can create a second calendar. If a connection failed during initial creation and the file shows a pending creation, verify whether the work calendar exists in Google before reconciling the ID and clearing the pending marker.

## Verification

Run `pnpm test`, `pnpm run build:idx`, `node scripts/check-calendar.mjs` and `node scripts/check-partners.mjs`. The calendar tests use synthetic local data, a simulated Google provider, a temporary authenticated office and local-only browser routing. They make no live Google changes.
