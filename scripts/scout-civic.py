"""Rebuild private Scout data from reviewed, projected official map files.
Usage: python3 scripts/scout-civic.py parcels GIS_DIR CURRENT_MAP NEW_DIR
       python3 scripts/scout-civic.py areas GIS_DIR CURRENT_MAP NEW_DB WATER_GPKG PERMITS_JSON REPORTS_JSON
       python3 scripts/scout-civic.py points GIS_DIR CURRENT_MAP NEW_DIR
No MLS, people or billing feeds. The current map is always opened read-only.
"""

import datetime as dt
import gzip
import hashlib
import json
import os
import re
import runpy
import sqlite3
import sys
import zlib
from collections import Counter
from pathlib import Path

import shapely

SOURCE = runpy.run_path(str(Path(__file__).with_name("scout-civic-sources.py")))
LAYERS = SOURCE["LAYERS"]


def digest(path):
    with path.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def readonly(path):
    return sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)


def counties(base):
    db = readonly(base / "index.sqlite")
    c = {
        name: shapely.from_geojson(s)
        for name, s in db.execute("select name,shape from county")
    }
    db.close()
    if len(c) != 30:
        raise ValueError("Check the service region")
    for shape in c.values():
        shapely.prepare(shape)
    return c


def features(gis, layer):
    folder = gis / layer
    meta = json.loads((folder / "manifest.json").read_bytes())
    url, fields, total, revision = LAYERS[layer]
    where = "noweb=0" if layer == "newton" else "1=1"
    if (meta["layer"], meta["url"], meta["total"], meta["revision"], meta["where"]) != (
        layer,
        url,
        total,
        revision,
        where,
    ):
        raise ValueError("Unexpected edition " + layer)
    oid, selected = meta["fields"].split(",", 1)
    if (
        oid not in ("fid", "FID", "objectid", "OBJECTID", "OBJECTID_1")
        or selected != fields
    ):
        raise ValueError("Review fields")
    seen = set()
    for name, count, sha in meta["pages"]:
        page = folder / name
        if not re.fullmatch(r"\d{6}\.json\.gz", name) or digest(page) != sha:
            raise ValueError("Checksum mismatch")
        batch = json.loads(gzip.decompress(page.read_bytes()))["features"]
        if count != len(batch):
            raise ValueError("Missing features")
        for f in batch:
            p = f["properties"]
            if (
                p[oid] in seen
                or type(p[oid]) != int
                or set(p) != set(meta["fields"].split(","))
            ):
                raise ValueError("Unexpected fields or duplicate ID")
            if layer == "newton" and (p["noweb"] != 0 or type(p["noweb"]) != int):
                raise ValueError("Excluded parcel")
            seen.add(p[oid])
            yield p, f.get("geometry")
    if len(seen) != total:
        raise ValueError("Unexpected count " + layer)


def clean(value, limit=95):
    if type(value) not in (int, str):
        return None
    t = " ".join(str(value).strip().split())
    if (
        not t
        or len(t) > limit
        or re.search(r"[<>\x00-\x1f]", t)
        or t.upper()
        in {"N/A", "UNKNOWN", "NONE", "NULL", "0", "NOT AVAILABLE", "UNASSIGNED"}
    ):
        return None
    return t


def stamp(ms, latest):
    if type(ms) != int or not ms or abs(ms) > 1e13:
        return None
    text = dt.datetime.fromtimestamp(ms / 1000, dt.UTC).date().isoformat()
    return text if "1800-01-01" <= text <= latest else None


def positive(v, limit=10000):
    return v if type(v) in (float, int) and 0 < v < limit else None


MONETT = {"barry": r"\d\d-\d\.\d-\d\d-\d{3}-\d{3}-\d{4}\.\d{3}", "lawrence": r"\d{18}"}


