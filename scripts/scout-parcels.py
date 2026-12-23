"""Download selected property fields from the publishers' public map layers.
Manual run, private build folder only. No authentication, contact lists or office database.
"""

import argparse
import datetime
import gzip
import hashlib
import json
import os
import re
import sqlite3
import time
import zlib
from pathlib import Path

import requests

sources = {
    "nixa": (
        "https://services6.arcgis.com/l0UIwhbCHR18gdvH/arcgis/rest/services/Lots_and_addresses_Hosted_WFL1/FeatureServer/0",
        1792681613701,
        "OBJECTID,FULL_ADDRE,POSTAL_COM,ZIP,PARCEL_ID",
    ),
    "sgf": (
        "https://services1.arcgis.com/aOss8CrQf3pARS5q/arcgis/rest/services/City_of_Springfield_Parcels___Existing/FeatureServer/0",
        1689776707640,
        "OBJECTID_1,PIN,PROPADR,ACRES,YRBLT,YRREMOD,SFLA,STORIES,RMBED,FIXBATH,FIXHALF,SUBDIV,D_BSMT,SALEDT,P_VALASM3,P_VALAPR3,TOTLAND,TOTBLDG,TOTASDLAND,TOTASDBLDG",
    ),
    "taney": (
        "https://services2.arcgis.com/kNS2ppBA4rwAQQZy/arcgis/rest/services/Taney_County_NG911_Tax_Parcels/FeatureServer/0",
        1796337473515,
        "OBJECTID,PropertyNumber,SitusAddress,AssessedTotal,subdivision,DateRecord,acres,AssmtRes,AssmtAG,AssmtComm,uniformparcel_key",
    ),
    "jasper": (
        "https://www.joplingis.org/hosting/rest/services/Hosted/JascoParcels52626_view/FeatureServer/0",
        1780083495327,
        "fid,address,pin,fullpin,legal_ac",
    ),
}
city = (
    "https://services1.arcgis.com/5olyYd7fCfTTiVp8/arcgis/rest/services/2025_Addresses/FeatureServer/0",
    1796827007670,
    "OBJECTID,Number,Address",
)
s = requests.Session()
s.headers["User-Agent"] = "RussRealtyScout/1.0 property-reference (russrealty417.com)"


def get(url, **params):
    params.setdefault("f", "json")
    for step in range(4):
        time.sleep(0.66 if step == 0 else 3 * 2**step)
        try:
            r = s.get(url, params=params, timeout=(10, 45))
            if r.status_code == 429:
                raise ValueError(
                    "Provider rate limited this request. Pause and review."
                )
            r.raise_for_status()
            doc = r.json()
            if "error" in doc:
                raise ValueError("Provider rejected query: " + str(doc["error"])[:160])
            return doc
        except requests.RequestException:
            if step == 3:
                raise


def save(folder, key):
    url, edition, fields = city if key == "joplin" else sources[key]
    oid = fields.split(",")[0]

    def meta():
        layer = get(url)
        versions = layer["editingInfo"]
        if (
            versions.get("dataLastEditDate", versions.get("lastEditDate")) != edition
            or layer["objectIdField"] != oid
        ):
            raise ValueError("Check new release date, usage and schema")
        if key == "joplin" and "Extract" not in layer["capabilities"].split(","):
            raise ValueError("Review permissions on the city address layer")
        if set(fields.split(",")) - {f["name"] for f in layer["fields"]}:
            raise ValueError("Missing expected field")
        return layer

    layer = meta()

    def count():
        return get(url + "/query", where="1=1", returnCountOnly="true")["count"]

    total = count()
    if not 10000 < total < 250000:
        raise ValueError("Check layer size")
    folder.mkdir(exist_ok=True, mode=0o700)
    last = seen = 0
    dig = hashlib.sha256()
    i = 0
    while seen < total:
        name = folder / f"{i:04}.json.gz"
        if name.exists():
            with gzip.open(name, "rt") as f:
                items = json.load(f)
        else:
            r = get(
                url + "/query",
                where=f"{oid}>{last}",
                outFields=fields,
                orderByFields=oid + " ASC",
                resultRecordCount=min(1500, layer["maxRecordCount"]),
                returnGeometry="true",
                outSR="4326",
                geometryPrecision="7",
                f="geojson",
            )
            items = r["features"]
        if not items:
            raise ValueError("Unexpected empty data")
        for rec in items:
            a = rec["properties"]
            if a[oid] <= last or set(a) != set(fields.split(",")):
                raise ValueError(
                    "Check order/fields " + str(set(a) ^ set(fields.split(",")))
                )
            last = a[oid]
            geo = rec.get("geometry")
            if geo and geo["type"] not in ("Point", "Polygon", "MultiPolygon"):
                raise ValueError("Unexpected map geometry")
        payload = json.dumps(items, separators=(",", ":"), allow_nan=False).encode()
        dig.update(payload)
        if not name.exists():
            tmp = name.with_suffix(".part")
            tmp.write_bytes(gzip.compress(payload, compresslevel=3, mtime=0))
            tmp.replace(name)
        seen += len(items)
        i += 1
        if i == 1 or i % 10 == 0 or seen >= total:
            print(key, seen, "of", total, flush=True)
    meta()
    if count() != seen or total != seen:
        raise ValueError("Snapshot changed")
    info = {
        "url": url,
        "fields": fields,
        "edition": edition,
        "rows": seen,
        "pages": i,
        "sha256": dig.hexdigest(),
        "fetched": datetime.datetime.now(datetime.UTC).isoformat(),
    }
    (folder / "manifest.json").write_text(json.dumps(info, indent=2) + "\n")
    print("Verified", key, seen, flush=True)


