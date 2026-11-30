#!/usr/bin/env python3
"""Rebuild data/debris.json from CelesTrak's public satellite catalog.

    python3 tools/refresh.py [path/to/satcat.csv]

With no argument it downloads https://celestrak.org/pub/satcat.csv (no login
needed). Keeps debris that is still in orbit around Earth with a period of
1300-1600 minutes: the geostationary belt plus the graveyard and drift
orbits either side of it.
"""
import csv
import datetime
import io
import json
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data/debris.json"
SOURCE = "https://celestrak.org/pub/satcat.csv"
PERIOD_BAND = (1300.0, 1600.0)
MIN_EXPECTED = 10   # fewer than this means the download or format is wrong


def num(value):
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def size_class(rcs):
    """space-track's radar cross-section classes, in square metres."""
    if rcs is None:
        return "SMALL", False
    if rcs > 1.0:
        return "LARGE", True
    if rcs >= 0.1:
        return "MEDIUM", True
    return "SMALL", True


def load():
    if len(sys.argv) > 1:
        return Path(sys.argv[1]).read_text()
    req = urllib.request.Request(SOURCE, headers={"User-Agent": "junk-refresh"})
    with urllib.request.urlopen(req, timeout=120) as resp:
        return resp.read().decode("utf-8")


def main():
    rows = list(csv.DictReader(io.StringIO(load())))
    pieces = []
    for row in rows:
        if row.get("OBJECT_TYPE") != "DEB" or row.get("DECAY_DATE"):
            continue
        if row.get("ORBIT_CENTER") != "EA":
            continue
        period, apogee = num(row.get("PERIOD")), num(row.get("APOGEE"))
        if period is None or apogee is None or num(row.get("PERIGEE")) is None:
            continue
        if not PERIOD_BAND[0] <= period <= PERIOD_BAND[1]:
            continue
        size, measured = size_class(num(row.get("RCS")))
        pieces.append({
            "id": int(row["NORAD_CAT_ID"]),
            "name": row.get("OBJECT_NAME") or "UNKNOWN",
            "designator": row.get("OBJECT_ID"),
            "country": row.get("OWNER"),
            "launch": row.get("LAUNCH_DATE"),
            "size": size,
            "sizeMeasured": measured,
            "apogee": apogee,
            "perigee": num(row.get("PERIGEE")),
            "period": period,
            "inclination": num(row.get("INCLINATION")),
        })

    if len(pieces) < MIN_EXPECTED:
        sys.exit(f"Only {len(pieces)} debris objects found in {len(rows)} rows; "
                 f"leaving {OUT} untouched.")

    pieces.sort(key=lambda p: p["id"])
    doc = {
        "source": SOURCE,
        "updated": datetime.date.today().isoformat(),
        "pieces": pieces,
    }
    OUT.write_text(json.dumps(doc, indent=1) + "\n")
    print(f"{len(pieces)} debris objects (of {len(rows)} catalogued) -> {OUT}")


if __name__ == "__main__":
    main()
