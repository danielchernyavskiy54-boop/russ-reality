"""Validate regional snapshots, write street inputs and a separate reference-lot index.
Usage: python3 scripts/scout-regional-records.py SOURCE_DIR BASE_INDEX NEW_FOLDER
Requires Shapely 2. Never run in a web root. Address joins are handled by scout-directory.
"""

import gzip
import hashlib
import json
import re
import sqlite3
import sys
import zlib
from collections import Counter
from pathlib import Path

import shapely

# Recheck label dates and source attribution in the app before changing editions.
sources = {
    "westplains": (7252, None),
    "taney": (40608, 1796738618393),
    "barry": (24592, 1790355973895),
    "nixa": (10241, 1792681618261),
    "newton": (32162, 1753900176016),
    "howell": (6659, 1768874356603),
    "wright": (2363, 1707748700125),
    "texas": (96, 1707748700249),
}
counties = {
    "nixa": "Christian",
    "howell": "Howell",
    "newton": "Newton",
    "wright": "Wright",
    "texas": "Texas",
}


def items(folder, key):
    root = folder / key
    meta = json.loads((root / "source.json").read_text())
    if (meta["count"], meta["edition"]) != sources[key]:
        raise ValueError("Review new " + key + " edition")
    checked = 0
    for file, digest in json.loads((root / "hashes.json").read_text()).items():
        if file != f"{checked:06}.json.gz":
            raise ValueError("Missing page " + key)
        raw = (root / file).read_bytes()
        if hashlib.sha256(raw).hexdigest() != digest:
            raise ValueError("Check file " + file)
        for item in json.loads(gzip.decompress(raw))["features"]:
            checked += 1
            if item.get("geometry"):
                yield item["properties"], item["geometry"]
    if checked != meta["count"]:
        raise ValueError("Incomplete source " + key)


def clean(x):
    return " ".join(str(x or "").split())


def name(s):
    return " ".join(
        w.upper() if w.upper() in ("NW", "SE", "SW", "NE", "MO", "US") else w.capitalize()
        for w in s.split()
    )


def address(key, row, geo, areas):
    if geo["type"] != "Point" or len(geo.get("coordinates") or []) < 2:
        return
    x, y = (round(v, 6) for v in geo["coordinates"][:2])
    if key == "westplains":
        county = "Howell"
        road = clean(row["comb_addr"])
        if (
            not road.startswith(clean(row["prim_num"]) + " ")
            or clean(row["city_state"]) != "WEST PLAINS, MO 65775"
            or (clean(row["unit_num"]) and not road.endswith(" " + clean(row["unit_num"])))
        ):
            return
        city = "West Plains"
        code = "65775"
    else:
        county = clean(row["County"]).removesuffix(" County")
        if county not in (["Barry", "Lawrence"] if key == "barry" else ["Taney"]):
            return
        if row["State"] != "MO" or row.get("status", "Active") != "Active":
            return
        if any(clean(row[k]) for k in ("Expire", "Building", "Room", "Floor", "AddNum_Pre")):
            return
        city = clean(row["Post_Comm"])
        if not re.fullmatch(r"[A-Za-z][A-Za-z. '-]{1,35}", city) or city.lower() in ("unknown", "none"):
            return
        code = clean(row["Post_Code"]).split("-")[0]
        if not re.fullmatch(r"6[45]\d{3}", code):
            return
        number = clean(row["Add_Number"]) + clean(row["AddNum_Suf"])
        if not clean(row["FullStNm"]):
            return
        road = number + " " + clean(row["FullStNm"])
        unit = clean(row["Unit"])
        if unit:
            m = re.fullmatch(r"(Unit|Apt|Apartment|Lot|Suite|Ste) ([A-Za-z0-9]{1,8})", unit, re.IGNORECASE)
            if not m:
                return
            road += " " + unit
    if (
        not re.fullmatch(r"[1-9]\d{0,6}[A-Za-z]? [A-Za-z0-9 .'/&-]{2,68}", road)
        or re.search(r"\b(unnamed|unknown|unassigned|pending|tbd)\b", road, re.IGNORECASE)
        or not shapely.contains_xy(areas[county], x, y)
    ):
        return
    label = f"{name(road)}, {name(city)}, MO {code}"
    if len(label) <= 95:
        return {"label": label, "county": county, "x": x, "y": y}


