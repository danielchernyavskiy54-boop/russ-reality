# Russ Realty Group

[Open the public preview](https://russrealty417.com/)

An interactive Southwest Missouri real estate website built with React, TypeScript and Vite. Public routes have pre-rendered HTML, a canonical URL, social preview metadata and structured data. The sitemap omits individual sample listings, sold examples, credits and saved homes. Search filters live in the URL. Only saved home IDs use local storage. Buyer and seller plans stay in React memory across internal navigation. The buyer model uses the fixed-rate calculator to cap purchase price by monthly payment and upfront cash. Property matching uses each sample’s own HOA. A draft can include selected preferences, an outside listing address and a question. Financial fields require an explicit opt-in for each new draft. Calling, copying or opening email uses the visitor’s device. There is no customer submission or delivery confirmation endpoint.

## How the estimates connect

- The buying plan shows a price based on the monthly target or purchase price, then applies the cash limit. Buyers choose whether savings cover the whole purchase or just the down payment. Unknown savings and zero savings are different. Assistance is never added automatically.
- The plan, calculator, articles and saved-home comparison share a 5% down, 30-year, 6.5% fixed example with 3% closing costs. Property tax and home insurance are fixed examples of $3,000 and $1,800 per year. The conventional example includes $110 in monthly mortgage insurance below 20% down. Every amount can be adjusted. These figures are illustrative and do not track current rates.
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

The build generates directory indexes and a sitemap. Preview pages request no indexing. Serve only the contents of `dist`. Keep tunnel credentials outside this repository and outside the served directory.

## Publish the preview

The current host runs a dedicated, loopback-only Caddy service behind a Cloudflare tunnel. See [the Caddy configuration](deploy/Caddyfile) and [release script](deploy/publish.sh). On the configured host, set `RUSS_ROOT` to the dedicated release directory and run `bash deploy/publish.sh` after a successful build. The script switches the current symlink and retains the prior release as previous. To revert, atomically replace current with a symlink to the previous release. No change to DNS is needed for content updates.

Use `https://russrealty417.com` for public links. GoDaddy holds the registration. The Cloudflare configuration routes the apex, `www.russrealty417.com` and `russ.chillyx.com` through the dedicated Russ tunnel. Preserve each incoming hostname on its own route to `http://127.0.0.1:18791` so Caddy can redirect both aliases to the apex and keep paths and query strings intact. The last tunnel rule returns 404 for unmatched hosts.

Before enabling permanent redirects, verify valid HTTPS certificates for the apex and both aliases. Check a direct link such as `/buy?q=Nixa` through each hostname, then check the home page, a property, an article, the office sign-in page and the robots header. Keep the indexing block while sample homes are public. The preview uses user services that start at sign-in.

## Private demo office

The [office](https://russrealty417.com/admin) has its own API. Vite by itself only serves the static preview. On the configured host run `bash deploy/office.sh` with `RUSS_ROOT` set before running `bash deploy/configure.sh`. Repeat the office step after changes to the service or sample catalog. The installer uses the absolute path of the current Node runtime. Check that path after runtime upgrades. The office runs as its own user service, restricted to Unix sockets. Authenticated writes require the canonical HTTPS origin defined in [src/data.ts](src/data.ts). Republish both the site and the office when that origin changes.

The server creates two random access codes in separate owner-only files under `$RUSS_ROOT/private`, outside the release. Danny and Russ both manage samples. Only Danny records launch reviews. To rotate a code, move only that user's access file to protected storage and restart `russ-realty-office.service` to create its replacement. A service restart invalidates all sessions. Keep codes out of URLs, version control, screenshots and logs. Session cookies expire after one hour. Access files are for a limited preview. Require individual production identities, MFA, recovery and revocation procedures before enabling customer data.

Practice notes and review history persist in `private/office.sqlite`. Use SQLite's online backup mechanism for a consistent backup, and restore only with the office stopped. Review activity is for convenience and is capped at 200 events. No MLS or customer data belongs in this database. An authenticated user can save only a sample topic, sample home and source category from a request. For a signed-in staff member, expand Office practice below the draft to create a sample. The draft and its financial fields never enter the sample payload.

The browser applies demo pricing, visibility and featured order after loading the public sample catalog. If the office is offline, the original static examples remain available. Hiding an example is a display preference. Its original details are still in the static build. Never place licensed data, credentials or customer information in that build.

## Local housing data

Run `python3 scripts/refresh.py src/market.json` before a new build to update the dated fallback. The [funding page](https://russrealty417.com/funding) and [market page](https://russrealty417.com/insights) check the site's own `/market.json` for newer data. Visitors contact no third-party data services to load it. Sources and check dates are included in the snapshot.

On the existing preview host, set `CADDY_BIN` and `RUSS_ROOT` and run `bash deploy/configure.sh` after publishing to install the data updater and the Caddy configuration. Repeat when those files change. The user timer checks daily at 7:10 a.m. Central. News refreshes daily, HUD and FHFA weekly, and the fixed Census 2020–2024 table every 90 days. Review the ACS vintage, labels and source links before switching tables. A failed source retains its previous value and signals a service failure. Check `journalctl --user -u russ-realty-data.service`. New releases preserve newer compatible data from the active release.

## Content and production readiness

The homes, locations on the diagram, prices and portfolio are illustrative. The hero uses generated architectural imagery. Stock photo sources are listed in [image credits](src/credits.json). The mark is a vector interpretation of supplied signage. Keep the Russ Realty Group logo intact. Show “Powered by The Agency Real Estate” as a separate line underneath. The site uses no invented awards, testimonials or sales history. Confirm the brand artwork, contact details, service area, brokerage disclosures, image rights, MLS/IDX terms and any verified transactions with Russ before production.

The mortgage calculator uses fixed-rate amortization. Interest totals assume all scheduled payments. The comparison holds taxes and home insurance flat and uses illustrative mortgage insurance. An actual loan estimate should come from a lender. Educational articles and programs have linked sources.

See the [MLS application and release checklist](MLS-READINESS.md) and [buyer paths](ROADMAP.md). Live listings, production authentication, consent-based lead delivery and appointment scheduling remain separate work.