def entries(folder, key):
    """Recheck the paged extract against the approved edition and exact columns."""
    import shapely as sh
    from shapely.geometry import shape

    url, edition, fields = city if key == "joplin" else sources[key]
    info = json.loads((folder / "manifest.json").read_text())
    if (info["url"], info["edition"], info["fields"]) != (url, edition, fields):
        raise ValueError("Wrong layer or edition")
    sha = hashlib.sha256()
    valid = bad = last = 0
    for i in range(info["pages"]):
        payload = gzip.decompress((folder / f"{i:04}.json.gz").read_bytes())
        sha.update(payload)
        for row in json.loads(payload):
            p = row["properties"]
            ident = p[fields.split(",")[0]]
            if ident <= last or set(p) != set(fields.split(",")):
                raise ValueError("Changed fields or order")
            last = ident
            geo = row.get("geometry")
            if not geo:
                bad += 1
                continue
            obj = shape(geo)
            if (geo["type"] == "Point") != (key in ("nixa", "joplin")) or geo[
                "type"
            ] not in (
                "Point",
                "Polygon",
                "MultiPolygon",
            ):
                raise ValueError("Check geometry type")
            if obj.is_empty or not sh.is_valid(obj):
                bad += 1
                continue
            x, y, a, b = obj.bounds
            # Some Jasper boundaries run along the Kansas line, slightly west of
            # the map. Retain complete polygons for point-in-parcel tests.
            west = -94.66 if key == "jasper" else -94.65
            if not (west <= x <= a <= -91.9 and 36.48 <= y <= b <= 38.05):
                raise ValueError("Unexpected data beyond the map")
            if key == "joplin":
                valid += 1
                yield x, y, p
                continue
            rec = {
                "geometry": geo,
                "properties": {
                    k: v.strip() if isinstance(v, str) else v
                    for k, v in p.items()
                    if v is not None
                },
            }
            compact = json.dumps(rec, separators=(",", ":"), allow_nan=False).encode()
            if len(compact) > 2_000_000:
                raise ValueError("Review oversized parcel")
            valid += 1
            yield x, a, y, b, key, zlib.compress(compact, 3)
    if (
        sha.hexdigest() != info["sha256"]
        or valid + bad != info["rows"]
        or bad > info["rows"] * 0.02
    ):
        raise ValueError("Failed snapshot validation")
    print(key, valid, "indexed;", bad, "missing or invalid geometry", flush=True)


def build(root, output):
    output.touch(mode=0o600, exist_ok=False)
    db = sqlite3.connect(output)
    try:
        db.executescript("""
          PRAGMA cache_size=-36000;
          PRAGMA user_version=1;
          CREATE VIRTUAL TABLE area USING rtree(id,west,east,south,north,+layer TEXT,+feature BLOB);
          CREATE TABLE source(layer TEXT PRIMARY KEY, edition INTEGER, rows INTEGER, indexed INTEGER, sha256 TEXT);
          BEGIN;
        """)
        for key in sources:
            folder = root / key
            db.executemany(
                "INSERT INTO area VALUES(NULL,?,?,?,?,?,?)", entries(folder, key)
            )
            n = db.execute(
                "select count(*) from area where layer=?", (key,)
            ).fetchone()[0]
            info = json.loads((folder / "manifest.json").read_text())
            db.execute(
                "INSERT INTO source VALUES(?,?,?,?,?)",
                (key, info["edition"], info["rows"], n, info["sha256"]),
            )
        db.commit()
        if db.execute("select rtreecheck('area')").fetchone() != ("ok",) or db.execute(
            "pragma quick_check"
        ).fetchall() != [("ok",)]:
            raise ValueError("Failed database verification")
        print("Verified all layers", output.stat().st_size, "bytes")
    finally:
        db.close()


