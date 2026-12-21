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

## Related Project

[Meteorological Data Warehouse](https://github.com/Ritesh7766/open-meteo-etl-pipeline)

The upstream data engineering pipeline responsible for data ingestion, validation, geospatial mapping, incremental processing and analytical aggregations.