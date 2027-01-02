# ResQAI Project Audit

**Scope:** Read-only inspection of the two modules in the parent directory. This report is based on source and configuration files present on 22 October 2026. No files were copied, moved, deleted, installed, or modified during inspection; this report is the requested new deliverable. Tests were not run.

## 1. Executive summary

The parent directory contains two independent projects and no shared application layer:

- `disaster_classification_model` is a Python/PyTorch EfficientNet-B0 image classifier with a Streamlit demo and CLI scripts. Its 16,365,413-byte checkpoint exists at the module root. However, the code's default checkpoint path points to a missing `models/` subdirectory, and the README incorrectly describes this module as code-only with no weights. Inference should fail on the default configuration unless `DISASTER_MODEL_PATH` points to the existing file.
- `resqai-routing` is a browser-only React 19, TypeScript, Vite and Leaflet application. It calls public Nominatim and OSRM services directly. It has no Node API server, Python API, database, or shared integration code. It includes more than simple route display: marked-road candidate filtering, manual disaster-zone mapping, severity-weighted route assessment, route ranking, local persistence of zones, and waypoint-detour fallback.
- The route planner has six Node built-in tests covering planning/risk/blocked-road/validation/request-sequence/provider-error logic. The classifier has a single-image CLI but no automated test suite or API endpoint.
- A vanilla frontend can retain Leaflet and the route planning algorithms, while replacing React components/state and the Vite build. A Python API can wrap the existing `predict_image` function. A Node backend is not required for local integration but is advisable as a same-origin proxy for public geocoding/routing providers, deployment controls, and service coordination.

**Recommended first implementation task:** Fix and verify the classifier checkpoint path/configuration as a narrowly scoped prerequisite. The existing weights must remain unchanged. This resolves a known blocker before API integration and establishes a reproducible inference baseline.

## 2. Actual project structure

`node_modules/` and `dist/` are present under `resqai-routing`; their generated contents are summarized rather than expanded. Python bytecode cache files are present under `src/classification/__pycache__/`.

```text
ResQAI/
├── PROJECT_AUDIT.md                         # this audit
├── disaster_classification_model/           # Python classifier module
│   ├── efficientnet_b0_five_class_candidate.pth  # checkpoint (16,365,413 bytes)
│   ├── README.md
│   ├── requirements.txt
│   ├── dashboard/
│   │   └── image_dashboard.py                # Streamlit interface
│   ├── scripts/
│   │   ├── train_five_class.py                # training only; do not run for integration
│   │   ├── evaluate_five_class.py             # dataset evaluation
│   │   └── test_single_image.py               # single image CLI inference
│   └── src/classification/
│       ├── __init__.py
│       ├── config.py                          # dataset/checkpoint paths
│       ├── inference.py                       # model loading, transforms, prediction
│       └── __pycache__/                       # generated Python bytecode
└── resqai-routing/                            # React/Vite route-planning module
    ├── package.json / package-lock.json       # scripts and locked JS dependencies
    ├── index.html                             # Vite entry shell
    ├── vite.config.ts                         # React plugin
    ├── tsconfig*.json / .oxlintrc.json        # TS/lint config
    ├── .env.example / .gitignore
    ├── README.md
    ├── public/{favicon.svg,icons.svg}
    ├── src/
    │   ├── main.tsx, App.tsx                  # React bootstrap and app/UI state
    │   ├── App.css, index.css                 # application styling
    │   ├── components/MapView.tsx              # Leaflet React map
    │   ├── services/                           # service calls and planning logic
    │   ├── types/routing.ts                    # shared data types/validation
    │   └── assets/{hero.png,react.svg,vite.svg}
    ├── tests/                                  # six Node test files
    ├── node_modules/                           # installed dependencies/cache
    └── dist/                                   # generated Vite build output
```

The classification module begins and ends at `disaster_classification_model/`; the route project begins and ends at `resqai-routing/`. No shared root package, Python environment, API, or integration files were found. Each project has its own dependency/configuration files. The route project has no installed `express`, `fastify`, or other backend dependency in its manifest.

