# Global Weather Intelligence

[![Deployment](https://github.com/Ritesh7766/open-meteo-dashboard/actions/workflows/refresh-dashboard.yml/badge.svg)](https://github.com/Ritesh7766/open-meteo-dashboard/actions/workflows/refresh-dashboard.yml)
[![Live Dashboard](https://img.shields.io/badge/Live_Dashboard-Explore-6366F1?logo=plotly&logoColor=white)](https://ritesh7766.github.io/open-meteo-dashboard/)

An interactive weather analytics dashboard powered by a Databricks meteorological data warehouse.

## Architecture

```text
Databricks ETL → Delta tables (bronze / silver / gold)
                     ↓
          Scheduled or ETL-triggered export
                     ↓
             Static serving snapshot
    ┌────────────────┼───────────────────┐
 manifest + map chunks     city forecasts     analytical summary
    └────────────────┼───────────────────┘
                     ↓
          GitHub Pages + HTTP caching
                     ↓
             Browser + lazy Plotly charts
```

The Databricks warehouse is the source of truth. The dashboard's generated
snapshot is a disposable, read-optimized serving layer, not a second database.
No Databricks credentials or live SQL calls are exposed to website visitors.

### Snapshot format (v2)

- The exporter queries only the current UTC hour through the next seven days
  from the latest forecast table. Historical data remains in Delta Lake.
- `docs/data/manifest.json` contains the snapshot time, ordered UTC forecast
  timestamps, city metadata, weather-label dictionary, and asset references.
- Map chunks contain up to eight forecast timestamps. Each frame is an array of
  `[cityIndex, temp, feels, rain, wind, weatherIndex, hazard]`. The city index
  refers to the ordered manifest city array; labels and coordinates are stored
  once instead of being repeated for every city-hour.
- Each city asset contains compact local hourly and daily forecasts:
  hourly `[localDate, localHour, temp]`; daily `[localDate, min, mean, max]`.
  A partially elapsed first day may have empty earlier hours.
- A small summary contains rankings, warehouse-computed forecast-error
  aggregates, daily pipeline-health counts and the error-watermark timestamp.
  Forecast reliability uses later forecast snapshots rather than observations.
- Every immutable asset has a content-hashed file name. The browser
  revalidates the manifest and uses its HTTP cache for the immutable files.
  Parsed map and city assets are held in bounded in-memory LRU caches.
- Only the selected map chunk is required on initial load. City data and the
  analytics charts are loaded as they come into view. Playback prefetches the
  next chunk near a boundary, and fast slider changes are debounced.
- The exporter stages a complete snapshot before replacing generated data;
  deployment happens only after export and tests succeed. If a previously
  opened tab references an old asset removed by a later deployment, reload the
  page to pick up the current manifest.

### Pipeline health

Ingested volume is a bar series, validation rate is a separate line on a
percentage axis, and validated/rejected counts are in the chart tooltip and
30-day KPIs. Rates are UTC-day record-count ratios, not batch reconciliation:
delayed processing can produce a rate above 100%, and the current UTC day can
be incomplete. No rate is shown when ingestion is zero.

Both temperature charts use the exact same fixed color scale (−30°C to 45°C),
so a color means the same absolute temperature in the map and heatmap.
Values beyond these bounds use the endpoint colors; exact values remain
available in hover details.

## Deploy

1. Copy the source files from this repository to your existing dashboard
   repository (preserve your Git history and GitHub secrets).
2. Keep the existing GitHub Actions secrets:
   `DATABRICKS_HOST`, `DATABRICKS_TOKEN`, `DATABRICKS_HTTP_PATH`.
3. Keep GitHub Pages configured for the GitHub Actions deployment source.
4. Commit and push the source changes. In **Actions → Refresh public dashboard**,
   choose **Run workflow**. The workflow runs tests, queries the warehouse,
   exports the v2 snapshot and publishes the complete `docs` directory.
   Do not commit generated `docs/data/` files; the workflow regenerates them.
   If the old generated JSON was tracked, remove it from Git tracking separately.
5. Open the published dashboard. In browser DevTools → Network, verify that
   `manifest.json` and one map chunk load first. Scroll to each section or
   change the selected city to observe lazy requests. Repeat visits can reuse
   cached immutable assets.

The exporter and frontend must be deployed together: the v2 frontend does not
read the old all-in-one `weather.json`.

### Refresh after the warehouse ETL completes

The existing 02:30 UTC daily schedule and manual trigger remain enabled.
The workflow also accepts a GitHub `repository_dispatch` event of type
`weather-pipeline-completed`. Once the upstream ETL is confirmed successful,
an authorized integration can send the event to the dashboard repository;
for example, from a suitably authenticated GitHub CLI:

```bash
gh api repos/Ritesh7766/open-meteo-dashboard/dispatches \
  --method POST -f event_type=weather-pipeline-completed
```

This is only a supported trigger; the upstream ETL has not been modified and
does not send this event yet. Use an authorized integration and keep its
credential server-side. Once the success-trigger is reliably wired up,
consider retaining the schedule as a fallback or removing it to avoid
duplicate queries/exports. No Databricks token belongs in the generated files.

The exporter still queries historical forecast errors to preserve existing
analytics semantics. If this becomes expensive as the Delta tables grow,
incrementally maintain a lead-time-level gold aggregate of
`count`, `sum_abs_error`, `sum_squared_error` and `sum_error`. Derive MAE, RMSE
and signed bias from those additive statistics, handling any corrections or
updates upstream. The dashboard should read that aggregate rather than scanning
the entire error fact table. This warehouse-side optimization is not included
because the dashboard archive does not contain the ETL project.

## Local checks

```bash
python -m unittest discover -s tests
node --check docs/dashboard.js
node --test tests/dashboard.test.cjs

# Optional: reproducible synthetic payload benchmark
python scripts/benchmark_snapshot.py
```

The tests verify snapshot layout, numeric serialization, chunk boundaries,
content-addressing, replacement of legacy generated data, empty data,
lazy requests, cache reuse, temperature scale consistency and health traces.
The frontend tests use a simulated DOM and Plotly; they are not a visual
browser test.

For a local refresh, install the connector with `pip install -r requirements.txt`,
set the same three Databricks connection environment variables privately, and
run `python scripts/export_dashboard_data.py`. Then serve the static dashboard
with `python -m http.server 8000 --directory docs`.

### Synthetic benchmark

At 1,050 synthetic cities × 168 hours (176,400 records), the original JSON
was **55.09 MiB** raw and **1.75 MiB** when gzip-compressed. The v2 initial weather
payload (manifest plus one map chunk) was **0.36 MiB** raw and **0.06 MiB**
gzip-compressed: a 99.3% raw reduction. This measures synthetic payload bytes,
not total page transfer or live wall-clock latency; Plotly, map geometry,
and subsequently requested assets are excluded. Real data and GitHub Pages'
HTTP compression/cache behavior will differ.

## Related project

[Meteorological Data Warehouse](https://github.com/Ritesh7766/open-meteo-etl-pipeline) — the upstream data engineering pipeline powering this dashboard.
