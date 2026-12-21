"""Compare initial payload size on synthetic forecast data (no credentials)."""
import gzip
import json
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

from export_dashboard_data import build_snapshot


def main():
    start = datetime(2026, 12, 21, tzinfo=timezone.utc)
    rows, daily = [], []
    city_count, hours = 1050, 168
    for city in range(city_count):
        name = f'Example city {city:04d}'
        country = f'Country {city % 42:02d}'
        lat = round(-65 + 130 * city / city_count, 4)
        lon = round(-160 + 320 * city / city_count, 4)
        for hour in range(hours):
            time = start + timedelta(hours=hour)
            temp = round(10 + (city % 43) - (hour % 19) * .7, 1)
            rows.append(dict(name=name, country=country,
                city_lat=lat, city_lon=lon,
                time=time.strftime('%Y-%m-%dT%H:%M:%SZ'),
                forecast_date=time.date(), forecast_hour=time.hour,
                temp=temp, feels=round(temp - 1.3, 1), rain=(hour + city) % 9 / 10,
                wind=3.2, weather=['Mainly clear', 'Overcast', 'Light rain'][hour % 3],
                hazard=False, fetched_at=start))
        for day in range(7):
            daily.append(dict(name=name, country=country,
                forecast_date=(start + timedelta(days=day)).date(),
                low=12, temp=20, high=25, rain=1))
    data = dict(hourly=rows, daily=daily, rankings=[], errors=[], health=[], watermark=[])
    legacy = json.dumps({**data, 'exported_at':start.isoformat()}, default=str).encode()
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        manifest = build_snapshot(data, root, start.isoformat())
        initial = [(root / 'manifest.json').read_bytes(),
                   (root / manifest['map_chunks'][0]['file']).read_bytes()]
        # gzip here illustrates compression independently of GitHub's actual response.
        old_gzip = len(gzip.compress(legacy))
        new_gzip = sum(len(gzip.compress(payload)) for payload in initial)
        print(f'{len(rows):,} synthetic hourly rows · {city_count:,} cities · {hours} hours')
        print(f'Original all-in-one JSON: {len(legacy)/1024**2:.2f} MiB raw, {old_gzip/1024**2:.2f} MiB gzip')
        print(f'New manifest + one map chunk: {sum(map(len, initial))/1024**2:.2f} MiB raw, {new_gzip/1024**2:.2f} MiB gzip')
        print(f'Raw initial payload reduction: {(1-sum(map(len, initial))/len(legacy))*100:.1f}%')
        print(f'Illustrative gzip reduction: {(1-new_gzip/old_gzip)*100:.1f}%')


if __name__ == '__main__':
    main()
