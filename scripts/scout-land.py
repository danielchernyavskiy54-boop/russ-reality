"""Generate a review candidate from the Nixa Community Map and checked city PDFs.
Run outside the office. Never import owner fields, MLS data, credentials or CRM notes.
Requires Python 3.11+, Shapely 2.x, Node 24 and pdftotext. See SCOUT.md.
"""
import argparse
import json
import re
import subprocess
import sys
import time
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen

from shapely import MultiPoint, Point, Polygon, STRtree

ROOT = Path(__file__).resolve().parent.parent
ATLAS = json.loads((ROOT / "server/scout-data/nixa.json").read_text())
CITY = "https://gis.nixa.com:6443/arcgis/rest/services/Planning/"
ARCGIS = "https://services6.arcgis.com/l0UIwhbCHR18gdvH/arcgis/rest/services/"
LAYERS = {
    "address": (CITY + "Lots_Addresses/MapServer/0", "COMP_STR_N,FULL_ADDRE"),
    "roads": (CITY + "CC_Road_Names/MapServer/0", "COMP_STR_N"),
    "lots": (ARCGIS + "Zoning_2026/FeatureServer/3", "LOT_NUMBER,SUBDIVISION,ZONING"),
    "houses": (ARCGIS + "Residential_Structures/FeatureServer/0", "OBJECTID"),
}
# Short forms checked against the named city roads and address points.
ROADS = {"PARRISH LN": "S PARRISH LN", "HIGHTOWER": "N HIGHTOWER AVE"}


def get(url, **args):
    time.sleep(0.25)
    with urlopen(url + "?" + urlencode({"f": "json", **args}), timeout=40) as result:
        data = json.loads(result.read(10_000_000))
    if data.get("error") or data.get("exceededTransferLimit"):
        raise ValueError("Incomplete GIS result. Check the layer and area before rebuilding.")
    return data


def query(layer, names=None, bounds=None):
    url, fields = LAYERS[layer]
    args = {"where": "1=1"}
    if names:
        if not all(re.fullmatch(r"[A-Z -]+", n) for n in names):
            raise ValueError("Review street labels")
        args["where"] = "COMP_STR_N IN (" + ",".join("'" + n + "'" for n in sorted(names)) + ")"
    if bounds:
        args.update(geometry=",".join(f"{v:.2f}" for v in bounds), geometryType="esriGeometryEnvelope",
                    inSR=26915, spatialRel="esriSpatialRelIntersects")
    data = get(url + "/query", outSR=26915, geometryPrecision=2, outFields=fields, **args)
    if data["features"] and data["spatialReference"]["wkid"] != 26915:
        raise ValueError("Unexpected coordinate reference system.")
    return data["features"]


def point(frame, x, y, digits=1):
    a, b = frame["center"]
    scale = 1000 / frame["size"]
    return [round(500 + (x - a) * scale, digits), round(500 + (b - y) * scale, digits)]


def path(frame, coords):
    return "M" + "L".join(",".join(map(str, point(frame, *p))) for p in coords)


def permits(folder):
    return json.loads(subprocess.check_output([
        "node", ROOT / "scripts/scout-permits.mjs", folder, "--for-map"
    ], timeout=90))


def improvement_streets(work):
    names = {ROADS.get(w["street"], w["street"]) for w in work}
    roads = query("roads", names=names)
    results = []
    for name in sorted(names):
        paths = [p for f in roads if f["attributes"]["COMP_STR_N"] == name
                 for p in f["geometry"]["paths"]]
        if not paths:
            raise ValueError("Unknown improvement street. Check " + name)
        points = [pt for line in paths for pt in line]
        center = [(min(ns) + max(ns)) / 2 for ns in zip(*points)]
        coords = point(ATLAS["city"], *center)
        if not all(0 <= n <= 1000 for n in coords):
            raise ValueError("Improvement street outside city photo")
        results.append({
            "name": " ".join(word.capitalize() for word in name.split()).replace("Mcconnell", "McConnell"),
            "path": "".join(path(ATLAS["city"], p) for p in paths),
            "center": coords,
            "records": [{key: w[key] for key in ("month", "page", "id")}
                        for w in work if ROADS.get(w["street"], w["street"]) == name],
        })
    return results


