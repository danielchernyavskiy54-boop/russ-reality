"""Attach per-county coverage counts to the private tile index. Run before publishing.
Usage: python3 scripts/scout-coverage.py /private/map /private/report.csv
Coordinates and organizations are map records, not deduplicated homes or people.
"""

import csv
import sqlite3
import sys
from pathlib import Path

import numpy as np
import shapely


def build(folder, report):
    reader = lambda name: sqlite3.connect(
        (folder / (name + ".sqlite")).resolve().as_uri() + "?mode=ro", uri=True
    )
    index = reader("index")
    areas = {
        n: shapely.from_geojson(g)
        for n, g in index.execute("SELECT name,shape FROM county ORDER BY name")
    }
    for g in areas.values():
        shapely.prepare(g)
    index.close()
    stats = {n: [0] * 4 for n in [*areas, "Outside named counties", "Total"]}
    no_outline = dict.fromkeys(stats, 0)

    def add(column, source, query):
        db = reader(source)
        cursor = db.execute(query)
        while pts := cursor.fetchmany(40000):
            x, y = np.asarray(pts).T
            hits = np.zeros(len(pts), dtype=np.uint8)
            for name, area in areas.items():
                inside = shapely.contains_xy(area, x, y)
                hits[inside] += 1
                stats[name][column] += int(inside.sum())
            if np.any(hits > 1):
                raise ValueError("Overlapping counties")
            stats["Outside named counties"][column] += int((hits == 0).sum())
            stats["Total"][column] += len(pts)
        db.close()

    for name in ["index", "addresses", "directory"]:
        add(0, name, "SELECT x,y FROM place WHERE rank IN (1,2)")
    # Count parcels by source county. Centroids of border parcels can fall
    # over a county line and would imply coverage in the wrong county.
    parcelCounty = {
        "sgf": "Greene",
        "jasper": "Jasper",
        "taney": "Taney",
        "nixa": "Christian",
        "newton": "Newton",
        "mcdonald": "McDonald",
        "barry": "Barry",
        "lawrence": "Lawrence",
        "vernon": "Vernon",
        "howell": "Howell",
        "wright": "Wright",
        "texas": "Texas",
    }
    for name in ["parcels", "lots"]:
        db = reader(name)
        for layer, n, matched, clear in db.execute("""
            SELECT layer,count(*),count(c.id),sum(c.inside=0 AND c.edge=0)
            FROM area a LEFT JOIN building_check c ON a.id=c.id GROUP BY layer
        """):
            if name == "parcels" and layer == "nixa":
                continue
            if n != matched:
                raise ValueError("Missing building comparison for " + layer)
            stats[parcelCounty[layer]][1] += n
            stats["Total"][1] += n
            no_outline[parcelCounty[layer]] += clear
            no_outline["Total"] += clear
        db.close()
    add(2, "outlines", "SELECT (west+east)/2,(south+north)/2 FROM outline")
    add(3, "directory", "SELECT x,y FROM office")
    output = sqlite3.connect(
        (folder / "region.sqlite").resolve().as_uri() + "?mode=rw", uri=True
    )
    data = dict(output.execute("SELECT k,v FROM info"))
    if [data[k] for k in ["addresses", "parcels", "buildings"]] != stats["Total"][:3]:
        raise ValueError("Rebuild the tiles before publishing county coverage")
    output.execute("BEGIN")
    output.execute("DROP TABLE IF EXISTS coverage")
    output.execute("""CREATE TABLE coverage(name TEXT PRIMARY KEY,x REAL,y REAL,
                   points INTEGER,parcels INTEGER,buildings INTEGER,organizations INTEGER,without_outline INTEGER)""")
    for name, area in areas.items():
        center = area.centroid
        if not area.contains(center):
            center = area.representative_point()
        output.execute(
            "INSERT INTO coverage VALUES (?,?,?,?,?,?,?,?)",
            (
                name,
                round(center.x, 5),
                round(center.y, 5),
                *stats[name],
                no_outline[name],
            ),
        )
    output.commit()
    output.close()
    with report.open("w") as out:
        w = csv.writer(out)
        w.writerow(
            [
                "County",
                "Street points",
                "Mapped lot or parcel outlines",
                "Building footprints",
                "Organization locations",
                "Lots without a mapped building (verify on site)",
            ]
        )
        for name, amounts in stats.items():
            w.writerow([name, *amounts, no_outline[name]])
    print(
        "Counties",
        len(areas),
        "Regional totals",
        stats["Total"],
        "No building mapped",
        no_outline["Total"],
    )


if __name__ == "__main__":
    build(Path(sys.argv[1]), Path(sys.argv[2]))
