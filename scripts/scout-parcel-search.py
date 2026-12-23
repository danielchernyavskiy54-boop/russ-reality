"""Make optional parcel and street suggestions. Pins inside lots are not new address points.
python3 scripts/scout-parcel-search.py PRIVATE_MAP NEW_DB
"""

import json
import os
import re
import sqlite3
import subprocess
import sys
import zlib
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np
import shapely
from shapely.geometry import LineString

COUNTIES = {
    "sgf": ("Greene", "PIN"),
    "taney": ("Taney", "PropertyNumber"),
    "jasper": ("Jasper", "fullpin"),
    "newton": ("Newton", "parcel"),
    "mcdonald": ("McDonald", "parcel"),
    "barry": ("Barry", "parcel"),
    "lawrence": ("Lawrence", "parcel"),
    "vernon": ("Vernon", "parcel"),
    "howell": ("Howell", "parcel"),
    "texas": ("Texas", "parcel"),
}


def read(path):
    return sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)


def words(text, abbrev):
    return " ".join(abbrev.get(w, w) for w in re.findall(r"[a-z0-9]+", text.lower()))


def address_record(text, shape, roads, abbrev):
    if not isinstance(text, str) or not re.fullmatch(
        r"[1-9]\d{0,5} [a-z0-9.' ,\-]{2,72}", text, re.IGNORECASE
    ):
        return
    raw = words(text, abbrev).split()
    if len(raw) < 2 or any(
        w in raw
        for w in [
            "apt",
            "unit",
            "ste",
            "bldg",
            "lot",
            "tract",
            "parcel",
            "floor",
            "po",
            "box",
            "unknown",
        ]
    ):
        return
    first = int(raw[0])
    parity = "O" if first % 2 else "E"
    options = set()
    # Require the full recorded street, a matching house range and side, and
    # a Census street line on or within about 90 metres of this lot. Never
    # fill in a missing city or ZIP from the nearest address on another lot.
    for idx in range(2, len(raw) + 1):
        key = " ".join(raw[1:idx])
        for lo, hi, side, city, zip_code, street, line in roads.get(key, ()):
            if lo > first or hi < first or side not in ("B", parity):
                continue
            if idx < len(raw):
                tail = " ".join(raw[idx:])
                if not city or tail not in {
                    words(city, abbrev),
                    words(city, abbrev) + " mo",
                    words(city, abbrev) + " mo " + zip_code,
                }:
                    continue
            if not shape.dwithin(line, 0.00080):
                continue
            options.add((key, street, city, zip_code))
    if len(options) != 1:
        return
    key, street, city, zip_code = options.pop()
    return (raw[0], key, street, city, zip_code)


def build(folder, output):
    if output.exists():
        raise ValueError("Use a new output file.")
    abbrev = json.loads(
        subprocess.check_output(
            [
                "node",
                "--input-type=module",
                "-e",
                "import {streetWords} from './src/desk/address.ts'; console.log(JSON.stringify(streetWords))",
            ],
            cwd=Path(__file__).resolve().parent.parent,
        )
    )
    base = read(folder / "index.sqlite")
    areas = {
        n: shapely.from_geojson(g)
        for n, g in base.execute("select name,shape from county")
    }
    base.close()
    db = sqlite3.connect(output)
    db.executescript("""
      PRAGMA user_version=1;
      CREATE TABLE lot(number TEXT, code TEXT,county TEXT,x REAL,y REAL);
      CREATE TABLE road(house TEXT,k TEXT,street TEXT,city TEXT,county TEXT,zip TEXT,x REAL,y REAL);
      BEGIN;
    """)
    segments = read(folder / "streets.sqlite")
    for key, (county, field) in COUNTIES.items():
        mapdb = read(
            folder
            / ("parcels.sqlite" if key in ("sgf", "taney", "jasper") else "lots.sqlite")
        )
        records = []
        attrs = []
        for (blob,) in mapdb.execute("select feature from area where layer=?", (key,)):
            data = json.loads(zlib.decompress(blob))
            records.append(data["geometry"])
            attrs.append(data["properties"])
        mapdb.close()
        geos = shapely.from_geojson([json.dumps(g) for g in records])
        del records
        numbers = [str(p.get(field) or "").strip() for p in attrs]
        digits = [
            re.sub(r"\D", "", p) if re.fullmatch(r"[0-9][0-9.-]{7,37}", p) else ""
            for p in numbers
        ]
        tally = Counter(digits)
        index = shapely.STRtree(geos)
        # Only use an interior location that is well inside one polygon.
        surface = shapely.point_on_surface(geos)
        x = shapely.get_x(surface).round(5)
        y = shapely.get_y(surface).round(5)
        pts = shapely.points(x, y)
        valid = (
            shapely.is_valid(geos)
            & shapely.contains(geos, pts)
            & shapely.contains(areas[county], pts)
        )
        a, _ = index.query(pts, predicate="intersects")
        valid &= np.bincount(a, minlength=len(geos)) == 1
        valid &= shapely.distance(pts, shapely.boundary(geos)) >= 0.00005
        counts = Counter()
        roads = defaultdict(list)
        if key in ("newton", "mcdonald", "vernon"):
            for k, lo, hi, side, city, zip_code, street, line in segments.execute(
                "select k,lo,hi,parity,city,zip,street,line from block where county=?",
                (county,),
            ):
                roads[k].append(
                    (lo, hi, side, city, zip_code, street, LineString(json.loads(line)))
                )
        for i in np.nonzero(valid)[0]:
            if (
                len(digits[i]) < 8
                or not re.search(r"[1-9]", digits[i])
                or tally[digits[i]] != 1
            ):
                continue
            location = (county, float(x[i]), float(y[i]))
            if not (-94.65 <= location[1] <= -91.5 and 36.48 <= location[2] <= 38.5):
                continue
            db.execute(
                "insert into lot values(?,?,?,?,?)", (digits[i], numbers[i], *location)
            )
            counts["IDs"] += 1
            if not roads:
                continue
            match = address_record(attrs[i].get("situs"), geos[i], roads, abbrev)
            if not match:
                continue
            num, k, street, city, zip_code = match
            db.execute(
                "insert into road values(?,?,?,?,?,?,?,?)",
                (num, k, street, city, county, zip_code, *location[1:]),
            )
            counts["street"] += 1
        print(county, dict(counts), flush=True)
        del geos, attrs, index
    segments.close()
    db.executescript("""
        CREATE INDEX identifier ON lot(number);
        CREATE INDEX street ON road(house,k);
        DELETE FROM road WHERE (house,k,county) IN (SELECT house,k,county FROM road GROUP BY house,k,county HAVING count(*)>1);
    """)
    db.commit()
    print(
        "Parcel search",
        db.execute("select count(*) from lot").fetchone()[0],
        "address references",
        db.execute("select county,count(*) from road group by county").fetchall(),
    )
    if db.execute("pragma integrity_check").fetchone() != ("ok",):
        raise ValueError("Check parcel search database")
    db.close()


if __name__ == "__main__":
    os.umask(0o077)
    build(*map(Path, sys.argv[1:]))
