import json
import sys
import tempfile
import unittest

from datetime import datetime, timedelta, timezone
from pathlib import Path

sys.path.insert(
    0,
    str(
        Path(__file__).resolve().parents[1] / "tools"
    )
)

import geographic_history as g

NOW = datetime(
    2026, 12, 18, 1,
    tzinfo=timezone.utc
)


def sample(time=NOW, **countries):

    return {
        "schema": 1,
        "source": g.SOURCE,
        "metric": g.METRIC,
        "retrieved": time.isoformat(),
        "period_start": (
            NOW - timedelta(days=7)
        ).isoformat(),
        "period_end": NOW.isoformat(),
        "provider_updated": (
            NOW - timedelta(hours=2)
        ).isoformat(),
        "countries": countries or {
            "US": 10,
            "CA": 2
        }
    }


class GeographicHistoryTests(unittest.TestCase):

    def test_duplicate(self):

        a = g.snapshot(sample())

        b = g.snapshot(
            sample(NOW + timedelta(hours=1))
        )

        self.assertEqual(
            g.updated(
                [a],
                b,
                NOW + timedelta(hours=1)
            ),
            [a]
        )


    def test_changed_and_missing(self):

        a = g.snapshot(sample())

        b = g.snapshot(
            sample(
                NOW + timedelta(hours=1),
                US=11
            )
        )

        self.assertEqual(
            len(g.updated(
                [a],
                b,
                NOW + timedelta(hours=1)
            )),
            2
        )

        self.assertNotIn(
            "CA",
            b["countries"]
        )


    def test_bad_values(self):

        for bad in (
            True,
            float("nan"),
            -1,
            101,
            "12"
        ):

            with self.assertRaises(ValueError):
                g.snapshot(sample(US=bad))


    def test_retention(self):

        a = g.snapshot(
            sample(NOW - timedelta(days=91))
        )

        self.assertEqual(
            g.updated([a], None, NOW),
            []
        )


    def test_future(self):

        a = g.snapshot(
            sample(NOW + timedelta(days=1))
        )

        self.assertEqual(
            g.updated([], a, NOW),
            []
        )


    def test_persistence(self):

        with tempfile.TemporaryDirectory() as folder:

            root = Path(folder)

            (root / "data").mkdir()

            src = root / "data/radar-summary.json"

            dest = root / "data/geographic-history.json"

            src.write_text(json.dumps(sample()))

            self.assertTrue(
                g.collect(root, NOW)
            )

            self.assertFalse(
                g.collect(root, NOW)
            )

            src.write_text(
                json.dumps(
                    sample(
                        NOW + timedelta(hours=1),
                        US=11
                    )
                )
            )

            self.assertTrue(
                g.collect(
                    root,
                    NOW + timedelta(hours=1)
                )
            )

            self.assertEqual(
                len(
                    json.loads(dest.read_text())["rows"]
                ),
                2
            )


    def test_corrupt_preserved(self):

        with tempfile.TemporaryDirectory() as folder:

            root = Path(folder)

            (root / "data").mkdir()

            dest = root / "data/geographic-history.json"

            dest.write_text("broken")

            with self.assertRaises(ValueError):
                g.collect(root, NOW)

            self.assertEqual(
                dest.read_text(),
                "broken"
            )


if __name__ == "__main__":
    unittest.main()
