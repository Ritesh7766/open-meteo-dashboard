"""Build a compact, read-only GitHub Pages snapshot from Databricks.

No database credentials, raw history, or database connections are published.
"""
import hashlib
import json
import math
import os
import tempfile
from collections import defaultdict
from datetime import date, datetime, timezone
from decimal import Decimal
from pathlib import Path

SCHEMA = 'open_meteo_prod.open_meteo'
CHUNK_HOURS = 8

# Use a single UTC horizon for both the exporter and its queries.
# Keep the current hour: a forecast for it may still be useful.
QUERIES = {
    'hourly': f'''SELECT name, country, city_lat, city_lon,
        date_format(forecast_time, "yyyy-MM-dd'T'HH:mm:ss'Z'") AS time,
        forecast_date, forecast_hour, temperature_2m AS temp,
        apparent_temperature AS feels, precipitation AS rain,
        wind_speed_10m AS wind, weather_description AS weather,
        (is_heavy_rain OR is_freezing OR is_extreme_heat OR is_high_wind) AS hazard,
        fetched_at FROM {SCHEMA}.silver_city_forecast_latest
        WHERE forecast_time >= :start_utc AND forecast_time < :end_utc
        QUALIFY row_number() OVER (PARTITION BY name,country,forecast_time
        ORDER BY fetched_at DESC)=1 ORDER BY time,name,country''',
    'daily': f'''SELECT name,country,forecast_date,mean_temperature_c AS temp,
        min_temperature_c AS low,max_temperature_c AS high
        FROM {SCHEMA}.gold_city_daily
        WHERE is_complete AND forecast_date BETWEEN
          CAST(:start_utc AS DATE) - INTERVAL 1 DAY
          AND CAST(:end_utc AS DATE) + INTERVAL 1 DAY
        ORDER BY forecast_date''',
    'history': f'''SELECT name,country,forecast_date,mean_temperature_c AS temp
        FROM {SCHEMA}.gold_city_daily
        WHERE is_complete AND forecast_date >= CAST(:start_utc AS DATE) - INTERVAL 366 DAYS
          AND forecast_date < CAST(:start_utc AS DATE)
        ORDER BY forecast_date''',
    'rankings': f'''SELECT name,country,travel_score FROM {SCHEMA}.gold_city_weekly_ranking
        WHERE travel_score IS NOT NULL ORDER BY travel_score DESC LIMIT 30''',
    'errors': f'''SELECT CAST(FLOOR(lead_hours/24) AS INT) AS lead_day,
        AVG(temp_abs_error) AS mae,SQRT(AVG(temp_sq_error)) AS rmse,
        AVG(temp_error) AS bias,COUNT(temp_error) AS samples
        FROM {SCHEMA}.silver_forecast_errors GROUP BY 1 ORDER BY 1''',
    'health': ' UNION ALL '.join(f'''SELECT CAST(fetched_at AS DATE) AS day,
        '{label}' AS series, COUNT(*) AS records,
        MAX(fetched_at) AS latest_fetched_at FROM {SCHEMA}.{table}
        WHERE fetched_at >= CAST(:start_utc AS DATE) - INTERVAL 29 DAYS
          AND fetched_at < CAST(:start_utc AS DATE) + INTERVAL 1 DAY
        GROUP BY 1'''
        for label, table in [('Ingested','bronze_hourly_forecast'),
                             ('Validated','silver_hourly_forecast'),
                             ('Rejected','silver_hourly_forecast_rejects')]),
    'watermark': f'''SELECT last_processed_at FROM {SCHEMA}.etl_watermarks
        WHERE pipeline_name='silver_forecast_errors' ''',
}