def parcel_rows(gis, key):
    if key == "vernon":
        for p, geom in features(gis, key):
            # Drop road polygons and entries explicitly marked for repair.
            identifier = clean(p["Parcel"]) or ""
            if re.fullmatch(
                r"\d\d-\d\.\d-\d\d-\d{3}-\d{3}-\d{3}\.\d{3}", identifier, re.ASCII
            ) and re.search("[1-9]", identifier):
                yield p, geom
        return
    # Monett spans two counties, with different ID formats and source years.
    if key not in MONETT:
        yield from features(gis, key)
        return
    for p, geom in features(gis, "monett"):
        if p["COUNTY_NAM"] == key.title() and p["LAST_UPDAT"] == "2024-Q4":
            yield p, geom


def id_of(key, p):
    if key == "vernon":
        return clean(p["Parcel"])
    if key in MONETT:
        return clean(p["PARCEL_ID"])
    return clean(p[{"newton": "pid", "mcdonald": "ParcelNumb", "jasper": "pin"}[key]])


def parcel_properties(key, p, area, distinct):
    identifier = id_of(key, p)
    if not distinct or not identifier:
        return {}
    if key == "vernon":
        result = {"parcel": identifier}
        street = clean(p["Address"], 72)
        if street and re.fullmatch(r"[1-9][0-9]{0,5} [A-Za-z0-9 .'-]+", street):
            result["situs"] = street
        return result
    if key in MONETT:
        if (
            identifier == clean(p["Parcel_ID_2"])
            and re.fullmatch(MONETT[key], identifier, re.ASCII)
            and re.search("[1-9]", identifier)
        ):
            return {"parcel": identifier}
        return {}
    if key in ("newton", "mcdonald"):
        if key == "newton" and p["noweb"] != 0:
            raise ValueError("Withheld parcel")
        formatted = clean(p["parcel_no"])
        if (
            not re.fullmatch(r"[0-9]{18}", identifier)
            or not formatted
            or not re.fullmatch(r"\d\d-\d\.\d-\d\d-\d{3}-\d{3}-\d{3}\.\d{3}", formatted)
            or identifier != clean(p["parcel_no2"])
            or (key == "mcdonald" and formatted != clean(p["PID"]))
            or re.sub(r"\D", "", formatted) != identifier
        ):
            return {}
        address = " ".join(filter(None, [clean(p["sit_stno"]), clean(p["sit_stnm"])]))
        deed = clean(p["deed_bkpg"])
        record = {
            "parcel": formatted,
            "acres": positive(p["acres"]),
            "situs": clean(address),
            "acquired": stamp(
                p["date_acqui"], "2026-09-21" if key == "newton" else "2024-11-01"
            ),
            "assessed": positive(p["total_assv"], 10**10)
            if type(p["total_assv"]) == int
            else None,
        }
        if (
            deed
            and re.fullmatch(r"\d{3,5}-\d{1,6}", deed)
            and all(int(x) > 0 for x in deed.split("-"))
        ):
            record["book"], record["page"] = deed.split("-")
    else:
        pin = clean(p["fullpin"])
        if (
            not pin
            or not re.fullmatch(r"\d\d-\d\.\d-\d\d-\d\d-\d{3}-\d{3}\.\d{3}", pin)
            or re.sub(r"\D", "", pin) != identifier
        ):
            return {}
        if area["pin"] != p["pin"] or area["fid"] != p["fid"]:
            raise ValueError("Mismatched area file")
        record = {
            "pin": identifier,
            "fullpin": pin,
            "fid": p["fid"],
            "address": clean(p["address"]),
            "legal_ac": positive(area["legal_ac"]),
            "taxDistrict": positive(p["taxdist"], 10000)
            if type(p["taxdist"]) == int
            else None,
        }
        # Keep the publisher's two-digit year. No assumptions about the century.
        sale = clean(p["saledt"])
        if sale and re.fullmatch(
            r"\d{2}-(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)-\d{2}", sale
        ):
            try:
                dt.datetime.strptime(sale, "%d-%b-%y")
            except ValueError:
                pass
            else:
                record["saleLabel"] = sale
        book = clean(p["salebook"])
        page = clean(p["salepage"])
        if all(v and re.fullmatch(r"\d{1,6}", v) and int(v) > 0 for v in (book, page)):
            record.update(book=book, page=page)
    return {k: v for k, v in record.items() if v is not None}


