"""Project public premises from the December 2026 Overture release. Run offline from the web app.
Read only the regional Parquet ranges. Never persist unfiltered places, private profiles or social links.
"""

import argparse
import io
import json
import re
from collections import Counter
from urllib.parse import urlsplit

import pyarrow.parquet as pq
import requests
import shapely
from requests.adapters import HTTPAdapter
from urllib3.util.retry import Retry

RELEASE = "2026-12-16.0"
CATALOG = f"https://stac.overturemaps.org/{RELEASE}/places/place/"
PREFIX = f"https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/release/{RELEASE}/theme=places/type=place/"
WEST, SOUTH, EAST, NORTH = -94.65, 36.48, -91.5, 38.5
LICENSES = {"CDLA-Permissive-2.0", "Apache-2.0", "CC0-1.0"}
# Physical public-facing categories only. Exclude individual agents, tradespeople,
# personal services, sensitive sites, home addresses of providers and private rentals.
PUBLIC = {
    "government_office",
    "library",
    "public_utility",
    "museum",
    "elementary_school",
    "middle_school",
    "high_school",
    "college_university",
    "post_office",
}
PREMISES = PUBLIC | {
    "restaurant",
    "fast_food_restaurant",
    "casual_eatery",
    "cafe",
    "coffee_shop",
    "bank_or_credit_union",
    "hardware_home_and_garden_store",
    "gas_station",
    "food_and_beverage_store",
    "hotel",
    "resort",
    "shopping_center",
    "shopping_mall",
    "department_store",
    "convenience_store",
    "discount_store",
    "auto_dealer",
    "vehicle_parts_store",
    "electronics_store",
    "sporting_goods_store",
    "books_music_and_video_store",
    "pharmacy_and_drug_store",
    "storage_facility",
    "supermarket",
    "animal_and_pet_store",
    "movie_theater",
    "furniture_store",
    "grocery_store",
}
BLOCK = re.compile(
    r"\b(realtor|broker|realty|agent|loan officer|attorney|mortgage|consultant|freelance|"
    r"insurance|daycare|shelter|therapist|in.home|mobile service|vacation rental|airbnb|"
    r"home based|private residence|personal|retired|closed|apartment|dentist|pastor|md|dds)\b|"
    r"@|https?://|[<>]|\d{3}[-. ]\d{4}",
    re.IGNORECASE,
)
BRANDS = re.compile(
    r"\b(city|county|public|district|school|library|bank|state|"
    r"museum|campus|college|university|town|federal|government|credit union|"
    r"electric|utilities|electricity|water|utility|department|township|village|"
    r"hotel|inn|motel|market|marketplace|café|cafe|coffee|restaurant|diner|grill|"
    r"pizza|kitchen|tavern|bar|saloon|bbq|bakery|barbecue|taqueria|buffet|brewery|"
    r"motors|automotive|dealership|auto|cars|hardware|supply|lumber|grocery|"
    r"store|pharmacy|storage|books|theater|theatre|shops?|center|centre|depot|"
    r"inc|llc|corp|supercenter|garden|cooperative|resort|mall|outlet|mart|"
    r"supermarket|furniture|outdoors|parts|shoppe|sports|lodge|showroom)\b",
    re.IGNORECASE,
)
BLOCK_DOMAINS = {
    "facebook.com",
    "fb.com",
    "linktr.ee",
    "instagram.com",
    "twitter.com",
    "tinyurl.com",
    "t.co",
    "bit.ly",
    "youtu.be",
    "youtube.com",
    "maps.app.goo.gl",
    "google.com",
    "yelp.com",
    "linkedin.com",
    "wa.me",
    "sites.google.com",
    "outlook.com",
    "yahoo.com",
    "hotmail.com",
    "gmail.com",
    "proton.me",
    "live.com",
    "godaddysites.com",
    "wixsite.com",
    "square.site",
    "aol.com",
    "weebly.com",
    "business.site",
    "x.com",
    "tiktok.com",
    "example.com",
    "example.org",
    "example.net",
}
ROLES = {
    "office",
    "info",
    "contact",
    "hello",
    "reception",
    "welcome",
    "customerservice",
    "service",
    "support",
    "leasing",
    "sales",
    "reservations",
    "frontdesk",
    "inquiries",
    "enquiries",
    "admin",
    "clerk",
    "cityhall",
    "general",
    "customersupport",
    "management",
    "mail",
    "cityclerk",
    "library",
    "help",
}


