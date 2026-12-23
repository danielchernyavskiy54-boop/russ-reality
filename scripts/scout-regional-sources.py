"""Manual, resumable import of the public fields used for Scout's regional map.
Usage: python3 scripts/scout-regional-sources.py PRIVATE_PATH [name ...]
Never place the output in a web root. Requires requests. No credentials or MLS access.
"""

import gzip
import hashlib
import json
import sys
import time
from pathlib import Path

import requests

NR = "https://services6.arcgis.com/l0UIwhbCHR18gdvH/arcgis/rest/services/"
WP = "https://services5.arcgis.com/vlbfeUFWgxfykYSC/arcgis/rest/services/"
MG = "https://services2.arcgis.com/5fBksrmhqE9Y6xQi/arcgis/rest/services/"
MO = "https://services2.arcgis.com/kNS2ppBA4rwAQQZy/arcgis/rest/services/"
NEWTON = "https://services3.arcgis.com/g6eV2CrSSwCZj8Mc/arcgis/rest/services/"
MOUNTAIN = MG + "Mountain_Grove_Wright_County_and_Texas_County_Parcels/FeatureServer/"
STREET = "OBJECTID,Add_Number,AddNum_Pre,AddNum_Suf,FullStNm,Post_Code,Post_Comm,Unit,County,State,Building,Room,Floor,Expire"
# Request only map geometry, civic addresses, and lot references. No owner or billing fields.
# West Plains has dozens of full snapshots in one layer. Take the last complete batch
# from 13 June 2023, excluding unrelated single-feature edits and earlier duplicates.
feeds = {
    "westplains": (
        "https://gis.westplains.net/arcgis/rest/services/City_Address/FeatureServer/0",
        "objectid,comb_addr,prim_num,city_state,unit_type,unit_num",
        "1=1",
        7252,
    ),
    "taney": (MO + "Taney_County_NG911_Site_Address_Point/FeatureServer/0", STREET, "1=1", 40608),
    "barry": (
        MO + "Barry_County_NG911_Address_Point/FeatureServer/0",
        STREET + ",status",
        "1=1",
        24592,
    ),
    "nixa": (
        NR + "Lots_and_addresses_Hosted_WFL1/FeatureServer/1",
        "OBJECTID,LOT_NUMBER,SUBDIVISION,ZONING",
        "1=1",
        10241,
    ),
    "newton": (
        NEWTON + "Newton_Parcels_v1/FeatureServer/0",
        "OBJECTID_1,PARCEL_PID,PARCEL_PID_1",
        "1=1",
        32162,
    ),
    "howell": (
        WP + "Howell_County_Parcels/FeatureServer/0",
        "FID,PARCEL_NUM,acreage,CreationDate",
        "FID>=293199 AND FID<=299857",
        6659,
    ),
    "wright": (MOUNTAIN + "0", "OBJECTID_1,parcelid", "1=1", 2363),
    "texas": (MOUNTAIN + "1", "OBJECTID,parcel,deedacres", "1=1", 96),
}

s = requests.Session()
s.headers["User-Agent"] = "RussRealtyScout/1.0 (russrealty417.com) local reference map"


def fetch(url, **p):
    for n in range(3):
        time.sleep(0.55 + n * 3)
        try:
            response = s.get(url, params=p, timeout=60, allow_redirects=False)
            if response.status_code == 429:
                raise RuntimeError("Rate limit. Stop this build and retry later.")
            if response.status_code >= 500 and n < 2:
                continue
            response.raise_for_status()
            obj = response.json()
            if "error" in obj:
                raise ValueError(obj["error"])
            return obj
        except (requests.Timeout, requests.ConnectionError):
            if n == 2:
                raise


def collect(folder, key):
    url, fields, where, expected = feeds[key]
    oid = fields.split(",")[0]
    target = folder / key
    target.mkdir(parents=True, exist_ok=True)
    endpoint = url + "/query"
    info = fetch(url, f="json")
    rev = info.get("editingInfo", {}).get("lastEditDate")
    if info["objectIdField"] != oid or set(fields.split(",")) - {f["name"] for f in info["fields"]}:
        raise ValueError("Unexpected fields " + key)
    total = fetch(endpoint, f="json", where=where, returnCountOnly="true")["count"]
    if total != expected:
        raise ValueError(f"Review new {key} source count {total}, expected {expected}")
    desc = {"layer": url, "fields": fields, "where": where, "edition": rev, "count": total}
    meta = target / "source.json"
    if meta.exists() and desc != json.loads(meta.read_text()):
        raise ValueError(f"Review source change for {key} in a fresh directory")
    meta.write_text(json.dumps(desc, indent=2))
    limit = min(info["maxRecordCount"], 1500 if info["geometryType"] == "esriGeometryPoint" else 800)
    seen = last = 0
    hashes = {}
    while seen < total:
        file = target / f"{seen:06}.json.gz"
        if file.exists():
            data = json.loads(gzip.decompress(file.read_bytes()))
        else:
            data = fetch(
                endpoint,
                f="geojson",
                where=f"{where} AND {oid}>{last}",
                returnGeometry="true",
                outFields=fields,
                orderByFields=oid + " ASC",
                outSR=4326,
                geometryPrecision=7,
                resultRecordCount=limit,
            )
        rows = data.get("features")
        if not rows or len(rows) > limit:
            raise ValueError(f"Invalid {key} page at {last}")
        for row in rows:
            attrs = row["properties"]
            if set(attrs) != set(fields.split(",")) or attrs[oid] <= last:
                raise ValueError(f"Invalid field list or sequence for {key} at {last}")
            if key == "howell" and attrs["CreationDate"] != 1686658354260:
                raise ValueError("Howell County source batch changed")
            last = attrs[oid]
        seen += len(rows)
        if not file.exists():
            raw = json.dumps({"features": rows}, separators=(",", ":"), allow_nan=False).encode()
            tmp = file.with_suffix(".partial")
            tmp.write_bytes(gzip.compress(raw, compresslevel=4, mtime=0))
            tmp.replace(file)
        hashes[file.name] = hashlib.sha256(file.read_bytes()).hexdigest()
    if seen != total or fetch(url, f="json").get("editingInfo", {}).get("lastEditDate") != rev:
        raise ValueError("Source changed during import")
    (target / "hashes.json").write_text(json.dumps(hashes, indent=2))
    print(key, seen, len(hashes), "pages verified", flush=True)


if __name__ == "__main__":
    for name in sys.argv[2:] or feeds:
        collect(Path(sys.argv[1]), name)
