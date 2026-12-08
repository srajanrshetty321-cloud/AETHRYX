# AETHRYX

> **Your Voice. Earth's Intelligence.**  
> A global NASA Earth observation, statistical trend detection, anomaly monitoring, and voice-first AI science platform built for **NASA Space Apps Challenge 2026 — Be An Earth System Trend Detective!**

---

## Overview

**AETHRYX** connects directly to official NASA Earth science services to retrieve multi-decadal environmental time series anywhere on Earth, run non-parametric and parametric statistical trend tests, flag anomalous climate events, render live NASA GIBS satellite imagery on an interactive 3D globe, and generate evidence-grounded scientific interpretations and exportable dossiers.

---

## Screenshots

### 1. Mission Dashboard
Live telemetry overview featuring the interactive 3D NASA GIBS globe, regional NASA POWER observations, dataset connector status checks, and saved investigations.

![Mission Dashboard](screenshots/01-dashboard.png)

### 2. Earth Explorer
Interactive 3D Earth globe built with Three.js and NASA GIBS imagery layers (Blue Marble Next Generation, MODIS Terra Reflectance, MODIS NDVI, GPM IMERG Precipitation, AIRS Surface Air Temperature) with coordinate picking, custom bounding boxes, and polygon selection.

![Earth Explorer](screenshots/02-earth-explorer.png)

### 3. Data Laboratory
Configure global targets (city, coordinates, bounding box, or preset biomes), select NASA datasets (`NASA-POWER`, `MERRA2`, `GPM-IMERG`, `MODIS`, `AIRS`, `OMI`, `GLDAS`), toggle between **Live NASA Data** and **Demo Mode**, compare two global regions side-by-side, and inspect dataset provenance metadata.

![Data Laboratory](screenshots/03-data-laboratory.png)

### 4. Trend Detective
Full statistical trend diagnostics combining **Ordinary Least Squares (OLS) regression** with 95% confidence intervals, **Mann-Kendall** and **Seasonal Mann-Kendall** rank tests, **Sen's slope** estimation, lag-1 autocorrelation, forecast holdout overlays, and one-click PDF/SVG export.

![Trend Detective](screenshots/04-trend-detective.png)

### 5. Anomaly Monitor
Detect and inspect environmental extremes using configurable **Seasonal Deviation**, **Z-Score**, **IQR**, and **Moving Average** methods with adjustable $\sigma$ thresholds and severity breakdowns.

![Anomaly Monitor](screenshots/05-anomaly-monitor.png)

### 6. AI Assistant & Voice Console
Voice-first scientific assistant using Web Speech recognition and speech synthesis alongside server-side Gemini reasoning (with deterministic evidence-grounded fallback) strictly tied to the active dataset, provenance, and statistical results.

![AI Assistant](screenshots/06-ai-assistant.png)

### 7. NASA Image Explorer
Live search across the official NASA Image and Video Library (`images-api.nasa.gov`) for satellite imagery and Earth observation photography.

![NASA Image Explorer](screenshots/07-nasa-images.png)

### 8. Reports & History
Browse persisted trend investigations, saved geographic bookmarks, and AI conversation threads stored in SQLite, and export scientific reports in **PDF**, **HTML**, or **CSV** format.

![Reports and History](screenshots/08-reports-history.png)

### 9. Settings & Health Diagnostics
Investigator authentication (HTTP-only signed sessions), optional AES-256-GCM encrypted NASA Earthdata Bearer Token management, default mode/aggregation preferences, and live database & Gemini status diagnostics.

![Settings](screenshots/09-settings.png)

---

## Supported NASA Data Sources

| Dataset ID | Product / Source | Access |
|---|---|---|
| `NASA-POWER` | NASA LaRC POWER (`POWER_SYN1deg_MERRA2_v2.10.3`) | Public REST API (no token required) |
| `MERRA2` | NASA GES DISC (`M2TMNXSLV.5.12.4`) | CMR metadata live + Earthdata token for OPeNDAP |
| `GPM-IMERG` | NASA GES DISC (`GPM_3IMERGM.07`) | CMR metadata live + Earthdata token |
| `MODIS` | NASA LP DAAC (`MOD13Q1.061` / `MOD11A2.061`) | CMR metadata live + Earthdata token |
| `AIRS` | NASA GES DISC / JPL (`AIRS3STM.7.0`) | CMR metadata live + Earthdata token |
| `OMI` | NASA GES DISC / KNMI (`OMDOAO3e.003` / `OMNO2d.003`) | CMR metadata live + Earthdata token |
| `GLDAS` | NASA GES DISC (`GLDAS_NOAH025_M.2.1`) | CMR metadata live + Earthdata token |
| `NASA GIBS` | Global Imagery Browse Services WMTS/WMS | Public live globe textures |
| `NASA Images` | `images-api.nasa.gov` | Public live media archive |

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Three.js (`EarthGlobe3D`), Lucide icons, custom SVG scientific charts
- **Backend:** Node.js 22, Express 4, Zod validation, `node:sqlite` (WAL mode), jsPDF report generator
- **AI Integration:** `@google/genai` (server-side only) with deterministic scientific fallback

---

## Getting Started

### Prerequisites

- **Node.js 22+** (uses built-in `node:sqlite`)
- **npm**

### Installation & Development

```bash
npm install
cp .env.example .env
npm run dev
```

The application runs on `http://localhost:3000`.

### Environment Variables

See `.env.example`:

- `GEMINI_API_KEY` — Optional server-side Gemini API key for live AI scientific explanations (deterministic evidence-grounded fallback activates automatically if unset).
- `EARTHDATA_TOKEN` — Optional NASA Earthdata Login Bearer Token for authenticated OPeNDAP datasets.
- `SESSION_SECRET` — Secret used for session signing and AES-256-GCM credential encryption.
- `DB_PATH` — Optional custom SQLite database file path (defaults to `./data/aethryx.db`).
- `APP_URL` — Optional allowed origin URL for CORS.

### Scripts

| Script | Description |
|---|---|
| `npm run dev` | Start Express + Vite dev server on port 3000 |
| `npm run build` | Build frontend (`dist/`) and bundle server (`dist-server/server.mjs`) |
| `npm start` | Run production server (`NODE_ENV=production node dist-server/server.mjs`) |
| `npm run lint` | Run TypeScript type checking (`tsc --noEmit`) |
| `npm test` | Run statistical engine and HTTP integration tests (`tsx --test tests/*.test.ts`) |