def rebuild(gis, base, out):
    out.mkdir(mode=0o700)
    areas = counties(base)
    for key, db_name in [
        ("newton", "lots.sqlite"),
        ("jasper", "parcels.sqlite"),
        ("mcdonald", "lots.sqlite"),
        ("barry", "lots.sqlite"),
        ("lawrence", "lots.sqlite"),
        ("vernon", "lots.sqlite"),
    ]:
        stats = Counter()
        area = (
            {p["fid"]: p for p, _ in features(gis, "jasper-area")}
            if key == "jasper"
            else {}
        )
        counts = Counter(id_of(key, p) for p, _ in parcel_rows(gis, key))
        incoming = {}
        mask = areas["McDonald" if key == "mcdonald" else key.title()]
        conn = sqlite3.connect(out / db_name)
        if key in ("newton", "jasper"):
            old = readonly(base / db_name)
            old.backup(conn)
            old.close()
        conn.execute("BEGIN")
        conn.execute("DROP TABLE IF EXISTS building_check")
        conn.execute("DELETE FROM area WHERE layer=?", (key,))
        conn.execute("DELETE FROM source WHERE layer=?", (key,))
        for p, g in parcel_rows(gis, key):
            stats["read"] += 1
            if not g or g.get("type") not in ("Polygon", "MultiPolygon"):
                stats["no_shape"] += 1
                continue
            f = shapely.from_geojson(json.dumps(g))
            if (
                f.is_empty
                or not f.is_valid
                or f.area <= 0
                or not mask.contains(f.representative_point())
            ):
                stats["invalid_or_outside"] += 1
                continue
            west, south, east, north = f.bounds
            if west < -94.68 or east > -91.49 or south < 36.46 or north > 38.52:
                stats["out_of_range"] += 1
                continue
            fp = hashlib.sha256(f.normalize().wkb).digest()
            if fp in incoming:
                # Preserve the shape but withhold identifying data on shared geometry.
                incoming[fp][0].clear()
                stats["duplicate_shape"] += 1
                continue
            attrs = parcel_properties(
                key, p, area.get(p.get("fid")), counts[id_of(key, p)] == 1
            )
            incoming[fp] = (attrs, (west, east, south, north), g)
        for props, bounds, g in incoming.values():
            payload = json.dumps(
                {"type": "Feature", "properties": props, "geometry": g},
                separators=(",", ":"),
                allow_nan=False,
            ).encode()
            if len(payload) > 1_500_000:
                raise ValueError("Review oversized shape")
            conn.execute(
                "INSERT INTO area VALUES(NULL,?,?,?,?,?,?)",
                (*bounds, key, zlib.compress(payload, 4)),
            )
            stats["indexed"] += 1
            stats.update(props.keys())
        del incoming
        _, _, rows, edition = LAYERS["monett" if key in MONETT else key]
        # County maps can have detached parts with the same ID. Preserve only
        # the geometry on those rows. A new edition needs a fresh comparison.
        expected = {
            "newton": (32349, 32253),
            "jasper": (62440, 62164),
            "mcdonald": (16645, 14787),
            "barry": (3028, 3009),
            "lawrence": (1679, 1677),
            "vernon": (3981, 3817),
        }
        if (
            stats["indexed"],
            stats["fullpin" if key == "jasper" else "parcel"],
        ) != expected[key]:
            raise ValueError(stats)
        if key == "jasper":
            conn.execute(
                "INSERT INTO source VALUES(?,?,?,?,?)",
                (
                    key,
                    edition,
                    rows,
                    stats["indexed"],
                    digest(gis / key / "manifest.json"),
                ),
            )
        else:
            conn.execute(
                "INSERT INTO source VALUES(?,?,?)", (key, edition, stats["indexed"])
            )
        conn.commit()
        if conn.execute("select rtreecheck('area')").fetchone() != ("ok",):
            raise ValueError("Bad R-tree")
        conn.close()
        print(key, dict(stats), flush=True)


