#!/usr/bin/env python3
"""Pull the current geosynchronous report from space-track.org and rebuild
data/debris.json.

Credentials come from the environment or from /etc/junk/spacetrack.env:

    SPACETRACK_USER=you@example.com
    SPACETRACK_PASS=...

    python3 tools/refresh.py
"""
import datetime
import http.cookiejar
import json
import os
import subprocess
import sys
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ENV_FILE = Path("/etc/junk/spacetrack.env")
BASE = "https://www.space-track.org"
QUERY = ("/basicspacedata/query/class/satcat/PERIOD/1430--1450/CURRENT/Y"
         "/DECAY/null-val/orderby/NORAD_CAT_ID/format/json")


def credentials():
    env = dict(os.environ)
    if ENV_FILE.exists():
        for line in ENV_FILE.read_text().splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                key, value = line.split("=", 1)
                env.setdefault(key.strip(), value.strip().strip("'\""))
    user, password = env.get("SPACETRACK_USER"), env.get("SPACETRACK_PASS")
    if not user or not password:
        sys.exit(f"Set SPACETRACK_USER and SPACETRACK_PASS (env or {ENV_FILE}).")
    return user, password


def main():
    user, password = credentials()
    opener = urllib.request.build_opener(
        urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    body = urllib.parse.urlencode({"identity": user, "password": password}).encode()
    with opener.open(BASE + "/ajaxauth/login", body, timeout=60) as resp:
        reply = resp.read().decode()
    if "Failed" in reply:
        sys.exit("space-track login failed: " + reply[:200])
    with opener.open(BASE + QUERY, timeout=120) as resp:
        rows = json.loads(resp.read().decode())
    if not isinstance(rows, list) or not rows:
        sys.exit("space-track returned no rows: " + str(rows)[:200])

    stamp = datetime.date.today().isoformat()
    raw = ROOT / f"data/raw/satcat-{stamp}.json"
    raw.write_text(json.dumps(rows, separators=(",", ":")))
    print(f"{len(rows)} catalogued objects -> {raw}")
    subprocess.run([sys.executable, str(ROOT / "tools/build-data.py"), str(raw)], check=True)


if __name__ == "__main__":
    main()
