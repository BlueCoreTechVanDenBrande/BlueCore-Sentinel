import fcntl
import importlib.util
import json
import tempfile
import unittest

from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

spec = importlib.util.spec_from_file_location(
    "runtime", ROOT / "tools/kev_runtime.py"
)
runtime = importlib.util.module_from_spec(spec)
spec.loader.exec_module(runtime)


def write(data, path):
    path.write_text(json.dumps(data))


class RadarRuntimeTests(unittest.TestCase):

    def test_success(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)

            self.assertEqual(
                runtime.refresh_radar(root, lambda: 0, write),
                0
            )

            status = json.loads(
                (root / "data/radar-status.json").read_text()
            )

            self.assertEqual(status["state"], "success")
            self.assertIn("lastAttempt", status)
            self.assertIn("finishedAt", status)

    def test_failure_preserves_snapshot(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            (root / "data").mkdir()

            snapshot = root / "data/radar-summary.json"
            snapshot.write_text("previous snapshot")

            result = runtime.refresh_radar(
                root, lambda: 1, write
            )

            self.assertEqual(result, 1)
            self.assertEqual(
                snapshot.read_text(),
                "previous snapshot"
            )

            status = json.loads(
                (root / "data/radar-status.json").read_text()
            )

            self.assertEqual(status["state"], "failed")

    def test_exception_handling(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)

            def fail():
                raise ValueError("Test failure")

            self.assertEqual(
                runtime.refresh_radar(root, fail, write),
                1
            )

    def test_refresh_lock(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            (root / "data").mkdir()
            calls = []

            lock_path = root / "data/.radar-refresh.lock"

            with lock_path.open("a") as lock:
                fcntl.flock(
                    lock,
                    fcntl.LOCK_EX | fcntl.LOCK_NB
                )

                self.assertEqual(
                    runtime.refresh_radar(
                        root,
                        lambda: calls.append(1),
                        write
                    ),
                    1
                )

            self.assertEqual(calls, [])

    def test_refresh_interval(self):
        self.assertEqual(
            runtime.RADAR_REFRESH_SECONDS, 3600
        )

    def test_loopback_preserved(self):
        self.assertEqual(runtime.HOST, "127.0.0.1")
        self.assertEqual(runtime.PORT, 8765)


if __name__ == "__main__":
    unittest.main()