# District labels from the city's ZONECODE renderer. LAND_USE can describe a
# building's current use, which need not be what the zoning ordinance allows.
BRANSON_CODES = {
    "120": "Agricultural",
    "110": "Conservation",
    "210": "Low density residential",
    "220": "Medium density residential",
    "230": "High density residential",
    "300": "Neighborhood commercial",
    "310": "Mixed use",
    "320": "Community commercial",
    "330": "Downtown",
    "340": "Entertainment",
    "400": "Business",
    "500": "Industrial",
    "600": "Planned development",
    "1": "Unzoned",
}


# Use each city's own legend. A code such as C-1 has different meanings in
# neighboring towns. The values below correspond to the pinned layer editions.
TOWN_LEGENDS = {
    "grove": {
        "A-1": "Agriculture",
        "C-1": "Highway business",
        "C-2": "Neighborhood business",
        "C-3": "General business",
        "C-4": "Central business",
        "I-1": "Industrial",
        "R-1": "Single-family residential",
        "R-2": "Two-family residential",
        "R-3": "Multifamily dwelling",
        "CONDITIONAL USE": "Conditional use or special exception",
    },
    "battlefield": {
        "R-1L": "Low-density single-family residential",
        "R-2": "Two-family residential",
        "R-3": "Multifamily residential",
        "C-1": "Neighborhood business",
        "C-2": "General commercial",
        "M-1": "Industrial",
    },
}


def values(layer, p, branson):
    city, kind = layer.split("-")
    if city == "pineville":
        return "zone", {
            "city": "Pineville",
            "code": {
                "residential": "Residential",
                "commercial": "Commercial",
                "mixed": "Commercial and residential",
                "agricultural": "Agricultural",
                "historic": "Historical",
            }[kind],
        }
    out = {
        "city": {"grove": "Mountain Grove", "jasper": "Jasper County"}.get(
            city, city.title()
        )
    }
    if kind == "zone":
        if city == "branson":
            code = clean(p["ZONE_CODE"])
            if (
                not code
                or code != branson.get(p["OBJECTID"])
                or code not in BRANSON_CODES
            ):
                return "zone", None
            out.update(code=code, description=BRANSON_CODES[code])
        else:
            c, d = {
                "grove": ("Current_Zoning_Code", ""),
                "lebanon": ("ZONE_CODE", ""),
                "nevada": ("Zoning", ""),
                "monett": ("ZONECLASS", "ZONEDESC"),
                "battlefield": ("Zones", ""),
                "springfield": ("ZONE", ""),
                "nixa": ("ZONING", ""),
                "carthage": ("Zoning", "Descript"),
                "republic": ("ZONE_TYPE", "Zone_Name"),
                "joplin": ("Zoning2", "Descriptio"),
            }[city]
            if not clean(p[c], 28):
                return kind, None
            out["code"] = clean(p[c], 28)
            if (
                city == "monett"
                and out["code"] == "B"
                and clean(p.get(d))
                not in {"Multiple Residence", "Zone B - Class 2 Multiple Residence"}
            ):
                return kind, None
            if city == "battlefield" and out["code"] not in TOWN_LEGENDS[city]:
                # Two parcels have future or inconsistent labels in this edition.
                return kind, None
            name = TOWN_LEGENDS.get(city, {}).get(out["code"]) or clean(p.get(d), 85)
            if city == "monett" and out["code"] == "B":
                name = "Multiple residence"
            if name and name.upper() != out["code"].upper():
                out["description"] = (
                    "Planned development"
                    if city == "republic" and out["code"] == "PDD"
                    else name
                )
    elif kind == "plat":
        name = clean(
            p[
                {
                    "republic": "SUBDIV",
                    "springfield": "SUBNAME",
                    "branson": "Subdivisio",
                    "monett": "SubdivisionName",
                    "joplin": "subdivision_name",
                    "jasper": "Sub_Name",
                }[city]
            ],
            120,
        )
        if not name or not re.search("[A-Za-z]{2}", name):
            return kind, None
        out["name"] = name
        if city == "springfield":
            day = stamp(p["PLATDATE"], "2026-07-27")
            if day and day >= "1820-01-01":
                out["date"] = day
        if city == "jasper":
            recorded = stamp(p["Recordation_Date"], "2019-06-07")
            if recorded and recorded >= "1820-01-01":
                out["date"] = recorded
        if city in ("republic", "joplin", "jasper"):
            year = p[
                {"republic": "Year2", "joplin": "plat_year", "jasper": "Plat_Year"}[
                    city
                ]
            ]
            if isinstance(year, str) and re.fullmatch(r"[0-9]{4}", year):
                year = int(year)
            if type(year) == int and 1820 <= year <= 2026:
                out["year"] = year
    elif kind == "sewer":
        num = clean(p["DISTRICT"], 20)
        if not num or not re.fullmatch(r"[\w .-]+", num):
            return kind, None
        out["code"] = num
    else:
        raise ValueError("Unknown area")
    return kind, out