def normalize(value):
    """Convert connector values to compact, interoperable JSON primitives."""
    if isinstance(value, dict):
        return {k: normalize(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [normalize(v) for v in value]
    if isinstance(value, (datetime, date)):
        return value.isoformat()
    if isinstance(value, Decimal):
        value = float(value)
    if isinstance(value, float) and not math.isfinite(value):
        return None
    return value


def json_bytes(value):
    return json.dumps(normalize(value), ensure_ascii=False, allow_nan=False,
                      separators=(',', ':')).encode('utf-8')


def write_asset(root, prefix, payload):
    """Content-addressed files are safe to reuse from the HTTP cache."""
    content = json_bytes(payload)
    digest = hashlib.sha256(content).hexdigest()[:24]
    relative = f'assets/{prefix}-{digest}.json'
    path = root / relative
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(content)
    return relative


def city_key(row):
    return row['name'], row['country']


def build_snapshot(data, root, exported_at, chunk_hours=CHUNK_HOURS):
    """Transform query results into a small manifest, map chunks and city files."""
    if chunk_hours < 1:
        raise ValueError('chunk_hours must be positive')
    root.mkdir(parents=True, exist_ok=True)
    hourly = data['hourly']
    by_city = defaultdict(list)
    by_hour = defaultdict(list)
    for row in hourly:
        by_city[city_key(row)].append(row)
        by_hour[row['time']].append(row)

    keys = sorted(by_city)
    ids = {key: i for i, key in enumerate(keys)}
    hours = sorted(by_hour)
    daily_by_city = defaultdict(list)
    for row in data['daily']:
        daily_by_city[city_key(row)].append(row)

    history_by_city = defaultdict(list)
    for row in data.get('history', []):
        history_by_city[city_key(row)].append([row['forecast_date'], row['temp']])

    # Dictionary-code repeated descriptions; coordinates/names live only in the manifest.
    weather = sorted({r['weather'] for r in hourly if r['weather'] is not None})
    weather_ids = {label: index for index, label in enumerate(weather)}
    cities = []
    for key in keys:
        rows = sorted(by_city[key], key=lambda row: row['time'])
        local_days = {str(r['forecast_date']) for r in rows}
        daily = sorted(
            (r for r in daily_by_city[key] if str(r['forecast_date']) in local_days),
            key=lambda r: str(r['forecast_date'])
        )
        payload = {
            'hourly': [[r['forecast_date'], r['forecast_hour'], r['temp']] for r in rows],
            'daily': [[r['forecast_date'], r['low'], r['temp'], r['high']] for r in daily],
        }
        if history_by_city[key]:
            payload['history'] = history_by_city[key]
        first = rows[0]
        cities.append({
            'name': key[0], 'country': key[1],
            'lat': first['city_lat'], 'lon': first['city_lon'],
            'file': write_asset(root, 'city', payload),
        })

    chunks = []
    for start in range(0, len(hours), chunk_hours):
        frames = []
        for hour in hours[start:start + chunk_hours]:
            rows = sorted(by_hour[hour], key=lambda row: ids[city_key(row)])
            frames.append([
                [ids[city_key(r)], r['temp'], r['feels'], r['rain'], r['wind'],
                 weather_ids.get(r['weather']), int(bool(r['hazard']))]
                for r in rows
            ])
        chunks.append({
            'start': start, 'count': len(frames),
            'file': write_asset(root, 'map', {'start': start, 'frames': frames})
        })

    summary = {key: data[key] for key in ('rankings', 'errors', 'health', 'watermark')}
    manifest = {
        'version': 2, 'exported_at': exported_at,
        'hours': hours, 'cities': cities, 'weather': weather,
        'chunk_hours': chunk_hours, 'map_chunks': chunks,
        'summary': write_asset(root, 'summary', summary),
    }
    (root / 'manifest.json').write_bytes(json_bytes(manifest))
    return manifest


def publish_snapshot(data, output, exported_at):
    """Stage all assets before replacing the previous generated snapshot."""
    output.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='.weather-', dir=output.parent) as temp:
        staging = Path(temp) / 'data'
        manifest = build_snapshot(data, staging, exported_at)
        backup = Path(temp) / 'previous'
        if output.exists():
            output.rename(backup)
        try:
            staging.rename(output)
        except BaseException:
            if backup.exists():
                backup.rename(output)
            raise
        # The temp directory (and only the old generated data) is cleaned up.
    files = [p for p in output.rglob('*') if p.is_file()]
    size = sum(p.stat().st_size for p in files)
    print(f"Published {len(manifest['cities']):,} cities, "
          f"{len(manifest['hours'])} forecast hours, {len(files):,} files, "
          f"{size / 1024**2:.2f} MiB total.")


def main():
    from datetime import timedelta
    from databricks import sql

    host = os.environ['DATABRICKS_HOST'].removeprefix('https://').rstrip('/')
    now = datetime.now(timezone.utc)
    start = now.replace(minute=0, second=0, microsecond=0, tzinfo=None)
    end = start + timedelta(days=7)
    data = {}
    with sql.connect(server_hostname=host, http_path=os.environ['DATABRICKS_HTTP_PATH'],
                     access_token=os.environ['DATABRICKS_TOKEN']) as connection:
        with connection.cursor() as cursor:
            cursor.execute("SET TIME ZONE 'UTC'")
            for key, query in QUERIES.items():
                parameters = {}
                if ':start_utc' in query:
                    parameters['start_utc'] = start
                if ':end_utc' in query:
                    parameters['end_utc'] = end
                if parameters:
                    cursor.execute(query, parameters)
                else:
                    cursor.execute(query)
                columns = [c[0] for c in cursor.description]
                data[key] = [dict(zip(columns, row)) for row in cursor.fetchall()]
                print(f'{key}: {len(data[key]):,} rows')
    output = Path(__file__).resolve().parents[1] / 'docs/data'
    publish_snapshot(data, output, now.isoformat())


if __name__ == '__main__':
    main()
