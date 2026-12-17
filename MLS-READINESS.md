# SOMO launch review

The public [preview](https://russrealty417.com/) uses fictional homes. The [office](https://russrealty417.com/admin) records manual review steps. Those checks never apply, sign, activate a subscription or publish data.

## Before filing

1. Russ confirms his active SOMO membership, name and email exactly as recorded, brokerage name, designated broker and the broker's signing email. Confirm the agent and broker can approve this particular website. Do not request an MLS password.
2. Review the proposed team name, monogram, phone numbers, advertising and brokerage prominence with the designated broker. The current public wording is provisional. Check the [Missouri advertising rule, 20 CSR 2250-8.070](https://www.sos.mo.gov/cmsimages/adrules/csr/current/20csr/20c2250-8.pdf#page=4) and [RSMo 339.100](https://www.revisor.mo.gov/main/OneSection.aspx?section=339.100).
3. Identify the technology provider and authorized signer. Use `https://russrealty417.com/` as the permanent site URL. Confirm that the provider and hosting arrangement are eligible with [MLS Grid](https://www.mlsgrid.com/vendors). Agree in writing on support, data handling, brokerage control, corrections and termination.
4. The authorized provider uses [MLS Grid](https://app.mlsgrid.com/register), chooses an IDX subscription for SOMO and reviews the pricing before signing. The July 2026 [local rules, §18.4](https://drive.google.com/file/d/1AudKXmnwK6lD0yrw58lX2fMgp34Aq_IY/view) list a $200 establishment fee. Verify the current total, ongoing fees and payer in the portal. Do not assume the provider fee covers membership or that IDX Broker is required.
5. Include the agent and broker, final URL and staging URL. Give the MLS review access. Complete the vendor, agent and broker signatures, review corrections, association approval and billing through the [official process](https://gsbor.com/mls/). Keep executed agreements and tokens outside this repository.

### Draft question for SOMO

> We're preparing an independently developed agent website for a member of The Agency Real Estate. Can you confirm eligibility for a self-hosted SOMO IDX feed via MLS Grid, required vendor registration, current setup and ongoing fees, the proper signers, and how to submit our staging and final domains? Please also confirm the current display package, permitted sold data, disclosure and copyright contacts, and review requirements for financing tools on property pages.

For the broker, verify the exact proposed branding and request permission to submit a separate IDX application. No correspondence has been sent.

## Staging importer

The [API v2 importer](server/idx.mjs) is isolated from the office and the public catalog. The deployment scripts neither install nor start it. Offline tests use fictional fixtures only. The importer selects a limited subset of active records with explicit IDX use, internet and address permission and listing contact information. It excludes unknown flags, private remarks, coordinates, raw records and media. No property is published.

After authorization, verify SOMO field names and values, timestamps, source, attribution contact and applicable limits against [API v2](https://docs.mlsgrid.com/api-documentation/api-version-2.0) and the signed license. Run the importer under a separate restricted account with an owner-only data directory and server-injected environment values `SOMO_IDX_APPROVED=yes`, `IDX_PRIVATE_DIR` and `MLS_GRID_TOKEN`. Never use a Vite variable for a secret. The optional timer templates in `deploy/idx` are disabled and require an isolated working directory and environment file. Place the importer under `~/.local/share/russ-idx-stage/server/` and supply `~/.config/russ-idx-stage/approved.env` with the three settings above and a `PATH` containing the absolute directory of Node 24. Use the timer only after an approved test import and confirmation of the polling interval.

Before publishing, verify a complete first import, incremental updates, deletions and recovery after a failed page or a new restriction. Check for corrections and opt-outs before initial display. A failed import invalidates the staging read. Data older than 12 hours is also unavailable. Add on-call alerts for failed or stale syncs. No real media may be shown until authorized downloading, local storage and deletion are implemented. Never hotlink temporary media URLs.

## Before showing licensed inventory

- Keep the licensed view separate from every demo path, including maps, suggested homes, saved homes and pre-rendered pages. Enforce opt-outs on the server. Remove stale pages, files and cached copies when display permission ends.
- Review the attribution template on cards and details. Supply the actual listing ID, status, authorized firm and contact, approved marks, source, full timestamp, required copyright, exclusion and consumer disclosures. Include current infringement instructions and the designated contact. Obtain wording and artwork from [MLS Grid](https://www.mlsgrid.com/resources) and SOMO. The existing preview notices do not replace these.
- Keep estimates separate from the MLS information. Verify permissions for every marketing placement, sold result and AI use. Keep advertising and co-branding off IDX pages. Retain clear broker control and a way to correct inaccuracies.
- Arrange monitoring for scraping and stale feeds, annual audits, incident response, DMCA escalation, handling of changes in brokerage or provider and termination cleanup under the current agreements.
- Before opening intake, review privacy and retention, secure customer storage, consent, notification routing, backup restoration, access revocation and spam controls. Test an authorized inquiry end to end. Only then review the production host for indexing and campaign launch.
