# Russ Realty Group

[Russ Realty Group](https://russrealty417.com/) · [Search properties](https://russrealty417.com/buy)

An interactive Southwest Missouri real estate website built with React, TypeScript and Vite. Public routes have pre-rendered HTML, canonical URLs and social previews. Only approved destinations receive search markup and sitemap entries. The [Google search release notes](SEO-RELEASE.md) cover live verification, exclusions and measurement. Search filters live in the URL. Only saved home IDs use local storage. Buyer and seller plans stay in React memory across internal navigation. The buyer model uses the fixed-rate calculator to cap purchase price by monthly payment and upfront cash. The buying plan opens search with a price cap and property preferences. Confirm dues and taxes on the specific property before relying on a budget. Visitors can submit questions to the office with a phone or email and explicit permission for a response. Sharing a plan and sharing numbers require separate choices. Email drafts, copying and direct phone links remain available.

## How the estimates connect

The [mortgage calculator](https://russrealty417.com/financing) compares the buyer’s current terms with an optional Missouri assistance example. It never applies projected aid to a saved budget, search or inquiry. The example uses a 30-year primary home loan and an editable 7.50% hypothetical assisted rate. FHA, VA and USDA Guaranteed scenarios require lender inputs for both rates and the applicable fees. Enter program fees separately from other closing costs. The comparison keeps other costs the same and shows an estimated initial monthly cost, with rounded dollar totals. A message stays in the browser until the visitor copies it or opens their SMS app. Including numbers is optional and starts off.

The [buying guide](https://russrealty417.com/funding) uses the catalog in `src/funding.ts`. Each program supports a link such as `/funding#first-place`. The five-question finder suggests reading material without determining eligibility. Its answers stay in component memory. Keep source links, grant availability and repayment terms current. Verify the one-family limits and second-loan rules in `src/assistance.ts` against [MHDC’s current program manuals](https://mhdc.com/services/lender-resources/) and [price and income table](https://mhdc.com/media/1aoaer2e/2026-income-and-purchase-price-limits-1.pdf) when the program changes. The market data refresh does not update assistance rules or grant availability. Review any promotion of loan terms with the broker and lender before using it in paid advertising. See [Regulation Z advertising provisions](https://www.consumerfinance.gov/rules-policy/regulations/1026/24/).

- The buying plan shows a price based on the monthly target or purchase price, then applies the cash limit. Buyers choose whether savings cover the whole purchase or just the down payment. Unknown savings and zero savings are different. Assistance is never added automatically.
- The homepage, plan, calculator, guide and comparisons start with 5% down, 30 years fixed and 3% closing costs. The 15- and 30-year terms use the dated [Freddie Mac U.S. weekly averages](https://www.freddiemac.com/pmms). Other terms use a labeled 6.5% example. A rate entered by the buyer stays fixed across term changes and data updates until the buyer switches back. Monthly budgets use the same calculation to find the highest whole-dollar price within the limit. Calculations keep full precision until display.
- Expand **How we calculate your payment** or **How we calculate your proceeds** for the sources and assumptions. The survey date, local tax year and insurance report year reflect their respective sources. Seller deductions come from the visitor’s entries.
- Annual planning examples in `src/math.ts` use 0.95% of price for tax (rounded from a [Springfield district 105 example](https://greenecountymo.gov/files/PDF/file.pdf?id=46234) with [19% residential assessment](https://greenecountymo.gov/files/PDF/file.pdf?id=42233)) and 0.72% for home insurance ($1,800 at $250,000). The $1,400 annual insurance allowance for lower prices is a budgeting choice informed by [historical Greene County premiums for $140k–$249k of coverage](https://insurance.mo.gov/sites/insurance/files/2024-11/2023%20Homeowners%20Insurance%20Report.pdf#page=58). Coverage and sale price are different. Actual premiums can be higher or lower. Below 20% down the conventional example uses 0.6% of the loan annually ($50 per $100,000 borrowed each month, within [Freddie Mac’s illustrative range](https://myhome.freddiemac.com/buying/breaking-down-pmi)). Enter a tax bill or quote to override each estimate, including a deliberate zero. Clearing the field restores automatic calculation.
- The saved page compares two homes using the active plan and each home’s HOA. A price change in the calculator keeps the last edited down payment in dollars or percent. Applying a calculator scenario to a plan uses its percentage across properties. The plan’s budget limits remain in place unless the visitor chooses a different limit or changes payment method.
- The selling plan produces a checklist. The proceeds calculator subtracts the entered payoff, agreed fees, other costs and buyer credits from a proposed price. All cost fields need values before a net can be used. A second offer keeps the same payoff, fees and other costs. Only the visitor can choose to carry positive proceeds into a buying plan.
- The browser can print a plan or save a copy where supported. Copies include the displayed financial assumptions. Refreshing clears all plan answers and calculator scenarios. A visitor must opt into including financial details in a draft.

## Run locally

Use Node 24.12+ and pnpm 11. The data updater and preview deployment also need Python 3.9+ with time zone data.

```sh
pnpm install --frozen-lockfile
pnpm dev
pnpm test
pnpm build
pnpm preview
```

The production build verifies each document and the sitemap through `scripts/check-index.mjs`. The publishing script repeats that check. Development and the private review build keep search disabled. Serve only the contents of `dist`. Keep tunnel credentials outside this repository and outside the served directory.

Run `node scripts/metadata.mjs --staging` to check the private review build without publishing. For the Python tests use Python 3.11+ with Shapely 2 in a virtual environment and run `python3 -m unittest discover -s tests -p '*_test.py'`. These checks and `pnpm test` use fixtures for the MLS importer. They need no MLS credentials.

Run `pnpm run build:idx && pnpm run test:public` to check the public layout and buyer and seller flows in headless Chrome. Set `CHROME_PATH` to use a different local Chromium executable. The browser serves the built pages locally with synthetic listings and intercepts every contact submission. No live account or API key is needed.

## Keep GitHub in sync

Publishing a site or installing the office does not update GitHub. Before a release, review `git status --short --untracked-files=all`, stage the intended source and assets, and inspect `git diff --cached`. Include new modules, tests and lockfile changes. Keep credentials, invitation links, client records, licensed data and private map imports outside this public repository.

After testing, commit and push the reviewed changes. Fetch the published branch and check that `git rev-parse HEAD` and `git rev-parse origin/main` match on the release checkout. Check `git status --short` for anything left out. The scheduled market refresh updates the served data separately.

## Publish the website

Use `pnpm run build:idx` for the approved public domain. Read [MLS readiness](MLS-READINESS.md#licensed-search-on-the-approved-site) before deploying the server and its private configuration. A regular development or staging build uses fictional properties. The public build never substitutes samples for unavailable inventory.

The current host runs a dedicated, loopback-only Caddy service behind a Cloudflare tunnel. See [the Caddy configuration](deploy/Caddyfile) and [release script](deploy/publish.sh). On the configured host, set `RUSS_ROOT` to the dedicated release directory and run `bash deploy/publish.sh` after a successful build. The script switches the current symlink and retains the prior release as previous. To revert, atomically replace current with a symlink to the previous release. No change to DNS is needed for content updates.

Use `https://russrealty417.com` for public links. GoDaddy holds the registration. The Cloudflare configuration routes the apex, `www.russrealty417.com` and `russ.chillyx.com` through the dedicated Russ tunnel. Preserve each incoming hostname on its own route to `http://127.0.0.1:18791` so Caddy can redirect both aliases to the apex and keep paths and query strings intact. The last tunnel rule returns 404 for unmatched hosts.

Check both aliases, HTTP to HTTPS and the canonical origin after changing routing. Keep the Google ownership tag on the production homepage. The public listing search, detail pages, private office and personal plans stay out of search engines. Check the response headers and HTML for both eligible and excluded paths after deployment. The preview uses user services that start at sign-in.

## Private office

The [office](https://russrealty417.com/admin) has its own API. Vite by itself only serves the static preview. On the configured host run `bash deploy/office.sh` with `RUSS_ROOT` set before running `bash deploy/configure.sh`. Repeat the office step after changes to the service or sample catalog. The installer uses the absolute path of the current Node runtime. Check that path after runtime upgrades. The office service uses only Unix sockets. A separate alert sender handles outbound communication. The Caddyfile permits signed-in JPEG uploads at the dedicated photo path, and keeps the smaller request limit everywhere else. Authenticated writes require the canonical HTTPS origin defined in [src/data.ts](src/data.ts). Republish both the site and the office when that origin changes.

### Staff sign-in

This office has two separate accounts. Russ and Danny share access to contacts, activity, transactions, commissions, featured homes and the sales portfolio. Each manages their own passkeys and notification preferences. The office opens to Today. Select your account to manage devices or sign out. Website access grants no MLS Grid or Flexmls privileges. Authentication requires the canonical HTTPS site, a current browser and a device with a screen lock. The office installer bundles the locked WebAuthn server dependencies outside `dist`.

1. Each account starts with its own private file (`$RUSS_ROOT/private/russ-access.txt` or `danny-access.txt`). Give only the intended person their code through a private channel. Never include an access code in a URL, source control, an analytics event or a screenshot.
2. In a supported browser on their own device, the recipient opens [the office](https://russrealty417.com/admin), chooses **Enter access code**, pastes the code, and chooses **Continue**. Codes expire seven days after issue. The first accepted submission replaces the code hash with a setup cookie hash in a single transaction. The code is immediately spent, even if the user cancels the device prompt. The cookie only permits registration for that account.
3. Choose **Create passkey** and approve the device prompt. After a canceled prompt, retry in the same browser within ten minutes of submitting the code. Refreshing or restarting the service does not reset the timer or allow reuse. If the setup window expires without a saved passkey, use the recovery procedure below to issue a fresh code.
4. Choose **Sign in** and confirm on the device. Only a verified passkey opens the office. The device handles biometric or PIN verification. The website has no phone, password, or text approval step.

Sessions end in one hour or on service restart. Adding or removing keys requires sign-in within five minutes. Under **Manage passkeys**, add a spare passkey or sign in with another key to remove a lost one. Revoking a credential ends its sessions, including sessions from synced copies. Up to five keys per person are supported. WebAuthn challenges expire in two minutes and are consumed on first use.

### Lost access

If all keys are lost, the local operator verifies identity independently and makes an owner-only SQLite backup. To revoke all keys for one account and replace its bootstrap code, use the configured host with `RUSS_ROOT` set. This briefly signs both people out. Substitute `Danny` only for a verified administrator recovery.

```sh
systemctl --user stop russ-realty-office.service
node scripts/reset-office.mjs --reset Russ
systemctl --user start russ-realty-office.service
```

Use the selected account’s new private file for setup. A database restore can reinstate revoked keys. Review restored identities and rotate compromised access before restarting. Keep account recovery, security monitoring, identity checks, backup restoration and the signed MLS terms in the production launch review.

### Daily use

- **Today** shows unanswered contacts, due tasks, scheduled appointments, active deals and net payments. An open office checks for updates every 12 seconds and when it regains focus.
- **[Calendar](CALENDAR.md)** combines lead appointments and follow-ups, partner reminders, Scout dates, closings, calls, open houses, marketing and recurring bills. The [private schedule](https://russrealty417.com/admin?tab=calendar) supports single Google Calendar copies, calendar files and a separate work calendar with manual sync after Google authorization. On phones, Scout, Reports and Testimonials are under **More**.
- **Leads** lists one contact per person. Select Buyers or Sellers for a side, or switch to Board for individual transactions. A contact can have several deals. Click a contact to add notes, log a response or schedule an appointment in Central time. Opening a phone, text or email app never marks a lead as contacted.
- **Dotloop** is a personal shortcut on each deal. In Leads, open the contact, select the deal, choose **Link dotloop**, paste the address of the open loop from your browser and select **Save deal**. **Open in dotloop** opens the saved address in a new tab. If prompted, sign in on dotloop. Use **Change link** to replace or remove it and save. Removing a shortcut leaves the original transaction intact.
- **Listings → For sale** shows the last verified update, searchable properties, mapped properties and gallery progress. **Open map** opens buyer search. Only the sample build lets staff arrange illustrative homes. A closed deal can have one public story with a separate headline, city, property type, description, representation side and photo. Confirm rights before publishing. Changes to MLS listing facts belong in the source MLS. The office cannot write to an MLS.
- **Testimonials** (under More on phones) opens at `/admin?tab=testimonials`. Enter the client’s name or initials, paste their review and select **Publish review**. Publish only text and names the client approved for the website. **Edit** changes either field. **Save draft** keeps a review private. **Hide** moves it back to drafts, where it can be deleted. Use the arrows to reorder published reviews. These actions never send messages.
- Published reviews appear below Meet Russ on the homepage and on About. The section stays hidden when no reviews are published. The private preview is never used as website content.
- **Reports** uses amounts in integer cents. Net received equals gross commission less broker split, referrals and other fees on paid, closed deals in the payment period. Sales volume and gross commission use closing dates. Open business is a current snapshot. Conversion counts first-recorded contacts who closed during the same period on or after intake. A response is a logged call, text, email, meeting or reply. Source and campaign use the first recorded attribution, which staff can correct. Spend is manual. Cost per lead and close use that period’s results. A dash means missing inputs or a zero denominator.
- **[Scout](SCOUT.md)** helps staff review mapped lots, compare Nixa permit activity and follow streets. Open the [Area map](https://russrealty417.com/admin?tab=scout&view=map) for Southwest Missouri address search, imagery, site checks, drive planning, Nixa projects and a rental worksheet. Record an owner check or field observation on a site, choose a builder by the owner's stated goal and add a reminder. Only an explicit link associates research with an existing lead.
- **Calculator** opens a client-facing view of the public mortgage and sale tools. Closing it discards that session’s inputs. Staff notes and figures are hidden.

### Storage and alerts

**[Partners](PARTNERS.md)** at [the office](https://russrealty417.com/admin?tab=partners) keeps business outreach separate from leads. Save an introduction, review a single message, check for replies and link referrals to deals. The Gmail connection is separate from alerts. Sending is disabled by default.

The office stores each manually entered dotloop shortcut in `clients.sqlite` by deal and staff account. It accepts only HTTPS links to numeric loop pages on dotloop.com, never document, signature or invitation URLs. The office makes no dotloop API calls. No inquiry, MLS information, commission or other deal content is sent. A future API integration requires [application approval](https://info.dotloop.com/developers), [agreement review](https://www.dotloop.com/api-license-agreement/) and authorization by the subscriber. Confirm allowed uses and retention before enabling it.

Keep `$RUSS_ROOT/private/` owner-only. Auth, legacy samples and demo placement are in `office.sqlite`. Real contacts, permission receipts, events, deals, spending, stories, testimonials and photos are in `clients.sqlite`. Back up both with SQLite online backup and verify integrity. Protect backups like the originals. Stop both user services before restoring. Never copy the production data to a test environment. A database restore may revive previously removed credentials, subscriptions or quotes. Review access and published content before restarting.

Website submissions are idempotent by request ID. Exact contact matches append a message. A conflicting match is flagged for review. Staff can remove a contact from the profile editor unless a closed transaction is attached. Review any retention obligations for closed deals or backups with the brokerage. Unreferenced image uploads are pruned after a day. A withdrawn story is removed from the public API and its photo becomes private immediately.

The alert sender keeps a stable VAPID key pair in `private/office-push.json`. On iPhone open the office in Safari, choose Share, Add to Home Screen and open the installed office. Sign in and choose **Account** then **Notify me on this device**. Allow notifications only on personal devices. For a lost device, use **Disable all** in the affected account and revoke its passkey if appropriate.

The free [Cloudflare Email Sending service](https://developers.cloudflare.com/email-service/api/send-emails/rest-api/) requires an onboarded sending domain and verified destination. Use the dedicated subdomain `alerts.russrealty417.com` and a token restricted to Email Sending. Supply `CF_EMAIL_ACCOUNT` and `CF_EMAIL_TOKEN` in the service’s owner-only `private/alerts.env`. The Russ address defaults to the published business email, with an optional `RUSS_ALERT_EMAIL` override. Set `DANNY_ALERT_EMAIL` for Danny’s own verified address if requested. Russ’s email preference starts enabled, Danny’s starts disabled. Restart `russ-realty-alerts.service` after setup. No credentials go in Vite or the repository. Check status in Account and delivery in Cloudflare’s activity log.

Alerts contain only a generic prompt to open the office. Delivery runs after storage, retries temporary failures and expires after one day. A missing sender credential skips email for that inquiry. Always use the office inbox as the record of receipt.

The browser applies demo pricing, visibility and featured order after loading the public sample catalog. If the office is offline, the original static examples remain available. Hiding an example is a display preference. Its original details are still in the static build. Never place licensed data, credentials or customer information in that build.

## Local housing data

Run `python3 scripts/refresh.py src/market.json` before a new build to update the dated fallback. Add `--rates-only` to check only mortgage rates. The site loads its own `/market.json` on startup and checks again on refocus after an hour. No loan inputs are sent to data providers.

The existing daily check picks up the weekly PMMS release. Both rates and the survey date must pass validation together. An incomplete or older report leaves the previous survey in place. The UI marks a survey more than ten days old as saved. With `STAGING_ROOT` set during configuration, the same job also updates just the public PMMS figures in the private preview. Run `python3 -B -m unittest discover -s tests -p '*_test.py'` to test the updater offline.

On the existing preview host, set `CADDY_BIN` and `RUSS_ROOT` and run `bash deploy/configure.sh` after publishing to install the data updater and the Caddy configuration. Repeat when those files change. The user timer checks daily at 7:10 a.m. Central. News refreshes daily, HUD and FHFA weekly, and the fixed Census 2020–2024 table every 90 days. Review the ACS vintage, labels and source links before switching tables. A failed source retains its previous value and signals a service failure. Check `journalctl --user -u russ-realty-data.service`. New releases preserve newer compatible data from the active release.

## Content and production readiness

The licensed search at `/buy` opens a map of eligible active properties for sale. Pan or zoom to narrow the results. The list also includes properties without verified coordinates when no map boundary is applied. The street layer is separate from Scout. Public sales require a separate approved story. The hero uses generated architectural imagery. Stock photo sources are listed in [image credits](src/credits.json). The mark is a vector interpretation of supplied signage. Keep the Russ Realty Group logo intact. Keep “Powered by The Agency Real Estate” beneath the mark. Identify the displaying brokerage explicitly in any licensed view and confirm prominence with the broker. The site uses no invented awards, testimonials or sales history. Confirm the brand artwork, contact details, service area, brokerage disclosures, image rights, MLS/IDX terms and any verified transactions with Russ before production.

The mortgage calculator uses fixed-rate amortization. Interest totals assume all scheduled payments. The comparison holds taxes and home insurance flat and uses illustrative mortgage insurance. An actual loan estimate should come from a lender. Educational articles and programs have linked sources.

See the [MLS application and release checklist](MLS-READINESS.md) and [buyer paths](ROADMAP.md). Direct ad-platform reporting and self-service appointment booking remain separate work.

For the supplied SOMO rules and launch controls, see [the section-by-section IDX compliance review](SOMO-COMPLIANCE.md) and [MLS readiness](MLS-READINESS.md).
