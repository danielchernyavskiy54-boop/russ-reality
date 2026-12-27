# Partner email

Open [Partners](https://russrealty417.com/admin?tab=partners) with your office passkey. Select a business and choose **Write email**. The suggested introduction is editable. **Save draft** keeps it private to the signed-in writer. Only **Review email** followed by the final recipient-specific button can send a message. Opening this tab, adding contacts, saving drafts, connecting Gmail, checking replies and setting dates do not deliver mail.

## Using the conversation

- **Check replies** reads the signed-in sender’s tracked Gmail conversations on demand. Both staff see saved correspondence, notes, calls, meetings, reminders and referrals. The original sender owns the conversation. The first accepted message creates a reminder five weekdays later, with no holiday adjustment. It never sends a follow-up.
- **Replies** filters conversations with a response. **Needs reply** filters open items. A new matching reply clears the reminder and appears on Today. Use **Mark handled** after dealing with it. **Add guide link** puts a tagged URL in the email. Only share the guide when invited.
- **Set next step** edits the date and relationship status. **Do not contact** permanently blocks that address in Partners and clears drafts and reminders. Review all replies for opt-outs. Common phrases such as “stop” trigger a block. Check Gmail for messages from alternate addresses, bounces or new threads and record any further opt-outs immediately.
- **Link a lead** associates an existing contact without replacing the original campaign in Reports. **Add a new referred lead** opens the normal form with the campaign filled in. A new website inquiry from the tagged guide in the same visit matches automatically. A manual referral takes priority. Each person contributes once. Closings and net commission received come from actual CRM deals. A click, email or phone call alone never adds a lead.
- **Sent** means Gmail accepted a message. An uncertain result blocks a new attempt across service restarts. Check **Sent** in Partners and verify in Gmail before clearing a hold. A sender can mark a message missing only after five minutes and another unsuccessful lookup. No background retry, bulk send, tracking pixel or automatic reply exists.

## Server setup

The private office retains its Unix-only network restriction. A separate socket-activated local service handles Gmail. Office alerts, MLS, Scout, dotloop and public listing services have no part in partner delivery. Never place secrets or partner data in the repository or web build.

### Contacts

The authenticated office stores partners, writer-specific drafts, mail history, reminders, opt-outs and manual lead links in `private/clients.sqlite`. Include it in protected SQLite backups. Before restoring an older snapshot, disable sending and reconcile opt-outs and sent history with Gmail.

Add contacts individually or run the one-time importer on an owner-only JSON file. Each object in the array has `name`, `contact`, `email`, `category`, `sourceUrl`, `campaign`, `guide`, `subject`, `intro` and `response`. Use a public business email, an HTTPS source, a unique `email_` campaign and a guide in `src/desk/partners.ts`. No MLS records. A repeated run skips existing campaigns or addresses. An invalid row rolls back the batch.

```sh
RUSS_ROOT="$(systemctl --user show -p WorkingDirectory --value russ-realty-office.service)" \
  node scripts/import-partners.mjs /absolute/path/to/private/partners.json
```

### Gmail

1. The office administrator creates a [Google web application OAuth client](https://developers.google.com/identity/protocols/oauth2/web-server) for the approved office account, enables Gmail API, configures the consent screen and registers `https://russrealty417.com/admin` exactly as the redirect URI. Use the [Gmail read-only and send scopes](https://developers.google.com/workspace/gmail/api/auth/scopes). These grant broad mailbox permissions. Use a dedicated work mailbox. Review Google’s testing, verification and data handling requirements for the deployment.
2. Keep the downloaded web client JSON in an owner-only location outside this checkout. `bash deploy/partner-mail.sh --verify` builds and validates service files only. To install the connector on the existing office host run `bash deploy/partner-mail.sh --install /absolute/path/to/your-web-client.json`. The installer stores an encrypted client credential and resets `allowSending` to false. Protect or remove the original download.
3. In the office root’s `private/partner-mail/settings.json`, assign a specific Gmail address to each approved staff member under `accounts`. Leave other accounts blank. Keep the file owner-only. The browser can’t change this assignment or enable sending. Reopen Partners and choose **Connect Gmail** for that account. The server checks the selected mailbox against the assignment. Browser consent uses a session-bound state and PKCE. Refresh credentials are encrypted with systemd user credentials. Disconnect removes the local grant. Revoke Google access separately in the account’s security settings when needed.
4. Keep `allowSending` false until the brokerage approves the messages, confirms the valid mailing address and authorizes sending. Set `postalAddress` to that confirmed address. Only an authorized server operator should change `allowSending` to true. To stop future sends, set it back to false. Existing drafts stay saved. Check the [FTC email guide](https://www.ftc.gov/business-guidance/resources/can-spam-act-compliance-guide-business), [Missouri advertising rules](https://www.sos.mo.gov/cmsimages/adrules/csr/current/20csr/20c2250-8.pdf#page=4) and [CFPB referral guidance](https://www.consumerfinance.gov/compliance/compliance-resources/mortgage-resources/real-estate-settlement-procedures-act/real-estate-settlement-procedures-act-faqs/) with the broker.

The connector uses [Gmail send](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/send) and [thread metadata](https://developers.google.com/workspace/gmail/api/guides/threads) to identify matches. It fetches new bodies only for the saved address in an anchored sent conversation. Replies display as plain text, with HTML converted to text. Attachments, remote images, spam, trash and unrelated threads stay out. Long messages are shortened. Use the original mailbox to review the complete correspondence.

## Verification

Run `pnpm test`, `pnpm run build:idx` and `node scripts/check-partners.mjs`. The browser check uses a temporary office, passkey simulator, synthetic records and fake delivery. The test browser can only access the local fixture. No Google account is required.