def screen(frame, points, zoning, homes, covered):
    """Restrict to numbered R-1 lots with nearby positive map coverage.
    No residential intersection means 'review', never 'vacant' or 'available'.
    """
    if not homes or not zoning:
        return []
    # Use the full footprint including any secondary part. A few rings collapse
    # to a point at cm precision. Exclude the entire envelope of suspect shapes
    # but never count them as evidence of map coverage.
    buildings, blocked = [], []
    for row in homes:
        rings = row["geometry"]["rings"]
        if not rings or not rings[0]:
            raise ValueError("Missing residential geometry. Check the map.")
        outer = Polygon(rings[0]) if len(rings[0]) >= 3 else None
        if outer is not None and outer.is_valid and outer.area > 1 and len(rings) == 1:
            buildings.append(outer)
        else:
            blocked.append(MultiPoint([p for ring in rings for p in ring]).envelope.buffer(1))
    if not buildings:
        return []
    structures, uncertain = STRtree(buildings), STRtree(blocked)
    plots = [Polygon(row["geometry"]["rings"][0]) for row in zoning]
    lots = STRtree(plots)
    def label(row):
        a = row["attributes"]
        return tuple(str(a[k] or "").strip().upper() for k in ("SUBDIVISION", "LOT_NUMBER"))
    labels = Counter(label(row) for row in zoning)
    locations = [Point(row["geometry"]["x"], row["geometry"]["y"]) for row in points]
    addresses = STRtree(locations)
    names = Counter(row["attributes"]["FULL_ADDRE"] for row in points)
    results = []
    for mark, row in zip(locations, points):
        address = row["attributes"]["FULL_ADDRE"]
        name = row["attributes"]["COMP_STR_N"]
        match = re.fullmatch(r"(\d{1,6}) " + re.escape(name), address or "")
        if not match or names[address] != 1:
            continue
        number = int(match[1])
        if (name, number) in covered:
            continue
        ids = [i for i in lots.query(mark) if plots[i].is_valid and plots[i].contains(mark)]
        if len(ids) != 1:
            continue
        i = ids[0]
        lot, fields = plots[i], zoning[i]["attributes"]
        num, subdivision = (str(fields[k] or "").strip() for k in ("LOT_NUMBER", "SUBDIVISION"))
        if (fields["ZONING"] != "R-1" or not re.fullmatch(r"\d{1,4}[A-Z]?", num) or not subdivision
                or labels[label(zoning[i])] != 1
                or len(zoning[i]["geometry"]["rings"]) != 1 or not 300 <= lot.area <= 5000
                or not lot.buffer(-1).contains(mark)
                or len(addresses.query(lot, predicate="intersects")) != 1):
            continue
        # Misses at the edge of a footprint or a new subdivision with no
        # coverage should not look like unusually promising sites.
        nearest = buildings[structures.nearest(lot)]
        if not 1 < lot.distance(nearest) <= 200 or len(uncertain.query(lot, predicate="intersects")):
            continue
        border = list(lot.simplify(0.35).exterior.coords)
        if any(not 0 < v < 1000 for xy in border for v in point(frame, *xy)):
            continue
        pin = lot.centroid if lot.buffer(-1).contains(lot.centroid) else mark
        x, y = map(round, point(frame, pin.x, pin.y))
        results.append({"name": name, "number": number, "lot": num, "subdivision": subdivision,
                        "sqft": round(lot.area / 0.09290304), "x": x, "y": y,
                        "outline": path(frame, border) + "Z"})
    return results


def build(folder):
    data = permits(folder)
    streets = {s["name"].upper(): s for s in ATLAS["streets"]}
    by_id = {s["id"]: s["name"].upper() for s in streets.values()}
    excluded = {(by_id[p["street"]], n) for p in data["locations"]
                for n in range(p["from"], p["to"] + 1)}
    dates = {}
    for key in ("lots", "houses"):
        ms = get(LAYERS[key][0])["editingInfo"]["dataLastEditDate"]
        dates[key] = datetime.fromtimestamp(ms / 1000, timezone.utc).date().isoformat()
    name = get(LAYERS["address"][0])["name"]
    dates["addresses"] = datetime.strptime(name, "Addresses_%m_%d_%y").date().isoformat()
    points = query("address", names=streets)
    if {row["attributes"]["COMP_STR_N"] for row in points} != set(streets):
        raise ValueError("Map street coverage changed. Check the address layer.")
    work = improvement_streets(data["work"])
    results = []
    for key, frame in ATLAS["areas"].items():
        subset = [f for f in points if streets[f["attributes"]["COMP_STR_N"]]["area"] == key]
        bounds = [fn(f["geometry"][k] for f in subset) + margin
                  for fn, margin in ((min, -220), (max, 220)) for k in ("x", "y")]
        rows = screen(frame, subset, query("lots", bounds=bounds), query("houses", bounds=bounds), excluded)
        for row in rows:
            row["street"] = streets[row.pop("name")]["id"]
        print(key, len(rows), "to review", file=sys.stderr)
        results.extend(rows)
    if (len({(row["street"], row["number"]) for row in results}) != len(results)
            or len({(row["subdivision"], row["lot"]) for row in results}) != len(results)):
        raise ValueError("Duplicate lot. Review the data.")
    return {"dates": dates, "addresses": len(points),
            "land": sorted(results, key=lambda r: (r["street"], r["number"])), "work": work}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path, help="Private directory of monthly Nixa PDFs.")
    args = parser.parse_args()
    print(json.dumps(build(args.folder), indent=2, ensure_ascii=False))
