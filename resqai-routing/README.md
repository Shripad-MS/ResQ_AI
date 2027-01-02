# ResQAI — Emergency Route Optimization

A React + TypeScript route planning demo. Users enter a rescue centre and an affected location, then see an OpenStreetMap map with a drivable route, distance, travel estimate, and any alternative routes returned by the routing service.

## Run locally

```sh
npm install
npm run dev
```

Open the local URL printed by Vite. `npm run build` runs TypeScript project checks and creates the production bundle. No API key or `.env` file is required for this demo.

Run the automated unit tests with `npm test` (Node.js 22.6 or later is needed for built-in TypeScript stripping).

## Providers and limitations

- Map tiles and geocoding use OpenStreetMap data. Geocoding uses the public Nominatim endpoint, only after the user submits the form. The app spaces its two lookups by at least 1.1 seconds and does not autocomplete. Nominatim is a capacity-limited community service with a maximum of one request per second per application; use is intended for low-volume demonstrations. See the [Nominatim usage policy](https://operations.osmfoundation.org/policies/nominatim/).
- Routes use the public OSRM demo server. It may return alternatives, but has no uptime or route quality guarantees and is not intended as a dependable production service. Keep requests low volume; see the [OSRM API documentation](https://project-osrm.org/docs/v5.5.1/api/) and [demo server notes](https://github.com/Project-OSRM/osrm-backend/wiki/Demo-server).
- Blocked roads are drawn as user-marked straight segments between two map clicks. OSRM's HTTP route API supports exclusions by configured road class, but not arbitrary user-drawn road segments. ResQAI requests OSRM's actual route alternatives and filters out any candidate whose returned geometry crosses or comes within 15 m of a marked segment. Only remaining provider routes are displayed. If all candidates are filtered out, the app reports that it has no qualifying option instead of showing a route through the marked segment. See the [OSRM route API options](https://project-osrm.org/docs/v26.5.0/http#route-service).
- This is candidate filtering, not a network-wide custom route search: OSRM may return only a few alternatives, so the app can report no qualifying route even when another detour exists. The 15 m corridor can also exclude a nearby parallel road in dense areas. A segment is only the line the user draws; it is not snapped to an OSM road identifier or validated against field conditions. Adding or removing a segment recalculates from the current geocoded endpoints.
- OpenStreetMap attribution is displayed on the map. OSRM supplies road-based estimates from map data; these are not live traffic ETAs.
- The public services are called by the browser, so this version has no private credential to protect. Before public or operational deployment, select providers and hosting appropriate to expected traffic, configure provider URLs through a server-side proxy, and review their terms.
- Route output has not been checked against any closures, hazards, or current conditions beyond the segments entered by the user, and must not be treated as guaranteed safe.

## Structure

- `src/components/MapView.tsx` renders Leaflet tiles, route geometry, endpoint markers, and map fitting.
- `src/services/geocodingService.ts` handles explicit Nominatim searches and rate spacing.
- `src/services/routingService.ts` validates and converts OSRM results.
- `src/types/routing.ts` defines shared route and location types.
- `src/App.tsx` manages route planning, states, and the summary UI.

No credentials are currently required. `.env.example` is included as a placeholder for a future provider proxy; do not put private API keys in `VITE_*` variables because those are exposed in browser code.
