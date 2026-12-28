import json
import tempfile
import unittest
from datetime import date, datetime, timezone
from decimal import Decimal
from pathlib import Path

from scripts.export_dashboard_data import QUERIES, build_snapshot, json_bytes, publish_snapshot


def fixture():
    rows = []
    for i in range(10):
        hour = f'2026-12-21T{i:02}:00:00Z'
        for name, country, lat in [('Kolkata', 'India', 22.57), ('Oslo', 'Norway', 59.91)]:
            rows.append({
                'name': name, 'country': country, 'city_lat': lat, 'city_lon': 10,
                'time': hour, 'forecast_date': date(2026, 12, 21), 'forecast_hour': i,
                'temp': Decimal('5.25'), 'feels': 4, 'rain': 0, 'wind': 2,
                'weather': 'Cloudy', 'hazard': name == 'Oslo', 'fetched_at': datetime(2026, 12, 21)
            })
    return {
        'hourly': rows,
        'daily': [{'name':'Oslo','country':'Norway','forecast_date':date(2026, 12, 21),
                   'low':-1,'temp':2,'high':7},
                  {'name':'Oslo','country':'Norway','forecast_date':date(2026, 12, 20),
                   'low':0,'temp':1,'high':2}],
        'rankings': [],
        'errors': [],
        'health': [
            {'day':date(2026, 12, 21),'series':'Ingested','records':20,
             'latest_fetched_at':datetime(2026, 12, 21, 0, 15, tzinfo=timezone.utc)},
            {'day':date(2026, 12, 21),'series':'Validated','records':19},
            {'day':date(2026, 12, 21),'series':'Rejected','records':1}
        ],
        'watermark': [{'last_processed_at':datetime(2026, 12, 21, tzinfo=timezone.utc)}],
    }


def read(root, filename):
    return json.loads((root / filename).read_text())


class SnapshotTests(unittest.TestCase):
    def test_manifest_chunks_and_city_records(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            manifest = build_snapshot(fixture(), root, '2026-12-21T12:00:00+00:00')
            self.assertEqual(read(root, 'manifest.json'), manifest)
            self.assertEqual(manifest['version'], 2)
            self.assertEqual(len(manifest['hours']), 10)
            self.assertEqual(len(manifest['cities']), 2)
            self.assertEqual(manifest['weather'], ['Cloudy'])
            chunks = manifest['map_chunks']
            self.assertEqual([(c['start'], c['count']) for c in chunks], [(0, 8), (8, 2)])
            frames = [f for c in chunks for f in read(root, c['file'])['frames']]
            self.assertEqual(sum(map(len, frames)), 20)
            self.assertEqual(frames[0][0], [0, 5.25, 4, 0, 2, 0, 0])
            self.assertEqual(frames[0][1][-1], 1)
            oslo = read(root, manifest['cities'][1]['file'])
            self.assertEqual(len(oslo['hourly']), 10)
            self.assertEqual(oslo['daily'], [['2026-12-21', -1, 2, 7]])
            self.assertEqual(read(root, manifest['summary'])['health'][1]['records'], 19)
            self.assertEqual(read(root, manifest['summary'])['health'][0]['latest_fetched_at'],
                             '2026-12-21T00:15:00+00:00')
            self.assertEqual(QUERIES['health'].count('MAX(fetched_at) AS latest_fetched_at'), 3)

    def test_content_hash_stable_and_changes_with_content(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            data = fixture()
            first = build_snapshot(data, root, '2026-12-21T01:00:00+00:00')
            second = build_snapshot(data, root, '2026-12-21T02:00:00+00:00')
            self.assertEqual(first['map_chunks'], second['map_chunks'])
            self.assertEqual(first['cities'], second['cities'])
            self.assertEqual(first['summary'], second['summary'])
            data['hourly'][0]['temp'] = 10
            third = build_snapshot(data, root, '2026-12-21T03:00:00+00:00')
            self.assertNotEqual(first['map_chunks'][0]['file'], third['map_chunks'][0]['file'])
            self.assertEqual(first['map_chunks'][1]['file'], third['map_chunks'][1]['file'])
            self.assertNotEqual(first['cities'][0]['file'], third['cities'][0]['file'])

    def test_publish_replaces_legacy_output(self):
        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp) / 'data'
            output.mkdir()
            (output / 'weather.json').write_text('{}')
            publish_snapshot(fixture(), output, '2026-12-21T12:00:00+00:00')
            self.assertFalse((output / 'weather.json').exists())
            manifest = read(output, 'manifest.json')
            for relative in [manifest['summary'], *(c['file'] for c in manifest['cities']),
                             *(c['file'] for c in manifest['map_chunks'])]:
                self.assertTrue((output / relative).is_file())

    def test_empty_horizon(self):
        with tempfile.TemporaryDirectory() as tmp:
            data = fixture()
            data['hourly'] = []
            manifest = build_snapshot(data, Path(tmp), '2026-12-21T12:00:00+00:00')
            self.assertEqual(manifest['hours'], [])
            self.assertEqual(manifest['cities'], [])
            self.assertEqual(manifest['map_chunks'], [])

    def test_nonfinite_nullable_data(self):
        self.assertEqual(json.loads(json_bytes([float('nan'), Decimal('Infinity'), None])),
                         [None, None, None])


if __name__ == '__main__':
    unittest.main()
