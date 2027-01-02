# ResQAI

**AI-assisted disaster image classification and hazard-aware route comparison.**

![Python 3.11](https://img.shields.io/badge/Python-3.11-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/API-FastAPI-009688?logo=fastapi&logoColor=white)
![PyTorch](https://img.shields.io/badge/ML-PyTorch-EE4C2C?logo=pytorch&logoColor=white)
![Vanilla JavaScript](https://img.shields.io/badge/Frontend-Vanilla%20JS-F7DF1E?logo=javascript&logoColor=222)
![Leaflet](https://img.shields.io/badge/Maps-Leaflet-199900?logo=leaflet&logoColor=white)

ResQAI combines a five-class disaster image classifier with an interactive route-planning workspace. Route scores use provider routes and **manually entered hazards**; the application does not provide a live disaster feed or guarantee real-world safety.

## Quick start

From the project root, run the launcher in PowerShell:

```powershell
.\start_resqai.ps1
```

If your execution policy blocks scripts, run this one-time command without changing the system-wide policy:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\start_resqai.ps1
```

The launcher requires Python 3.11 with the packages in [`disaster_classification_model/requirements.txt`](disaster_classification_model/requirements.txt) available. It checks installed dependencies but does not install them. To choose an existing interpreter, set `RESQAI_PYTHON` to its executable before launch.

Open the frontend at **http://127.0.0.1:5500/**. The classifier API runs at **http://127.0.0.1:8000/** (`/health` and `/ready`). Keep the PowerShell window open; press **Ctrl+C** there to stop the services started by the launcher.

## What it does

| Capability | Details |
| --- | --- |
| Image classification | EfficientNet-B0 predicts earthquake, fire, flood, landslide, or normal from an uploaded image. Predictions may require review. |
| Route alternatives | Geocodes start and destination, then displays road routes, distance and estimated duration from public providers. |
| Hazard-aware comparison | Scores candidate routes against manually marked hazard exposure and impassable zones. Scores are estimates, not probabilities. |
| Map tools | Mark blocked-road segments and point, circle, or polygon disaster zones. Disaster zones persist in browser storage. |
| Display preferences | Dark and light themes persist in browser storage. |

## Architecture

```mermaid
flowchart LR
  U[User browser] --> FE[Vanilla JS frontend]
  FE --> MAP[Leaflet map and route services]
  FE --> STORE[(Browser storage<br/>theme and disaster zones)]
  MAP --> NOM[Nominatim geocoding]
  MAP --> OSRM[OSRM route alternatives]
  MAP --> OSM[OpenStreetMap tiles]
  FE -->|POST image /api/classify| API[FastAPI classifier API]
  API --> INF[EfficientNet-B0 inference]
  INF --> CKPT[(Trained checkpoint)]
```

The route planner filters and ranks provider routes using the hazards entered by the user. It does not receive live disaster or closure data.

## Tests and limitations

Run the tests from each project directory:

```powershell
cd .\resqai-frontend
npm test

cd ..\disaster_classification_model
python -B -m unittest discover -s tests -v

cd ..\resqai-routing
npm test
```

In this check, the unified frontend suite passed **47 tests** and the retained React/Vite route suite passed **26 tests**. See the [classifier guide](disaster_classification_model/README.md) and [legacy route guide](resqai-routing/README.md) for their project details.

Geocoding, route alternatives, and map tiles depend on public services and internet access. Route duration is not live traffic. Classifier output is not confirmation of a real-world disaster. Route scores are algorithmic estimates and do not guarantee safety. See the [frontend guide](resqai-frontend/README.md) for component-specific instructions.

