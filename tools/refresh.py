#!/usr/bin/env python3
"""Rebuild data/debris.json from CelesTrak's public satellite catalog.

    python3 tools/refresh.py              # writes data/live.json (not in git)
    python3 tools/refresh.py --snapshot   # writes data/debris.json (committed)
    python3 tools/refresh.py --satcat FILE --elements FILE   # use local copies

Downloads https://celestrak.org/pub/satcat.csv and the current orbital
elements of everything named DEB (no login needed). Keeps debris that is still in orbit around Earth with a period of
1300-1600 minutes: the geostationary belt plus the graveyard and drift
orbits either side of it.
"""
import argparse
import csv
import datetime
import io
import json
import os
import re
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LIVE = ROOT / "data/live.json"
SNAPSHOT = ROOT / "data/debris.json"
SOURCE = "https://celestrak.org/pub/satcat.csv"
ELEMENTS = "https://celestrak.org/NORAD/elements/gp.php?NAME=DEB&FORMAT=json"
PERIOD_BAND = (1300.0, 1600.0)
MIN_EXPECTED = 10   # fewer than this means the download or format is wrong

# Which object each fragment came off, by catalog name. The keys match
# data/parents.json, which holds the photo, caption and credit for each.
PARENTS_FILE = ROOT / "data/parents.json"
PARENT_RULES = [
    (r"^TITAN 3C TRANSTAGE DEB", "transtage"),
    (r"^INTELSAT 805 DEB", "intelsat-805"),
    (r"DSCS 2-\d+\) DEB", "dscs-2"),
    (r"^ATLAS( 5)? CENTAUR DEB", "centaur"),
    (r"^MSG[ -]?\d DEB", "msg"),
    (r"^CTS DEB", "cts"),
    (r"^(COSMOS (1700|1897|2054)|LUCH) DEB$", "luch"),
    (r"^IUE DEB", "iue"),
    (r"^FENGYUN 2[A-Z] DEB", "fengyun-2"),
    (r"^FREGAT DEB", "fregat"),
    (r"^BREEZE-M DEB", "breeze-m"),
    (r"^EKRAN \d* ?DEB", "ekran"),
]


def parent_of(name):
    for pattern, key in PARENT_RULES:
        if re.search(pattern, name):
            return key
    return None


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


def load(path, url):
    if path:
        return Path(path).read_text()
    req = urllib.request.Request(url, headers={"User-Agent": "junk-refresh"})
    with urllib.request.urlopen(req, timeout=180) as resp:
        return resp.read().decode("utf-8")


def elements_by_id(text):
    """Current orbital elements, trimmed to what the page propagates."""
    out = {}
    for row in json.loads(text):
        out[int(row["NORAD_CAT_ID"])] = {
            "epoch": row["EPOCH"],
            "n": row["MEAN_MOTION"],            # revolutions per day
            "e": row["ECCENTRICITY"],
            "i": row["INCLINATION"],            # degrees, as are the next three
            "raan": row["RA_OF_ASC_NODE"],
            "argp": row["ARG_OF_PERICENTER"],
            "ma": row["MEAN_ANOMALY"],
        }
    return out


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--snapshot", action="store_true", help="write the committed fallback file")
    parser.add_argument("--satcat", help="local satcat.csv instead of downloading")
    parser.add_argument("--elements", help="local elements JSON instead of downloading")
    args = parser.parse_args()
    out_path = SNAPSHOT if args.snapshot else LIVE

    try:
        rows = list(csv.DictReader(io.StringIO(load(args.satcat, SOURCE))))
        elements = elements_by_id(load(args.elements, ELEMENTS))
    except (OSError, ValueError, KeyError) as err:
        sys.exit(f"Could not fetch or read CelesTrak data ({err}); leaving {out_path} untouched.")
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
            "parent": parent_of(row.get("OBJECT_NAME") or ""),
            "size": size,
            "sizeMeasured": measured,
            "apogee": apogee,
            "perigee": num(row.get("PERIGEE")),
            "period": period,
            "inclination": num(row.get("INCLINATION")),
            "el": elements.get(int(row["NORAD_CAT_ID"])),
        })

    if len(pieces) < MIN_EXPECTED:
        sys.exit(f"Only {len(pieces)} debris objects found in {len(rows)} rows; "
                 f"leaving {out_path} untouched.")
    located = sum(1 for p in pieces if p["el"])
    if located < len(pieces) / 2:
        sys.exit(f"Only {located} of {len(pieces)} objects have elements; "
                 f"leaving {out_path} untouched.")

    pieces.sort(key=lambda p: p["id"])
    doc = {
        "source": SOURCE,
        "updated": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%d"),
        "parents": json.loads(PARENTS_FILE.read_text()),
        "pieces": pieces,
    }
    tmp = out_path.with_suffix(".tmp")
    tmp.write_text(json.dumps(doc, indent=1) + "\n")
    os.replace(tmp, out_path)
    pictured = sum(1 for p in pieces if p["parent"])
    print(f"{len(pieces)} debris objects (of {len(rows)} catalogued), "
          f"{located} with current elements, {pictured} with a parent photo -> {out_path}")


if __name__ == "__main__":
    main()