def website(raw):
    if not isinstance(raw, str) or len(raw) > 400 or re.search(r"[\s\\<>@]", raw):
        return None
    try:
        uri = urlsplit(raw)
        host = uri.hostname or ""
        if (
            uri.scheme != "https"
            or uri.netloc.lower() != host
            or not re.fullmatch(
                r"(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:com|org|net|edu|gov|us|coop|bank|biz|travel|museum)",
                host,
            )
        ):
            return None
        if any(host == v or host.endswith("." + v) for v in BLOCK_DOMAINS) or "xn--" in host:
            return None
        # Use the public site root. Do not forward analytics parameters or private paths.
        return host
    except ValueError:
        return None


def contacts(row, public):
    host = next((v for v in map(website, row.get("websites") or []) if v), None)
    domain = host.removeprefix("www.") if host else None
    emails = set()
    for e in row.get("emails") or []:
        role, sep, org = (e or "").strip().lower().partition("@")
        if sep and role in ROLES and org == domain:
            emails.add(role + "@" + org)
    phones = set()
    if host or public:
        for p in row.get("phones") or []:
            if not re.fullmatch(r"\+?1?[-.() \d]+", p or ""):
                continue
            n = re.sub(r"\D", "", p)
            if len(n) == 11 and n[0] == "1":
                n = n[1:]
            if (
                re.fullmatch(r"[2-9]\d{2}[2-9]\d{6}", n)
                and n[1:3] != "11"
                and n[4:6] != "11"
                and n[3:6] != "555"
                and n[:3] != "900"
                and len(set(n)) > 2
            ):
                phones.add(n)
    return {
        "website": host,
        "email": next(iter(emails)) if len(emails) == 1 else None,
        "phone": next(iter(phones)) if len(phones) == 1 else None,
    }


def project(row, count):
    entries = row.get("addresses") or []
    if len(entries) != 1:
        return
    a = entries[0]
    if a["country"] != "US" or a["region"] not in ("MO", "US-MO"):
        return
    pt = shapely.from_wkb(row["geometry"])
    if pt.geom_type != "Point" or not (WEST <= pt.x <= EAST and SOUTH <= pt.y <= NORTH):
        return
    count["single_missouri"] += 1
    kind = row["basic_category"]
    if kind not in PREMISES or row["operating_status"] != "open" or (row["confidence"] or 0) < 0.82:
        return
    sources = row["sources"]
    if not sources or any(s["license"] not in LICENSES for s in sources):
        return
    name = " ".join(((row.get("names") or {}).get("primary") or "").split())
    brand = ((row.get("brand") or {}).get("names") or {}).get("primary")
    if not 2 <= len(name) <= 105 or BLOCK.search(name) or not (brand or BRANDS.search(name)):
        return
    street = " ".join((a.get("freeform") or "").split())
    city = " ".join((a.get("locality") or "").split())
    zipcode = (a.get("postcode") or "").strip()
    if not re.fullmatch(r"6[45]\d{3}(?:-\d{4})?", zipcode) or not re.fullmatch(
        r"[A-Za-z][A-Za-z .'-]{1,39}", city
    ):
        return
    if not re.fullmatch(r"[1-9]\d{0,6}[a-zA-Z]? [A-Za-z0-9 .,'#/-]{2,68}", street):
        return
    if re.search(
        r"\b(?:apt|apartment|floor|room|bldg|building|box|po|lot|mile marker)\b|\bMO \d{5}\b",
        street,
        re.IGNORECASE,
    ):
        return
    details = contacts(row, kind in PUBLIC)
    if not (details["website"] or kind in PUBLIC or brand):
        return
    count["eligible"] += 1
    return dict(
        id=row["id"],
        kind=kind,
        name=name,
        street=street,
        city=city,
        zip=zipcode[:5],
        x=round(pt.x, 6),
        y=round(pt.y, 6),
        **details,
        providers=sorted({s["dataset"] for s in sources}),
    )


