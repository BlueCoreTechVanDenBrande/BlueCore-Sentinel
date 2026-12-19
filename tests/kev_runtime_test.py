from pathlib import Path
import fcntl
import importlib.util
import json
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]

spec = importlib.util.spec_from_file_location(
    'runtime',
    ROOT/'tools/kev_runtime.py'
)

runtime = importlib.util.module_from_spec(spec)
spec.loader.exec_module(runtime)


def write(data,path):
    path.write_text(json.dumps(data))


class RuntimeTests(unittest.TestCase):

    def test_success_failure_retention(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            (root/'data').mkdir()

            snapshot = root/'data/kev-summary.json'
            snapshot.write_text('preserved')

            self.assertEqual(
                runtime.refresh_catalog(root,lambda:0,write),
                0
            )

            status = root/'data/kev-status.json'

            self.assertEqual(
                json.loads(status.read_text())['state'],
                'success'
            )

            self.assertEqual(
                runtime.refresh_catalog(root,lambda:1,write),
                1
            )

            self.assertEqual(
                json.loads(status.read_text())['state'],
                'failed'
            )

            self.assertEqual(
                snapshot.read_text(),
                'preserved'
            )

    def test_concurrent_refresh_rejected(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            (root/'data').mkdir()

            with (root/'data/.kev-refresh.lock').open('a') as lock:
                fcntl.flock(
                    lock,
                    fcntl.LOCK_EX | fcntl.LOCK_NB
                )

                calls = []

                self.assertEqual(
                    runtime.refresh_catalog(
                        root,
                        lambda:calls.append(1),
                        write
                    ),
                    1
                )

                self.assertEqual(calls,[])

    def test_scheduling(self):
        from threading import Event

        stop = Event()
        calls = []

        def callback():
            calls.append(1)
            stop.set()

        runtime.refresh_loop(
            stop,
            callback,
            interval=1
        )

        self.assertEqual(calls,[1])

    def test_loopback_only(self):
        self.assertEqual(runtime.HOST,'127.0.0.1')
        self.assertEqual(runtime.REFRESH_SECONDS,3600)


if __name__=='__main__':
    unittest.main()
