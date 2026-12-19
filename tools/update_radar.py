#!/usr/bin/env python3

"""Cloudflare Radar country-level historical aggregate importer."""

import os
import re
import sys
import json
import math
import stat
import tempfile
import http.client

from pathlib import Path
from datetime import datetime, timezone


# ==========================================================
# CONFIGURATION
# ==========================================================

ROOT = Path(__file__).resolve().parents[1]

TOKEN_FILE = (
    Path.home()
    / ".config/BlueCore/Sentinel/radar.token"
)

OUTPUT_FILE = ROOT / "data/radar-summary.json"

API_HOST = "api.cloudflare.com"

COUNTRY_LIMITS = (250, 100, 50)
MAX_COUNTRIES = max(COUNTRY_LIMITS)

API_PATH = (
    "/client/v4/radar/attacks/layer7/top/locations/origin"
    "?dateRange=7d&limit={limit}&format=json"
)

TIMEOUT = 30
MAX_RESPONSE = 1024 * 1024


# ==========================================================
# RESPONSE VALIDATION
# ==========================================================

def timestamp(value):
    if not isinstance(value, str):
        raise ValueError("Invalid timestamp.")

    parsed = datetime.fromisoformat(
        value.replace("Z", "+00:00")
    )

    if parsed.tzinfo is None:
        raise ValueError("Missing timezone.")

    return parsed.astimezone(timezone.utc)


def normalize_radar(payload):
    if payload.get("success") is not True:
        raise ValueError("Unsuccessful provider response.")

    result = payload["result"]
    meta = result["meta"]

    if meta["normalization"] != "PERCENTAGE":
        raise ValueError("Unexpected normalization.")

    periods = meta["dateRange"]

    if len(periods) != 1:
        raise ValueError("Unexpected reporting period.")

    period = periods[0]

    start = timestamp(period["startTime"])
    end = timestamp(period["endTime"])
    updated = timestamp(meta["lastUpdated"])

    if start >= end:
        raise ValueError("Invalid reporting interval.")

    rows = result["top_0"]

    if not isinstance(rows, list) or len(rows) > MAX_COUNTRIES:
        raise ValueError("Unexpected country data.")

    countries = {}

    for row in rows:

        code = row["originCountryAlpha2"]

        if not isinstance(code, str):
            raise ValueError("Invalid country code.")

        if not re.fullmatch(r"[A-Z]{2}", code):
            raise ValueError("Invalid country code.")

        value = float(row["value"])

        if not math.isfinite(value) or not 0 <= value <= 100:
            raise ValueError("Invalid percentage.")

        if code in countries:
            raise ValueError("Duplicate country code.")

        countries[code] = round(value, 6)

    if not countries:
        raise ValueError("No country measurements returned.")

    if sum(countries.values()) > 100.05:
        raise ValueError("Invalid aggregate percentage total.")

    return {
        "schema": 1,
        "source": "Cloudflare Radar",
        "metric": "layer7_origin_percentage",
        "period_start": start.isoformat(),
        "period_end": end.isoformat(),
        "provider_updated": updated.isoformat(),
        "retrieved": datetime.now(timezone.utc).isoformat(),
        "countries": countries
    }


# ==========================================================
# HTTPS RETRIEVAL
# ==========================================================

class UnsupportedRequest(ValueError):
    pass


def _retrieve_limit(limit):

    permissions = TOKEN_FILE.stat().st_mode

    if not stat.S_ISREG(permissions):
        raise ValueError("Token must be a regular file.")

    if permissions & 0o077:
        raise ValueError("Token permissions are too broad.")

    token = TOKEN_FILE.read_text().strip()

    if not token:
        raise ValueError("Token missing.")

    connection = http.client.HTTPSConnection(
        API_HOST,
        timeout=TIMEOUT
    )

    try:
        connection.request(
            "GET",
            API_PATH.format(limit=limit),
            headers={
                "Authorization": "Bearer " + token,
                "Accept": "application/json"
            }
        )

        response = connection.getresponse()

        if response.status in (400, 422):
            raise UnsupportedRequest(
                f"Provider rejected limit {limit}."
            )

        if response.status != 200:
            raise ValueError(
                f"Provider returned HTTP {response.status}."
            )

        raw = response.read(MAX_RESPONSE + 1)

        if len(raw) > MAX_RESPONSE:
            raise ValueError("Response exceeds size limit.")

        return normalize_radar(json.loads(raw))

    finally:
        connection.close()


def retrieve():
    for limit in COUNTRY_LIMITS:
        try:
            return _retrieve_limit(limit)
        except UnsupportedRequest:
            if limit == COUNTRY_LIMITS[-1]:
                raise


# ==========================================================
# ATOMIC SNAPSHOT WRITE
# ==========================================================

def save_snapshot(snapshot):

    OUTPUT_FILE.parent.mkdir(
        parents=True,
        exist_ok=True
    )

    fd, temporary = tempfile.mkstemp(
        prefix=".radar-",
        dir=OUTPUT_FILE.parent
    )

    try:
        with os.fdopen(fd, "w", encoding="utf-8") as stream:
            json.dump(snapshot, stream, indent=2)
            stream.write("\n")

        os.replace(temporary, OUTPUT_FILE)

    finally:
        if os.path.exists(temporary):
            os.unlink(temporary)


def _retrieve_and_save():

    print("Retrieving historical Radar aggregate...")

    try:
        snapshot = retrieve()
        save_snapshot(snapshot)

    except (OSError, ValueError, KeyError,
            TypeError, http.client.HTTPException):
        print("Radar retrieval or validation failed.")
        print("Previous valid snapshot preserved.")
        return 1

    print("REAL PROVIDER SNAPSHOT SAVED")
    print("Countries returned:", len(snapshot["countries"]))
    print("Period start:", snapshot["period_start"])
    print("Period end:", snapshot["period_end"])

    return 0



def main():
    from kev_runtime import refresh_radar
    from update_kev import write_snapshot

    return refresh_radar(
        ROOT,
        _retrieve_and_save,
        write_snapshot
    )


if __name__ == "__main__":
    sys.exit(main())
