from pathlib import Path
import importlib.util
import json
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]

spec = importlib.util.spec_from_file_location(
    'kev',
    ROOT/'tools/update_kev.py'
)

kev = importlib.util.module_from_spec(spec)
spec.loader.exec_module(kev)


def fixture():
    return {
        'catalogVersion':'2026.01.02',
        'dateReleased':'2026-01-02T12:00:00Z',
        'count':3,

        'vulnerabilities':[
            {
                'cveID':'CVE-2020-0001',
                'dateAdded':'2026-01-02'
            },
            {
                'cveID':'CVE-2020-0002',
                'dateAdded':'2026-01-02'
            },
            {
                'cveID':'CVE-2020-0003',
                'dateAdded':'2025-01-01'
            }
        ]
    }


class Tests(unittest.TestCase):

    def test_aggregate(self):
        s = kev.summarize(
            fixture(),
            '2026-01-02T12:00:00Z'
        )

        self.assertEqual(s['catalogCount'],3)
        self.assertEqual(s['recent30'],2)

        self.assertEqual(
            s['recentDates'][0],
            {'date':'2026-01-02','count':2}
        )

        self.assertNotIn('vulnerabilities',s)

    def test_invalid_count(self):
        raw = fixture()
        raw['count'] = 4

        with self.assertRaises(ValueError):
            kev.summarize(raw,'test')

    def test_duplicate(self):
        raw = fixture()

        raw['vulnerabilities'][1]['cveID'] = (
            'CVE-2020-0001'
        )

        with self.assertRaises(ValueError):
            kev.summarize(raw,'test')

    def test_invalid_date(self):
        raw = fixture()
        raw['vulnerabilities'][0]['dateAdded'] = 'not-a-date'

        with self.assertRaises(ValueError):
            kev.summarize(raw,'test')

    def test_atomic_snapshot(self):
        with tempfile.TemporaryDirectory() as folder:
            destination = Path(folder)/'summary.json'

            s = kev.summarize(
                fixture(),
                '2026-01-02T12:00:00Z'
            )

            kev.write_snapshot(s,destination)

            self.assertEqual(
                json.loads(destination.read_text()),
                s
            )

            self.assertEqual(
                len(list(Path(folder).iterdir())),
                1
            )


if __name__=='__main__':
    unittest.main()
