# AETHRYX
### Your Voice. Earth's Intelligence.

<p align="center">

🚀 **LIVE DEPLOYMENT**

### [🌍 OPEN AETHRYX — LIVE DEMO](YOUR_LIVE_DEPLOYMENT_URL)

</p>

**A global NASA Earth observation, statistical trend detection, anomaly monitoring, and voice-first AI science platform.**

Built for **NASA Space Apps Challenge 2026 – Be An Earth System Trend Detective!**

---

## 🌍 Overview

**AETHRYX** is an intelligent Earth science platform that connects directly to official NASA Earth observation services to analyze environmental changes across the planet.

It retrieves multi-decadal environmental time series, performs statistical trend analysis, detects unusual climate events, displays NASA satellite imagery on an interactive 3D Earth globe, and generates evidence-grounded scientific interpretations.

AETHRYX combines NASA Earth science data, statistical analysis, interactive visualization, and AI-powered assistance in one platform.

---

## ✨ Key Features

- 🌍 **Mission Dashboard** – View environmental telemetry, NASA data connections, and saved investigations.
- 🛰️ **3D Earth Explorer** – Explore Earth using NASA GIBS satellite imagery.
- 📊 **Data Laboratory** – Select NASA datasets, locations, and environmental parameters.
- 📈 **Trend Detective** – Analyze environmental trends using statistical methods.
- ⚠️ **Anomaly Monitor** – Identify unusual environmental events and climate extremes.
- 🎙️ **AI Assistant & Voice Console** – Interact with the scientific assistant using voice and text.
- 🔭 **NASA Image Explorer** – Search NASA's official image and video library.
- 📑 **Reports & History** – Save investigations and export scientific reports.
- ⚙️ **Settings & Diagnostics** – Manage preferences, credentials, and application health.

---

## 📸 Screenshots

### 1. Mission Dashboard

Live telemetry overview featuring the interactive 3D NASA GIBS globe, regional NASA POWER observations, dataset connector status checks, and saved investigations.

![Mission Dashboard](screenshots/01-dashboard.png)

### 2. Earth Explorer

Interactive 3D Earth globe built with Three.js and NASA GIBS imagery layers, including Blue Marble Next Generation, MODIS Terra Reflectance, MODIS NDVI, GPM IMERG Precipitation, and AIRS Surface Air Temperature.

![Earth Explorer](screenshots/02-earth-explorer.png)

### 3. Data Laboratory

Configure global targets, select NASA datasets, compare environmental observations across regions, and inspect dataset provenance metadata.

![Data Laboratory](screenshots/03-data-laboratory.png)

### 4. Trend Detective

Perform statistical trend analysis using Ordinary Least Squares regression, Mann-Kendall tests, Seasonal Mann-Kendall tests, Sen's slope estimation, lag-1 autocorrelation, and confidence intervals.

![Trend Detective](screenshots/04-trend-detective.png)

### 5. Anomaly Monitor

Detect and inspect environmental extremes using Seasonal Deviation, Z-Score, IQR, and Moving Average methods with adjustable thresholds.

![Anomaly Monitor](screenshots/05-anomaly-monitor.png)

### 6. AI Assistant & Voice Console

Voice-enabled scientific assistant using Web Speech recognition, speech synthesis, and server-side Gemini reasoning with evidence-grounded fallback.

![AI Assistant](screenshots/06-ai-assistant.png)

### 7. NASA Image Explorer

Search NASA's official Image and Video Library for satellite imagery and Earth observation photography.

![NASA Image Explorer](screenshots/07-nasa-images.png)

### 8. Reports & History

Access saved investigations, geographic bookmarks, AI conversations, and exportable scientific reports in PDF, HTML, and CSV formats.

![Reports and History](screenshots/08-reports-history.png)

### 9. Settings & Health Diagnostics

Manage investigator authentication, optional encrypted NASA Earthdata credentials, application preferences, and system diagnostics.

![Settings](screenshots/09-settings.png)

---

## 🛰️ Supported NASA Data Sources

