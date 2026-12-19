"""Read-only worldwide provider activity."""

import fcntl
import http.client
import json
import math
import stat

from datetime import datetime, timezone

from update_radar import (
    ROOT,
    TOKEN_FILE,
    API_HOST,
    TIMEOUT,
    MAX_RESPONSE,
    timestamp
)

from update_kev import write_snapshot


# =========================================================
# CONFIGURATION
# =========================================================

REFRESH_SECONDS = 900

QUERY = (
    "?dateRange=1d"
    "&aggInterval=1h"
    "&normalization=MIN0_MAX"
    "&name=activity"
    "&format=json"
)

PATHS = {
    "layer7": (
        "/client/v4/radar/attacks/layer7/timeseries"
        + QUERY
    ),

    "layer3": (
        "/client/v4/radar/attacks/layer3/timeseries"
        + QUERY
        + "&metric=BYTES"
    ),
}


# =========================================================
# RESPONSE VALIDATION
# =========================================================

def normalize(payload, layer):

    if (
        layer not in PATHS
        or payload.get("success") is not True
    ):
        raise ValueError("Unexpected response")

    result = payload["result"]
    meta = result["meta"]

    if (
        meta["normalization"] != "MIN0_MAX"
        or meta["aggInterval"] != "ONE_HOUR"
    ):
        raise ValueError("Unexpected normalization or interval")

    if len(meta["dateRange"]) != 1:
        raise ValueError("Unexpected date range")

    period = meta["dateRange"][0]

    start = timestamp(period["startTime"])
    end = timestamp(period["endTime"])

    if not 0 < (end-start).total_seconds() <= 26*3600:
        raise ValueError("Unexpected reporting duration")

    updated = timestamp(meta["lastUpdated"])

    series = result.get(
        "activity",
        result.get("serie_0")
    )

    if not isinstance(series, dict):
        raise ValueError("Missing series")

    times = series["timestamps"]
    values = series["values"]

    if (
        not isinstance(times, list)
        or not isinstance(values, list)
        or not 1 <= len(times) == len(values) <= 26
    ):
        raise ValueError("Invalid point count")

    points = []
    last = None

    for t, v in zip(times, values):

        t = timestamp(t)

        if (
            not start <= t <= end
            or (last is not None and t <= last)
        ):
            raise ValueError("Invalid timestamp order")

        if isinstance(v, bool):
            raise ValueError("Invalid value")

        n = float(v)

        if not math.isfinite(n) or not 0 <= n <= 1:
            raise ValueError("Invalid normalized value")

        points.append({
            "time": t.isoformat(),
            "value": n
        })

        last = t

    return {
        "schema": 1,
        "source": "Cloudflare Radar",
        "scope": "worldwide",
        "layer": layer,
        "normalization": "MIN0_MAX",
        "interval": "1h",
        "period_start": start.isoformat(),
        "period_end": end.isoformat(),
        "provider_updated": updated.isoformat(),
        "retrieved": datetime.now(timezone.utc).isoformat(),
        "points": points
    }


# =========================================================
# AUTHORIZED PROVIDER REQUEST
# =========================================================

def retrieve(layer):

    mode = TOKEN_FILE.stat().st_mode

    if not stat.S_ISREG(mode) or mode & 0o077:
        raise ValueError("Unsafe token file permissions")

    token = TOKEN_FILE.read_text().strip()

    if not token:
        raise ValueError("Token missing")

    connection = http.client.HTTPSConnection(
        API_HOST,
        timeout=TIMEOUT
    )

    try:

        connection.request(
            "GET",
            PATHS[layer],
            headers={
                "Authorization": "Bearer " + token,
                "Accept": "application/json"
            }
        )

        response = connection.getresponse()

        if response.status != 200:
            print(layer, "Provider HTTP status:", response.status)
            raise ValueError("Provider request failed")

        raw = response.read(MAX_RESPONSE + 1)

        if len(raw) > MAX_RESPONSE:
            raise ValueError("Response too large")

        return normalize(json.loads(raw), layer)

    finally:
        connection.close()


# =========================================================
# SNAPSHOT MANAGEMENT
# =========================================================

def main():

    directory = ROOT / "data"
    directory.mkdir(exist_ok=True)

    failed = False

    with (directory / ".activity-refresh.lock").open("a") as lock:

        try:
            fcntl.flock(
                lock,
                fcntl.LOCK_EX | fcntl.LOCK_NB
            )

        except BlockingIOError:
            return 1

        for layer in PATHS:

            attempt = datetime.now(timezone.utc).isoformat()

            try:

                data = retrieve(layer)

                write_snapshot(
                    data,
                    directory / f"activity-{layer}.json"
                )

                state = "success"

                print(
                    layer,
                    "global points:",
                    len(data["points"]),
                    flush=True
                )

            except (
                OSError,
                ValueError,
                KeyError,
                TypeError,
                OverflowError,
                http.client.HTTPException
            ) as exc:

                state = "failed"
                failed = True

                print(
                    layer,
                    "refresh failed;",
                    type(exc).__name__,
                    "Previous snapshot preserved.",
                    flush=True
                )

            write_snapshot(
                {
                    "state": state,
                    "lastAttempt": attempt
                },
                directory / f"activity-{layer}-status.json"
            )

    return int(failed)


if __name__ == "__main__":
    raise SystemExit(main())
