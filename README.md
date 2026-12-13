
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

A scheduled GitHub Actions workflow queries Databricks, exports analytical datasets as JSON and publishes an interactive Plotly.js dashboard through GitHub Pages.

Data is refreshed daily without a backend server or exposed database credentials.

Forecast reliability metrics use later forecast snapshots as references rather than observed weather measurements.

## Tech Stack

- **Frontend:** HTML, CSS, JavaScript, Plotly.js
- **Data Warehouse:** Databricks, Delta Lake
- **Data Export:** Python, Databricks SQL Connector
- **Automation & Hosting:** GitHub Actions, GitHub Pages

## Related Project

[Meteorological Data Warehouse](https://github.com/Ritesh7766/open-meteo-etl-pipeline) — the upstream data engineering pipeline powering this dashboard.
