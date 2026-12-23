"""Build the private 2026 Missouri boundary index. Usage: INPUT_DIR NEW_SQLITE_FILE.
Use the four TIGER/Line state shapefiles from https://www2.census.gov/geo/tiger/TIGER2026/.
Township geography does not imply a functioning township government.
"""

import sqlite3
import sys
from hashlib import file_digest
from pathlib import Path

import pyogrio
import shapely

SOURCES = {
    "place": "be9b13d02046854c1e7900243191f0bc123a88a0be965c4f4b60008ad5b642e6",
    "cousub": "4e44befe9a45acbf71f0aa6ad443dc64d5add049ee81566e8895ebf466c15c22",
    "unsd": "935bf706fa982e80ad26ed6521b986d8ac818ec15eb29d4398627d2b472376c2",
    "elsd": "eaf45da038dcf9dee17223a8971c8258f21a9126aba8c1ae93aea2f16901ae6f",
}
BOUNDS = (-94.65, 36.48, -91.5, 38.5)


def build(folder, output):
    if output.exists():
        raise FileExistsError(output)
    db = sqlite3.connect(output)
    db.executescript("""
        BEGIN;
        PRAGMA user_version=1;
        CREATE TABLE district(id TEXT PRIMARY KEY, kind TEXT, name TEXT, status TEXT,
        west REAL, south REAL, east REAL, north REAL, shape TEXT);
    """)
    for layer, digest in SOURCES.items():
        path = folder / f"tl_2026_29_{layer}.zip"
        with path.open("rb") as stream:
            if file_digest(stream, "sha256").hexdigest() != digest:
                raise ValueError("Review revised Census file " + path.name)
        meta, table = pyogrio.read_arrow(path, bbox=BOUNDS)
        if meta["crs"] != "EPSG:4269":
            raise ValueError("Unexpected Census geography")
        for row in table.to_pylist():
            if row["STATEFP"] != "29" or not row["NAME"]:
                raise ValueError("Unknown region or missing district")
            if layer == "place" and row["MTFCC"] != "G4110":
                # A census-designated place can be unincorporated.
                continue
            geom = shapely.from_wkb(row[meta["geometry_name"] or "wkb_geometry"])
            if geom.is_empty or geom.geom_type not in {"Polygon", "MultiPolygon"} or not geom.is_valid:
                raise ValueError("Review boundary geometry")
            db.execute(
                "INSERT INTO district VALUES (?,?,?,?,?,?,?,?,?)",
                (
                    layer + row["GEOID"],
                    layer,
                    row["NAME"],
                    row["FUNCSTAT"],
                    *geom.bounds,
                    shapely.to_geojson(geom),
                ),
            )
    counts = dict(db.execute("SELECT kind, count(*) FROM district GROUP BY kind"))
    if counts != {"place": 255, "cousub": 554, "unsd": 149, "elsd": 32}:
        raise ValueError(f"Review boundary counts {counts}")
    db.commit()
    if db.execute("PRAGMA quick_check").fetchone() != ("ok",):
        raise ValueError("Bad district index")
    db.close()
    print(counts)


if __name__ == "__main__":
    build(Path(sys.argv[1]), Path(sys.argv[2]))