def pack(g):
    return zlib.compress(shapely.to_geojson(g).encode(), 5)


def add(db, stats, layer, kind, info, geom, limits):
    if (
        not info
        or not geom
        or geom.geom_type not in ("Polygon", "MultiPolygon")
        or geom.is_empty
        or not geom.is_valid
        or geom.area <= 0
    ):
        stats["withheld"] += 1
        return
    if not limits.intersects(geom) or (
        kind != "water" and not limits.contains(geom.representative_point())
    ):
        stats["outside"] += 1
        return
    w, s, e, n = geom.bounds
    # A display shape is optional. It never determines inclusion or distance.
    simple = geom
    if shapely.get_num_coordinates(geom) > 750:
        simple = geom.simplify(
            0.000012 if kind != "water" else 0.00005, preserve_topology=True
        )
    outline = (
        pack(simple)
        if shapely.get_num_coordinates(simple) <= 750
        and w >= -94.65
        and s >= 36.48
        and e <= -91.5
        and n <= 38.5
        else None
    )
    exact = pack(geom)
    if len(shapely.to_geojson(geom)) > 5_000_000:
        raise ValueError("GIS shape exceeds read limit")
    db.execute(
        "INSERT INTO area VALUES(NULL,?,?,?,?,?,?,?,?,?)",
        (
            w,
            e,
            s,
            n,
            layer,
            kind,
            json.dumps(info, separators=(",", ":")),
            exact,
            outline,
        ),
    )
    stats["indexed"] += 1
    if outline:
        stats["preview"] += 1


def water_rows(db, limits, path):
    import pyogrio

    if (
        digest(path)
        != "d45358a9c72fffbd15c56dc04cf8d2a6a6b98dc5f9fc8693a522338bb86b33b3"
    ):
        raise ValueError("Review EPA CWS version")
    meta, rows = pyogrio.read_arrow(
        path,
        layer="CWS",
        bbox=(-94.65, 36.48, -91.50, 38.50),
        columns=["PWSID", "PWS_Name", "Symbology_Field", "Service_Area_Type"],
    )
    if meta["crs"] != "EPSG:4269":
        raise ValueError("Check EPA coordinates")
    stats = Counter()
    for p in rows.to_pylist():
        # Community systems only. Exclude transient, facility and park-specific records.
        if not re.fullmatch(r"MO\d{7}", p["PWSID"]) or p["Service_Area_Type"] not in (
            "Municipality",
            "Subdivision",
            "Residential Area",
            "Other Residential",
            "Homeowners Association",
        ):
            continue
        name = clean(p["PWS_Name"], 100)
        if not name:
            continue
        model = p["Symbology_Field"]
        if model not in ("System Sourced", "Modeled"):
            raise ValueError("Check water source")
        info = {"name": name, "estimated": model == "Modeled"}
        add(db, stats, "epa", "water", info, shapely.from_wkb(p["geom"]), limits)
    print("EPA", dict(stats), flush=True)
    if stats["indexed"] < 100:
        raise ValueError("Verify water coverage")