def attributes(key, p):
    if key == "nixa":
        # Plat lot numbers are not tax parcel IDs.
        data = {}
        for src, dst in (("LOT_NUMBER", "lot"), ("SUBDIVISION", "subdivision"), ("ZONING", "zoning")):
            text = clean(p[src])
            if re.fullmatch(r"[a-zA-Z0-9 #&/.'()-]{1,80}", text) and text.lower() not in (
                "null",
                "none",
                "n/a",
            ):
                data[dst] = text
        return data
    if key == "newton" and clean(p["PARCEL_PID"]) != clean(p["PARCEL_PID_1"]):
        return {}
    key_name = {
        "newton": "PARCEL_PID",
        "howell": "PARCEL_NUM",
        "texas": "parcel",
        "wright": "parcelid",
    }[key]
    tag = clean(p[key_name])
    if not re.fullmatch(r"[\d.-]{1,38}", tag) or not re.search("[1-9]", tag):
        return {}
    if key == "wright":
        return {"mapId": tag}
    result = {"parcel": tag}
    acres = p.get("deedacres") or p.get("acreage")
    if isinstance(acres, (float, int)) and 0 < acres < 10000:
        result["acres"] = round(acres, 3)
    return result


def run(folder, base, out):
    out.mkdir(mode=0o700)
    db = sqlite3.connect(base.resolve().as_uri() + "?mode=ro", uri=True)
    areas = {k: shapely.from_geojson(g) for k, g in db.execute("SELECT name,shape FROM county")}
    db.close()
    for a in areas.values():
        shapely.prepare(a)
    for key in ("westplains", "taney", "barry"):
        stats = Counter()
        with (out / (key + ".ndjson")).open("x") as stream:
            for props, geo in items(folder, key):
                r = address(key, props, geo, areas)
                if r:
                    stream.write(json.dumps(r) + "\n")
                    stats[r["county"]] += 1
        if not stats:
            raise ValueError("No street points for " + key)
        print(key, dict(stats), flush=True)
    db = sqlite3.connect(out / "lots.sqlite")
    db.executescript("""
        PRAGMA user_version=1;
        CREATE VIRTUAL TABLE area USING rtree(id,west,east,south,north,+layer TEXT,+feature BLOB);
        CREATE TABLE source(layer TEXT PRIMARY KEY, edition INTEGER, count INTEGER);
        BEGIN;
    """)
    for key, county in counties.items():
        stats = Counter()
        seen = set()
        for p, geo in items(folder, key):
            if geo.get("type") not in ("Polygon", "MultiPolygon"):
                continue
            f = shapely.from_geojson(json.dumps(geo))
            if (
                not f.is_valid
                or f.is_empty
                or f.area <= 0
                or not areas[county].contains(f.representative_point())
            ):
                continue
            west, south, east, north = f.bounds
            if west < -94.68 or east > -91.49 or south < 36.46 or north > 38.52:
                continue
            props = attributes(key, p)
            fp = hashlib.sha256(f.normalize().wkb).digest()
            if fp in seen:
                stats["duplicate_shapes"] += 1
                continue
            seen.add(fp)
            feature = {"type": "Feature", "geometry": geo, "properties": props}
            payload = json.dumps(feature, separators=(",", ":"), allow_nan=False).encode()
            if len(payload) > 1_500_000:
                continue
            db.execute(
                "INSERT INTO area VALUES(NULL,?,?,?,?,?,?)",
                (west, east, south, north, key, zlib.compress(payload, 4)),
            )
            stats["shapes"] += 1
            stats.update(props.keys())
        if not stats["shapes"]:
            raise ValueError("No map shapes for " + key)
        db.execute("INSERT INTO source VALUES(?,?,?)", (key, sources[key][1], stats["shapes"]))
        print(key, dict(stats), flush=True)
    if db.execute("select rtreecheck('area')").fetchone()[0] != "ok":
        raise ValueError("Check reference index")
    db.commit()
    db.close()


if __name__ == "__main__":
    run(*(Path(k) for k in sys.argv[1:]))
