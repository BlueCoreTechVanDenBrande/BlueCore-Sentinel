import hashlib
import json
import math
import os
import re
import tempfile
import time
import urllib.request
import urllib.error
from threading import Lock
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from itertools import cycle
from urllib.parse import urlencode

# CONFIGURATION

URL = "https://mirage.offseq.com/api/intel/recent?limit=50"
GENERAL_LIMIT = 200
RANK_LIMIT = 50
POLL_SECONDS = 5
MAX_AGE = 120

# Additional service samples rotate through the provider's
# documented service filter.
#
# Two service requests per cycle, alongside geographic samples.

SERVICE_FILTERS = (
    "ssh",
    "http",
    "rdp",
    "vnc",
    "sip",
    "smb",
    "mysql",
    "redis",
    "mongodb",
    "mqtt",
    "postgres",
    "dns"
)

SERVICE_ROTATION = cycle(SERVICE_FILTERS)
FILTERS_PER_CYCLE = 2

# Rotate through African source countries.

AFRICAN_COUNTRIES = (
    "DZ", "AO", "BJ", "BW", "BF", "BI", "CV", "CM",
    "CF", "TD", "KM", "CG", "CD", "CI", "DJ", "EG",
    "GQ", "ER", "SZ", "ET", "GA", "GM", "GH", "GN",
    "GW", "KE", "LS", "LR", "LY", "MG", "MW", "ML",
    "MR", "MU", "MA", "MZ", "NA", "NE", "NG", "RW",
    "ST", "SN", "SC", "SL", "SO", "ZA", "SS", "SD",
    "TZ", "TG", "TN", "UG", "ZM", "ZW"
)

OTHER_COUNTRIES = (
    "AR", "BO", "BR", "CL", "CO", "EC", "GY", "PY",
    "PE", "SR", "UY", "VE",
    "MX", "BZ", "CR", "SV", "GT", "HN", "NI", "PA",
    "CU", "DO", "HT", "JM", "TT", "BS",
    "AF", "AM", "AZ", "BD", "BT", "KH", "GE", "IN",
    "ID", "KZ", "KG", "LA", "MY", "MN", "MM", "NP",
    "PK", "PH", "LK", "TJ", "TH", "TL", "TM", "UZ",
    "VN", "IQ", "IR", "JO", "LB", "OM", "QA", "SA",
    "SY", "AE", "YE",
    "AU", "NZ", "FJ", "PG", "SB", "VU",
    "AL", "BA", "BG", "HR", "EE", "GR", "IS", "LT",
    "MD", "ME", "MK", "RS", "RO", "SK", "SI", "UA"
)

AFRICAN_ROTATION = cycle(AFRICAN_COUNTRIES)
OTHER_ROTATION = cycle(OTHER_COUNTRIES)

# Remaining worldwide source regions.
# Existing African and other-region rotations are preserved.

REMAINING_COUNTRIES = (
    "AD", "AT", "BE", "BY", "CA", "CH", "CN", "CY",
    "CZ", "DE", "DK", "ES", "FI", "FR", "GB", "GL",
    "HK", "HU", "IE", "IL", "IT", "JP", "KR", "KP",
    "KW", "LU", "LV", "NL", "NO", "PL", "PR", "PT",
    "RU", "SE", "SG", "TR", "TW", "US", "BN", "PS",
    "AG", "BB", "DM", "GD", "KN", "LC", "VC",
    "KI", "MH", "FM", "NR", "PW", "TO", "TV", "WS",
    "BH", "MV", "MT", "SM", "LI", "MC",
    "BI", "CV", "KM", "MU", "SC", "ST"
)

WORLD_ROTATION = cycle(tuple(dict.fromkeys(
    REMAINING_COUNTRIES +
    AFRICAN_COUNTRIES +
    OTHER_COUNTRIES
)))

AFRICA_PER_CYCLE = 1
OTHER_PER_CYCLE = 1
WORLD_PER_CYCLE = 1


# Frequently sampled African regions.
# The complete African rotation remains active.

AFRICAN_PRIORITY_ROTATION = cycle((
    "KE",
    "ZA",
    "NG",
    "EG",
    "MA",
    "MW"
))


# Dedicated South American sampling.

SOUTH_AMERICA_ROTATION = cycle((
    "BR",
    "PE",
    "AR",
    "CO",
    "BR",
    "CL",
    "EC",
    "BO",
    "PY",
    "UY",
    "VE",
    "GY",
    "SR"
))