| Dataset ID | Product / Source | Access |
|---|---|---|
| NASA-POWER | NASA LaRC POWER | Public REST API |
| MERRA2 | NASA GES DISC | CMR metadata and Earthdata authentication for OPeNDAP |
| GPM-IMERG | NASA GES DISC | CMR metadata and Earthdata authentication |
| MODIS | NASA LP DAAC | CMR metadata and Earthdata authentication |
| AIRS | NASA GES DISC / JPL | CMR metadata and Earthdata authentication |
| OMI | NASA GES DISC / KNMI | CMR metadata and Earthdata authentication |
| GLDAS | NASA GES DISC | CMR metadata and Earthdata authentication |
| NASA GIBS | Global Imagery Browse Services | Public live imagery |
| NASA Images | NASA Image and Video Library | Public API |

---

## 🛠️ Technology Stack

### Frontend
- React 19
- TypeScript
- Tailwind CSS v4
- Three.js
- Lucide Icons
- Custom SVG Scientific Charts

### Backend
- Node.js 22
- Express 4
- Zod Validation
- SQLite (WAL Mode)
- jsPDF

### AI Integration
- Google Gemini API
- `@google/genai`
- Evidence-grounded deterministic fallback

---

## ⚙️ Getting Started

### Prerequisites

- Node.js 22 or later
- npm
- Google Gemini API key (optional)
- NASA Earthdata Login token (optional)

### 1. Clone the Repository

```bash
git clone YOUR_GITHUB_REPOSITORY_URL
```

### 2. Open the Project

```bash
cd AETHRYX
```

### 3. Install Dependencies

```bash
npm install
```

### 4. Configure Environment Variables

Copy the example environment file:

```bash
cp .env.example .env
```

Configure the following variables in `.env`:

```env
GEMINI_API_KEY=
EARTHDATA_TOKEN=
SESSION_SECRET=
DB_PATH=./data/aethryx.db
APP_URL=http://localhost:3000
```

### 5. Start Development Server

```bash
npm run dev
```

### 6. Open in Browser

```text
http://localhost:3000
```

---

## 📜 Available Scripts

| Command | Description |
|---|---|
| `npm run dev` | Start Express and Vite development server |
| `npm run build` | Build frontend and backend |
| `npm start` | Start production server |
| `npm run lint` | Run TypeScript type checking |
| `npm test` | Run statistical engine and HTTP integration tests |

---

## 🔐 Security

- HTTP-only signed sessions.
- Optional AES-256-GCM encrypted NASA Earthdata token storage.
- Server-side Gemini API integration.
- Environment-based secret management.
- Input validation using Zod.

**Important:** Never upload `.env` files, API keys, access tokens, or private database files to GitHub.

---

## 🎯 Project Goal

AETHRYX aims to make Earth system trend detection more accessible by combining official NASA observations, statistical methods, interactive Earth visualization, and AI-assisted scientific interpretation.

The platform helps users explore environmental changes, identify significant trends, investigate anomalies, and understand Earth's changing systems.

---

## 👨‍💻 Project Information

| Detail | Description |
|---|---|
| Project Name | AETHRYX |
| Tagline | Your Voice. Earth's Intelligence. |
| Challenge | NASA Space Apps Challenge 2026 |
| Challenge Theme | Be An Earth System Trend Detective! |
| Domain | Earth Observation, AI, Data Science |
| Frontend | React, TypeScript, Tailwind CSS |
| Backend | Node.js, Express |
| Database | SQLite |

---

## 🌎 Official Resources

- [NASA Official Website](https://www.nasa.gov/)
- [NASA Earthdata](https://www.earthdata.nasa.gov/)
- [NASA POWER](https://power.larc.nasa.gov/)
- [NASA GIBS](https://www.earthdata.nasa.gov/data/tools/gibs)
- [NASA Image and Video Library](https://images.nasa.gov/)
- [NASA Space Apps Challenge](https://www.spaceappschallenge.org/)

---

## 📄 License

Add an appropriate open-source license before distributing the project.

---

### AETHRYX
**Your Voice. Earth's Intelligence.**

*Exploring Earth. Detecting Trends. Understanding Our Planet.*
