#!/usr/bin/env python3
"""Turn a raw space-track satcat export into the slim file the page loads.

    python3 tools/build-data.py [data/raw/satcat-2020.json] [data/debris.json]

Keeps only objects classified as DEBRIS and only the fields the page uses.
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
src = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "data/raw/satcat-2020.json"
dst = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / "data/debris.json"


def num(value):
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


rows = json.loads(src.read_text())
out = []
for row in rows:
    if row.get("OBJECT_TYPE") != "DEBRIS":
        continue
    apogee, period = num(row.get("APOGEE")), num(row.get("PERIOD"))
    if apogee is None or period is None:
        continue
    out.append({
        "id": int(row["NORAD_CAT_ID"]),
        "name": row.get("SATNAME") or row.get("OBJECT_NAME") or "UNKNOWN",
        "designator": row.get("INTLDES") or row.get("OBJECT_ID"),
        "country": row.get("COUNTRY"),
        "launch": row.get("LAUNCH"),
        "size": (row.get("RCS_SIZE") or "SMALL").upper(),
        "apogee": apogee,
        "perigee": num(row.get("PERIGEE")),
        "period": period,
        "inclination": num(row.get("INCLINATION")),
    })

out.sort(key=lambda o: o["id"])
dst.write_text(json.dumps(out, indent=1) + "\n")
print(f"{len(out)} debris objects (of {len(rows)} catalogued) -> {dst}")
