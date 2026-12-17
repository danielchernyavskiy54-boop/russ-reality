# Russ Realty Group

[Open the public preview](https://russ.chillyx.com/)

An interactive Southwest Missouri real estate website built with React, TypeScript and Vite. Each route has pre-rendered HTML, a canonical URL, social preview metadata and structured data. The sitemap omits individual sample listings, sold examples, credits and saved homes. Search filters live in the URL. Only saved home IDs use local storage. The consultation flow runs in memory, with no submission endpoint. Phone and email links launch the visitor’s apps.

## Run locally

Use Node 24 and pnpm 11. The data updater and preview deployment also need Python 3.9+ with time zone data.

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

For a fresh deployment, configure a static server with the release directory as its working directory, create an isolated tunnel for the preview hostname, set its host header to match, and route it to the loopback address in the Caddyfile. Verify the home page, a detail URL, a direct article link and the robots header over HTTPS. The preview uses user services that start at sign-in.

## Local housing data

Run `python3 scripts/refresh.py src/market.json` before a new build to update the dated fallback. The [funding page](https://russ.chillyx.com/funding) and [market page](https://russ.chillyx.com/insights) check the site's own `/market.json` for newer data. Visitors contact no third-party data services to load it. Sources and check dates are included in the snapshot.

On the existing preview host, set `CADDY_BIN` and `RUSS_ROOT` and run `bash deploy/configure.sh` after publishing to install the data updater and the Caddy configuration. Repeat when those files change. The user timer checks daily at 7:10 a.m. Central. News refreshes daily, HUD and FHFA weekly, and the fixed Census 2020–2024 table every 90 days. Review the ACS vintage, labels and source links before switching tables. A failed source retains its previous value and signals a service failure. Check `journalctl --user -u russ-realty-data.service`. New releases preserve newer compatible data from the active release.

## Content and production readiness

The homes, locations on the diagram, prices and portfolio are illustrative. The hero uses generated architectural imagery. Stock photo sources are listed in [image credits](src/credits.json). The mark is a vector interpretation of supplied signage. The site uses no invented awards, testimonials or sales history. Confirm the brand artwork, contact details, service area, brokerage disclosures, image rights, MLS/IDX terms and any verified transactions with Russ before production.

The mortgage calculator uses fixed-rate amortization. Interest totals assume all scheduled payments. The comparison holds taxes and home insurance flat and uses illustrative mortgage insurance. An actual loan estimate should come from a lender. Educational articles and programs have linked sources.

Future production work includes verified listings, secure administration, consent-based lead delivery and appointment scheduling. See [buyer paths and launch checks](ROADMAP.md).