def nevada_sections(geometry):
    # Nevada groups disconnected districts into one geometry per code. Use
    # untouched sections only. A nested ring may be a hole, so discard both
    # sides of a nested/overlapping pair. Never repair the map by filling it.
    if geometry is None or geometry.geom_type != "MultiPolygon":
        raise ValueError("Check Nevada zoning edition")
    parts = list(geometry.geoms)
    tree = shapely.STRtree(parts)
    for i, part in enumerate(parts):
        if part.is_empty or not part.is_valid:
            yield None
            continue
        if any(
            j != i
            and (
                not parts[j].is_valid
                or (not part.disjoint(parts[j]) and not part.touches(parts[j]))
            )
            for j in tree.query(part)
        ):
            yield None
            continue
        yield part


def areas(gis, base, out, water, permits, reports):
    if out.exists():
        raise ValueError("Use a fresh output path")
    db = sqlite3.connect(out)
    db.executescript("""
        PRAGMA user_version=1;
        CREATE VIRTUAL TABLE area USING rtree(id,west,east,south,north,+source TEXT,+kind TEXT,+info TEXT,+exact BLOB,+outline BLOB);
        CREATE TABLE report(label TEXT PRIMARY KEY,items TEXT NOT NULL) WITHOUT ROWID;
        CREATE TABLE versions(source TEXT PRIMARY KEY,edition INTEGER,rows INTEGER,checked TEXT) WITHOUT ROWID;
        BEGIN;
    """)
    limits = shapely.union_all(list(counties(base).values()))
    shapely.prepare(limits)
    codes = {p["OBJECTID"]: p["ZONECODE"] for p, _ in features(gis, "branson-codes")}
    for layer in LAYERS:
        if layer in SOURCE["ADDRESS_POINTS"] or layer in (
            "vernon",
            "newton",
            "mcdonald",
            "jasper",
            "jasper-area",
            "branson-codes",
            "monett",
        ):
            continue
        stats = Counter()
        for p, g in features(gis, layer):
            kind, info = values(layer, p, codes)
            geom = shapely.from_geojson(json.dumps(g)) if g else None
            sections = nevada_sections(geom) if layer == "nevada-zone" else (geom,)
            for section in sections:
                add(db, stats, layer, kind, info, section, limits)
        meta = json.loads((gis / layer / "manifest.json").read_text())
        db.execute(
            "INSERT INTO versions VALUES (?,?,?,?)",
            (layer, meta["revision"], stats["indexed"], meta["checked"]),
        )
        print(layer, dict(stats), flush=True)
        if not stats["indexed"]:
            raise ValueError("No data for " + layer)
    water_rows(db, limits, water)
    sources = json.loads(reports.read_text())
    groups = {}
    seen = set()
    for entry in json.loads(permits.read_text()):
        month = entry["month"]
        doc = sources[entry["file"]]
        label = entry["label"]
        if (
            entry["id"] in seen
            or not re.fullmatch(r"(?:[A-Z]{1,6}\d{2}-\d{4}|\d{6})", entry["id"])
            or not re.fullmatch(r"[A-Za-z ]{2,36}", entry["type"])
            or not re.fullmatch(r"202[2-6]-(?:0[1-9]|1[0-2])", month)
            or not re.fullmatch(
                r"https://www\.nixa\.com/wp-content/uploads/202[2-6]/\d\d/[\w.-]+\.pdf",
                doc["url"],
                re.IGNORECASE,
            )
            or not (1 <= entry["page"] <= doc["pages"])
            or not re.search(r", Nixa MO \d{5}$", label, re.IGNORECASE)
        ):
            raise ValueError("Check permit")
        seen.add(entry["id"])
        groups.setdefault(label, []).append(
            {
                "id": entry["id"],
                "type": entry["type"],
                "period": month,
                "url": doc["url"] + "#page=" + str(entry["page"]),
            }
        )
    for label, items in groups.items():
        items.sort(key=lambda i: (i["period"], i["id"]), reverse=True)
        db.execute(
            "INSERT INTO report VALUES(?,?)",
            (label, json.dumps(items, separators=(",", ":"))),
        )
    print("Permit records", len(seen), "unique locations", len(groups), flush=True)
    db.commit()
    if db.execute("PRAGMA integrity_check").fetchone() != ("ok",) or db.execute(
        "SELECT rtreecheck('area')"
    ).fetchone() != ("ok",):
        raise ValueError("Invalid index")
    db.close()


