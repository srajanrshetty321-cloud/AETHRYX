# AETHRYX
### Your Voice. Earth's Intelligence.

**An Earth observation and trend-analysis platform concept built for NASA Space Apps Challenge 2026.**

> **Project status:** Source code and setup instructions are available in this repository. A public live-demo URL has not been added yet.

AETHRYX brings together Earth observation data, statistical analysis, anomaly monitoring, interactive visualization, and AI-assisted explanations in one platform.

## 🌍 Overview

AETHRYX is designed to help users explore environmental datasets, examine long-term patterns, identify unusual observations, and understand changes in Earth's systems. It connects data exploration with statistical methods and an AI-assisted science interface.

## ✨ Key Features

- **Mission Dashboard** — overview of environmental observations and saved investigations
- **Earth Explorer** — interactive globe and NASA imagery layers
- **Data Laboratory** — explore supported datasets and locations
- **Trend Detective** — statistical trend analysis
- **Anomaly Monitor** — identify unusual values and environmental extremes
- **AI Assistant & Voice Console** — interact through text and supported browser voice features
- **NASA Image Explorer** — search NASA's public image and video library
- **Reports & History** — revisit investigations and export reports
- **Settings & Diagnostics** — application preferences and service status

## 🛰️ Data Sources

The project is designed to work with NASA Earth science services, including:

- NASA POWER
- NASA GIBS
- NASA Earthdata / GES DISC dataset services
- NASA Image and Video Library

Some services or datasets may require credentials. Availability depends on the selected dataset and configured access.

## 🧪 Statistical Analysis

The application includes statistical methods for exploring trends and anomalies, such as:

- Ordinary Least Squares regression
- Mann-Kendall trend testing
- Sen's slope estimation
- Z-score and IQR-based anomaly checks
- Moving-average comparisons

Results should be interpreted in the context of dataset coverage, uncertainty, and methodology; they are not a substitute for expert climate or environmental assessment.

## 🛠️ Technology Stack

- React 19 and TypeScript
- Tailwind CSS
- Three.js
- Node.js and Express
- SQLite
- Google Gemini API integration
- Zod validation
- jsPDF report generation

## 📸 Screenshots

The repository contains a `screenshots/` folder for application images. Add or update screenshots there and link them in this section as the interface evolves.

## ⚙️ Getting Started

### Prerequisites

- Node.js 22 or later
- npm
- Gemini API key (optional, for AI features)
- NASA Earthdata credentials (optional, for selected restricted datasets)

### 1. Clone the repository

```bash
git clone https://github.com/srajanrshetty321-cloud/AETHRYX.git
cd AETHRYX
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Copy the example file:

```bash
cp .env.example .env
```

Add the values required for the services you intend to use. The example environment file documents the supported variable names:

```env
GEMINI_API_KEY=
EARTHDATA_TOKEN=
SESSION_SECRET=
DB_PATH=./data/aethryx.db
APP_URL=http://localhost:3000
```

Do not commit your real `.env` file or API credentials.

### 4. Run in development

```bash
npm run dev
```

Open `http://localhost:3000` in your browser.

### 5. Build and test

```bash
npm run build
npm run lint
npm test
```

### Available scripts

| Command | Description |
|---|---|
| `npm run dev` | Start the development server |
| `npm run build` | Build the frontend and production server |
| `npm start` | Start the production server |
| `npm run lint` | Run TypeScript checks |
| `npm test` | Run automated tests |

## 🔐 Security and Responsible Use

- Keep API keys and access tokens in environment variables.
- Use a strong, unique session secret outside local development.
- Do not upload private credentials or real user data.
- Check NASA dataset access requirements before relying on a source.
- Treat generated explanations as assistance, and verify scientific conclusions against original data and documentation.

## 🎯 Project Goal

AETHRYX aims to make Earth-system data exploration more approachable by combining public observations, analytical methods, visualization, and AI-assisted interpretation.

## 🌎 Official Resources

- [NASA](https://www.nasa.gov/)
- [NASA Earthdata](https://www.earthdata.nasa.gov/)
- [NASA POWER](https://power.larc.nasa.gov/)
- [NASA GIBS](https://www.earthdata.nasa.gov/data/tools/gibs)
- [NASA Image and Video Library](https://images.nasa.gov/)
- [NASA Space Apps Challenge](https://www.spaceappschallenge.org/)

## 👨‍💻 Project Information

| Detail | Description |
|---|---|
| Project | AETHRYX |
| Tagline | Your Voice. Earth's Intelligence. |
| Challenge | NASA Space Apps Challenge 2026 |
| Domain | Earth Observation, Data Science, AI |
| Repository | [GitHub](https://github.com/srajanrshetty321-cloud/AETHRYX) |

---

**AETHRYX — Exploring Earth. Detecting Trends. Understanding Our Planet.**
