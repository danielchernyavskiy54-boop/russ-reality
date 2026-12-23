"""Build a private fallback for the public FEMA National Flood Hazard Layer.

Run with a reviewed directory of NFHL county archives and a NEW output SQLite path.
Sources: https://msc.fema.gov/msccontent/FEMA_Hazard_Products_Direct_Download.pdf
Each county file must pass the manifest hash, FIPS, date and coordinate checks.
Only flood zones, subtypes, special hazard flags and map dates go to the worker.
"""

import datetime as dt
import json
import math
import re
import sqlite3
import sys
import zlib
from collections import defaultdict
from hashlib import file_digest
from pathlib import Path
from zipfile import ZipFile

import pyogrio
import shapely

# The map clips a smaller window around the actual pin. Keeping the margin here
# avoids artificial hazard boundaries at the edges of cells.
RATE = 50
PAD = 0.002
SERVICE = "https://msc.fema.gov/portal/downloadProduct?productID=NFHL_"
SIZE_LIMIT = 8_000_000


def check(ok, message):
    if not ok:
        raise ValueError(message)


def clip(g, bounds):
    piece = shapely.clip_by_rect(g, *bounds)
    if not piece.is_valid:
        piece = shapely.intersection(g, shapely.box(*bounds))
    if piece.is_empty or piece.area == 0:
        return None
    if piece.geom_type == "GeometryCollection":
        piece = shapely.union_all([v for v in piece.geoms if v.area > 0])
    check(piece.geom_type in ("Polygon", "MultiPolygon") and piece.is_valid, "Check polygon clip")
    return piece


def cells(g, lo, bottom, hi, top):
    # Split long river and county polygons first. Re-scanning millions of source
    # vertices for each small cell would dominate the import.
    if lo == hi and bottom == top:
        yield lo, bottom, g
        return
    if hi - lo > top - bottom:
        mid = (hi + lo) // 2
        parts = [(lo, bottom, mid, top), (mid + 1, bottom, hi, top)]
    else:
        mid = (top + bottom) // 2
        parts = [(lo, bottom, hi, mid), (lo, mid + 1, hi, top)]
    for a, b, c, d in parts:
        part = clip(g, (a / RATE - PAD, b / RATE - PAD, (c + 1) / RATE + PAD, (d + 1) / RATE + PAD))
        if part is not None:
            yield from cells(part, a, b, c, d)


