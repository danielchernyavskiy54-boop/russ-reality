"""Build a separate ODbL map layer from local Overture buildings GeoParquet.
Use a new output path. Requires pyarrow, shapely 2 and SQLite RTree.
Only bounded exterior geometry and its source are retained. No address joins.
"""
import argparse
import re
import sqlite3
from pathlib import Path

import pyarrow.parquet as pq
import shapely


def shapes(folder):
    for part in sorted(folder.glob("*.parquet")):
        for batch in pq.ParquetFile(part).iter_batches(
            batch_size=8192, columns=["geometry", "sources", "is_underground"], use_threads=False
        ):
            geos = shapely.from_wkb(batch["geometry"].to_pylist(), on_invalid="ignore")
            valid = shapely.is_valid(geos)
            boxes = shapely.bounds(geos)
            types = shapely.get_type_id(geos)
            sizes = shapely.get_num_coordinates(geos)
            sources = batch["sources"].to_pylist()
            below = batch["is_underground"].to_pylist()
            raw = shapely.to_geojson(geos)
            for i, (west, south, east, north) in enumerate(boxes):
                if not (-94.65 <= west < east <= -91.50 and 36.48 <= south < north <= 38.50):
                    continue
                if below[i] or not valid[i] or types[i] != 3 or sizes[i] > 350:
                    continue
                src = [s for s in (sources[i] or []) if not s.get("property")]
                if len(src) != 1 or src[0]["license"] != "ODbL-1.0":
                    continue
                if src[0]["dataset"] not in ("OpenStreetMap", "Microsoft ML Buildings"):
                    continue
                yield (west, east, south, north, src[0]["dataset"], raw[i])


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("parquet_folder", type=Path)
    cli.add_argument("release")
    cli.add_argument("output", type=Path)
    args = cli.parse_args()
    if not re.fullmatch(r"\d{4}-\d\d-\d\d\.\d+", args.release):
        raise ValueError("Supply the Overture release date and version.")
    args.output.touch(mode=0o600, exist_ok=False)
    db = sqlite3.connect(args.output)
    try:
        db.executescript("""
            PRAGMA cache_size=-50000;
            CREATE VIRTUAL TABLE outline USING rtree(id,west,east,south,north,+source TEXT,+shape TEXT);
            CREATE TABLE info(release TEXT);
            BEGIN;
        """)
        db.executemany("INSERT INTO outline VALUES(NULL,?,?,?,?,?,?)", shapes(args.parquet_folder))
        db.execute("INSERT INTO info VALUES(?)", (args.release,))
        count = db.execute("SELECT count(*) FROM outline").fetchone()[0]
        if not count or db.execute("SELECT rtreecheck('outline')").fetchone()[0] != "ok":
            raise ValueError("The outline index did not pass verification.")
        db.commit()
        print(count, "regional building outlines")
    finally:
        db.close()


if __name__ == "__main__":
    main()