def address_row(layer, p, g, boundary):
    if not g or g.get("type") != "Point" or len(g.get("coordinates", [])) != 2:
        return
    x, y = (round(t, 6) for t in g["coordinates"])
    city, allowed, postal = (
        ("Lebanon", ("Laclede",), "65536")
        if layer == "lebanon-address"
        else ("Monett", ("Barry", "Lawrence"), "65708")
    )
    matches = [c for c in allowed if shapely.contains_xy(boundary[c], x, y)]
    if len(matches) != 1:
        return

    def value(k):
        return " ".join(str(p[k] or "").upper().split())

    if value("CITY") != city.upper():
        return
    # Do not strip an apartment, a floor, or a second number to invent a
    # single-family match. Use the structured and printed road as two checks.
    if layer == "lebanon-address":
        if any(value(k) for k in ("SUF_NUM", "UNIT_NAM", "UNIT_TYPE", "UNIT_NUM")):
            return
        if value("ZIP5") != postal or value("ST") != "MO":
            return
        cols = ("PRIM_NUM", "PRE_DIR", "STR_NAM", "STR_TYPE", "SUF_DIR")
        street = value("Address")
    else:
        if value("TYPE") or value("ZIP") != postal or value("STATE") != "MO":
            return
        cols = ("NEW_ADD", "PREFIX", "ROAD_NAME", "SUFFIX", "POSTDIR")
        street = value("FULL_ADDRESS")
    pieces = [value(c) for c in cols]
    if not re.fullmatch("[1-9][0-9]{0,5}", pieces[0]) or not pieces[2]:
        return
    if street != " ".join(v for v in pieces if v) or not re.fullmatch(
        r"[0-9]+ [A-Z0-9 .&'/-]{2,62}", street
    ):
        return
    if re.search(
        r"\b(UNKNOWN|UNASSIGNED|UNNAMED|PENDING|TBD|VACANT|NULL|LOT|APT|STE|UNIT|BLDG|BOX)\b",
        street,
    ):
        return
    road = " ".join(
        w if w in ("US", "MO", "NW", "SW", "NE", "SE") else w.capitalize()
        for w in street.split()
    )
    return {
        "label": f"{road}, {city}, MO {postal}",
        "county": matches[0],
        "x": x,
        "y": y,
    }


def points(gis, base, out):
    out.mkdir(mode=0o700)
    boundary = counties(base)
    for key in sorted(SOURCE["ADDRESS_POINTS"]):
        city = key.split("-")[0]
        rows = []
        for p, g in features(gis, key):
            item = address_row(key, p, g, boundary)
            if item:
                rows.append(item)
        if not rows:
            raise ValueError("Missing " + city + " points")
        (out / (city + ".ndjson")).write_text(
            "".join(json.dumps(r) + "\n" for r in rows)
        )
        print(city, len(rows), "to check for duplicates")


if __name__ == "__main__":
    os.umask(0o077)
    mode = sys.argv[1]
    {"parcels": rebuild, "areas": areas, "points": points}[mode](
        *map(Path, sys.argv[2:])
    )
