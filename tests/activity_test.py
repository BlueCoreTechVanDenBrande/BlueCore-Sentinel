import sys
import unittest

from pathlib import Path
from copy import deepcopy

sys.path.insert(
    0,
    str(Path(__file__).resolve().parents[1] / "tools")
)

from update_activity import normalize

BASE = {
    "success": True,
    "result": {
        "meta": {
            "normalization": "MIN0_MAX",
            "aggInterval": "ONE_HOUR",
            "dateRange": [{
                "startTime": "2026-12-16T00:00:00Z",
                "endTime": "2026-12-17T00:00:00Z"
            }],
            "lastUpdated": "2026-12-17T00:00:00Z"
        },
        "activity": {
            "timestamps": [
                "2026-12-16T00:00:00Z",
                "2026-12-16T01:00:00Z"
            ],
            "values": ["0", "0.75"]
        }
    }
}

class Tests(unittest.TestCase):

    def test_global(self):

        for layer in ("layer7", "layer3"):

            d = normalize(BASE, layer)

            self.assertEqual(d["scope"], "worldwide")

            self.assertEqual(
                [p["value"] for p in d["points"]],
                [0, .75]
            )

    def test_invalid(self):

        for value in ("nan", "2", "-1", True, None):

            p = deepcopy(BASE)

            p["result"]["activity"]["values"][0] = value

            with self.assertRaises((ValueError, TypeError)):
                normalize(p, "layer7")

    def test_order(self):

        p = deepcopy(BASE)

        p["result"]["activity"]["timestamps"].reverse()

        with self.assertRaises(ValueError):
            normalize(p, "layer7")

    def test_wrong_normalization(self):

        p = deepcopy(BASE)

        p["result"]["meta"]["normalization"] = "PERCENTAGE"

        with self.assertRaises(ValueError):
            normalize(p, "layer7")

    def test_missing_points(self):

        p = deepcopy(BASE)

        p["result"]["activity"]["values"] = []

        with self.assertRaises(ValueError):
            normalize(p, "layer7")


if __name__ == "__main__":
    unittest.main()