class Ranges(io.RawIOBase):
    """A seekable, size-limited Parquet reader with a small read-ahead buffer."""

    def __init__(self, session, asset):
        self.url = asset["href"]
        if not self.url.startswith(PREFIX):
            raise ValueError("Review data source")
        self.session = session
        self.size = asset["file:size"]
        self.pos = 0
        self.history = []
        self.total = 0

    def readable(self):
        return True

    def seekable(self):
        return True

    def tell(self):
        return self.pos

    def seek(self, offset, whence=0):
        self.pos = [0, self.pos, self.size][whence] + offset
        return self.pos

    def read(self, n=-1):
        start = self.pos
        end = min(self.size, start + n) if n >= 0 else self.size
        if end <= start:
            return b""
        if end - start > 30_000_000 or self.total > 180_000_000:
            raise ValueError("Check the release and region")
        for off, data in self.history:
            if off <= start and end <= off + len(data):
                self.pos = end
                return data[start - off : end - off]
        last = min(self.size, max(start + 2_400_000, end)) - 1
        with self.session.get(
            self.url,
            headers={"Range": f"bytes={start}-{last}"},
            stream=True,
            allow_redirects=False,
            timeout=45,
        ) as r:
            if (
                r.status_code != 206
                or r.headers.get("Content-Range") != f"bytes {start}-{last}/{self.size}"
            ):
                raise ValueError("Invalid source range")
            data = r.content
        if len(data) != last - start + 1:
            raise ValueError("Short read")
        self.history.append((start, data))
        self.total += len(data)
        self.pos = end
        return data[: end - start]


def extract(folder):
    session = requests.Session()
    session.mount(
        "https://",
        HTTPAdapter(
            max_retries=Retry(total=3, backoff_factor=1, status_forcelist=[429, 500, 502, 503, 504])
        ),
    )

    def get(url):
        if not url.startswith(CATALOG):
            raise ValueError("Unexpected item link")
        r = session.get(url, allow_redirects=False, timeout=20)
        r.raise_for_status()
        return r.json()

    count = Counter()
    with (folder / "places.ndjson").open("x", encoding="utf-8") as out:
        for link in get(CATALOG + "collection.json")["links"]:
            if link["rel"] != "item":
                continue
            item = get(link["href"])
            x, y, u, v = item["bbox"]
            if x > EAST or y > NORTH or u < WEST or v < SOUTH:
                continue
            src = Ranges(session, item["assets"]["aws"])
            db = pq.ParquetFile(src)
            m = db.metadata
            fields = {m.row_group(0).column(i).path_in_schema: i for i in range(m.num_columns)}
            for n in range(m.num_row_groups):
                group = m.row_group(n)

                def stat(field, group=group, fields=fields):
                    return group.column(fields["bbox." + field]).statistics

                if (
                    stat("xmin").min > EAST
                    or stat("xmax").max < WEST
                    or stat("ymin").min > NORTH
                    or stat("ymax").max < SOUTH
                ):
                    continue
                t = db.read_row_group(
                    n,
                    columns=[
                        "geometry",
                        "names.primary",
                        "addresses",
                        "brand.names.primary",
                        "id",
                        "basic_category",
                        "operating_status",
                        "confidence",
                        "sources.list.element.dataset",
                        "sources.list.element.license",
                        "phones",
                        "websites",
                        "emails",
                    ],
                    use_threads=False,
                )
                for row in t.to_pylist():
                    record = project(row, count)
                    if record:
                        out.write(json.dumps(record) + "\n")
                print(item["id"], n, dict(count), flush=True)
            db.close()
    if not count["eligible"]:
        raise ValueError("No eligible places")
    (folder / "edition.json").write_text(json.dumps(dict(date=RELEASE, **count)) + "\n")


if __name__ == "__main__":
    from pathlib import Path

    parser = argparse.ArgumentParser()
    parser.add_argument("folder", type=Path, help="New private directory for projected files")
    args = parser.parse_args()
    args.folder.mkdir(mode=0o700, parents=True, exist_ok=False)
    extract(args.folder)
