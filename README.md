# Global Weather Intelligence

[![Deployment](https://github.com/Ritesh7766/open-meteo-dashboard/actions/workflows/refresh-dashboard.yml/badge.svg)](https://github.com/Ritesh7766/open-meteo-dashboard/actions/workflows/refresh-dashboard.yml)
[![Live Dashboard](https://img.shields.io/badge/Live_Dashboard-Explore-6366F1?logo=plotly&logoColor=white)](https://ritesh7766.github.io/open-meteo-dashboard/)

![Databricks](https://img.shields.io/badge/Databricks-FF3621?logo=databricks&logoColor=white)
![Delta Lake](https://img.shields.io/badge/Delta_Lake-003366)
![Python](https://img.shields.io/badge/Python-3776AB?logo=python&logoColor=white)
![SQL](https://img.shields.io/badge/SQL-4479A1)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=black)
![Plotly](https://img.shields.io/badge/Plotly-3F4F75?logo=plotly&logoColor=white)
![GitHub Actions](https://img.shields.io/badge/GitHub_Actions-2088FF?logo=githubactions&logoColor=white)
![GitHub Pages](https://img.shields.io/badge/GitHub_Pages-222222?logo=githubpages&logoColor=white)

An interactive global weather analytics dashboard powered by a meteorological data warehouse built on Databricks and Delta Lake.

## Features

- Interactive global weather map with hourly forecast playback.
- Seven-day city-level weather forecasts.
- Temperature heatmaps and daily temperature trends.
- Daily and weekly weather rankings.
- Forecast consistency analysis across prediction lead times.
- ETL pipeline monitoring and data quality metrics.
![Databricks](https://img.shields.io/badge/Databricks-FF3621?logo=databricks&logoColor=white)
![Delta Lake](https://img.shields.io/badge/Delta_Lake-003366)
![Python](https://img.shields.io/badge/Python-3776AB?logo=python&logoColor=white)
![SQL](https://img.shields.io/badge/SQL-4479A1)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?logo=javascript&logoColor=black)
![Plotly](https://img.shields.io/badge/Plotly-3F4F75?logo=plotly&logoColor=white)
![GitHub Actions](https://img.shields.io/badge/GitHub_Actions-2088FF?logo=githubactions&logoColor=white)
![GitHub Pages](https://img.shields.io/badge/GitHub_Pages-222222?logo=githubpages&logoColor=white)

An interactive global weather analytics dashboard powered by a meteorological data warehouse built on Databricks and Delta Lake.

## Features

- Interactive global weather map with hourly forecast playback.
- Seven-day city-level weather forecasts.
- Temperature heatmaps and daily temperature trends.
- Daily and weekly weather rankings.
- Forecast consistency analysis across prediction lead times.
- ETL pipeline monitoring and data quality metrics.

## Architecture

```text
        Open-Meteo API
               │
               ▼
        Databricks ETL
               │
               ▼
          Delta Lake
     Bronze → Silver → Gold
               │
               ▼
       Python Data Exporter
               │
               ▼
          JSON Assets
               │
               ▼
          GitHub Pages
               │
               ▼
        Plotly Dashboard
```

Data ingestion, transformation and analytical computations are handled by the upstream Databricks pipeline.

A scheduled GitHub Actions workflow exports data from the warehouse and publishes the dashboard to GitHub Pages. The dashboard refreshes daily and requires no dedicated backend server.

## Pipeline health

The health view uses the same compact, cached analytical summary as the rest of
the dashboard. Select 7, 14 or 30 UTC dates to inspect daily bronze ingestion,
silver validation and rejects. Leading dates before the first reported activity
in the exported history are trimmed, while subsequent zero-volume dates and the
partial snapshot date remain visible.

- **Classified** = validated + rejected.
- **Acceptance share** = validated / classified (undefined for zero outcomes).
- **Count difference** = ingested − classified. Both positive and negative
  differences remain visible; completed dates with differences are counted
  separately so they cannot cancel out in the net total.
- **Latest bronze fetch** is the newest fetch timestamp within the exported
  30-day history. **Watermark age** is evaluated at snapshot export time and
  applies only to the forecast-error pipeline, not overall job health.
- Date-based totals do not prove record-level reconciliation or ingestion
  completeness. Expected API record counts and run-level metrics are not
  available in this snapshot; these require upstream instrumentation.

The exporter computes the latest fetch timestamp in the existing grouped health
query (no separate database query or HTTP request). Older snapshots still render
with the new UI; the latest bronze fetch is shown as unavailable until a refresh.

## Related Project

[Meteorological Data Warehouse](https://github.com/Ritesh7766/open-meteo-etl-pipeline)

The upstream data engineering pipeline responsible for data ingestion, validation, geospatial mapping, incremental processing and analytical aggregations.