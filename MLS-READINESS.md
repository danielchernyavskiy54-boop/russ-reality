# SOMO launch review

See [SOMO compliance review](SOMO-COMPLIANCE.md) for the supplied 30-page rules, version discrepancy, specific rule-to-code mapping, and blocking display checklist.

The public [preview](https://russrealty417.com/) uses fictional homes. Keep the launch review in this document, outside the [office](https://russrealty417.com/admin).

## Before filing

1. Russ confirms his active SOMO membership, name and email exactly as recorded, brokerage name, designated broker and the broker's signing email. Confirm the agent and broker can approve this particular website. Do not request an MLS password.
2. Review the proposed team name, monogram, phone numbers, advertising and brokerage prominence with the designated broker. The current public wording is provisional. Check the [Missouri advertising rule, 20 CSR 2250-8.070](https://www.sos.mo.gov/cmsimages/adrules/csr/current/20csr/20c2250-8.pdf#page=4) and [RSMo 339.100](https://www.revisor.mo.gov/main/OneSection.aspx?section=339.100).
3. Identify the technology provider and authorized signer. Use `https://russrealty417.com/` as the permanent site URL. Confirm that the provider and hosting arrangement are eligible with [MLS Grid](https://www.mlsgrid.com/vendors). Agree in writing on support, data handling, brokerage control, corrections and termination.
4. The authorized provider uses [MLS Grid](https://app.mlsgrid.com/register), chooses an IDX subscription for SOMO and reviews the pricing before signing. The July 2026 [local rules, §18.4](https://drive.google.com/file/d/1AudKXmnwK6lD0yrw58lX2fMgp34Aq_IY/view) list a $200 establishment fee. Verify the current total, ongoing fees and payer in the portal. Do not assume the provider fee covers membership or that IDX Broker is required.
5. The provider signs, selects **Include Agent**, and enters the agent, broker, final URL and staging URL. Give the MLS review access. Copy the exact spelling and capitalization the signers will use. Russ signs first and then the broker. Invitations come from `notify@mlsgrid.com`. Handle review corrections, association approval and billing through the [official process](https://gsbor.com/mls/). Keep executed agreements and tokens outside this repository.

### Contact points and proposed scope

- [SOMO MLS](https://gsbor.com/mls/) at `support@somomls.com` handles local fees, participant eligibility, review timing, domain changes and display requirements.
- [MLS Grid](https://www.mlsgrid.com/resources) at `support@mlsgrid.com` handles provider registration, licensing and API questions. Confirm whether the independent developer is eligible before choosing the legal vendor. A brokerage acting as its own technology provider needs to confirm that role itself.
- Support inquiries do not create a license request. Use **Data Consumer/Vendor**, **IDX**, **Southern Missouri Regional MLS** for the approved provider's application. Confirm broker control, the branding and the production URL before filing.

Proposed product description for review

> One public agent website for Southwest Missouri home searches. Visitors can filter eligible listings, view property details and contact the agent. MLS data use is limited to licensed IDX display. The request excludes resale, prospect lists, AI training and automated valuations.

## Private review link

For the Staging URL, use the complete HTTPS link on `staging.russrealty417.com` with its `/review/` path and invitation value. Anyone with the link can open the sample site. The browser removes the invitation from its address bar and keeps a host-only review cookie for seven days. Opening the full link again renews access. The bare domain requires the cookie. Keep the link out of the public site, source control and analytics.

The deployed review copy has static sample homes, an empty sales portfolio and a local-only inquiry test. Phone and email links still open the visitor's own apps. The office, inquiry endpoint and licensed feed are absent. A review of the sample site does not establish approval to display real data.

The existing Cloudflare tunnel routes the staging hostname to a dedicated loopback Caddy service on port 18792. On this host, run `STAGING_ROOT=/mnt/media-ssd/user-data/russ-staging bash deploy/staging/publish.sh` to update only the review build. Keep the release root separate from production. The launch configuration is in [the staging Caddyfile](deploy/staging/Caddyfile). The owner-only `review.env` in the staging root supplies `REVIEW_LINK` (the invitation path component) and `REVIEW_COOKIE` (server-only). To revoke the invitation and existing sessions, replace both with fresh random hex values and restart `russ-realty-staging.service`. Reissue the new link to reviewers as needed.

## Staging importer

The [importer](server/idx.mjs) and [download client](server/idx-transport.mjs) are independent of both sites and the office. The private review link still shows examples. No website or admin endpoint reads the database. Run the offline tests from the repo with Node 24. They use fictional records, simulated responses and temporary SQLite databases.

```sh
node --experimental-strip-types --test tests/idx.test.mjs tests/idx-verify.test.mjs tests/office.test.mjs
```

The server imports **eligible active SOMO listings and all permitted listing photos** in separate passes. MLS Grid confirmed that its data grace period excludes media. Keep photo downloads under normal limits. The [private import command](#first-import-with-galleries) does not publish anything. Even a successful import leaves both websites and the dashboard unchanged.

The importer requires explicit IDX, listing and address display permissions, a positive price and attribution. It keeps permitted search facts such as address, ZIP code, property type, beds, full and half baths, and living area. Use the supplied address when present. Otherwise combine the authorized street components and unit, keeping only a street name when there is no usable number. SOMO omits living-area units and the new-construction flag. Do not infer or retain either, even if unsolicited; old staged copies are scrubbed on migration. Private remarks, owners, raw records, coordinates and signed media links stay out of the database.

| Setting after the operation | Property page | Photo requests |
| --- | --- | --- |
| `--queue-photos` (current store) | 100 rows with Media | Record every eligible photo key, then fetch files separately with `--photos N` |
| `--all-photos` | 10 rows with Media | All eligible photos, preferred image first and then provider order |
| No setting | 50 rows with Media | One eligible cover per listing |
| `--listings-only` | 500 rows, no Media expansion | Zero, even if the provider returns unsolicited media |

The first gallery request selects active records. Incremental requests use the greatest modification timestamp received across all rows, without an active or visibility filter, so withdrawals arrive too. Each page follows the provider's continuation. The importer requests one file at a time using the [original signed link](https://docs.mlsgrid.com/api-documentation/api-version-2.0#media). Only the Property endpoint receives the bearer credential. Photo formats are JPEG, PNG, WebP and GIF. Documents, tours and restricted photos are excluded. A conflicting private permission wins.

SOMO's Media schema omits MediaCategory. Only the signed image path with a recognized file extension qualifies when the category is absent. Verified file signatures determine the actual type. The user launcher reads the pinned storage hostname from `$HOME/.config/russ-idx-stage/media-host` (0600). When configured, the image client allows a single HTTP 307 to that exact MLS Grid R2 host, with HTTPS, an AWS signature and a matching filename. The second request omits credentials and refuses further redirects. If the host changes, verify the new destination before replacing the pin. Never save a signed URL.

SQLite stores each file once by MediaKey. The ordered gallery, listing changes, removals and verified checkpoint commit together on the final page. Cached files can survive an interruption without becoming readable. Resuming uses the saved page and fetches only missing images with fresh links. Changed or removed images are purged at promotion. Keep exactly one importer per subscription so the request and byte counters cover all activity.

### Stale listings and recovery

Run `IDX_PRIVATE_DIR="$PRIVATE_DIR" node server/idx.mjs --prepare` as the owner with the **absolute path to the correct private directory**. This local operation opens or creates `idx.sqlite`, migrates the schema and records any required reseed. It needs no credential or network. Check the path first so a newly created empty store cannot be mistaken for the old one.

- **`lastComplete`** records the last verified completion. It survives a failed attempt. The provider cursor tracks the newest listing change and can stay the same through many successful polls.
- **`readable`** is false during a run, after a failure and at 12 hours since the start of the last completed run (a long import must catch up before becoming readable). With verified history still inside the removal window, retry the interrupted import or run a normal delta. A successful empty delta can restore visibility in this case.
- **`requiresReseed`** is a permanent stop for this database. MLS Grid removes withdrawal notices after seven days. The importer counts conservatively from the start of the last verified run, including time spent paging and retrying. At seven days, or if a populated store has no trustworthy checkpoint, it refuses to fetch or resume. A pending first import also expires after seven days. Row counts can remain nonzero while all listings and photos are hidden.

If `requiresReseed` is true, recovery is manual.

1. Keep the timer disabled and stop all writers and readers. Keep the old database, its journal or WAL files and any cached material isolated under the applicable retention rules. Never clear the cursor, edit timestamps or try `--initial` or `--rebuild` on that file.
2. Set aside the entire old private directory. At the configured path, use a new, empty owner-only directory (0700) with no database, sidecars, media or checkpoints copied from the old store. Check the [storage setting](#manual-checks-on-this-server) and mount first. The system unit uses its own `$STATE_DIRECTORY/private`. Use the same service identity and credential scope. Run the local `--prepare` command above in the new directory and verify zero rows, no last completion, no pending mode, no resumable pages, `readable: false` and `requiresReseed: false`.
3. After approval and coordination of the new download window, an authorized operator starts **one** manual import on the new store using the agreed photo setting. Account for any recent subscription usage and photo cooldowns. The importer never starts recovery on its own.
4. After completion, run one catch-up delta with the same photo setting. Verify integrity, a recent `lastComplete`, zero resumable pages, `requiresReseed: false` and `readable: true`. Test removals and any authorized photos privately before considering a return to service. Keep the old copy out of service.

### Private connection check

On the HP server, run `~/.local/bin/russ-mls` from a terminal as the normal user. The installed command is a copy of [connect.py](deploy/idx/connect.py). Paste the MLS Grid subscription token only into the hidden prompt. It makes one HTTPS request to the [SOMO metadata endpoint](https://docs.mlsgrid.com/api-documentation/api-version-2.0#metadata) and reports missing importer fields by name. It requests no listings or media. Use `~/.local/bin/russ-mls --check` to repeat that check with a saved credential.

After a successful schema response, the tool saves a user-scoped encrypted credential at `~/.config/russ-idx-stage/mls-grid-token.cred`. It refuses to replace an existing file. This check does not start the importer, enable a timer or establish that real listings can be displayed. The encrypted user credential cannot be copied directly into the system service's plaintext credential path. Provision the service separately during authorized deployment. Never put secrets on a command line, in a chat, or in the website.

### Manual checks on this server

The user launcher reads the absolute database directory from `$HOME/.config/russ-idx-stage/storage-dir` (0600) when present. On the HP server this points to the private data disk, outside both site roots. The directory must be owner-only (0700), the database owner-only (0600), with no symlinks. If the configured database is missing the launcher stops. Restore the mount and verify the original file. Do not remove the setting to bypass a missing disk. Without a setting, an unconfigured installation defaults to `$HOME/.local/share/russ-idx-stage/private`.

Use `bash deploy/idx/private-stage.sh --preflight` to verify that the importer can load the existing encrypted credential and open the private database. This runs locally, records no property information and makes no network request. A separate `--verify` check requests the source and IDX permission flags for at most one active SOMO property. It follows no further pages and prints only the outcome. Its result confirms API access only.

### First import with galleries

**These commands access live data.** Use one writer. Keep the timer disabled. For a first seed only, confirm SOMO authorization and the data window, then run `python3 -I deploy/idx/connect.py --check` and verify the selected fields. Run `--preflight` on an empty private database. Require zero listings, zero photos, no transfer, no prior completion and `requiresReseed: false`.

Set the two UTC guard times in the shell using `YYYY-MM-DDTHH:MM:SSZ` inside the approved data window. If support confirms it is already active without an exact end, use a short local cutoff for the immediate run. Never assume a full 48 hours remain. Leave 31 seconds for the last HTTP timeout. Run this first command only for a new store or to resume its first pass.

```sh
export SOMO_IDX_WINDOW_START SOMO_IDX_WINDOW_END
SOMO_IDX_APPROVED=yes bash deploy/idx/private-stage.sh --initial --queue-photos
```

Verify that the data pass committed. Check `--preflight` for a healthy database, expected listing count, zero resumable pages, a recent `lastComplete`, `pendingMode: null`, `readable: true` and `requiresReseed: false`. A successful data pass can have many `pendingPhotos`. These are eligible files still to download. This is separate from an unfinished data pass. An incomplete first page can have zero resumable pages with a pending mode.

### Catch up and download photos

On the existing queued store, run the delta first, then a bounded batch under normal limits. This example downloads at most 100 photos. Adjust the batch size to the available quota. Never run the first seed again to fill missing photos.

```sh
unset SOMO_IDX_WINDOW_START SOMO_IDX_WINDOW_END
SOMO_IDX_APPROVED=yes bash deploy/idx/private-stage.sh --delta --queue-photos
SOMO_IDX_APPROVED=yes bash deploy/idx/private-stage.sh --photos 100
```

Each batch prioritizes missing covers, then fills the remaining galleries. It rechecks the prefixed listing IDs in groups with fresh Media links, skips changed listings until a delta, removes revoked listings, and commits one verified file and its position at a time. Photo passes never extend listing freshness. Run another delta for deferred records, after large batches and before the 12-hour cutoff. A subsequent data sync reuses unchanged files and purges removed photos. Use the original sync mode throughout. The older inline gallery mode uses `--all-photos` for both initial import and deltas on its own store.

The [hourly data limit](https://docs.mlsgrid.com/#rate-limits) exempts completed photo bytes. Locally, count every Property and Media request, all daily bytes and failed attempts. Keep headroom for listing updates. The disk reserve is 5% up to 20 GiB. For a budget stop, low space or HTTP 429, check the cause before resuming. Failed image attempts have a one-hour cooldown. Repeat a recoverable job in its original mode. Never erase a cursor or use `--rebuild` to bypass a mismatch. If `requiresReseed` is true, follow [stale listing recovery](#stale-listings-and-recovery).

### First import without photos

Only if a separate, approved plan calls for zero photos, use `SOMO_IDX_APPROVED=yes bash deploy/idx/private-stage.sh --initial --listings-only` on the empty store. Keep `--listings-only` for its authorized deltas. Verify `downloaded: 0` and `photos: 0`. This mode rejects expanded continuations. It is never a fallback for a pending gallery job.

The launcher runs a single job with a user-scoped encrypted credential and owner-only SQLite storage. The system unit below has a different credential scope and state directory. Any later switch needs a planned, verified migration of the credential, database, photo cache and checkpoints.

### Authorized system service deployment

After SOMO approval and payment, verify the selected fields and permissions against SOMO metadata and [API v2](https://docs.mlsgrid.com/api-documentation/api-version-2.0). Coordinate the initial import window with support@mlsgrid.com per the [developer guide](https://www.mlsgrid.com/resources). Do not send the token or real listing records to chat, analytics or logs.

The disabled [service](deploy/idx/russ-idx-stage.service) is a **system** unit. Install the two server modules as root-owned files in `/usr/local/lib/russ-idx-stage/` and verify the Node 24 executable path. The service uses a dedicated dynamic identity and its own state directory, separate from the rehearsal file. Use a root-only directory `/etc/russ-idx-stage/` (0700). Write the token with a hidden local prompt to `mls-grid-token` (0600), loaded by systemd as a credential. The adjacent `approved.env` (0600) contains `SOMO_IDX_APPROVED=yes` only after approval. If using this unit instead of the user launcher, supply the confirmed window variables for the initial import, `IDX_IMPORT_ACTION="--initial --queue-photos"` and subsequently `IDX_IMPORT_ACTION="--delta --queue-photos"` for ordinary authorized updates. Set the verified `SOMO_IDX_MEDIA_HOST` when a storage redirect is required. Remove expired window settings after the coordinated import. Keep the timer disabled.

Check attribution, removals, any authorized media and error handling privately and configure failure alerts before any scheduling or display. Confirm §13.3 distribution limits before exposing any public inquiry (supplied edition: at most 100 current and 50 sold/pending listings); no pending/sold data under the current sync scope.

Under [the vendor agreement, §VII](https://www.mlsgrid.com/resources), report the actual domains and subdomains displaying licensed data monthly and on request. Confirm the submission method and usage fields with MLS Grid. Never include a private invitation, credential or customer data in a domain report.

## Before showing licensed inventory

- Keep the licensed view separate from every demo path, including maps, suggested homes, saved homes and pre-rendered pages. Enforce opt-outs on the server. Remove stale pages, files and cached copies when display permission ends.
- The separate IDX attribution and full consumer disclosure templates are not wired to the fictional inventory. Review on real licensed cards and details; supply the actual listing ID, status, authorized firm and contact, approved marks, source, full timestamp, required copyright, exclusion and consumer disclosures. Include current infringement instructions and the designated contact. Obtain wording and artwork from [MLS Grid](https://www.mlsgrid.com/resources) and SOMO. The existing preview notices do not replace these.
- Keep estimates separate from the MLS information. Verify permissions for every marketing placement, sold result and AI use. Keep advertising and co-branding off IDX pages. Retain clear broker control and a way to correct inaccuracies.
- Arrange monitoring for scraping and stale feeds, annual audits, incident response, DMCA escalation, handling of changes in brokerage or provider and termination cleanup under the current agreements.
- The preview has real inquiry intake in its own database. Before advertising, confirm privacy and retention, notification routing, backup restoration, access revocation and spam controls. Test authorized delivery on the intended devices. The [selective search release](SEO-RELEASE.md) excludes the homepage and inventory. Review MLS display permissions and the live listing lifecycle before expanding indexing or advertising.
