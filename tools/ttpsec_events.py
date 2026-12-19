"""Anonymized public TTPSEC observations."""

import hashlib
import json
import math
import re
import time
import urllib.request
import urllib.error

from datetime import datetime
from threading import Event, Lock


# ==========================================================
# CONFIGURATION
# ==========================================================

URL = "https://honeypot.ttpsec.cl:4443/api/public/livemap/stream"

TIMEOUT = 45
MAX_LINE = 65536
RECONNECT = 5
MAX_EVENTS = 800
MAX_AGE = 120

_lock = Lock()
_connected = False
_cache = {}
_fresh_event = Event()


# ==========================================================
# VALIDATION AND NORMALIZATION
# ==========================================================

def normalize(payload, now):

    if (
        not isinstance(payload, dict)
        or payload.get("events_stale") is True
    ):
        raise ValueError("Stale or invalid TTPSEC snapshot")

    rows = payload.get("events")

    if not isinstance(rows, list):
        raise ValueError("Invalid TTPSEC event list")

    def word(value):

        if isinstance(value, str) and re.fullmatch(
            r"[A-Za-z0-9_-]{1,64}", value
        ):
            return value.lower()

        return "unknown"

    records = {}

    for row in rows[:MAX_EVENTS]:

        if not isinstance(row, dict):
            continue

        eid = row.get("id")

        if not (
            type(eid) is int
            or (
                isinstance(eid, str)
                and re.fullmatch(
                    r"[A-Za-z0-9_-]{1,128}", eid
                )
            )
        ):
            continue

        country = row.get("country")

        if (
            not isinstance(country, str)
            or not re.fullmatch(r"[A-Z]{2}", country)
        ):
            continue

        stamp = row.get("ts")

        if not isinstance(stamp, str):
            continue

        try:

            dt = datetime.fromisoformat(
                stamp.replace("Z", "+00:00")
            )

            if dt.tzinfo is None:
                continue

            ts = dt.timestamp()

        except (ValueError, OverflowError, OSError):

            continue

        if (
            not math.isfinite(ts)
            or not now - MAX_AGE <= ts <= now + 5
        ):
            continue

        kind = word(row.get("category"))

        if kind == "unknown":
            continue

        key = hashlib.sha256(
            ("ttpsec:" + str(eid)).encode()
        ).hexdigest()[:32]

        records[key] = {
            "id": key,
            "ts": ts,
            "kind": kind,
            "service": word(row.get("service")),
            "severity": "unrated",
            "source": country,
            "target": None,
            "provider": "ttpsec"
        }

    return sorted(
        records.values(),
        key=lambda row: row["ts"]
    )


# ==========================================================
# PUBLIC API RETRIEVAL
# ==========================================================

def prune(now):

    for key in list(_cache):

        if not now - MAX_AGE <= _cache[key]["ts"] <= now + 5:
            del _cache[key]

    if len(_cache) > MAX_EVENTS:

        ordered = sorted(
            _cache.values(),
            key=lambda row: row["ts"]
        )

        for row in ordered[:-MAX_EVENTS]:
            del _cache[row["id"]]


def accept_frame(parts):

    try:

        data = json.loads(b"\n".join(parts))
        now = time.time()

        rows = normalize(
            {"events": [data]},
            now
        )

    except (ValueError, TypeError):

        return

    with _lock:

        for row in rows:

            if (
                row["id"] not in _cache
                and now - row["ts"] <= 30
            ):
                _fresh_event.set()

            _cache[row["id"]] = row

        prune(now)


def consume(response, stop):

    parts = []
    size = 0

    while not stop.is_set():

        line = response.readline(MAX_LINE + 1)

        if not line:
            return

        if len(line) > MAX_LINE:
            raise ValueError("Oversized TTPSEC stream line")

        line = line.rstrip(b"\r\n")

        if not line:

            if parts:
                accept_frame(parts)

            parts = []
            size = 0

        elif line.startswith(b"data:"):

            value = line[5:].lstrip(b" ")

            size += len(value) + 1

            if size > MAX_LINE:
                raise ValueError("Oversized TTPSEC event")

            parts.append(value)


def stream_loop(stop):

    global _connected

    while not stop.is_set():

        delay = RECONNECT

        try:

            request = urllib.request.Request(
                URL,
                headers={
                    "Accept": "text/event-stream",
                    "User-Agent": "BlueCore-Sentinel/1.0"
                }
            )

            with urllib.request.urlopen(
                request,
                timeout=TIMEOUT
            ) as response:

                if (
                    response.headers.get_content_type()
                    != "text/event-stream"
                ):
                    raise ValueError("Unexpected stream type")

                with _lock:
                    _connected = True

                consume(response, stop)

        except urllib.error.HTTPError as exc:

            if exc.code == 429:

                try:
                    delay = max(
                        60,
                        int(exc.headers.get("Retry-After", "60"))
                    )

                except (
                    AttributeError,
                    TypeError,
                    ValueError
                ):
                    delay = 60

        except Exception:

            pass

        finally:

            with _lock:
                _connected = False

        stop.wait(delay)


def wait_for_event(timeout=35):

    return _fresh_event.wait(timeout)


def fetch():

    with _lock:

        prune(time.time())

        if not _connected:
            return None

        return sorted(
            _cache.values(),
            key=lambda row: row["ts"]
        )