## 3. Image-classification module

### Verified implementation

- **Architecture and labels:** `src/classification/inference.py` constructs torchvision `efficientnet_b0(weights=None)`, changes the last classifier layer to five outputs, and expects class order `earthquake`, `fire`, `flood`, `landslide`, `normal`.
- **Preprocessing:** convert to RGB; resize shorter edge to 256; center-crop 224×224; tensor conversion; ImageNet mean/std normalization. Inference uses `torch.inference_mode()` and selects CUDA when available, otherwise CPU.
- **Checkpoint:** `disaster_classification_model/efficientnet_b0_five_class_candidate.pth` exists (16,365,413 bytes). Loading expects a checkpoint dictionary with `model_state_dict`; the file was not deserialized during this read-only audit, so its internal keys and compatibility remain unverified.
- **Path defect:** `config.py` defaults to `PROJECT_ROOT/models/efficientnet_b0_five_class_candidate.pth`. That file is not present. The root-level checkpoint is therefore not picked up automatically. Set `DISASTER_MODEL_PATH` to the actual file or reconcile the path before running inference. The README says weights are not included and describes the same absent `models/` location, which conflicts with the observed tree.
- **Inference entry points:** `scripts/test_single_image.py` invokes `predict_image(filepath)`. `dashboard/image_dashboard.py` imports `predict_image`, `DEVICE` and `CLASS_NAMES`; the Streamlit upload is read into a PIL RGB image and passed to `predict_image(image)`.
- **Prediction output:** predicted label, top confidence, per-class softmax values, device, and `requires_review` when confidence is below 0.70. Confidence is not calibrated risk.
- **Dashboard behavior:** accepts jpg/jpeg/png/webp, previews dimensions and image, shows class probabilities and manual-review/safety messaging. It catches inference exceptions and displays them in the UI.

### Dependencies and API readiness

`requirements.txt` lists `torch`, `torchvision`, `pillow`, `streamlit`, `pandas`, and `scikit-learn`. For inference alone, the direct imports indicate `torch`, compatible `torchvision`, and `pillow` are required; Streamlit, pandas and scikit-learn are for the dashboard/evaluation path, not core inference. No versions are pinned, so runtime reproducibility and CPU/CUDA compatibility are not guaranteed by this file.

The reusable inference API is `src.classification.inference.predict_image`. An HTTP API does not exist. A thin Python service could call this function without changing the model architecture or retraining. It needs `config.py`, `inference.py`, package `__init__.py`, the checkpoint, and Python dependencies. It should validate upload size and actual decodable image type, handle corrupt images and missing/incompatible weights, load the model once per process, return JSON prediction fields, and avoid returning server filesystem paths. No separate class map or preprocessing config file is used; both are hard-coded in inference. Dataset folders are absent. Missing default-path weights are not missing from the parent module, but the expected path is absent; environment override resolves it without moving the checkpoint.

## 4. Route-optimization module

### End-to-end flow

1. `App.tsx` accepts rescue-centre/start and affected-location/destination text. Submission validates both fields and starts a request sequence so stale asynchronous responses are discarded.
2. `geocodingService.ts` queries Nominatim `/search` for one result. It validates coordinates and provides user-facing errors. The application waits 1.1 seconds between the two geocoding queries; there is no autocomplete.
3. `routingService.ts` calls OSRM's public driving route endpoint with full GeoJSON geometry and `alternatives=3`; it validates response and coordinates, converts `[longitude, latitude]` into the app's `[latitude, longitude]` format, and returns distance/duration.
4. `blockedRoadService.ts` filters candidates intersecting or within 15 m of user-drawn straight-line segments. A segment is drawn by two map clicks; adding/removing one recalculates routes if endpoints exist.
5. `disasterRiskService.ts` calculates route exposure to manually marked point, circle, or polygon zones, weights it by severity, marks impassable-zone intersections as Blocked, scores/ranks remaining routes with a distance penalty, and recommends only relatively-safe or caution candidates.
6. `routePlanningService.ts` coordinates filtering and scoring. If no eligible route is found, it makes a waypoint-detour fallback: up to four midpoint-offset waypoint requests are sent to OSRM and unique paths are combined with initial candidates. If no qualifying option remains, a specific explanatory error is returned.
7. `MapView.tsx` renders OSM tiles, route alternatives, start/destination markers, blocked segments, disaster-zone geometries, and polygon drafts; it fits the selected route. The side panel shows route estimates and lets users select alternatives.

