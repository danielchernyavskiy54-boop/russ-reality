"""Supplement a private copy of Scout's building map with missing FEMA outlines.
Use with MO_Structures_20250913.zip from https://gis-fema.hub.arcgis.com/pages/usa-structures-data
and a pristine Overture outlines.sqlite. Never replace an existing footprint or guess an address.
"""

import sqlite3
import sys
from collections import Counter
from hashlib import file_digest
from pathlib import Path

import pyogrio
import shapely

SHA = "e7bd9424a9f0f8b23a9b115e428212a7f237715118793bab7ce58bc1b10c085c"
BBOX = (-94.65, 36.48, -91.5, 38.5)


def build(path, original, target):
    with path.open("rb") as stream:
        if file_digest(stream, "sha256").hexdigest() != SHA:
            raise ValueError("Review the new FEMA file before importing")
    src = "/vsizip/" + str(path.resolve()) + "/MO_Structures.gdb"
    if pyogrio.read_info(src)["crs"] != "EPSG:4326":
        raise ValueError("Unexpected coordinates")
    target.touch(mode=0o600, exist_ok=False)
    db = sqlite3.connect(target)
    base = sqlite3.connect(original.resolve().as_uri() + "?mode=ro", uri=True)
    base.backup(db)
    base.close()
    db.executescript("PRAGMA cache_size=-98000; BEGIN;")
    if db.execute("SELECT 1 FROM outline WHERE source LIKE 'FEMA%' LIMIT 1").fetchone():
        raise ValueError("Start with the original Overture layer.")
    stats = Counter()
    # Only geometry and the image/production year are used. Exclude modelled
    # occupants, use classes, estimates of value and unverified postal labels.
    with pyogrio.open_arrow(
        src, columns=["PROD_DATE"], use_pyarrow=True, bbox=BBOX, batch_size=12000
    ) as (meta, batches):
        for i, batch in enumerate(batches):
            geos = shapely.from_wkb(
                batch.column(meta.get("geometry_name") or "shape").to_numpy(zero_copy_only=False),
                on_invalid="ignore",
            )
            parts = shapely.get_geometry(geos, 0)
            good = (
                (shapely.get_num_geometries(geos) == 1)
                & (shapely.get_type_id(parts) == 3)
                & shapely.is_valid(parts)
            )
            good &= shapely.get_num_coordinates(parts) <= 350
            years = batch.column("PROD_DATE").to_pylist()
            boxes = shapely.bounds(parts)
            for j, (w, s, e, n) in enumerate(boxes):
                if not good[j] or not (BBOX[0] <= w < e <= BBOX[2] and BBOX[1] <= s < n <= BBOX[3]):
                    continue
                # A conservative bounding-box test including a small buffer.
                # Missing a possible addition is preferable to double-counting roofs.
                d = 0.000022
                if db.execute(
                    "SELECT id FROM outline WHERE west<=? AND east>=? AND south<=? AND north>=? LIMIT 1",
                    (float(e + d), float(w - d), float(n + d), float(s - d)),
                ).fetchone():
                    continue
                date = years[j]
                if not date or date.year < 2018 or date.year > 2025:
                    continue
                source = "FEMA " + str(date.year)
                db.execute(
                    "INSERT INTO outline VALUES(NULL,?,?,?,?,?,?)",
                    (float(w), float(e), float(s), float(n), source, shapely.to_geojson(parts[j])),
                )
                stats[source] += 1
            if i % 20 == 0:
                print(i, sum(stats.values()), flush=True)
    if not stats or db.execute("SELECT rtreecheck('outline')").fetchone()[0] != "ok":
        raise ValueError("Check the layer")
    db.commit()
    print(dict(stats), db.execute("select count(*) from outline").fetchone()[0])
    db.close()


if __name__ == "__main__":
    build(*(Path(v) for v in sys.argv[1:]))
