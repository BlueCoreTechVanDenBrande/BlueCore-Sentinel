"""Bounded history of local aggregate intelligence snapshots."""

from datetime import datetime, timedelta, timezone
from pathlib import Path

import fcntl
import json
import os
import re
import tempfile


# =========================================================
# CONFIGURATION
# =========================================================

ROOT = Path(__file__).resolve().parents[1]

RETENTION_DAYS = 90
MAX_POINTS = 2300
MAX_FILE_BYTES = 4 * 1024 * 1024

SERIES_FIELDS = {
    "radar": ("reported",),
    "kev": ("catalog", "recent30")
}


def utc_time(value):

    if not isinstance(value, str):
        raise ValueError("Timestamp unavailable")

    dt = datetime.fromisoformat(
        value.replace("Z", "+00:00")
    )

    if dt.tzinfo is None:
        raise ValueError("Timezone required")

    return dt.astimezone(timezone.utc)


def integer(value):

    if type(value) is not int or value < 0:
        raise ValueError("Invalid count")

    return value


def read_json(path):

    with path.open("rb") as handle:
        raw = handle.read(MAX_FILE_BYTES + 1)

    if len(raw) > MAX_FILE_BYTES:
        raise ValueError("History size limit exceeded")

    data = json.loads(raw)

    if not isinstance(data, dict):
        raise ValueError("Invalid JSON object")

    return data


def radar_point(data):

    if (
        data.get("schema") != 1
        or data.get("source") != "Cloudflare Radar"
        or data.get("metric") != "layer7_origin_percentage"
    ):
        raise ValueError("Unexpected Radar schema")

    countries = data["countries"]

    if not isinstance(countries, dict):
        raise ValueError("Invalid aggregate")

    if not 1 <= len(countries) <= 50:
        raise ValueError("Invalid coverage count")

    if not all(
        re.fullmatch(r"[A-Z]{2}", code)
        for code in countries
    ):
        raise ValueError("Invalid country identifier")

    return {
        "time": utc_time(data["retrieved"]).isoformat(),
        "reported": len(countries)
    }


def kev_point(data):

    if data.get("status") != "ready":
        raise ValueError("Catalog not ready")

    return {
        "time": utc_time(data["fetchedAt"]).isoformat(),
        "catalog": integer(data["catalogCount"]),
        "recent30": integer(data["recent30"])
    }


def empty_history():

    return {
        "schema": 1,
        "series": {
            "radar": [],
            "kev": []
        }
    }


def validate_history(history):

    if history.get("schema") != 1:
        raise ValueError("Unexpected history schema")

    series = history.get("series")

    if not isinstance(series, dict):
        raise ValueError("Invalid history series")

    if set(series) != set(SERIES_FIELDS):
        raise ValueError("Unexpected history fields")

    for name, fields in SERIES_FIELDS.items():

        rows = series[name]

        if not isinstance(rows, list):
            raise ValueError("Invalid history rows")

        if len(rows) > MAX_POINTS:
            raise ValueError("History exceeds point limit")

        for row in rows:

            if not isinstance(row, dict):
                raise ValueError("Invalid history record")

            if set(row) != {"time", *fields}:
                raise ValueError("Unexpected record fields")

            utc_time(row["time"])

            for field in fields:
                integer(row[field])

    return history


def update_series(rows, point, now):

    cutoff = now - timedelta(days=RETENTION_DAYS)

    latest = now + timedelta(minutes=5)

    retained = {}

    for row in rows:

        t = utc_time(row["time"])

        if cutoff <= t <= latest:
            retained[t.isoformat()] = row

    if point is not None:

        t = utc_time(point["time"])

        if cutoff <= t <= latest:
            retained[t.isoformat()] = point

    ordered = sorted(
        retained.values(),
        key=lambda row: utc_time(row["time"])
    )

    return ordered[-MAX_POINTS:]


def atomic_write(data, destination):

    fd, name = tempfile.mkstemp(
        prefix=".history-",
        dir=destination.parent
    )

    try:

        with os.fdopen(
            fd,
            "w",
            encoding="utf-8"
        ) as handle:

            json.dump(
                data,
                handle,
                indent=2
            )

            handle.write("\n")

        os.replace(name, destination)

    finally:

        if os.path.exists(name):
            os.unlink(name)


def collect(root=ROOT, now=None):

    now = now or datetime.now(timezone.utc)

    directory = root / "data"

    directory.mkdir(
        parents=True,
        exist_ok=True
    )

    destination = directory / "intel-history.json"

    sources = {
        "radar": (
            "radar-summary.json",
            radar_point
        ),
        "kev": (
            "kev-summary.json",
            kev_point
        )
    }

    with (
        directory / ".intel-history.lock"
    ).open("a") as lock:

        try:

            fcntl.flock(
                lock,
                fcntl.LOCK_EX | fcntl.LOCK_NB
            )

        except BlockingIOError:

            return False

        if destination.exists():

            history = validate_history(
                read_json(destination)
            )

        else:

            history = empty_history()

        original = json.dumps(
            history,
            sort_keys=True
        )

        for source, (
            filename,
            normalize
        ) in sources.items():

            try:

                point = normalize(
                    read_json(directory / filename)
                )

            except (
                OSError,
                ValueError,
                KeyError,
                TypeError,
                OverflowError
            ):

                point = None

            history["series"][source] = update_series(
                history["series"][source],
                point,
                now
            )

        current = json.dumps(
            history,
            sort_keys=True
        )

        changed = (
            current != original
            or not destination.exists()
        )

        if changed:

            atomic_write(
                history,
                destination
            )

            counts = {
                name: len(rows)
                for name, rows
                in history["series"].items()
            }

            print(
                "Intelligence history saved:",
                counts,
                flush=True
            )

        return changed


if __name__ == "__main__":

    try:

        collect()

    except (OSError, ValueError, TypeError, KeyError):

        raise SystemExit(
            "History collection failed. "
            "Previous history preserved."
        )
