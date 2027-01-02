# ResQAI unified frontend

Static HTML, CSS, vanilla JavaScript ES modules, and Leaflet. No React, Vite, or runtime npm packages are needed for this frontend. The original `resqai-routing/` app and its tests remain unchanged.

## Run locally

Serve this directory over HTTP so browser ES modules and Leaflet can load:

```powershell
cd C:\Users\anand\Downloads\ResQAI\resqai-frontend
python -m http.server 5500 --bind 127.0.0.1
```

Open <http://127.0.0.1:5500>. Use `127.0.0.1` consistently: `http://localhost:5500` is a different browser origin and is not currently on the API CORS allowlist. Leaflet, map tiles, geocoding, and routing use public hosts, so those features need internet access.

To run the independent service tests:

```powershell
cd C:\Users\anand\Downloads\ResQAI\resqai-frontend
node --test tests/*.test.mjs
```

## Classifier API

Start the existing service separately from the classifier project directory:

```powershell
cd C:\Users\anand\Downloads\ResQAI\disaster_classification_model
python -m uvicorn api.main:app --host 127.0.0.1 --port 8000
```

The browser submits multipart field `file` to `http://127.0.0.1:8000/api/classify`. The FastAPI app allows the exact origin `http://127.0.0.1:5500` for POST requests. `http://localhost:5500` is not allowed; launch and open the frontend with the documented `127.0.0.1` address. A fetch rejection seen by browser JavaScript can mean either an unavailable server or a browser CORS/network block; those cases cannot reliably be distinguished from the frontend alone. HTTP validation errors and HTTP 503 model/inference failures are reported separately, and no prediction is displayed unless the response conforms to the API contract.

## Current stage boundary

The page includes image upload/preview/result rendering, a Leaflet map, and route planning. Submitting two locations geocodes them, requests OSRM route candidates (and waypoint detours when needed), filters user-marked blocked roads, scores manually entered disaster zones, and displays candidate cards and actual route geometries. Selecting a card or route line synchronizes the selected route. After editing marked hazards, calculate routes again to refresh eligibility, scores, and recommendations.

Blocked roads are stored for the current page session. Disaster zones are stored in browser localStorage and restored on reload. Both are manual marks; they are not live disaster intelligence or detected closures. Browser interaction still requires manual verification.

## Map tools

- **Blocked road:** choose the tool, click two endpoints on the map, then finish and save. The segment is user-marked; candidate routes crossing or within the existing 15 m corridor are filtered by the route service. Remove it from the marked-items list.
- **Disaster zone:** choose Point, Circle, or Polygon, set hazard type and severity, optionally mark it impassable, then start the tool. Click once for a point or circle, or click at least three polygon vertices; finish and save. Points use the existing 250 m default impact radius. Circles use the entered radius. Saved zones persist in localStorage. Click a zone on the map to highlight it; remove it from the marked-items list.
- After saving or removing a mark, calculate the route again. The existing route service recalculates exposure, eligibility, rankings, and recommendation; the UI does not duplicate its scoring algorithm.
