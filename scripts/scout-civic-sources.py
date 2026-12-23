"""Manually retrieve a reviewed edition of public GIS data in a private directory.
python3 scripts/scout-civic-sources.py PRIVATE_DIR [layer ...]
A new revision needs review. Do not modify a completed edition in place.
"""

import gzip
import hashlib
import json
import os
import sys
import time
from datetime import UTC, datetime
from pathlib import Path

import requests

SPR = "https://services1.arcgis.com/aOss8CrQf3pARS5q/arcgis/rest/services/"
REP = "https://services7.arcgis.com/FoNeaE7T0zfL3Ub1/arcgis/rest/services/"
BRANSON = "https://gis.bransonmo.gov/application/rest/services/Applications/"
JOP = "https://www.joplingis.org/hosting/rest/services/Hosted/"
MONETT = "https://services2.arcgis.com/JlLHmG5HZMZKIiLr/arcgis/rest/services/"
NEVADA = "https://services8.arcgis.com/myp8bDxHJxM0bkMg/ArcGIS/rest/services/"
ADDRESS_POINTS = {"lebanon-address", "monett-address"}
PINE = "https://services6.arcgis.com/f6278XvXrNz6PmsX/arcgis/rest/services/Pineville_Zoning_WFL1/FeatureServer/"
# Only these fields are needed, including for the archived source pages.
# Do not collect owner/contact/payment columns or the private infrastructure layers.
LAYERS = {
    "lebanon-address": (
        "https://services2.arcgis.com/wtqvuAomubgNu4Q2/arcgis/rest/services/EnergovWMP_Map/FeatureServer/0",
        "PRIM_NUM,SUF_NUM,PRE_DIR,STR_NAM,STR_TYPE,SUF_DIR,UNIT_NAM,UNIT_TYPE,UNIT_NUM,CITY,ST,ZIP5,Address",
        7919,
        1797001069566,
    ),
    "monett-address": (
        MONETT + "Addresses_View/FeatureServer/0",
        "NEW_ADD,PREFIX,ROAD_NAME,SUFFIX,POSTDIR,STATE,CITY,ZIP,TYPE,FULL_ADDRESS",
        5024,
        1797602495807,
    ),
    "vernon": (
        NEVADA + "Nevada_Parcels_12_16_2026/FeatureServer/0",
        "Parcel,Address",
        4072,
        1797467472540,
    ),
    "nevada-zone": (
        NEVADA + "Nevada_Zoning_2026/FeatureServer/0",
        "Zoning,Full_Zoning",
        14,
        1797467620696,
    ),
    # The City's active layer has an older name. Keep only the matching 2024-Q4
    # records at import. No homeowner identities or mailing addresses.
    "monett": (
        MONETT + "Monett_Parcels_2021/FeatureServer/0",
        "COUNTY_NAM,LAST_UPDAT,PARCEL_ID,Parcel_ID_2",
        4720,
        1796218160938,
    ),
    "monett-zone": (
        MONETT + "Editable_Layers_VIEW/FeatureServer/7",
        "ZONECLASS,ZONEDESC",
        783,
        1797604262452,
    ),
    "monett-plat": (
        MONETT + "Editable_Layers_2_view/FeatureServer/5",
        "SubdivisionName",
        202,
        1797604262452,
    ),
    "joplin-plat": (
        JOP + "Subdivisions_MASTER_View/FeatureServer/0",
        "subdivision_name,plat_year",
        706,
        1796929453446,
    ),
    "jasper-plat": (
        "https://services6.arcgis.com/f6278XvXrNz6PmsX/arcgis/rest/services/Subdivisions/FeatureServer/0",
        "Sub_Name,Plat_Year,Recordation_Date",
        1398,
        1559925963789,
    ),
    "grove-zone": (
        "https://services2.arcgis.com/5fBksrmhqE9Y6xQi/arcgis/rest/services/Mountain_Grove_Zoning_Hosted_Map_view/FeatureServer/0",
        "Current_Zoning_Code",
        2942,
        1710189927093,
    ),
    "battlefield-zone": (
        "https://services7.arcgis.com/PVObb9ojxqYGmFtT/arcgis/rest/services/Battlefield_Zoning_Hosted_Data_View_Only/FeatureServer/1",
        "Zones,Full_Description",
        207,
        1764688735548,
    ),
    "lebanon-zone": (
        "https://services2.arcgis.com/wtqvuAomubgNu4Q2/arcgis/rest/services/Zoning_District/FeatureServer/0",
        "ZONE_CODE",
        216,
        1791908418047,
    ),
    "mcdonald": (
        PINE + "7",
        "PID,ParcelNumb,parcel_no,parcel_no2,DeedAcres,acres,sit_stno,sit_stnm,date_acqui,total_assv,deed_bkpg",
        16732,
        1730492372566,
    ),
    "pineville-residential": (PINE + "0", "PID", 514, 1730493019290),
    "pineville-commercial": (PINE + "1", "PID", 44, 1730492343812),
    "pineville-mixed": (PINE + "2", "PID", 1, 1730492344313),
    "pineville-agricultural": (PINE + "3", "PID", 12, 1730492344844),
    "pineville-historic": (PINE + "4", "PID", 1, 1730492345220),
    "republic-zone": (
        REP + "Zoning_And_Districts/FeatureServer/6",
        "ZONE_TYPE,Zone_Name",
        4593,
        1797624063791,
    ),
    "republic-plat": (
        REP + "Subdivisions_Land_Disturbance/FeatureServer/0",
        "SUBDIV,Year2",
        366,
        1788373312774,
    ),
    "springfield-zone": (
        SPR + "Springfield_Zoning/FeatureServer/18",
        "ZONE",
        5346,
        1785180972832,
    ),
    "springfield-plat": (
        SPR + "Springfield_Subdivisions/FeatureServer/17",
        "SUBNAME,PLATDATE",
        4330,
        1785180512298,
    ),
    "springfield-sewer": (
        SPR + "Sewer_Districts/FeatureServer/23",
        "DISTRICT",
        2997,
        1785256918437,
    ),
    "joplin-zone": (
        "https://services1.arcgis.com/5olyYd7fCfTTiVp8/arcgis/rest/services/Zoning_District_view/FeatureServer/0",
        "Zoning2,Descriptio",
        23385,
        1796660269811,
    ),
    "newton": (
        JOP + "Newton09212026_view/FeatureServer/0",
        "pid,parcel_no,parcel_no2,acres,sit_stno,sit_stnm,sit_city,noweb,date_acqui,deed_bkpg,total_assv",
        32362,
        1790796418326,
    ),
    "jasper": (
        JOP + "Jasper091526_view/FeatureServer/0",
        "pin,fullpin,address,saledt,salebook,salepage,taxdist",
        62449,
        1790363396148,
    ),
    "jasper-area": (
        JOP + "Jasper091526_view/FeatureServer/0",
        "pin,legal_ac",
        62449,
        1790363396148,
    ),
    "branson-zone": (
        BRANSON + "ZoningMap_Nov2022/MapServer/2",
        "ZONE_CODE,LAND_USE",
        9970,
        None,
    ),
    "branson-codes": (
        BRANSON + "ZoningMap_Nov2022/MapServer/2",
        "ZONECODE",
        9970,
        None,
    ),
    "branson-plat": (
        BRANSON + "Subdivisions_FeatureAccess/MapServer/1",
        "Subdivisio",
        1978,
        None,
    ),
    "nixa-zone": (
        "https://services6.arcgis.com/l0UIwhbCHR18gdvH/arcgis/rest/services/Zoning_2026/FeatureServer/3",
        "LOT_NUMBER,SUBDIVISION,ZONING",
        10241,
        1793735392279,
    ),
    "carthage-zone": (
        "https://services6.arcgis.com/f6278XvXrNz6PmsX/arcgis/rest/services/Carthage_Zoning/FeatureServer/1",
        "Zoning,Descript",
        5376,
        1560455846819,
    ),
}
s = requests.Session()
s.headers["User-Agent"] = (
    "RussRealtyScout/1.0 (russrealty417.com) private reference GIS"
)


