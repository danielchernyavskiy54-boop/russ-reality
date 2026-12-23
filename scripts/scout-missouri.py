"""Read only street and geography fields from the Missouri file linked by OpenAddresses.
Use the Feb 3, 2026 export in a private working directory. Do not serve this file.
"""

import argparse
import json
import re
import sqlite3
from collections import Counter
from hashlib import file_digest
from pathlib import Path

import numpy as np
import pyogrio
import shapely

DIGEST = "c5ff2458c8106c706c07b511297e19f04cecb973ffb9e368db78ce3039283c36"
STREET = [
    "st_premod",
    "st_predir",
    "st_pretyp",
    "st_presep",
    "st_name",
    "st_postyp",
    "st_posdir",
    "st_posmod",
]
FIELDS = STREET + [
    "country",
    "state",
    "county",
    "post_code",
    "post_comm",
    "inc_muni",
    "msagcomm",
    "addnum_pre",
    "add_number",
    "addnum_suf",
    "unit_type",
    "unit",
    "building",
    "floor",
    "room",
    "expire",
]


def value(v):
    return " ".join(str(v or "").split())


def pretty(v):
    return " ".join(
        w.upper() if w.upper() in ("MO", "US", "NE", "SE", "NW", "SW") or len(w) == 1 else w.capitalize()
        for w in v.split()
    )


def town(raw):
    text = re.sub("^City of ", "", raw, flags=re.IGNORECASE)
    if re.fullmatch(r"[A-Za-z][A-Za-z .'-]{1,39}", text) and not re.search(
        r"\b(?:county|township|city of|unincorporated|uninc|unknown|incorporated|none|rural|n/a|na|other|city limits|village of)\b",
        text,
        re.IGNORECASE,
    ):
        return pretty(text)
    return ""


def record(row, county):
    if not county or row["state"] != "MO" or row["country"] != "US" or row["expire"]:
        return
    if any(value(row[k]) for k in ["addnum_pre", "building", "floor", "room"]):
        return
    reported = value(row["county"]).lower().removesuffix(" county")
    # In this release all 16,347 MI rows in the window fall in Miller.
    # Accept that local code only with a unique Miller polygon match.
    if reported != county.lower() and not (reported == "mi" and county == "Miller"):
        return
    number = str(int(row["add_number"] or 0)) + value(row["addnum_suf"])
    road = pretty(" ".join(value(row[k]) for k in STREET))
    if (
        not re.fullmatch(r"[1-9]\d{0,6}[a-zA-Z]?", number)
        or not value(row["st_name"])
        or not re.fullmatch(r"[A-Za-z0-9 .'/&-]{2,65}", road)
        or re.search(r"\b(unknown|unnamed|address pending|unassigned|tbd)\b", road, re.IGNORECASE)
    ):
        return
    unit = value(row["unit"])
    kind = value(row["unit_type"]).lower()
    if kind and not unit:
        return
    suffix = ""
    if unit:
        if not re.fullmatch(r"[0-9A-Za-z][A-Za-z0-9-]{0,8}", unit):
            return
        types = {
            "apt": "Apt",
            "apartment": "Apt",
            "suite": "Ste",
            "ste": "Ste",
            "unit": "Unit",
            "lot": "Lot",
            "": "Unit",
        }
        if kind not in types or unit.lower() in ("none", "na", "null", "unknown"):
            return
        suffix = " " + types[kind] + " " + unit.upper()
    code = value(row["post_code"]).split("-")[0].removesuffix(".0")
    if not re.fullmatch(r"6[45]\d{3}", code):
        code = ""
    # Local community names can be different from the mailing city. Never fabricate a ZIP
    # or use a township as the postal city. Rural sites can still be found by county.
    locality = next((s for k in ["post_comm", "inc_muni", "msagcomm"] if (s := town(value(row[k])))), "")
    title = f"{number} {road}{suffix}, {locality or county + ' County'}, MO"
    if code:
        title += " " + code
    if len(title) > 96:
        return
    return {"label": title, "county": county}


def run(source, base, output):
    with source.open("rb") as f:
        if file_digest(f, "sha256").hexdigest() != DIGEST:
            raise ValueError("Verify the release and its schema before changing the input")
    db = sqlite3.connect(base.resolve().as_uri() + "?mode=ro", uri=True)
    counties = {k: shapely.from_geojson(g) for k, g in db.execute("select name,shape from county")}
    db.close()
    for shape in counties.values():
        shapely.prepare(shape)
    file = "/vsizip/" + str(source.resolve()) + "/MissouriAddresses_020326.gdb"
    if pyogrio.read_info(file)["crs"] != "EPSG:4326":
        raise ValueError("Unexpected coordinates")
    totals = Counter()
    with (
        output.open("x") as out,
        pyogrio.open_arrow(
            file, columns=FIELDS, use_pyarrow=True, bbox=(-94.65, 36.48, -91.50, 38.50), batch_size=25000
        ) as (meta, batches),
    ):
        for batch in batches:
            points = shapely.from_wkb(
                batch.column(meta.get("geometry_name") or "shape").to_numpy(zero_copy_only=False)
            )
            x, y = np.round(shapely.get_x(points), 6), np.round(shapely.get_y(points), 6)
            areas = np.full(len(x), "", dtype=object)
            count = np.zeros(len(x), dtype="uint8")
            for name, shape in counties.items():
                matches = shapely.contains_xy(shape, x, y)
                count[matches] += 1
                areas[matches] = name
            for i, row in enumerate(batch.select(FIELDS).to_pylist()):
                if count[i] != 1:
                    continue
                found = record(row, areas[i])
                if found:
                    out.write(json.dumps(dict(**found, x=float(x[i]), y=float(y[i]))) + "\n")
                    totals[areas[i]] += 1
    if not totals:
        raise ValueError("No valid addresses")
    print(json.dumps(totals, sort_keys=True))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    for key in ["source", "base", "output"]:
        parser.add_argument(key, type=Path)
    args = parser.parse_args()
    run(args.source, args.base, args.output)
