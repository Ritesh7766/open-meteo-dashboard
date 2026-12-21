# Global Weather Intelligence

[![Deployment](https://github.com/Ritesh7766/open-meteo-dashboard/actions/workflows/refresh-dashboard.yml/badge.svg)](https://github.com/Ritesh7766/open-meteo-dashboard/actions/workflows/refresh-dashboard.yml)
[![Live Dashboard](https://img.shields.io/badge/Live_Dashboard-Explore-6366F1)](https://ritesh7766.github.io/open-meteo-dashboard/)

An interactive global weather analytics dashboard powered by a meteorological data warehouse built on Databricks and Delta Lake.

## Features

- Interactive global weather map with hourly forecast playback.
- Seven-day city-level weather forecasts.
- Temperature heatmaps and daily temperature trends.
- Daily and weekly weather rankings.
- Forecast reliability analysis across prediction lead times.
- ETL pipeline monitoring and data quality metrics.

## Architecture

```mermaid
flowchart TD
    A[Open-Meteo API] --> B[Databricks ETL Pipeline]
    B --> C[Delta Lake]
    C --> D[Python Data Exporter]
    D --> E[JSON Data Assets]
    E --> F[Interactive Dashboard]
    G[GitHub Actions] --> D
```

Data ingestion, transformation and analytical computations are handled by the upstream Databricks pipeline.

A scheduled GitHub Actions workflow exports data from the warehouse and publishes the dashboard to GitHub Pages. The dashboard is refreshed daily and requires no dedicated backend server.

## Tech Stack

- **Data Warehouse:** Databricks, Delta Lake, SQL
- **Data Export:** Python, Databricks SQL Connector
- **Visualization:** JavaScript, Plotly.js
- **Deployment:** GitHub Actions, GitHub Pages

## Related Project

[Meteorological Data Warehouse](https://github.com/Ritesh7766/open-meteo-etl-pipeline)

The upstream data engineering pipeline responsible for data ingestion, validation, geospatial mapping, incremental processing and analytical aggregations.