def fetch(url, **p):
    for delay in [0.7, 4, 12]:
        time.sleep(delay)
        try:
            r = s.get(url, params=p, timeout=80, allow_redirects=False)
            if r.status_code == 429:
                raise SystemExit("Host rate limit, pause before resuming")
            if r.status_code >= 500 and delay != 12:
                continue
            r.raise_for_status()
            obj = r.json()
            if "error" in obj:
                raise ValueError(str(obj["error"])[:170])
            return obj
        except (requests.Timeout, requests.ConnectionError):
            if delay == 12:
                raise


def collect(root, key):
    url, fields, total, revision = LAYERS[key]
    folder = root / key
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    info = fetch(url, f="json")
    if info.get("editingInfo", {}).get("lastEditDate") != revision:
        raise ValueError("Review new edition first")
    geometry = "esriGeometryPoint" if key in ADDRESS_POINTS else "esriGeometryPolygon"
    if info.get("geometryType") != geometry or "Query" not in info.get(
        "capabilities", ""
    ):
        raise ValueError("Changed geometry or access")
    (oid,) = [f["name"] for f in info["fields"] if f["type"] == "esriFieldTypeOID"]
    fields = oid + "," + fields
    if set(fields.split(",")) - {f["name"] for f in info["fields"]}:
        raise ValueError("Changed fields")
    query = url + "/query"
    where = "noweb=0" if key == "newton" else "1=1"
    ids = sorted(fetch(query, where=where, f="json", returnIdsOnly="true")["objectIds"])
    if (
        len(ids) != total
        or len(set(ids)) != total
        or not all(type(i) is int for i in ids)
    ):
        raise ValueError(f"Review {len(ids)} rows, expected {total}")
    sources = []
    attrs_only = key in ("jasper-area", "branson-codes")
    size = 900 if attrs_only or key in ADDRESS_POINTS else 240
    for i in range(0, total, size):
        part = ids[i : i + size]
        dest = folder / f"{i:06}.json.gz"
        if not dest.exists():
            obj = fetch(
                query,
                # Sorted pages are disjoint. Short range queries also work on
                # servers with small URL limits. Verify every returned ID below.
                where=f"{where} AND {oid}>={part[0]} AND {oid}<={part[-1]}",
                f="json" if attrs_only else "geojson",
                outFields=fields,
                outSR=4326,
                returnGeometry="false" if attrs_only else "true",
                returnZ="false",
                returnM="false",
            )
            if attrs_only:
                obj["features"] = [
                    {"properties": r["attributes"]} for r in obj["features"]
                ]
        else:
            obj = json.loads(gzip.decompress(dest.read_bytes()))
        rows = obj["features"]
        if (
            obj.get("exceededTransferLimit")
            or sorted(f["properties"][oid] for f in rows) != part
        ):
            raise ValueError(f"Incomplete page {i}")
        for f in rows:
            props = f["properties"]
            if set(props) - set(fields.split(",")) or (
                key == "newton" and props["noweb"] != 0
            ):
                raise ValueError("Unexpected data")
        if not dest.exists():
            # No ArcGIS response metadata or source columns outside the projection.
            body = gzip.compress(
                json.dumps(
                    {"features": rows}, separators=(",", ":"), allow_nan=False
                ).encode(),
                mtime=0,
            )
            tmp = dest.with_suffix(".part")
            tmp.write_bytes(body)
            tmp.replace(dest)
        sources.append(
            [dest.name, len(rows), hashlib.sha256(dest.read_bytes()).hexdigest()]
        )
        if i % 4800 == 0:
            print(key, i + len(rows), "of", total, flush=True)
    if (
        fetch(url, f="json").get("editingInfo", {}).get("lastEditDate") != revision
        or sorted(
            fetch(query, where=where, f="json", returnIdsOnly="true")["objectIds"]
        )
        != ids
    ):
        raise ValueError("Layer changed while downloading")
    manifest = {
        "layer": key,
        "url": url,
        "fields": fields,
        "revision": revision,
        "where": where,
        "total": total,
        "pages": sources,
        "checked": datetime.now(UTC).date().isoformat(),
    }
    (folder / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n")
    print(key, "complete", total, flush=True)


if __name__ == "__main__":
    os.umask(0o077)
    failures = []
    for name in sys.argv[2:] or LAYERS:
        try:
            collect(Path(sys.argv[1]), name)
        except (
            requests.RequestException,
            ValueError,
            KeyError,
            TypeError,
            OSError,
        ) as e:
            failures.append(name)
            print(name, type(e).__name__, str(e)[:180], flush=True)
    if failures:
        raise SystemExit("Review " + ", ".join(failures))