Disaster zones are restored from and saved to browser `localStorage` under `resqai-disaster-zones`. Blocked roads are held only in in-memory React state, so they do not persist on reload. Zone types include Flood, Fire, Earthquake, Landslide, Storm, and Other; severities are Low, Moderate, High, Critical. No external live hazard feed exists.

### Reuse vs rewrite

- **Reusable with little or no algorithm change:** `blockedRoadService.ts`, `disasterRiskService.ts`, `routePlanningService.ts`, `routingService.ts`, `geocodingService.ts`, and routing data validation/types. These are reasonably separated from UI, though they use TypeScript and some browser globals (`window`, `fetch`, `AbortSignal`). Preserve formulas and tests while porting to plain JS or retaining TypeScript only as a build-time source if the final deliverable must ship vanilla JS.
- **Must be rewritten for the requested frontend:** `App.tsx`, `MapView.tsx` (React-Leaflet component layer), and React bootstrap. Recreate state transitions, event handlers, forms, route cards, and map layers using DOM APIs and Leaflet's native JavaScript API. Reuse `App.css`/`index.css` selectively after removing React/Vite assumptions.
- **Can remain a development tool during migration:** Vite/TypeScript/React dependencies and current app, until parity is verified. Final frontend need not use a framework; Leaflet remains a mapping library, not a UI framework.

### Tests

Six existing files under `tests/`: blocked-road filtering; route planning and fallback; request sequencing; provider errors; disaster-zone validation; and disaster-risk evaluation. They use Node's test runner and import TypeScript source; `package.json` notes Node 22.6+ for built-in type stripping. No Python unit tests, frontend browser/integration tests, or backend API tests were found. Tests were inspected but not run.

## 5. Existing backends and API endpoints

No application backend or local API endpoints exist. Vite serves the development frontend only. Current external calls are:

- Nominatim: `https://nominatim.openstreetmap.org/search` (browser-side geocoding).
- OSRM demo: `https://router.project-osrm.org/route/v1/driving` (browser-side routes and waypoint paths).
- OpenStreetMap tile servers: `https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png`.

The `.env.example` is a placeholder for a future backend proxy; there are no credentials in it. No secret values were surfaced. Public provider use is rate/capacity limited and not operationally dependable; README documents attribution, usage limits, and lack of live traffic guarantees.

## 6. Dependency inventory

| Module | Runtime | Development/build/testing |
|---|---|---|
| Classifier inference | Python; torch; torchvision; Pillow; checkpoint file | Python environment/pip; Streamlit + pandas for dashboard; scikit-learn for evaluation; dataset for evaluation/training |
| Route app | Browser; Leaflet; React/React DOM; React-Leaflet | Node.js; Vite; TypeScript; React Vite plugin; oxlint; `@types/*`; Node test runner |

The routing lockfile is present. Python requirements are unpinned. No shared dependencies or common package manager exist.

## 7. File classification and cleanup recommendations

These are classifications, not deletion instructions. The user asked that nothing be removed; no cleanup was performed.

