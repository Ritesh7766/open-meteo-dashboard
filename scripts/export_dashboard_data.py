"""Export public, read-only weather aggregates for GitHub Pages."""
import json
import os
from datetime import datetime, timezone
from pathlib import Path

from databricks import sql

SCHEMA = 'open_meteo_prod.open_meteo'
QUERIES = {
    'hourly': f'''SELECT name, country, city_lat, city_lon,
        date_format(forecast_time, "yyyy-MM-dd'T'HH:mm:ss'Z'") AS time,
        forecast_date, forecast_hour, temperature_2m AS temp,
        apparent_temperature AS feels, precipitation AS rain,
        wind_speed_10m AS wind, weather_description AS weather,
        (is_heavy_rain OR is_freezing OR is_extreme_heat OR is_high_wind) AS hazard,
        fetched_at FROM {SCHEMA}.silver_city_forecast_latest
        QUALIFY row_number() OVER (PARTITION BY name,country,forecast_time
        ORDER BY fetched_at DESC)=1 ORDER BY time,name,country''',
    'daily': f'''SELECT name,country,forecast_date,mean_temperature_c AS temp,
        min_temperature_c AS low,max_temperature_c AS high,total_rain_mm AS rain
        FROM {SCHEMA}.gold_city_daily WHERE is_complete ORDER BY forecast_date''',
    'rankings': f'''SELECT name,country,travel_score FROM {SCHEMA}.gold_city_weekly_ranking
        WHERE travel_score IS NOT NULL ORDER BY travel_score DESC LIMIT 30''',
    'errors': f'''SELECT CAST(FLOOR(lead_hours/24) AS INT) AS lead_day,
        AVG(temp_abs_error) AS mae,SQRT(AVG(temp_sq_error)) AS rmse,
        AVG(temp_error) AS bias,COUNT(temp_error) AS samples
        FROM {SCHEMA}.silver_forecast_errors GROUP BY 1 ORDER BY 1''',
    'health': ' UNION ALL '.join(f'''SELECT CAST(fetched_at AS DATE) AS day,
        '{label}' AS series,COUNT(*) AS records FROM {SCHEMA}.{table}
        WHERE fetched_at >= current_timestamp() - INTERVAL 30 DAYS GROUP BY 1'''
        for label,table in [('Ingested','bronze_hourly_forecast'),('Validated','silver_hourly_forecast'),('Rejected','silver_hourly_forecast_rejects')]),
    'watermark': f'''SELECT last_processed_at FROM {SCHEMA}.etl_watermarks
        WHERE pipeline_name='silver_forecast_errors' ''',
}

def main():
    host = os.environ['DATABRICKS_HOST'].removeprefix('https://').rstrip('/')
    data = {}
    with sql.connect(server_hostname=host, http_path=os.environ['DATABRICKS_HTTP_PATH'],
                     access_token=os.environ['DATABRICKS_TOKEN']) as connection:
        with connection.cursor() as cursor:
            cursor.execute("SET TIME ZONE 'UTC'")
            for key, query in QUERIES.items():
                cursor.execute(query)
                columns = [c[0] for c in cursor.description]
                data[key] = [dict(zip(columns, row)) for row in cursor.fetchall()]
    data['exported_at'] = datetime.now(timezone.utc).isoformat()
    output = Path(__file__).resolve().parents[1] / 'docs/data/weather.json'
    output.parent.mkdir(parents=True, exist_ok=True)
    tmp = output.with_suffix('.tmp')
    tmp.write_text(json.dumps(data, default=str, allow_nan=False), encoding='utf-8')
    tmp.replace(output)

if __name__ == '__main__':
    main()
