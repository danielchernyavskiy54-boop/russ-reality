"""Compare lot boundaries to the local building layer. Write two NEW copies only.
Usage: python3 scripts/scout-lot-buildings.py /private/map /private/new
A missing footprint does not imply vacancy, availability or buildability.
"""

import json
import sqlite3
import sys
import zlib
from collections import Counter
from pathlib import Path

import numpy as np
import shapely


def readonly(file):
    return sqlite3.connect(file.resolve().as_uri() + "?mode=ro", uri=True)


def compare(folder, out):
    out.mkdir(mode=0o700)
    db = readonly(folder / "outlines.sqlite")
    chunks = []
    reader = db.execute("SELECT shape FROM outline")
    while rows := reader.fetchmany(12000):
        chunks.append(shapely.from_geojson([r[0] for r in rows]))
    db.close()
    values = np.concatenate(chunks)
    del chunks
    if len(values) == 0 or not np.all(shapely.is_valid(values)):
        raise ValueError("Check source geometry")
    tree = shapely.STRtree(values)
    print(len(values), "building shapes", flush=True)
    for filename in ("lots.sqlite", "parcels.sqlite"):
        original = readonly(folder / filename)
        conn = sqlite3.connect(out / filename)
        original.backup(conn)
        conn.executescript("""
          BEGIN;
          CREATE TABLE building_check(id INTEGER PRIMARY KEY,inside INTEGER NOT NULL,edge INTEGER NOT NULL);
        """)
        stats = Counter()
        for (layer,) in original.execute("SELECT layer FROM source"):
            if layer == "nixa" and filename == "parcels.sqlite":
                continue
            records = original.execute("SELECT id,feature FROM area WHERE layer=?", (layer,))
            while rows := records.fetchmany(2500):
                geos = shapely.from_geojson(
                    [json.dumps(json.loads(zlib.decompress(r[1]))["geometry"]) for r in rows]
                )
                rects = shapely.bounds(geos)
                # At least a few metres of margin. When a roof crosses the lot
                # line, or is very close to it, never highlight that lot as clear.
                near, roof = tree.query(geos, predicate="dwithin", distance=0.00004)
                within = shapely.contains(geos[near], values[roof])
                counts = np.bincount(near[within], minlength=len(geos))
                edge = np.bincount(near[~within], minlength=len(geos))
                valid = shapely.is_valid(geos)
                clean = []
                for i, (rid, _) in enumerate(rows):
                    x, y, a, b = rects[i]
                    if not valid[i] or x < -94.649 or y < 36.481 or a > -91.501 or b > 38.499:
                        stats[(layer, "omitted")] += 1
                        continue
                    clean.append((rid, int(counts[i]), int(edge[i])))
                    stats[(layer, "inside" if counts[i] else "edge" if edge[i] else "none")] += 1
                conn.executemany("INSERT INTO building_check VALUES(?,?,?)", clean)
        conn.commit()
        if conn.execute("PRAGMA quick_check").fetchone() != ("ok",):
            raise ValueError("Check the map copy")
        print(filename, dict(stats), flush=True)
        original.close()
        conn.close()


if __name__ == "__main__":
    compare(Path(sys.argv[1]), Path(sys.argv[2]))
