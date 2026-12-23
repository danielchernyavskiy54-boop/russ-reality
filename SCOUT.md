# Scout in the office

## Start in Scout

[Scout](https://russrealty417.com/admin?tab=scout) opens on **Search**. Type a street address and city, then choose a match. Try **Nixa City Hall** to see an example without saving anything. Include the apartment or suite when more than one address shares a location. If the address isn't listed, try the **Area map** or save the address for later. No list or file is needed.

The report brings together available property details, aerial photos, land checks and local records. Switch dates to compare photos. A building outline estimates the ground it covers, which can differ from living area. Lot lines and flood checks are approximate. A layer that fails to load stays marked as unavailable. Choose **Refresh report** to try again.

The owner name and parcel number appear under the address when the record matches. The same information follows the address onto the **Area map**, including full screen. A Greene County tax bill gets a separate label because the person named on a bill can differ from the owner. **Owner in saved notes** is a name your team entered.

If the record service times out, Scout tries once more. **Retry record** appears if the service is still unavailable. An unmatched address or a shortened street label can leave ownership unconfirmed.

**Listed at this address** shows public offices and businesses. A business can be a tenant. **In your contacts** shows matching inquiries and linked contacts, including available phone numbers and email addresses. **Do not contact** hides both groups. Searching never creates a lead or sends a message.

**County records** shows phone numbers and available office emails for the assessor, recorder and collector. Use **Contacts** or **County office** to jump to these details on the same page. **Official websites** holds optional sources for checking a deed, tax bill or permit.

- **Christian County** uses the City of Nixa’s October 2026 address file for parcel numbers. For an exact match Scout also checks the name on the city’s map. The property report links to the relevant page in the city’s [January 2022 to October 2026 permit reports](https://www.nixa.com/building-permit-data-reports/).
- **Greene County** uses Springfield’s July 2023 parcel file. Appraised and assessed values only appear if land and building amounts add up to the published total. For a selected address, Scout checks the [collector’s search](https://greenemo.devnetwedge.com/) by parcel number. It shows a dated name only for a single real estate result with the same number, street and city from this or last year. [The collector explains](https://greenecountymo.gov/collector/faq/real.php) why a statement can show just one name. To verify the source, open **Official websites** and choose **Property taxes**. Verify ownership with the recorder.
- **Jasper County** uses the September 2026 county map published by the City of Joplin. If the map omits a direction or street type, **Parcel under pin** identifies the mapped lot and shows the short label. Only a full street match can trigger a single owner lookup. Confirm the current deed with the county.
- **Taney County** uses the county’s December 2026 GIS map. After the address, polygon and parcel identifiers agree, Scout can check the name currently displayed on that map. The recording date refers to a recorded document. Verify the deed and current ownership with the county. No map establishes legal title.

Use **Save site** to keep a property and add notes. Open a **Property report** from the **Area map** or **Saved** to check a location again. **More** holds the Nixa tools and optional record comparisons.

## More → Find sites

[Next up](https://russrealty417.com/admin?tab=scout&view=next) shows overdue and due sites first, then new permits on watched streets and unfinished checks. Tap the site to open the relevant form. Future reminders, finished sites and sites marked **Do not contact** stay out of the queue.

For a new search, pick a Nixa street to see the remaining mapped lots. Scout sorts streets by new residential permits in the last two loaded months, then by the change from the previous two months and the number of unsaved lots. Hover or focus a street on a large screen to preview the approximate outlines when there is no saved work. Save a lot to remove it from these suggestions. Use **Land → All lots** or **Saved** to revisit it.

Permits show construction activity on a street. Verify each individual lot’s boundaries, current use, ownership and availability. The map does not indicate willingness to sell.

## Owner check

[Scout → More → Owner check](https://russrealty417.com/admin?tab=scout&view=owners) replaces the paid lookup screen. The previous `view=trace` link opens the same free tool. Choose **Try example** for fictional properties isolated from Saved.

**Starting with just addresses?** Choose **I only have addresses** when there are no checked properties yet. Paste one street and city per line. Include the ZIP and unit if available. Repeated plain addresses are grouped, keeping different units and ZIPs separate. Use the county filter to work through one county at a time. Choose **Check county records** or **Open site** and confirm the county. Verify the owner and parcel against the county records. Add the source and date, then save. The list updates in place. Once you have checked records, use **Compare lists** to paste more addresses.

1. Use saved, checked county records, **Enter one** from a property document, or **Open owner file**. Only use records the brokerage can use for this purpose. Omit MLS Grid data and contact details.
2. **Check one** searches by name, address or county and parcel. Supply both the name and property from a separate document to compare. A name alone always needs review.
3. **Compare lists** checks up to 1,000 properties. Paste street and city on each line or enter records with column names. Include an Owner column to check the names too. **View estate records** appears for explicit estate wording in the source, without making a determination about a death.
4. **Review site** opens an editable draft. Choose the county, double-check the property and ownership details, and save only an authorized record. The comparison never marks a deed verified, associates a lead, contacts someone or initiates a paid search.

The owner file accepts up to 25,000 rows. Both files accept UTF-8 CSV or TSV up to 5 MB each. Use the blank template inside the tool. Include Owner, Address and City or Owner, Parcel and County. State, ZIP, unit and record date can supply extra context. Keep parcel numbers as text and include the full unit. In comma-separated files, quote values that contain commas. An incomplete location, joint title, trust, estate or conflicting details need human review. A missing record says nothing about property ownership outside the supplied files.

Scout suggests Greene or Christian County when one street and city match a single point inside one county in the Springfield and Nixa map data. The address map downloads once when needed in the signed-in dashboard. Incomplete or conflicting details, shared pins and gaps in coverage require manual review. A suggestion may fill a new address draft. It never updates a saved record, determines ownership or authorizes contact.

The comparison runs entirely in the browser. Switching away from the tool or using **Clear files** discards temporary rows. Previously saved site data stays in the authenticated office. No new API key, server process or database is required. The inactive legacy connector is outside this workflow. The test suite covers address-only walk lists, recorded estate wording, conflicting identities, protected sites and maximum-size lists.

## Find a site

Open [Find sites](https://russrealty417.com/admin?tab=scout&view=find) or sign in at `/admin` and choose **Scout → More → Find sites**. Start in Nixa. Use **Check on area map** to investigate a lot. For other towns, open **Area map**.

- **Land** shows 142 places to verify on 13 streets. Try **S Black Sands Ave** or choose a subdivision below the photo. Tap a white outline to change lots. Gold marks the selected lot. Drag to explore, pinch to zoom, or use the crosshair to return to the lot. The map icon opens the same lot on the Area map. **Review lot** opens a private draft. Save an observation, a note or a follow-up date.
- **New builds** compares the two latest report months with the previous two. The desktop bars show January through October on one scale. Select **Watch** to save a street. After a reviewed data update, streets with new permits since your last review rise to the top. Mark them reviewed or stop watching. Stopping keeps your notes. Finish a saved street to pause it.
- **Renovations** maps 7 residential alteration and 8 addition permits across 14 streets. Tap a report to open the original PDF page. An alteration can be as small as installing a water softener. Rental permits (REN) are excluded. Use **Record an observation** for a specific address you visited or have permission to review. A permit alone is no evidence of damage.

Open a specific property to use **County records**. Copy its address, check the county map and compare the legal description with the recorder's index. Enter the parcel number, owner of record, source and date only when you have a basis to retain them. Several developments share parcel numbers across many addresses in the city layer. Scout does not prefill owner details or parcel IDs. Determine current ownership independently. The Christian County [public viewer](https://christiangis.integritygis.com/H5/Index.html?viewer=christian) and [recorder](https://www.christiancountymo.gov/offices/recorders-office/) are linked from the editor, as are the Greene County [assessor](https://greenecountymo.gov/assessor/search/) and [recorder](https://greenecountymo.gov/recorder/).

In **Builder options**, choose the owner's stated goal. [Bussell](https://bussell-homes.com/sell-land-to-bussell/) invites land submissions. [Daher](https://daherconstructiononline.com/nixa-mo/) and [ArcNova](https://arcnovahomes.com/build-on-your-lot/) describe custom builds. [H.A. Construction Design](https://haconstructiondesign.com/residential/) describes residential remodeling. These links establish the type of service only. Ask about fit and current availability. A draft appears when the record check is complete and the owner has authorized an introduction to that specific company. Changing the company or owner clears the approval. **Do not contact** suppresses the draft for this site. It doesn't change unrelated CRM communication preferences. Nothing sends automatically.

## Search Southwest Missouri

Open [Scout → Area map](https://russrealty417.com/admin?tab=scout&view=map). Drag with one finger. Pinch or double-tap to zoom. A numbered circle groups nearby locations. Tap it to zoom in. Tap a spot to select it without moving the map.

Choose a city or jump to a county. Turn **Addresses** or **Lot lines** on or off. **Layers** adds building outlines and **No building outline**. At street level the orange lots have no mapped building inside or near their boundaries. A road, common area or recently built property may also be highlighted. Verify conditions on site.

An address dot shows the property at that location. A shared dot offers choices. If Scout can only find the block, it highlights the road and leaves the property unconfirmed. Use a city or ZIP with the street. **Street photos · Nixa** and **City map · Nixa** are separate tools for the city reports.

Choose **Expand map** beside search to use the whole screen. The curved arrow returns to the previous view. The crosshair brings back the selected pin or planned route. **Done** keeps your place. **Site details** takes you to the selected property. Use **Ctrl+K** or **⌘K** to search in full screen and **Esc** to close search or exit.

Search by address, town, or latitude and longitude. A nearby address can be a different property. If multiple addresses share a location, use the address search to select a unit. Use **Save site** to keep the location in the office.

- **Site** offers street view and aerial photos. Compare **2024** and **2020** at the same zoom. Choose **Check this site**, then tap a result to see its source notes and any nearby shapes. These are screening checks near the pin. Verify the full parcel, permitted uses and utility access separately. No mapped feature within 400 feet does not rule out a hazard. An unavailable layer means Scout could not verify coverage or obtain complete data.
- **Drive** starts on the local street map. Add two to ten different stops near public roads. Put the starting point first. One way keeps the original last stop fixed. Round trip returns to the start. OSRM estimates travel time from the downloaded road network, with no traffic, closures or time at stops. Directions and Street View open Google Maps only when selected.
- **City** opens Nixa’s [project tracker](https://www.nixa.com/project-tracker/), planning and council agendas and [permit reports](https://www.nixa.com/building-permit-data-reports/). Agenda updates are sorted by page modification date. The local model can label relevant excerpts, with keyword matching when it is unavailable. Use the linked city source for the date, full text and status. A proposal can change before approval.
- **Rental** uses six amounts you enter. Cash flow subtracts expenses and principal and interest from rent. Yield divides a year of rent less expenses by purchase, repairs and closing costs. Keep mortgage payments separate from operating expenses. The worksheet and route belong to this visit. Changing properties does not clear the worksheet. Use Reset before entering a different scenario.

The regional index combines city and county address files, Missouri and US DOT records and OpenStreetMap. It is separate from licensed MLS data. Coverage varies, especially in rural areas. The December 2026 build covers 36.48–38.50° N and 94.65–91.50° W. Springfield and Nixa provide local zoning and tract or lot outlines where available. Springfield supplies the sewer layer. The Missouri Land Survey Program supplies [county boundaries](https://gis.mo.gov/arcgis/rest/services/BaseMap/county_boundary/FeatureServer/0).

The map uses [Missouri aerial photos](https://msdis.missouri.edu/web-services/), USDA NAIP, Missouri elevation data, [FEMA](https://www.fema.gov/flood-maps/national-flood-hazard-layer), [USFWS](https://www.fws.gov/program/national-wetlands-inventory) and [Missouri DNR](https://gis.dnr.mo.gov/host/rest/services/geology/sinkholes/MapServer/1). Distances to known or probable sinkholes use mapped features. DNR’s estimated accuracy is shown when available. Lidar uses five elevation samples around the pin. The two axes each span 100 feet. The displayed slope combines those two gradients.

## Compare a street

Open **Scout → City map → New since July** and choose **E Turtle Rock Rd**. Select **See a nearby change** to inspect the road loop south of the street. Pinch to zoom in, drag the photo to pan, or drag the white handle to compare years. Choose a month to see the original city report.

Choose **Save street** for a general question or **Drop pin** for a particular spot. Use **Add site** for a place outside the map. Add a follow-up date for a reminder in **Today**. Both staff accounts see the same notes and can link an existing lead. Marking a site finished keeps its notes in **Saved**. Deleting a site leaves the lead intact.

The office never creates an inquiry or contacts anyone from Scout. Opening Google Maps is optional. Only the approximate coordinates go into that link. Verify the actual lot, legal access, utilities and current status independently.

## What the map covers

- The [city reports](https://www.nixa.com/building-permit-data-reports/) cover January through October 2026. We count unique residential new construction (RNC) IDs by report month, including a prior-year ID appearing in January. One multi-address permit counts once. Of 152 permits, 136 have a street and 16 have no address. A permit can cover multiple homes. The city's front-page summary uses different categories. July through October omit applicants.
- **New since July** means the street appears in July through October with no matching RNC rows in the previous six reports. It says nothing about how old the street is. Map bubbles group nearby streets. Each count covers the entire named street.
- The [Nixa community map](https://www.nixa.com/community-map/) supplies the October 2026 road lines. The public [USDA NAIP images](https://imagery.msdis.missouri.edu/arcgis/rest/services/NAIP) are from 2020 and 2024. None of the photos show 2026 activity. A nearby project is context. A photo cannot establish availability, occupancy, ownership or an intent to sell.
- The December snapshot checks 703 city address points on the 28 mapped streets against the October 22 address layer, November 3 zoning layer and December 18 residential structure layer. Layer updates can precede or follow actual construction. The screen uses single, numbered R-1 subdivision polygons of 300–5,000 square meters, one matching screened address and a nearby mapped building within 200 meters. It rejects duplicate surveyed lot labels within each query area, intersections or near misses within one meter of mapped homes, ambiguous polygons and matching new-home permit addresses. Area comes from the projected polygon and is approximate. Sixteen permits were missing addresses. No score estimates vacancy, legal boundaries, buildability or sale interest.
- `server/scout-data/nixa.json` holds the reviewed street counts, month links, questions and map geometry. Each pair of square JPEGs shares a fixed UTM zone 15N extent (EPSG 26915). Each pin is stored in thousandths of that extent. Keep existing frame centers, sizes and street IDs stable, or migrate pins before changing them. Nearby streets sharing a frame also share its pins. The city view has its own scale.

## Manual review

This is a dated snapshot. Browsing the map works without a model. The municipal data tools run manually outside the office and never read the CRM, MLS, browser sessions or credentials.

1. Put the official monthly PDFs in a private temporary folder as `01.pdf` through `10.pdf`. Run `node scripts/scout-permits.mjs /path/to/folder` with Poppler installed. It compares all 280 street-month totals, checks permit IDs and verifies the linked pages. Review changed layouts and new street names against the source. The check never rewrites the map.
2. Run `node scripts/scout-review.mjs --locate turtle` to propose a spot based on changes in straight edges. For an optional second look, `node scripts/scout-review.mjs --vision turtle` sends two small, matched crops to local Gemma 4 31B, one year at a time. Compare with the original photos. Changes in shadows, contrast or pavement can give false positives.
3. Use `node scripts/scout-review.mjs --questions turtle` to preview the prompt without running AI. `node scripts/scout-review.mjs --draft turtle` asks the same local Gemma worker for one question per street. Only a known map area can be requested. The worker uses its bundled public snapshot and writes nothing to the office.

Keep only reviewed observations and useful questions. Never import unverified model statements as permit facts. The ten highlighted spots were checked against the photos. Several other suggested areas were omitted.

### Check for new city data

Run `node scripts/scout-permits.mjs --check-latest` to compare links on the city index with the approved reports. This checks for added or removed links. It cannot detect a PDF replaced in place. Recheck the PDFs themselves before publishing.

For a map update use Python 3.11 or later with Shapely 2.x, Node 24 and Poppler. Keep PDFs and output outside the web root. Run the following on demand with the reviewed monthly PDFs.

```sh
python3 -B tests/scout_land_test.py
python3 scripts/scout-land.py /path/to/folder > /path/to/research-candidate.json
diff -u server/scout-data/research.json /path/to/research-candidate.json
```

The generator queries public map layers for geometry and limited address, road, lot and zoning fields. Review the changes before replacing `research.json`. When adding a report month, update the streets, page references, report URLs, time labels, tests and counts in tandem. The watch marker is the number of 2026 reports reviewed. Introduce a year-aware marker and migrate existing watches before rolling into another year. Preserve saved references and photo frames. Never mix a newer permit map with older land exclusions.

### Local Gemma 4 31B

Scout uses one private worker for exterior photo checks, agenda labels, aerial comparisons and draft questions. The last two are manual tools. Earlier reviewed annotations stay as they were. Browsing Scout, mortgage math, address matches, lead records and MLS imports run without a model. No MLS feed, office session or CRM record is passed to Gemma.

On this Linux host, the worker reads the installed `gemma4:31b` model and vision projector from `/mnt/media-ssd/ollama-models`. It runs Ollama’s bundled `llama-server` directly in offline mode on the RX 9070 XT and RTX 2080 Ti. It leaves the shared Ollama service alone. Only fixed Scout requests go through the owner-only socket in `$XDG_RUNTIME_DIR`. The service permits Unix sockets only. There’s no cloud fallback, model download or scheduled job.

With `RUSS_ROOT` set to the existing office directory, run the following on the office host. The office backend and the map worker also need the matching bundles. Install the photo helper after the matching office route is in place.

```sh
node scripts/scout-gemma.mjs --check
bash deploy/scout-gemma.sh
bash deploy/scout-photo.sh
```

The file check and installation do not load the model. The first request can take a minute. Requests run one at a time. After 15 seconds of inactivity the worker stops its own model and releases the GPU memory. Before a load it checks for competing model processes, NVIDIA video encoding or decoding, and at least 14,000 MiB of AMD video memory, 9,250 MiB of NVIDIA video memory and 11,000 MiB of available system memory. The checks repeat during startup. They cannot reserve the cards against an unrelated application starting later. If busy, Scout uses keyword labels for agendas and leaves photos for manual review. The command-line tools report an unavailable model.

Run `node --experimental-strip-types --test tests/scout-gemma.test.mjs` for synthetic checks. To take just the model offline, run `systemctl --user disable --now russ-realty-scout-gemma.socket` and `systemctl --user stop russ-realty-scout-gemma.service`. Re-enable the socket to restore on-demand access.

### Optional local photo check

The private JPEG helper starts only on a photo check. It exits after 105 seconds without a connection. Opening Scout or selecting a file does not start Gemma.

To turn off on-demand review, run `systemctl --user disable --now russ-realty-scout-photo.socket`. For a temporary standalone test with the socket unit disabled, run the following and stop with Ctrl+C.

```sh
node scripts/scout-photo.mjs "$RUSS_ROOT/private"
```

Reopen the office after starting the helper. Choose **Site condition** on an individual site and select a permitted exterior photo. Avoid MLS, Street View, people, plates, signs or confidential documents. Tap a detail to zoom in or move the view with the arrow keys. Choose **Full**, **2×** or **3×** to adjust it. The preview and exposure checks run on your device. Only pressing **Check photo with Gemma** sends the visible crop to the authenticated office endpoint. That endpoint strips metadata, uses the owner-only Unix socket, and never stores the image in the CRM or portfolio. The helper passes the crop to the private Gemma worker. It takes one request at a time. Only a fixed hint can return to the browser. A positive cue requires two agreeing passes and visible evidence. Disagreement, unclear results and missed damage are possible. Review the original manually. Scout never records an observation from model output. The standalone preview has no model connection.

## Serving and testing

Deploy the office backend before the matching front end through the existing release process. The office installer places the JPEGs under the private server directory. Access to `/api/office/scout` and approved image filenames requires an office session. The office stays restricted to Unix sockets. No model service or third-party map key is needed for the dashboard.

Saved sites use `scout_sites`, `scout_research` and `scout_pins` in `clients.sqlite`, included in the existing office backup. Edits check record revisions. Deleting a site removes its research and coordinates. Forgetting a linked contact removes the link and clears matching owner details. Avoid personal contact information in free-text notes. The standalone offline preview has its own local storage and no connection to the office. Use sample details only.

Run `pnpm test` and `pnpm build`. Verify a pin across adjacent streets, the dated reminder in Today, the existing-lead link and the private photo routes with isolated office data before release.

## Regional map operations

The [private Area map](https://russrealty417.com/admin?tab=scout&view=map) is a separate lazy-loaded office view. Both GET requests for tiles and fonts and POST requests to `/api/office/scout/map` require an authenticated office session. Queries, routes and geographic checks use POST bodies. The office validates the operation and passes only the fields needed to a mode-0600 local socket. Responses are private and uncached in the browser. The office, photo helper, listings importer and staging site remain separate.

- `russ-realty-scout-map.socket` starts `russ-realty-scout-map.service` on demand. The worker closes after two minutes without new connections. An inactive service with an active listening socket is normal.
- The worker uses read-only SQLite, local MapLibre vector tiles and font glyphs, and a local OSRM driving graph. Local search and directions do not call a commercial map provider. The worker has no office account, MLS credentials, customer database or payment key as inputs.
- Government services receive map extents or approximate coordinates for requested imagery, elevation and geographic features. The Nixa, Taney and Jasper owner checks send a single public map object number. The Greene tax check sends a single 12-digit real estate parcel number to the collector’s search. All four bypass the shared map cache and require matching parcel and address details before a name can appear. Scout does not send contacts, notes or saved-site titles, import owner names in bulk, or automatically write one into a lead or saved site.
- For agendas, only Nixa's selected public excerpts go to local Gemma 4 31B. It chooses from a fixed set of labels. It cannot post a message, alter a site, or write the displayed excerpts.
- To inspect the live directory, run `systemctl --user show -p WorkingDirectory --value russ-realty-scout-map.service`. To disable the optional service, stop the socket and service together with `systemctl --user disable --now russ-realty-scout-map.socket` and `systemctl --user stop russ-realty-scout-map.service`. Existing saved sites stay in the office database.

### Building a replacement data set

Use a new private work directory outside the site and any synced folders. Never build over a running index. This is a manual refresh. Check data terms, source health, dates and attribution before publishing.

1. Use [Protomaps builds](https://docs.protomaps.com/basemaps/downloads) and [Geofabrik Missouri](https://download.geofabrik.de/north-america/us/missouri.html) from matching dates. Verify the supplied checksums. The enlarged build uses December 20, 2026 street tiles, `pmtiles` CLI 1.31.2, Osmium CLI 1.19.0, and [Project OSRM](https://github.com/Project-OSRM/osrm-backend/releases/tag/v26.10.0) 26.10.0. The installer checks the pinned native add-on for x86-64 Linux. Use matching binaries, car profile and add-on.
2. Set `WORK` to the private work directory, `OSRM` to the extracted binaries and `TILES` to the URL of the matching PMTiles archive. Place the Missouri PBF at `$WORK/missouri.osm.pbf`. Install the Python packages `pmtiles`, `osmium` and `requests` in a temporary environment. From the repository run the following commands.

```sh
umask 077
mkdir -p "$WORK/drive" "$WORK/fonts"
pmtiles extract "$TILES" "$WORK/roads.pmtiles" --bbox=-94.70,36.43,-91.45,38.55 --maxzoom=15 --overfetch=0.12 --download-threads=3
osmium extract -b -94.78,36.39,-91.35,38.65 --strategy=complete_ways "$WORK/missouri.osm.pbf" -o "$WORK/drive/ozarks.osm.pbf"
python3 scripts/scout-index.py "$WORK/roads.pmtiles" "$WORK/drive/ozarks.osm.pbf" "$WORK/index.sqlite"
"$OSRM/osrm-extract" -t 3 -p "$OSRM/profiles/car.lua" "$WORK/drive/ozarks.osm.pbf"
"$OSRM/osrm-partition" -t 3 "$WORK/drive/ozarks.osrm"
"$OSRM/osrm-customize" -t 3 "$WORK/drive/ozarks.osrm"
```

3. Provide `drive/node_osrm.node`, the matching source distribution's `drive/LICENSE.TXT`, and the [Noto Sans Regular glyphs](https://github.com/protomaps/basemaps-assets) in `fonts/` as `0-255.pbf`, `256-511.pbf`, `8192-8447.pbf` and `OFL.txt`. The Springfield notice is obtained by the index builder. Retain that notice and the visible OpenStreetMap attribution.
4. Run `pnpm test` and `pnpm build`. Test the new directory with the exported `geography` function from `server/scout-worker.mjs` in isolation. Check the SQLite integrity and counts, address matches, road snaps, both image years, flood and jurisdiction coverage, project links and the official map disclaimers.
5. For first installation on an existing office host with `RUSS_ROOT` set, run `bash deploy/scout-map.sh "$WORK"`. It copies only runtime files into a versioned private directory. For a data refresh, stage a new copy of the live map directory, replace the relevant indexes and rebuild the matching overlay and driving graph, then verify that copy before switching. Update both the service working directory and its launch paths including the read permission. Keep the previous service file and map directory for rollback. Reload the user service definitions and restart only the map service. Do not replace the office or client databases.
6. Confirm guests receive HTTP 401 for office map routes. In an isolated office, test a saved pin after reload, a return trip and an open route. Check a long drive starting from aerial mode. The Drive tab should start on local streets and avoid fetching intermediate photos.



### Optional private property layers

Build each file manually under a new private `WORK` directory. Keep the data and source files out of every web release. The map worker opens these files read-only. Without them Scout still searches the base index. Rebuild the address and permit layers together with any new base index. Preserve source and release information for the **Coverage and map sources** panel.

- For additional address points use the [Overture address theme](https://docs.overturemaps.org/guides/addresses/). Project the Southwest Missouri extract to newline-delimited JSON with `number, street, unit, postcode, postal_city, address_levels, country, bbox, sources`. The builder accepts only the US DOT source and excludes duplicates already in the local address index.
- Use regional [Overture building](https://docs.overturemaps.org/guides/buildings/) GeoParquet with `geometry, sources, is_underground`. This separate ODbL file keeps supported polygons from Microsoft and OpenStreetMap contributors. It requires Python with PyArrow, Shapely 2 and SQLite RTree.
- Use the [Nixa monthly reports](https://www.nixa.com/building-permit-data-reports/) verified against the existing city data, named `01.pdf` through `10.pdf`. Install `pdftotext` and review the layout, month labels and report links when adding months. Keep only matched addresses with the permit ID, type, report month and page.

For the December 16, 2026 Overture release, point `PRIVATE` at the source directory. Run from the repository with Node 24.

```sh
umask 077
cat "$PRIVATE"/range-*.ndjson | node --experimental-strip-types scripts/scout-addresses.mjs "$WORK/index.sqlite" 2026-12-16.0 "$WORK/addresses.sqlite"
python3 scripts/scout-footprints.py "$PRIVATE/buildings-2026-12-16" 2026-12-16.0 "$WORK/outlines.sqlite"
node --experimental-strip-types scripts/scout-building.mjs "$PRIVATE/permits" "$WORK/index.sqlite" "$WORK/permits.json"
```

The expanded build includes 216,053 US DOT address points, 946,593 Overture outlines and 388 permit entries across 367 addresses. Check the counts and SQLite integrity, then test known addresses, ambiguous units, missing records, private image access and directions before switching versions. The map installer accepts the three optional files next to `index.sqlite`.

### Parcel files

Use Python 3.11 or newer with Requests, Shapely 2 and SQLite RTree. Build outside the web release, in an empty private work folder. The manual importer checks the publisher, specific columns, edition, row order, counts, geometry and database integrity. It saves compressed pages in the first argument so an interrupted run can resume. Use a new database filename for every attempt.

```sh
umask 077
python3 scripts/scout-parcels.py "$PRIVATE/pages" "$WORK/parcels.sqlite"
```

Use `--offline` to check and rebuild the same edition from the completed pages and their manifests. Changing editions requires fresh pages, checking each provider’s terms and schema, and updating the edition checks in the importer, worker and report. Verify the database against sample locations and the source counts before copying it into the private map directory. The map installer accepts this file alongside the other optional layers. A missing database leaves the earlier single-property lookups available in Nixa and Springfield.

The December 21, 2026 base import indexed 46,770 [Nixa address points](https://www.arcgis.com/home/item.html?id=fd64dd1089c64d1593b0369349b38834), 118,256 [Springfield parcel shapes](https://www.arcgis.com/home/item.html?id=649080d285ef45b7aa954b98324a4503), 49,816 [Taney parcel shapes](https://www.arcgis.com/home/item.html?id=7002789c164a4046b642d31f144f607f) and 62,317 [Jasper parcel shapes](https://www.arcgis.com/home/item.html?id=5d47528e4f1c42dc806a55e28b7e1c19). The base importer omitted 81 missing or invalid shapes. The [city records update](#city-records-and-parcel-search) replaces that Jasper file with [62,440 outlines from September 2026](https://www.joplingis.org/portal/home/item.html?id=2a3e7ad15a8e4a6cb1481fa82d64b667). The local index contains no owner or mailing address columns. Keep any future assessor rolls separate until their dates, scope, redactions and use terms are checked.

### Additional addresses and office contacts

Keep the optional `directory.sqlite` beside the map files and out of web releases. Map search and the property report run without it. The signed-in report can read a public listing for a matching address and position. No person-name search or contact export is exposed.

1. Obtain the [February Missouri file](https://github.com/openaddresses/openaddresses/blob/master/sources/us/mo/statewide.json). Review the provider and hash before using a different edition. The projection checks state, county shape, geographic coordinates and unit. Rural sites may show just a county when no community is given.
2. Build the regional [Overture Places](https://docs.overturemaps.org/guides/places/) projection with Requests, PyArrow and Shapely. It selects a limited set of public premises marked open with a confidence score of at least 0.82. Review the [source notices](https://docs.overturemaps.org/attribution/#places) and refresh attribution when the edition changes.
3. Use the [Missouri State Tax Commission directories](https://stc.mo.gov/directories/) for county office lines. Use the [Recorders’ Association of Missouri](https://www.morecorders.com/county-information) for deed offices. Check extensions, shared role inboxes and conflicting details against current county websites. Bates uses option 5. The public switchboard in Dade serves more than one department. The dated private archive includes the checked `offices.json` and its projection script. Verify the [Nixa](https://www.nixa.com/contact/), [Branson](https://www.bransonmo.gov/m/directory/department?did=17) and [Joplin](https://www.joplinmo.gov/government/city-facilities/joplin-city-hall) main lines before each update.
4. Use the [City of Joplin’s public Addresses dataset](https://www.arcgis.com/home/item.html?id=73b17ad82c494c51896a1691683ef497), updated December 9, 2026. The separate Address View prohibits exports. Leave it out. For the city outline save the [Census Joplin shape](https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Places_CouSub_ConCity_SubMCD/MapServer/4/query?where=GEOID%3D%272937592%27&f=geojson&returnGeometry=true&outFields=GEOID%2CNAME&outSR=4326&geometryPrecision=7) as `joplin-limit.json`. The importer checks the hash, verifies area after fixing a touching ring and leaves a small margin inside the city boundary. The address extract excludes missing house numbers, addresses outside the city and unverified unit labels. Use `--offline` with the archived pages to repeat this step.
5. With Node 24, Python 3.11+, NumPy, Pyogrio, PyArrow, Requests and Shapely, run these commands from the repository. Use a new private output path. The source ZIP, approved office file and existing map databases are inputs.

```sh
umask 077
python3 scripts/scout-places.py "$PRIVATE/projected"
python3 scripts/scout-missouri.py "$PRIVATE/MissouriAddresses_020326.gdb.zip" "$WORK/index.sqlite" "$PRIVATE/projected/mo.ndjson"
python3 scripts/scout-parcels.py "$PRIVATE/joplin" "$PRIVATE/projected/joplin.ndjson" --joplin "$PRIVATE/joplin-limit.json" "$WORK/index.sqlite"
install -m 600 "$PRIVATE/offices.json" "$PRIVATE/projected/offices.json"
node --experimental-strip-types scripts/scout-directory.mjs "$WORK" "$PRIVATE/projected" "$WORK/directory.sqlite"
```

Validate business matches through search and reverse lookup. Distinct indexed records can exceed the count of records returned because several points can share an address or coordinate. Review site suppression, wrong units, outdated parcel IDs and absent layers with the automated tests. Run the map smoke checks on known public buildings before replacing the live files. Household contact details and parcel owner names are excluded from this database.

### Dated flood maps

The worker asks FEMA for the current flood layer first. If the request fails or the response is incomplete, it can read one clipped cell from the selected county in the private flood.sqlite file. A successful empty response stays empty. The local result shows a map year, download date and a warning to confirm the whole parcel with FEMA. Pins within six meters of a zone edge or in overlapping zones are marked for review. A missing zone never means a property is safe from flooding.

Use [FEMA’s published download instructions](https://msc.fema.gov/msccontent/FEMA_Hazard_Products_Direct_Download.pdf) and the NFHL county product identifier. Review the zip, jurisdiction, date, public use terms and checksum before building. The December 21 import has 25 county files. No county product was returned for Douglas, Hickory, Maries, St. Clair or Texas. Do not substitute adjacent maps. The service may have partial coverage even within a county that returned a file.

The private archive contains the reviewed ZIPs and a manifest of product URLs, county names, edition dates, retrieval dates and SHA-256 hashes. For a fresh build, use Python 3.14, pyogrio, pyarrow and Shapely 2. Run the command below against the reviewed files and a new output path.

~~~sh
python3 scripts/scout-flood.py "$PRIVATE/nfhl" "$WORK/flood.sqlite"
~~~

Compare the results against the original polygons and the live FEMA service. Test missing data, a point near a boundary, one outside the mapped area and a dropped connection. Only the private map worker should read the SQLite file. A copy of a flood map cannot replace an official determination.

### Regional overlays and street ranges

Build all of these together in a private working directory before switching the live map. The bundled worker reads the SQLite files with read-only handles. The dashboard loads individual tiles for the visible area. It never downloads an entire database. The overlay tiles contain street labels and coordinates, counts, linework and a flag for the optional lot highlight. Keep them behind office authentication.

The December 21 edition contains 634,128 address records, including 11,892 in the margins beyond the 30 named counties. Addresses may represent apartments or businesses. Overlapping locations and repeated entrances reduce the number of points drawn to 621,227. The 307,542 lot shapes cover parts of 12 counties. Sources include the [City of West Plains](https://www.arcgis.com/home/item.html?id=ed071800fd024d8ea5c1e86974986170), [Mountain Grove](https://www.arcgis.com/home/item.html?id=13d47ad84c84404a92daa11bf143b01c), [Nixa](https://www.arcgis.com/home/item.html?id=fd64dd1089c64d1593b0369349b38834), [Newton](https://www.joplingis.org/portal/home/item.html?id=ae4ac230d3eb4ddfa9ef524746028a73), [McDonald](https://www.arcgis.com/home/item.html?id=b2f88534f3644dd28465254a7099a9be), [Monett](https://www.arcgis.com/home/item.html?id=1d65335c7bc8435dbaabac28bbfa29a0) and [Nevada](https://nevadamo.zoninghub.com/zoningmap.aspx). A pin must fall strictly inside one lot before Scout uses its outline. A name requires a separate record match.

For a refresh, first build the base index, addresses and parcel files described above. Use a fresh projected directory with the Missouri, Joplin, business and office inputs. Before running the directory builder, add the current reviewed [West Plains](https://www.arcgis.com/home/item.html?id=9f68847aa81447dcaba2c22ed8c7b180), [Taney](https://www.arcgis.com/home/item.html?id=34fd250b495446e3b0f65a87ddcd137a) and [Barry](https://www.arcgis.com/home/item.html?id=b26cf09a686e4be4b1cb79af7738f138) layers. Source editions, field lists and expected counts are pinned in the scripts. Review changes to the files, county names, dates and use terms before refreshing. The existing Nixa and Springfield records and the full 30 county shapes can be carried forward with the optional --from-index argument to scout-index.py.

Use [Census TIGER/Line](https://www.census.gov/geographies/mapping-files/time-series/geo/tiger-line-file.html) 2026 Missouri PLACE, COUSUB, UNSD and ELSD files and one ADDRFEAT ZIP per county. The counties.json file maps five-digit FIPS strings to Scout county names. The live archive retains those files, hashes and the download scripts. The Census boundary check withholds uncertain results within 20 meters of a boundary. Verify school attendance and jurisdiction locally. Street ranges match a road, house number range, parity and place or ZIP. They never generate new address points.

Use a fresh Overture building index for the [FEMA USA Structures supplement](https://gis-fema.hub.arcgis.com/pages/usa-structures-data). This step adds only missing geometries from supported editions. It ignores names, property use and occupancy. Compare the final building index to the lots once, offline. Reject edge cases, malformed outlines and overlapping sources. The orange overlay includes only a lot with zero mapped buildings in or near it. Imagery may be years old.

~~~sh
set -euo pipefail
umask 077
python3 scripts/scout-regional-sources.py "$PRIVATE/feeds"
python3 scripts/scout-regional-records.py "$PRIVATE/feeds" "$WORK/index.sqlite" "$PRIVATE/records"
install -m 600 "$PRIVATE/records"/{westplains,barry,taney}.ndjson "$PRIVATE/projected/"
install -m 600 "$PRIVATE/records/lots.sqlite" "$WORK/"
node scripts/scout-directory.mjs "$WORK" "$PRIVATE/projected" "$WORK/directory.sqlite"
python3 scripts/scout-streets.py "$PRIVATE/tiger" | node scripts/scout-streets.mjs "$WORK/streets.sqlite"
python3 scripts/scout-districts.py "$PRIVATE/tiger" "$WORK/districts.sqlite"
mv "$WORK/outlines.sqlite" "$PRIVATE/overture-only.sqlite"
python3 scripts/scout-structures.py "$PRIVATE/MO_Structures_20250913.zip" "$PRIVATE/overture-only.sqlite" "$WORK/outlines.sqlite"
python3 scripts/scout-lot-buildings.py "$WORK" "$PRIVATE/compared"
install -m 600 "$PRIVATE/compared"/{lots,parcels}.sqlite "$WORK/"
node scripts/scout-map-tiles.mjs "$WORK" "$WORK/region.sqlite"
python3 scripts/scout-coverage.py "$WORK" "$PRIVATE/coverage.csv"
~~~

Before rollout, check every SQLite file, confirm the individual counts in coverage.csv, and compare the counts at zooms 6 through 14. Test a shared address, an ambiguous unit, a road segment, a lot with a building touching its edge, and the map without WebGL. Check an empty lot layer and a district boundary. Test guest rejection for a regional tile. When the office bundle changes, preserve the existing service files and keep the new map, server and dashboard versions together. Never point the web server at the private data folder.

### City records and parcel search

Try **217 5th St, Monett** for an approximate lot, a building and a zoning district. **401 S Jefferson Ave, Lebanon** has zoning and a city pin without parcel boundaries. Use the **Area map** to check the surrounding street. Only use a confirmed match for a property-specific record. If a number is ambiguous, confirm the county and street. A highlighted area is a map reference. Confirm the permitted use, any connections and the recorded parcel with the relevant office.

The December 21 update added 6,821 Lebanon and 75 Monett address records after checking for duplicates and conflicts. The local search has 275,127 parcel references in ten counties. An additional 13,735 street matches use a point within a parcel in Newton, McDonald or Vernon. They require street, number, geographic and range checks. These pins do not count as measured address locations and never establish ownership.

Zoning is available in parts of 12 cities. Check the date in the report. Springfield has sewer district coverage. The EPA water layer includes 84 reported and 328 modeled service areas. Scout withholds single-provider results on overlapping areas and within 20 meters of an edge. A permit does not guarantee the work was completed. A county assessment can differ from the sale price and the tax bill. Keep these layers in the authenticated office. Never put the database or a service token in a public page.

#### Rebuild from the December 21 files

Use a private staging copy of the complete base map with its address, structure, street, parcel and regional files. Work from the website repository with Node 24, Python 3.11+, Shapely 2, NumPy, Requests, Pyogrio, PyArrow, SQLite with RTree, unzip and pdftotext. Use absolute paths on a private volume. Set BASE to the base map copy and IMPORTS to the private Scout/Imports directory. This example writes a new private work folder and does not publish anything.

~~~sh
set -euo pipefail
umask 077
test -f "$BASE/index.sqlite"
PRE="$IMPORTS/2026-12-21-map/sources"
FILES="$IMPORTS/2026-12-21-records/data"
GIS="$IMPORTS/2026-12-21-towns/data/gis"
OUT=$(mktemp -d "$IMPORTS/.city-check-XXXXXXXX")
WORK="$OUT/map"
mkdir "$WORK" "$OUT/projected"
cp -p "$BASE/"{index,addresses,parcels,lots,streets,outlines}.sqlite "$WORK/"
cp -p "$PRE/addressinput/"* "$OUT/projected/"
python3 scripts/scout-civic.py points "$GIS" "$WORK" "$OUT/points"
install -m 600 "$OUT/points/"{monett,lebanon}.ndjson "$OUT/projected/"
node scripts/scout-directory.mjs "$WORK" "$OUT/projected" "$WORK/directory.sqlite"
python3 scripts/scout-civic.py parcels "$GIS" "$WORK" "$OUT/raw"
ln -s "$WORK/outlines.sqlite" "$OUT/raw/outlines.sqlite"
python3 scripts/scout-lot-buildings.py "$OUT/raw" "$OUT/compared"
install -m 600 "$OUT/compared/"{lots,parcels}.sqlite "$WORK/"
node scripts/scout-map-tiles.mjs "$WORK" "$WORK/region.sqlite"
python3 scripts/scout-coverage.py "$WORK" "$OUT/coverage.csv"
node --experimental-strip-types scripts/scout-permit-history.mjs "$FILES/perm" "$WORK/index.sqlite" "$OUT/permits.json"
unzip -p "$FILES/water/EPA-v3.zip" 3_0/Service_Areas_V_3_0.gpkg > "$OUT/water.gpkg"
python3 scripts/scout-civic.py areas "$GIS" "$WORK" "$WORK/records.sqlite" "$OUT/water.gpkg" "$OUT/permits.json" "$FILES/perm/index.json"
python3 scripts/scout-parcel-search.py "$WORK" "$WORK/locator.sqlite"
~~~

The output map folder holds the inputs for this check and the rebuilt layers only. It is not a full service installation. Compare the new files with the reviewed build, then stage the new directory, parcel, lot, region, records and locator files alongside the other private worker assets. Use the matching server, map worker and office bundle. Test all SQLite tables and spatial indexes, parcel collisions, date and source labels, civic addresses, street estimates, missing records, feature counts, mobile controls and denied guest requests before switching. Keep the prior map, worker and web release together for rollback.

For a fresh publisher check, use `python3 scripts/scout-civic-sources.py "$OUT/fresh-gis"` with a new output path. This manual importer validates the selected fields, counts and revisions. Review any change in permissions, dates, geometry types, code legends or identifiers before a new build. The 32 services and their field lists are documented in the town archive’s sources.csv. Keep both that archive and the earlier EPA and Nixa inputs. Never reuse an old report date for new data.

### Refresh the county suggestions

After verifying a new map index, build the compact address file outside any public directory. The script opens the map database read-only. Use a new output filename for each build. Confirm the date, address count, county boundaries, city notice and sample matches before installation.

```sh
node --experimental-strip-types scripts/scout-counties.mjs "$WORK/index.sqlite" "$WORK/counties.json.gz"
gzip -t "$WORK/counties.json.gz"
```

Install the checked file with mode 0600 at `$RUSS_ROOT/office/server/scout-data/counties.json.gz`. Keep the previous copy outside the web root and replace it atomically. The authenticated route reads the file on demand. Sign out or reload to pick up a replacement. No office restart is needed for a data refresh. If the file is missing, manual county selection and local owner checks still work. Never place this file in public assets or a frontend bundle.