# Australia receives every second Oceania request.

OCEANIA_ROTATION = cycle((
    "AU",
    "NZ",
    "AU",
    "FJ",
    "AU",
    "PG",
    "AU",
    "SB",
    "AU",
    "VU"
))

# One general request, two service requests and
# six geographic requests per collection cycle.
# Nominal maximum: 108 requests per minute.

_rate_lock = Lock()
_rate_limit_until = 0.0


def geographic_jobs():

    seen = set()
    jobs = []

    for rotation, count in (
        (AFRICAN_PRIORITY_ROTATION, 1),
        (AFRICAN_ROTATION, AFRICA_PER_CYCLE),
        (SOUTH_AMERICA_ROTATION, 1),
        (OCEANIA_ROTATION, 1),
        (OTHER_ROTATION, OTHER_PER_CYCLE),
        (WORLD_ROTATION, WORLD_PER_CYCLE)
    ):

        for _ in range(count):

            country = next(rotation)

            while country in seen:
                country = next(rotation)

            seen.add(country)
            jobs.append((None, country))

    return jobs

SKIP = {
    "connect",
    "disconnect",
    "repeat_suppressed"
}


def normalize(payload, now, limit=RANK_LIMIT):
    rows = payload["results"]

    if not isinstance(rows, list):
        raise ValueError("Invalid event list")

    out = {}

    def code(value):
        if isinstance(value, str) and re.fullmatch("[A-Z]{2}", value):
            return value
        return None

    def word(value):
        if isinstance(value, str) and re.fullmatch(
            "[a-zA-Z0-9_-]{1,64}", value
        ):
            return value
        return "unknown"

    for row in rows[:limit]:

        if not isinstance(row, dict):
            continue

        eid = row.get("event_id")
        ts = row.get("ts")
        kind = word(row.get("event_type"))

        if (
            not isinstance(eid, str)
            or not eid
            or type(ts) not in (int, float)
            or not math.isfinite(ts)
            or not now - MAX_AGE <= ts <= now + 5
            or kind in SKIP
            or kind == "unknown"
        ):
            continue

        source = code(row.get("country"))
        target = code(row.get("target_country"))

        if not source and not target:
            continue

        key = hashlib.sha256(
            eid.encode()
        ).hexdigest()[:32]

        out[key] = {
            "id": key,
            "ts": ts,
            "kind": kind,
            "service": word(row.get("service")),
            "severity": word(row.get("severity")),
            "source": source,
            "target": target
        }

    return sorted(
        out.values(),
        key=lambda row: row["ts"]
    )


def fetch_batch(service=None, country=None, rank_sample=None):

    global _rate_limit_until

    with _rate_lock:
        if time.monotonic() < _rate_limit_until:
            return None

    general = not service and not country

    url = URL if not general else URL.replace(
        "limit=50", f"limit={GENERAL_LIMIT}"
    )

    if service:

        url += "&" + urlencode({
            "service": service
        })

    if country:

        url += "&" + urlencode({
            "country": country
        })

    try:

        request = urllib.request.Request(
            url,
            headers={
                "Accept": "application/json",
                "User-Agent": "BlueCore-Sentinel/1.0"
            }
        )

        with urllib.request.urlopen(
            request,
            timeout=10
        ) as response:

            payload = json.loads(
                response.read(2_000_001)
            )

        now = time.time()

        rows = normalize(
            payload,
            now,
            GENERAL_LIMIT if general else RANK_LIMIT
        )

        if general and rank_sample is not None:

            rank_sample["events"] = normalize(
                payload,
                now,
                RANK_LIMIT
            )

        # Do not accept unrelated records as filtered results.

        if service:

            rows = [
                row for row in rows
                if service.lower() in row["service"].lower()
            ]

        if country:

            rows = [
                row for row in rows
                if row["source"] == country
            ]

        return rows

    except urllib.error.HTTPError as exc:

        if exc.code == 429:

            try:
                delay = max(
                    60,
                    int(exc.headers.get("Retry-After", "60"))
                )
            except (TypeError, ValueError, AttributeError):
                delay = 60

            with _rate_lock:
                _rate_limit_until = max(
                    _rate_limit_until,
                    time.monotonic() + delay
                )

        return None

    except Exception:

        return None


