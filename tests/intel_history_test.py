import importlib.util
import json
import tempfile
import unittest

from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

spec = importlib.util.spec_from_file_location(
    "intel_history",
    ROOT / "tools/intel_history.py"
)

history = importlib.util.module_from_spec(spec)
spec.loader.exec_module(history)

NOW = datetime(
    2026, 12, 17, 20,
    tzinfo=timezone.utc
)


class HistoryTests(unittest.TestCase):

    def test_empty_history(self):

        self.assertEqual(
            history.validate_history(
                history.empty_history()
            )["schema"],
            1
        )

    def test_duplicate_retrieval(self):

        point = {
            "time": NOW.isoformat(),
            "reported": 50
        }

        rows = history.update_series(
            [point], point, NOW
        )

        self.assertEqual(len(rows), 1)

    def test_retention(self):

        old = {
            "time": (
                NOW - timedelta(days=91)
            ).isoformat(),
            "reported": 50
        }

        rows = history.update_series(
            [old], None, NOW
        )

        self.assertEqual(rows, [])

    def test_future_rejected(self):

        future = {
            "time": (
                NOW + timedelta(days=1)
            ).isoformat(),
            "reported": 50
        }

        self.assertEqual(
            history.update_series([], future, NOW),
            []
        )

    def test_count_validation(self):

        for value in (-1, True, "5", 1.5):

            with self.assertRaises(ValueError):
                history.integer(value)

    def test_global_series_only(self):
        self.assertEqual(set(history.empty_history()["series"]), {"radar", "kev"})

    def test_persistent_collection(self):

        with tempfile.TemporaryDirectory() as folder:

            root = Path(folder)
            data = root / "data"
            data.mkdir()

            snapshot = {
                "status": "ready",
                "fetchedAt": NOW.isoformat(),
                "catalogCount": 1852,
                "recent30": 70
            }

            path = data / "kev-summary.json"

            path.write_text(json.dumps(snapshot))

            history.collect(root, NOW)

            destination = data / "intel-history.json"

            self.assertTrue(destination.is_file())

            history.collect(root, NOW)

            saved = json.loads(
                destination.read_text()
            )

            self.assertEqual(
                len(saved["series"]["kev"]),
                1
            )

            snapshot["fetchedAt"] = (
                NOW + timedelta(hours=1)
            ).isoformat()

            path.write_text(json.dumps(snapshot))

            history.collect(
                root,
                NOW + timedelta(hours=1)
            )

            saved = json.loads(
                destination.read_text()
            )

            self.assertEqual(
                len(saved["series"]["kev"]),
                2
            )

    def test_corrupt_history_preserved(self):

        with tempfile.TemporaryDirectory() as folder:

            root = Path(folder)
            data = root / "data"
            data.mkdir()

            destination = data / "intel-history.json"

            destination.write_text("invalid JSON")

            with self.assertRaises(ValueError):
                history.collect(root, NOW)

            self.assertEqual(
                destination.read_text(),
                "invalid JSON"
            )


if __name__ == "__main__":
    unittest.main()