1. **Required for runtime:** classifier `src/classification/{__init__.py,config.py,inference.py}` and checkpoint; routing `index.html`, `src/App.tsx`, `src/main.tsx`, `src/App.css`, `src/index.css`, `src/components/MapView.tsx`, `src/services/*`, `src/types/routing.ts`, `public/*`, and the selected runtime dependencies.
2. **Development/testing:** classifier `scripts/test_single_image.py`; route `tests/*.test.mjs`, package scripts, `vite.config.ts`, `tsconfig*.json`, `.oxlintrc.json`, and route `package.json`/lockfile. Classifier training/evaluation scripts are development/ML maintenance only.
3. **Model weights/assets:** root `.pth` checkpoint is required at inference, though current default path does not point to it. Route `hero.png`, `favicon.svg`, `icons.svg` are UI assets; React/Vite SVGs appear starter assets but their actual references should be checked before any removal.
4. **Datasets/training only:** no dataset is present. `scripts/train_five_class.py` requires train/validation data; `evaluate_five_class.py` requires test data. Dataset directories are not checked in/present.
5. **Generated/dependency/build/cache:** `resqai-routing/node_modules/`, `resqai-routing/dist/`, and classifier `__pycache__/*.pyc`. These are reproducible/generated candidates for exclusion from a clean deployment/package after verifying their references and build/deploy process. `package-lock.json` is not generated runtime output; retain it for reproducible installs.
6. **Documentation/configuration:** both READMEs, `requirements.txt`, route `package.json`, lockfile, Vite/TS/lint configs, both `.gitignore` files, `.env.example`.
7. **Potentially obsolete/unnecessary in final vanilla frontend:** React/Vite starter logos (`src/assets/react.svg`, `vite.svg`) if confirmed unused; training/evaluation scripts and Streamlit dashboard if the production service only exposes inference; `node_modules/` and `dist/` should not be source-controlled as dependencies/build output. Keep these until a migration has parity and deployment is verified. The current route README's `.env.example` mention calls it included; it is present.

## 8. Proposed unified architecture

```text
Vanilla HTML/CSS/JavaScript + Leaflet
        │ same-origin HTTP
        ▼
Optional Node.js API/proxy ──────► Nominatim / chosen geocoder
        │                         OSRM / chosen router
        └──► Python inference API ─► existing EfficientNet inference + checkpoint
```

For a local demonstration, the browser can call the existing public providers directly and call a small Python API for image inference; no Node server is technically necessary. For a deployable unified application, use one Node service to serve static vanilla assets and provide same-origin endpoints/proxying, rate controls, request validation, and a stable contract. Keep inference in Python to preserve PyTorch and load the model once. Node can call Python over internal HTTP. Avoid exposing provider credentials in browser variables; the current public services require no key, but provider terms/traffic limits still apply.

Suggested contracts: `POST /api/classify` accepts one validated image upload and returns the classifier JSON; `POST /api/routes` accepts start/destination and marked segments/zones (or separate geocode and route endpoints), returning candidates and risk assessments. Keep browser-side or backend-side risk calculations consistent with the existing tested implementation; do not silently change its blocked-road or risk rules. Use explicit timeouts, bounded upload size, MIME plus actual-image decoding checks, safe errors, request IDs/cancellation or stale-response suppression, health checks/readiness for both services, and clear degraded-service UI. Start locally with separate terminals/processes and document ports; production can use a process supervisor/container orchestration and health/readiness checks.

## 9. Integration challenges and risks

- **Known blocker:** classifier model path mismatch; checkpoint compatibility itself was not verified by deserialization.
- **Runtime reproducibility:** Python packages have no versions; PyTorch/torchvision CPU/GPU wheel compatibility matters. Node runtime requirement is documented as 22.6+ for tests.
- **Provider limits and availability:** public Nominatim/OSRM and OSM tiles are community/demo infrastructure. Direct browser requests provide limited central control. Production needs provider review, appropriate user agent/proxying, rate control, attribution, and possibly paid/self-hosted alternatives.
- **Route safety semantics:** filtering checks only returned candidates and the entered geometric segments. Waypoint fallback is heuristic and can still fail to discover an available network detour. Zones are manual and do not establish real-world safety. OSRM duration is not live traffic ETA.
- **Migration parity:** React state, local persistence, asynchronous sequencing, map click modes, and error paths must be preserved during vanilla rewrite. TypeScript service imports may need `.js` conversion or a build step when moving to plain JS modules.
- **API boundary:** uploads introduce size/type/corrupt-file risks; model loading can fail; browser and service origins require CORS or same-origin proxy design.
- **Operations:** coordinating static frontend, Node proxy (if adopted), and Python inference service requires clear startup, health checks, logs, and failure messaging.