def retrieve_sample(rank_sample=None):

    if rank_sample is not None:

        rank_sample["events"] = []

    jobs = [(None, None)]

    jobs.extend(
        (next(SERVICE_ROTATION), None)

        for _ in range(FILTERS_PER_CYCLE)
    )

    jobs.extend(geographic_jobs())

    with ThreadPoolExecutor(
        max_workers=len(jobs)
    ) as executor:

        batches = list(
            executor.map(
                lambda job: (
                    fetch_batch(
                        *job,
                        rank_sample=rank_sample
                    )
                    if job == (None, None)
                    else fetch_batch(*job)
                ),
                jobs
            )
        )

    if all(batch is None for batch in batches):

        raise RuntimeError(
            "All live event requests failed"
        )

    # Rankings use only the unfiltered general stream.
    # Targeted service/country sampling cannot inflate them.

    if rank_sample is not None:

        rank_sample["available"] = (
            batches[0] is not None
        )

        if batches[0] is None:

            rank_sample["events"] = []

    combined = {}

    for job, batch in zip(jobs, batches):

        if batch is None:
            continue

        for row in batch:

            record = dict(row)

            if job[1]:

                record["geo_sample"] = True

            elif combined.get(
                row["id"], {}
            ).get("geo_sample"):

                record["geo_sample"] = True

            combined[row["id"]] = record

    now = time.time()

    rows = [
        row for row in combined.values()

        if now - MAX_AGE <= row["ts"] <= now + 5
    ]

    return sorted(
        rows,
        key=lambda row: row["ts"]
    )


def refresh(root):

    path = Path(root) / "data" / "live-events.json"

    import ttpsec_events

    rank_sample = {}

    def offseq():

        try:
            return retrieve_sample(rank_sample)

        except Exception:
            return None

    def ttpsec():

        try:
            return ttpsec_events.fetch()

        except Exception:
            return None

    with ThreadPoolExecutor(max_workers=2) as executor:

        offseq_job = executor.submit(offseq)
        ttpsec_job = executor.submit(ttpsec)

        a = offseq_job.result()
        b = ttpsec_job.result()

    events = [
        dict(row, provider="offseq")
        for row in (a or [])
    ] + (b or [])

    now = time.time()

    combined = {
        row["id"]: row
        for row in events
        if now - MAX_AGE <= row["ts"] <= now + 5
    }

    result = {
        "state": (
            "ok"
            if a is not None or b is not None
            else "unavailable"
        ),
        "fetched": now,
        "events": sorted(
            combined.values(),
            key=lambda row: row["ts"]
        ),
        "providers": {
            "offseq": "ok" if a is not None else "unavailable",
            "ttpsec": "ok" if b is not None else "unavailable"
        },
        "rank_available": rank_sample.get(
            "available", False
        ),
        "rank_events": rank_sample.get(
            "events", []
        )
    }

    path.parent.mkdir(
        parents=True,
        exist_ok=True
    )

    with tempfile.NamedTemporaryFile(
        mode="w",
        dir=path.parent,
        delete=False
    ) as file:

        temporary = file.name

        try:

            json.dump(
                result,
                file,
                allow_nan=False,
                separators=(",", ":")
            )

            file.flush()
            os.fsync(file.fileno())

        except BaseException:

            os.unlink(temporary)
            raise

    os.replace(temporary, path)

    return result


if __name__ == "__main__":

    from threading import Event, Thread
    import ttpsec_events

    stream_stop = Event()

    Thread(
        target=ttpsec_events.stream_loop,
        args=(stream_stop,),
        daemon=True
    ).start()

    print(
        "Waiting up to 35 seconds for a fresh TTPSEC event...",
        flush=True
    )

    ttpsec_events.wait_for_event(35)

    result = refresh(
        Path(__file__).resolve().parents[1]
    )

    fresh = [
        row for row in result["events"]
        if time.time() - row["ts"] <= 30
    ]

    print("Combined feed:", result["state"])

    for provider, state in result["providers"].items():

        rows = [
            row for row in fresh
            if row.get("provider") == provider
        ]

        print(
            provider,
            state,
            "fresh records:",
            len(rows),
            "source countries:",
            sorted({
                row["source"] for row in rows
                if row["source"]
            })
        )
    print("Usable recent records:", len(result["events"]))
    print("Records under 30 seconds old:", len(fresh))

    print(
        "Cross-country observations:",
        sum(
            bool(
                row["source"]
                and row["target"]
                and row["source"] != row["target"]
            )
            for row in fresh
        )
    )

    raise SystemExit(
        result["state"] != "ok" or not fresh
    )
