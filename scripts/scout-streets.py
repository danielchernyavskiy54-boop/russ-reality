"""Project the Census Bureau TIGER/Line 2026 address ranges for the Scout counties.
Inputs: tl_2026_29_place.zip, tl_2026_29NNN_addrfeat.zip, counties.json (FIPS to name).
Outputs: street ranges only. Never expand number ranges into individual addresses.
"""

import json
import re
import sys
from pathlib import Path

import pyogrio
import shapely


def rows(folder):
    meta, table = pyogrio.read_arrow(folder / "tl_2026_29_place.zip", columns=["NAME"])
    if meta["crs"] != "EPSG:4269":
        raise ValueError("Check boundary reference system")
    names = table.column("NAME").to_pylist()
    cities = shapely.STRtree(
        shapely.from_wkb(table.column(meta["geometry_name"] or "wkb_geometry").to_pylist())
    )
    areas = json.loads((folder / "counties.json").read_text())
    if len(areas) != 30:
        raise ValueError("Verify county list")
    fields = ["FULLNAME", "LFROMHN", "LTOHN", "RFROMHN", "RTOHN", "ZIPL", "ZIPR", "PARITYL", "PARITYR"]
    for fips, county in areas.items():
        if not re.fullmatch(r"29\d{3}", fips):
            raise ValueError("Expected a Missouri county")
        path = folder / f"tl_2026_{fips}_addrfeat.zip"
        count = 0
        with pyogrio.open_arrow(path, columns=fields, use_pyarrow=True, batch_size=10000) as (
            meta,
            batches,
        ):
            if meta["crs"] != "EPSG:4269":
                raise ValueError("Check line reference system")
            for batch in batches:
                lines = shapely.from_wkb(
                    batch.column(meta["geometry_name"] or "wkb_geometry").to_pylist()
                )
                # A midpoint is for centering the street view only. Never interpolate a house.
                mid = shapely.line_interpolate_point(lines, 0.5, normalized=True)
                sides = cities.query(mid, predicate="within")
                places = {}
                for i, k in zip(*sides):
                    places[i] = names[k] if i not in places else ""
                simple = shapely.simplify(lines, 0.00002, preserve_topology=False)
                for i, r in enumerate(batch.select(fields).to_pylist()):
                    if not r["FULLNAME"] or simple[i].is_empty or simple[i].geom_type != "LineString":
                        continue
                    road = " ".join(r["FULLNAME"].split())
                    if not re.fullmatch(r"[0-9A-Za-z &.'/()-]{2,69}", road):
                        continue
                    points = [[round(x, 6), round(y, 6)] for x, y in simple[i].coords]
                    if len(points) > 150 or len(set(map(tuple, points))) < 2:
                        continue
                    if any(not (-94.65 <= x <= -91.5 and 36.48 <= y <= 38.5) for x, y in points):
                        continue
                    for side in ["L", "R"]:
                        start, end = r[side + "FROMHN"], r[side + "TOHN"]
                        parity, zipcode = r["PARITY" + side], r["ZIP" + side]
                        if (
                            not re.fullmatch(r"[1-9]\d{0,6}", start or "")
                            or not re.fullmatch(r"[1-9]\d{0,6}", end or "")
                            or not re.fullmatch(r"6[45]\d{3}", zipcode or "")
                            or parity not in ("E", "O", "B")
                        ):
                            continue
                        low, high = sorted([int(start), int(end)])
                        if high - low > 10000:
                            continue
                        count += 1
                        yield [
                            road,
                            places.get(i, ""),
                            county,
                            zipcode,
                            low,
                            high,
                            parity,
                            round(mid[i].x, 6),
                            round(mid[i].y, 6),
                            points,
                        ]
        if not count:
            raise ValueError("Empty street file for " + county)
        print(county, count, file=sys.stderr, flush=True)


if __name__ == "__main__":
    for row in rows(Path(sys.argv[1])):
        print(json.dumps(row, separators=(",", ":")))