def city_addresses(folder, boundary, base, output):
    """Keep only numbered streets inside the city and one county. Do not infer ZIP codes."""
    import shapely as sh
    from shapely.geometry import shape

    raw = boundary.read_bytes()
    if (
        hashlib.sha256(raw).hexdigest()
        != "9be975b2864d22f851eed369222d5bff7ea8780036b53d44dd2039221c05d71c"
    ):
        raise ValueError("Review Joplin boundary edition")
    (feature,) = json.loads(raw)["features"]
    if feature["properties"]["GEOID"] != "2937592":
        raise ValueError("Wrong city")
    original = shape(feature["geometry"])
    # A ring touches itself in the Census file. Require conservation of area
    # and leave a small margin inside the city line.
    fixed = sh.make_valid(original)
    if (
        fixed.geom_type not in {"Polygon", "MultiPolygon"}
        or abs(fixed.area - original.area) > 1e-12
    ):
        raise ValueError("Check boundary geometry")
    inside = fixed.buffer(-0.000025)
    sh.prepare(inside)
    db = sqlite3.connect(base.resolve().as_uri() + "?mode=ro", uri=True)
    counties = {
        k: sh.from_geojson(g)
        for k, g in db.execute(
            "select name,shape from county where name in ('Jasper','Newton')"
        )
    }
    db.close()
    if len(counties) != 2:
        raise ValueError("Missing county geometry")
    for g in counties.values():
        sh.prepare(g)
    selected = 0
    with output.open("x") as out:
        for x, y, p in entries(folder, "joplin"):
            x, y = round(x, 6), round(y, 6)
            if not sh.contains_xy(inside, x, y):
                continue
            area = [k for k, g in counties.items() if sh.contains_xy(g, x, y)]
            number = " ".join((p["Number"] or "").strip().upper().split())
            street = " ".join((p["Address"] or "").strip().upper().split())
            house, _, unit = number.partition(" ")
            if len(area) != 1 or not re.fullmatch(r"[1-9]\d{0,5}[A-Z]?", house):
                continue
            if not street.startswith(house + " ") or not re.fullmatch(
                r"[\w .'/-]{4,66}", street
            ):
                continue
            if unit:
                if not re.fullmatch(r"[A-Z0-9]{1,6}", unit) or not street.endswith(
                    " " + unit
                ):
                    continue
                street = street[: -len(unit)] + "Unit " + unit
            if re.search(
                r"\b(UNKNOWN|UNASSIGNED|TEST|TBD|VOID|REMOVED|PROPOSED)\b", street
            ):
                continue
            print(
                json.dumps(
                    {
                        "label": street + ", Joplin, MO",
                        "county": area[0],
                        "x": x,
                        "y": y,
                    }
                ),
                file=out,
            )
            selected += 1
    print("Joplin points inside city limits", selected)


if __name__ == "__main__":
    os.umask(0o077)
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("private_folder", type=Path)
    cli.add_argument("output", type=Path)
    cli.add_argument(
        "--offline",
        action="store_true",
        help="Use already downloaded and verified pages",
    )
    cli.add_argument(
        "--joplin",
        nargs=2,
        type=Path,
        metavar=("BOUNDARY", "BASE"),
        help="Build only city addresses with the city GeoJSON and the map index",
    )
    args = cli.parse_args()
    if args.output.exists():
        raise ValueError("Use a fresh output path")
    if args.joplin:
        if not args.offline:
            save(args.private_folder, "joplin")
        city_addresses(args.private_folder, *args.joplin, args.output)
        raise SystemExit(0)
    if not args.offline:
        args.private_folder.mkdir(mode=0o700, exist_ok=True)
        for key in sources:
            save(args.private_folder / key, key)
    build(args.private_folder, args.output)
