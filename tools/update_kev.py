"""Fetch official CISA KEV catalog and save aggregate remediation statistics."""

from collections import Counter
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
import json
import os
import re
import tempfile
from urllib.request import Request, urlopen

# CONFIGURATION

ROOT = Path(__file__).resolve().parents[1]

SOURCE = (
    'https://raw.githubusercontent.com/cisagov/kev-data/develop/'
    'known_exploited_vulnerabilities.json'
)

OUTPUT = ROOT / 'data' / 'kev-summary.json'

TIMEOUT = 20
MAX_BYTES = 8 * 1024 * 1024
RECENT_DAYS = 30
DISPLAY_DATES = 7


def summarize(raw, fetched_at):
    if not isinstance(raw, dict):
        raise ValueError('Invalid catalog object')

    records = raw.get('vulnerabilities')
    count = raw.get('count')

    if (
        not isinstance(records,list) or
        not records or
        type(count) is not int or
        count != len(records)
    ):
        raise ValueError('Catalog count mismatch')

    release = datetime.fromisoformat(
        str(raw['dateReleased']).replace('Z','+00:00')
    )

    version = raw.get('catalogVersion')

    if (
        not isinstance(version,str) or
        not version or
        len(version)>64
    ):
        raise ValueError('Invalid catalog version')

    added = Counter()
    seen = set()

    for item in records:
        identifier = item.get('cveID')

        if (
            not isinstance(identifier,str) or
            not re.fullmatch(r'CVE-\d{4}-\d{4,}',identifier) or
            identifier in seen
        ):
            raise ValueError('Invalid or duplicate catalog record')

        seen.add(identifier)

        day = date.fromisoformat(item['dateAdded'])

        if day > release.date():
            raise ValueError('Addition date after catalog release')

        added[day] += 1

    start = release.date() - timedelta(days=RECENT_DAYS-1)

    recent = sum(
        n for day,n in added.items()
        if day >= start
    )

    return {
        'status': 'ready',
        'source': 'CISA official KEV mirror',
        'catalogVersion': version,
        'dateReleased': release.isoformat(),
        'fetchedAt': fetched_at,
        'catalogCount': count,
        'recent30': recent,

        'recentDates': [
            {
                'date': day.isoformat(),
                'count': added[day]
            }
            for day in sorted(
                added,
                reverse=True
            )[:DISPLAY_DATES]
        ]
    }


def write_snapshot(summary, destination=OUTPUT):
    destination.parent.mkdir(
        parents=True,
        exist_ok=True
    )

    fd,name = tempfile.mkstemp(
        prefix='.kev-',
        dir=destination.parent
    )

    try:
        with os.fdopen(fd,'w',encoding='utf-8') as handle:
            json.dump(summary,handle,indent=2)
            handle.write('\n')

        os.replace(name,destination)

    finally:
        if os.path.exists(name):
            os.unlink(name)


def main():
    try:
        request = Request(
            SOURCE,
            headers={
                'Accept':'application/json',
                'User-Agent':'BlueCore-Sentinel/0.1.0-dev7'
            }
        )

        with urlopen(request,timeout=TIMEOUT) as response:
            payload = response.read(MAX_BYTES+1)

        if len(payload)>MAX_BYTES:
            raise ValueError('Catalog exceeds size limit')

        summary = summarize(
            json.loads(payload),
            datetime.now(timezone.utc).isoformat()
        )

        write_snapshot(summary)

        print(
            'CISA catalog snapshot updated:',
            summary['catalogCount'],
            'entries'
        )

        return 0

    except Exception as exc:
        print(
            'CISA update failed; existing snapshot preserved:',
            exc
        )

        return 1


if __name__=='__main__':
    import argparse
    from kev_runtime import refresh_catalog, serve

    parser=argparse.ArgumentParser()
    parser.add_argument('--serve',action='store_true')
    args=parser.parse_args()

    if args.serve:
        from update_radar import main as radar_main
        from update_activity import main as activity_main
        serve(ROOT, main, write_snapshot, radar_main, activity_main)
    else:
        raise SystemExit(refresh_catalog(ROOT,main,write_snapshot))