## 10. Ordered migration plan

1. **Establish a classifier baseline:** correct the configured checkpoint location (prefer an explicit environment path or an agreed repository-relative location), load the existing checkpoint, and run single-image inference. Do not retrain or replace the weights.
2. **Record contracts:** freeze class order, preprocessing, threshold, prediction JSON, route types, zone/risk rules, errors, provider behavior, and map interactions as integration requirements.
3. **Extract/port the route service layer:** preserve geocoding/routing, request sequencing, blocked filtering and risk code, along with existing tests. Port TypeScript service modules to plain JavaScript only as needed; run current tests before/after the port to demonstrate parity.
4. **Wrap inference with a small Python API:** load once; validate uploads; return the established prediction shape; add API tests for valid, invalid, oversized, corrupt image, missing weights, and model load failure.
5. **Build vanilla UI in stages:** create the dashboard shell, then classifier upload/results, then route form/results, then native Leaflet map and map editing tools. Preserve zone localStorage behavior and decide separately whether blocked segments should persist.
6. **Add Node backend only if selected for serving/proxy needs:** host the static UI and proxy geocoding/routing with rate limits/timeouts and internal Python service calls. Keep browser free of secrets and keep provider attribution/terms visible.
7. **Run parity and failure-path checks:** compare route candidate filtering and assessments against current implementation fixtures; verify classifier predictions against the CLI baseline for the same image; exercise unavailable provider/model and malformed uploads.
8. **Prepare deployment cleanup only after acceptance:** produce a clean deployment build, retain source, lockfiles, checkpoint and required runtime assets; exclude development caches, `node_modules`, training datasets/scripts, and legacy UI only after reference and operational checks confirm they are not needed.

## 11. Tests required to verify both modules

Do not treat the following as performed; they are the verification plan.

- **Classifier:** confirm checkpoint file can be loaded at configured path; test known image and assert response keys, expected class set, probabilities summing approximately to one, RGB/grayscale/alpha handling, missing path, corrupt/unsupported image, CPU and (if available) GPU. After API wrapping, test upload size/type validation, malformed request, timeout/error handling, readiness, and repeated requests without reloading weights each time.
- **Routing unit tests:** run all six existing tests on supported Node; preserve them through service port. Add explicit endpoint validation, geocoding spacing, detour fallback deduplication/error behavior, and storage restore tests if changed.
- **Routing browser checks:** geocode two locations, display route geometry and distance/duration, select alternatives, add/remove blocked segments and observe recalculation, verify all-blocked/no-eligible messaging, add/edit/remove point/circle/polygon zones, change severity/impassable settings and see scores/ranking update, reload to verify zone persistence, and verify stale requests do not replace newer UI state.
- **Integrated checks:** classifier API down while route page remains usable; routing provider down while classifier remains usable; frontend/backend/Python startup order and health checks; upload and error UI; same-origin/CORS behavior; provider attribution and bounded request rates.

## 12. Single best first implementation task

**Resolve the classifier checkpoint path mismatch and establish one repeatable inference smoke check using the existing checkpoint.** This is the clearest verified defect and the prerequisite for exposing classification through an API. It is small, avoids frontend or model rewrites, and preserves the trained weights. After that baseline works, wrap the unchanged inference function with the Python API.

## Findings versus assumptions

**Verified from files:** structure and module boundaries; checkpoint existence/size; configured checkpoint path mismatch; classifier architecture/transforms/output; route provider URLs and workflow; blocked-road corridor; manual zone and risk functionality; absence of backend/API source; dependency manifests; presence of route tests and generated folders.

**Not verified by execution:** checkpoint internal format/compatibility, whether either app currently runs successfully, actual classification accuracy, provider availability from this environment, and deployment traffic/hosting requirements. Recommendations for Node proxying and production provider selection are architecture guidance, not existing project capabilities.
