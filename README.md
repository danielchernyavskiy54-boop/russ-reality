# Russ Realty Group

[Open the public preview](https://russ.chillyx.com/)

An interactive Southwest Missouri real estate website built with React, TypeScript and Vite. The site uses static page entry points with individual link previews for homes and articles. Search filters live in the URL. Only saved home IDs use local storage. The consultation flow runs in memory, with no submission endpoint. Phone and email links launch the visitor’s apps.

## Run locally

Use Node 24 and pnpm 11.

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

## Content and production readiness

The homes, locations on the diagram, prices and portfolio are illustrative. The hero uses generated architectural imagery. Stock photo sources are listed in [image credits](src/credits.json). The mark is a vector interpretation of supplied signage. The site uses no invented awards, testimonials or sales history. Confirm the brand artwork, contact details, service area, brokerage disclosures, image rights, MLS/IDX terms and any verified transactions with Russ before production.

The mortgage calculator uses fixed-rate amortization. Interest totals assume all scheduled payments. The comparison holds taxes and home insurance flat and uses illustrative mortgage insurance. An actual loan estimate should come from a lender. Educational articles and programs have linked sources.

Future production work includes verified listings, secure administration, consent-based lead delivery and appointment scheduling. See [funding and data ideas](ROADMAP.md).
