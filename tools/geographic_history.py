"""Persistent history of distinct public Radar aggregates."""

from datetime import datetime, timedelta, timezone
from pathlib import Path
import fcntl
import json
import math
import re

from intel_history import utc_time, read_json, atomic_write


# ==========================================================
# CONFIGURATION
# ==========================================================

ROOT = Path(__file__).resolve().parents[1]

RETENTION_DAYS = 90
MAX_POINTS = 2300
MAX_BYTES = 4 * 1024 * 1024

SOURCE = "Cloudflare Radar"
METRIC = "layer7_origin_percentage"

DATES = (
    "time",
    "period_start",
    "period_end",
    "provider_updated"
)


# ==========================================================
# VALIDATION
# ==========================================================

def normalize_row(row):

    if (
        not isinstance(row, dict)
        or set(row) != {*DATES, "countries"}
    ):
        raise ValueError("Invalid geographic record")

    dates = {
        key: utc_time(row[key]).isoformat()
        for key in DATES
    }

    if (
        utc_time(dates["period_start"])
        >= utc_time(dates["period_end"])
    ):
        raise ValueError("Invalid period")

    countries = row["countries"]

    if (
        not isinstance(countries, dict)
        or not 1 <= len(countries) <= 50
    ):
        raise ValueError("Invalid country coverage")

    for code, value in countries.items():

        if (
            not re.fullmatch(r"[A-Z]{2}", code)
            or type(value) not in (int, float)
            or not math.isfinite(value)
            or not 0 <= value <= 100
        ):
            raise ValueError("Invalid country share")

    if sum(countries.values()) > 100.05:
        raise ValueError("Invalid total")

    return {
        **dates,
        "countries": dict(sorted(countries.items()))
    }


def snapshot(data):

    if (
        data.get("schema") != 1
        or data.get("source") != SOURCE
        or data.get("metric") != METRIC
    ):
        raise ValueError("Invalid Radar snapshot")

    return normalize_row({
        "time": data["retrieved"],
        "period_start": data["period_start"],
        "period_end": data["period_end"],
        "provider_updated": data["provider_updated"],
        "countries": data["countries"]
    })


def identity(row):

    # Retrieval time alone must not create new observations.

    return json.dumps(
        {
            k: v
            for k, v in row.items()
            if k != "time"
        },
        sort_keys=True,
        separators=(",", ":")
    )


def empty():

    return {
        "schema": 1,
        "source": SOURCE,
        "metric": METRIC,
        "rows": []
    }


def validate(data):

    if (
        set(data) != {"schema", "source", "metric", "rows"}
        or data["schema"] != 1
        or data["source"] != SOURCE
        or data["metric"] != METRIC
        or not isinstance(data["rows"], list)
        or len(data["rows"]) > MAX_POINTS
    ):
        raise ValueError("Invalid geographic history")

    data = {
        **data,
        "rows": [
            normalize_row(row)
            for row in data["rows"]
        ]
    }

    times = [
        utc_time(row["time"])
        for row in data["rows"]
    ]

    if times != sorted(times):
        raise ValueError("Invalid snapshot order")

    return data


# ==========================================================
# RETENTION AND DUPLICATE CONTROL
# ==========================================================

def updated(rows, point, now):

    cutoff = now - timedelta(days=RETENTION_DAYS)
    limit = now + timedelta(minutes=5)

    retained = [
        row for row in rows
        if cutoff <= utc_time(row["time"]) <= limit
    ]

    if (
        point is not None
        and cutoff <= utc_time(point["time"]) <= limit
    ):

        fresh = (
            not retained
            or utc_time(point["time"])
            > utc_time(retained[-1]["time"])
        )

        signature = identity(point)

        if fresh and not any(
            identity(row) == signature
            for row in reversed(retained)
        ):
            retained.append(point)

    return retained[-MAX_POINTS:]


# ==========================================================
# PERSISTENT COLLECTION
# ==========================================================

def collect(root=ROOT, now=None):

    now = now or datetime.now(timezone.utc)

    directory = root / "data"

    directory.mkdir(
        parents=True,
        exist_ok=True
    )

    target = directory / "geographic-history.json"

    with (
        directory / ".geographic-history.lock"
    ).open("a") as lock:

        try:

            fcntl.flock(
                lock,
                fcntl.LOCK_EX | fcntl.LOCK_NB
            )

        except BlockingIOError:
            return False

        history = (
            validate(read_json(target))
            if target.exists()
            else empty()
        )

        old = history["rows"]

        try:

            point = snapshot(
                read_json(
                    directory / "radar-summary.json"
                )
            )

        except (
            OSError,
            ValueError,
            KeyError,
            TypeError,
            OverflowError
        ):
            point = None

        history["rows"] = updated(
            old,
            point,
            now
        )

        # Enforce the existing JSON reader's size limit.

        while (
            len(
                json.dumps(
                    history,
                    indent=2
                ).encode("utf-8")
            ) + 1 > MAX_BYTES
        ):
            history["rows"] = history["rows"][1:]

        if (
            old == history["rows"]
            and target.exists()
        ):
            return False

        atomic_write(history, target)

        print(
            "Geographic history saved:",
            len(history["rows"]),
            flush=True
        )

        return True


if __name__ == "__main__":
    collect()
