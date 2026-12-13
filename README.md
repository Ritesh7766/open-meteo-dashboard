
# Global Weather Intelligence

[![Deployment](https://github.com/Ritesh7766/open-meteo-dashboard/actions/workflows/refresh-dashboard.yml/badge.svg)](https://github.com/Ritesh7766/open-meteo-dashboard/actions/workflows/refresh-dashboard.yml)
[![Live Dashboard](https://img.shields.io/badge/Live_Dashboard-Explore-6366F1?logo=plotly&logoColor=white)](https://ritesh7766.github.io/open-meteo-dashboard/)
![Databricks](https://img.shields.io/badge/Databricks-Lakehouse-FF3621?logo=databricks&logoColor=white)
![Plotly](https://img.shields.io/badge/Plotly.js-Visualizations-3F4F75?logo=plotly&logoColor=white)

An interactive weather analytics dashboard powered by a Databricks meteorological data warehouse.

## Features

- Interactive global weather map with animated forecast timelines.
- City-level temperature forecasts and hourly heatmaps.
- Weather-based city rankings.
- Forecast reliability analysis — MAE, RMSE and signed bias.
- ETL pipeline health and processing freshness.

## Architecture

```mermaid
flowchart LR
    A[Databricks Lakehouse] --> B[Python Exporter]
    B --> C[JSON Snapshot]
    C --> D[Plotly.js Dashboard]
    E[GitHub Actions] --> B
    D --> F[GitHub Pages]
```

Data is refreshed daily through GitHub Actions and served as static JSON. No backend server or client-side database credentials are required.

Forecast reliability metrics use later forecast snapshots as references rather than observed weather measurements.

## Tech Stack

- **Frontend:** HTML, CSS, JavaScript, Plotly.js
- **Data Warehouse:** Databricks, Delta Lake
- **Data Export:** Python, Databricks SQL Connector
- **CI/CD & Hosting:** GitHub Actions, GitHub Pages

## Related Project

[Meteorological Data Warehouse](https://github.com/Ritesh7766/open-meteo-etl-pipeline) — the upstream data engineering pipeline powering this dashboard.