def county(db, folder, code, source):
    check(re.fullmatch(r"29\d{3}", code) and source["source"] == SERVICE + code + "C", "FEMA product")
    name = source["county"]
    path = folder / (code + ".zip")
    with path.open("rb") as stream:
        check(file_digest(stream, "sha256").hexdigest() == source["sha256"], "Archive changed")
    date = dt.date.fromisoformat(source["edition"])
    fetched = dt.date.fromisoformat(source["fetched"])
    check(dt.date(1990, 1, 1) < date <= fetched <= dt.datetime.now(dt.UTC).date(), "FEMA dates")
    with ZipFile(path) as z:
        check(code + "C_" + source["edition"] + "_metadata.xml" in z.namelist(), "Wrong edition")
    prefix = "/vsizip/{" + str(path.resolve()) + "}/"
    _, study = pyogrio.read_arrow(prefix + "STUDY_INFO.dbf", columns=["DFIRM_ID", "STATE_NM", "CNTY_NM"])
    check(len(study) == 1, "Check jurisdiction")
    row = study.to_pylist()[0]
    normalize = lambda s: re.sub(r"[^a-z]", "", s.lower()).removesuffix("county")
    check(
        row["DFIRM_ID"] == code + "C"
        and row["STATE_NM"].lower() == "missouri"
        and normalize(row["CNTY_NM"]) == normalize(name),
        "Wrong county",
    )
    m, table = pyogrio.read_arrow(
        prefix + "S_FLD_HAZ_AR.shp", columns=["DFIRM_ID", "FLD_ZONE", "SFHA_TF", "ZONE_SUBTY"]
    )
    check(m["crs"] == "EPSG:4269" and len(table) > 0, "Check flood layer")
    geometry = m["geometry_name"] or "wkb_geometry"
    tiles = defaultdict(list)
    for row in table.to_pylist():
        check(row["DFIRM_ID"] == code + "C", "Mixed county data")
        zone = row["FLD_ZONE"]
        if zone == "AREA NOT INCLUDED":
            continue
        check(
            zone and re.fullmatch("[A-Z0-9 ]{1,15}", zone) and row["SFHA_TF"] in ("T", "F"),
            "Unknown zone",
        )
        g = shapely.from_wkb(row[geometry])
        check(g.geom_type in ("Polygon", "MultiPolygon") and not g.is_empty, "Missing geometry")
        if not g.is_valid:
            # A zero-area repeated line can be dropped only if no land changes.
            fixed = shapely.make_valid(g)
            if fixed.geom_type == "GeometryCollection":
                fixed = shapely.union_all([v for v in fixed.geoms if v.area > 0])
            check(
                fixed.geom_type in ("Polygon", "MultiPolygon")
                and fixed.is_valid
                and abs(fixed.area - g.area) < 1e-14,
                "Review invalid geometry",
            )
            g = fixed
        w, s, e, n = g.bounds
        check(-95 < w <= e < -91 and 36 < s <= n < 39, "Outside regional coordinates")
        props = json.dumps(
            {key: row[key] for key in ("FLD_ZONE", "SFHA_TF", "ZONE_SUBTY")}, separators=(",", ":")
        )
        for x, y, part in cells(
            g,
            math.floor((w - PAD) * RATE),
            math.floor((s - PAD) * RATE),
            math.floor((e + PAD) * RATE),
            math.floor((n + PAD) * RATE),
        ):
            tiles[x, y].append(
                '{"properties":' + props + ',"geometry":' + shapely.to_geojson(part) + "}"
            )
    check(tiles, "No mapped zones")
    db.execute(
        "INSERT INTO source VALUES(?,?,?,?,?,?)",
        [name, code, date.isoformat(), fetched.isoformat(), len(table), len(tiles)],
    )
    maximum = 0
    for (x, y), rows in sorted(tiles.items()):
        payload = ('{"features":[' + ",".join(rows) + "]}").encode()
        check(len(payload) <= SIZE_LIMIT and len(rows) < 2000, "Oversized flood cell")
        maximum = max(maximum, len(payload))
        db.execute("INSERT INTO cell VALUES(?,?,?,?)", [name, x, y, zlib.compress(payload, 4)])
    print(code, name, len(table), len(tiles), maximum, flush=True)


def build(folder, output):
    if output.exists():
        raise FileExistsError(output)
    sources = json.loads((folder / "manifest.json").read_text())
    check(len(sources) > 0, "No counties reviewed")
    tmp = output.with_name(output.name + ".partial")
    if tmp.exists():
        raise FileExistsError(tmp)
    db = sqlite3.connect(tmp)
    try:
        db.executescript("""
          PRAGMA user_version=1;
          CREATE TABLE source(county TEXT PRIMARY KEY, fips TEXT UNIQUE, edition TEXT,
            fetched TEXT, zones INTEGER, cells INTEGER) WITHOUT ROWID;
          CREATE TABLE cell(county TEXT, x INTEGER,y INTEGER,body BLOB,
            PRIMARY KEY(county,x,y)) WITHOUT ROWID;
        """)
        for code, source in sorted(sources.items()):
            with db:
                county(db, folder, code, source)
        check(db.execute("PRAGMA integrity_check").fetchall() == [("ok",)], "Integrity check")
    finally:
        db.close()
    tmp.rename(output)


if __name__ == "__main__":
    build(Path(sys.argv[1]), Path(sys.argv[2]))
