import { useRef, useState } from 'react'
import MapView from './components/MapView'
import { geocodeLocation, waitForGeocodingLimit } from './services/geocodingService'
import { evaluateRoutes, type EvaluatedRoute } from './services/disasterRiskService'
import { discoverRoutes } from './services/routePlanningService'
import { RequestSequence } from './services/requestSequence'
import { isDisasterZone, type BlockedRoad, type Coordinates, type DisasterGeometry, type DisasterZone, type Location, type RouteOption } from './types/routing'
import './App.css'

function formatDistance(meters: number) {
  return meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${Math.round(meters)} m`
}

function formatDuration(seconds: number) {
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  const remaining = minutes % 60
  return remaining ? `${hours} hr ${remaining} min` : `${hours} hr`
}

function App() {
  const [startQuery, setStartQuery] = useState('')
  const [destinationQuery, setDestinationQuery] = useState('')
  const [start, setStart] = useState<Location | null>(null)
  const [destination, setDestination] = useState<Location | null>(null)
  const [routes, setRoutes] = useState<RouteOption[]>([])
  const [routeAssessments, setRouteAssessments] = useState<EvaluatedRoute[]>([])
  const [selectedRoute, setSelectedRoute] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [blockedRoads, setBlockedRoads] = useState<BlockedRoad[]>([])
  const [selectingBlockedRoad, setSelectingBlockedRoad] = useState(false)
  const [pendingBlockedPoint, setPendingBlockedPoint] = useState<Coordinates | null>(null)
  const [disasterZones, setDisasterZones] = useState<DisasterZone[]>(() => {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem('resqai-disaster-zones') ?? '[]')
      return Array.isArray(stored) ? stored.filter(isDisasterZone) : []
    } catch { return [] }
  })
  const [zoneMode, setZoneMode] = useState<'point' | 'circle' | 'polygon' | null>(null)
  const [zoneType, setZoneType] = useState('Flood')
  const [zoneSeverity, setZoneSeverity] = useState<DisasterZone['severity']>('High')
  const [zoneRadius, setZoneRadius] = useState(1000)
  const [pointImpactRadiusMeters, setPointImpactRadiusMeters] = useState(250)
  const [polygonDraft, setPolygonDraft] = useState<Coordinates[]>([])
  const routeRequests = useRef(new RequestSequence())
  const blockedRoadId = useRef(0)
  const zoneId = useRef(0)

  const saveZones = (zones: DisasterZone[]) => {
    setDisasterZones(zones)
    localStorage.setItem('resqai-disaster-zones', JSON.stringify(zones))
    if (routes.length) {
      const updated = evaluateRoutes(routes, zones, { pointImpactRadiusMeters })
      const recommendationIndex = updated.findIndex((item) => item.riskLevel === 'Relatively safe' || item.riskLevel === 'Caution')
      setRouteAssessments(updated); setRoutes(updated.map((item) => item.route)); setSelectedRoute(Math.max(0, recommendationIndex))
      if (recommendationIndex < 0) setError('The current routes are no longer suitable for the updated disaster zones. Recalculate after adjusting zones.')
      else setError('')
    }
  }
  const addZone = (geometry: DisasterGeometry) => {
    zoneId.current += 1
    saveZones([...disasterZones, { id: `zone-${Date.now()}-${zoneId.current}`, disasterType: zoneType, severity: zoneSeverity, geometry, impassable: false }])
    setZoneMode(null); setPolygonDraft([])
  }
  const handleZoneMapPoint = (point: Coordinates) => {
    if (!zoneMode) return
    if (zoneMode === 'point') addZone({ type: 'Point', coordinates: point })
    else if (zoneMode === 'circle') addZone({ type: 'Circle', center: point, radiusMeters: zoneRadius })
    else setPolygonDraft((points) => [...points, point])
  }

  const calculateForBlockedRoads = async (nextBlockedRoads: BlockedRoad[]) => {
    const requestId = routeRequests.current.begin()
    setBlockedRoads(nextBlockedRoads)
    setSelectingBlockedRoad(false)
    setPendingBlockedPoint(null)
    if (!start || !destination) {
      setLoading(false)
      return
    }

    setLoading(true); setError(''); setRoutes([]); setRouteAssessments([])
    try {
      const result = await discoverRoutes(start.coordinates, destination.coordinates, nextBlockedRoads, disasterZones, pointImpactRadiusMeters)
      if (!routeRequests.current.isCurrent(requestId)) return
      const recommendationIndex = result.recommended ? result.assessments.indexOf(result.recommended) : 0
      setRouteAssessments(result.assessments); setRoutes(result.assessments.map((item) => item.route)); setSelectedRoute(recommendationIndex)
      setError(result.error)
    } catch (reason) {
      if (routeRequests.current.isCurrent(requestId)) {
        setError(reason instanceof Error ? reason.message : 'Something went wrong. Please try again.')
      }
    } finally {
      if (routeRequests.current.isCurrent(requestId)) setLoading(false)
    }
  }

  const handleBlockedMapPoint = (point: Coordinates) => {
    if (!selectingBlockedRoad) return
    if (!pendingBlockedPoint) {
      setPendingBlockedPoint(point)
      return
    }

    blockedRoadId.current += 1
    const segment: BlockedRoad = { id: `blocked-${blockedRoadId.current}`, start: pendingBlockedPoint, end: point }
    void calculateForBlockedRoads([...blockedRoads, segment])
  }

  const clearRoute = () => {
    routeRequests.current.invalidate()
    setLoading(false)
    setStartQuery(''); setDestinationQuery(''); setStart(null); setDestination(null)
    setRoutes([]); setRouteAssessments([]); setSelectedRoute(0); setError('')
    setSelectingBlockedRoad(false); setPendingBlockedPoint(null)
  }

  const updateLocationQuery = (which: 'start' | 'destination', value: string) => {
    routeRequests.current.invalidate()
    setLoading(false)
    setSelectingBlockedRoad(false); setPendingBlockedPoint(null)
    if (which === 'start') setStartQuery(value)
    else setDestinationQuery(value)
    setStart(null); setDestination(null); setRoutes([]); setRouteAssessments([]); setSelectedRoute(0); setError('')
  }

  const swapLocations = () => {
    routeRequests.current.invalidate()
    setLoading(false)
    setSelectingBlockedRoad(false); setPendingBlockedPoint(null)
    setStartQuery(destinationQuery); setDestinationQuery(startQuery)
    setStart(destination); setDestination(start); setRoutes([]); setRouteAssessments([]); setError('')
  }

  const calculateRoute = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const requestId = routeRequests.current.begin()
    setSelectingBlockedRoad(false); setPendingBlockedPoint(null)
    if (!startQuery.trim() || !destinationQuery.trim()) {
      setLoading(false); setError('Enter both a starting location and a destination to continue.')
      return
    }
    setLoading(true); setError(''); setRoutes([]); setRouteAssessments([])
    try {
      const resolvedStart = await geocodeLocation(startQuery.trim())
      if (!routeRequests.current.isCurrent(requestId)) return
      await waitForGeocodingLimit()
      if (!routeRequests.current.isCurrent(requestId)) return
      const resolvedDestination = await geocodeLocation(destinationQuery.trim())
      if (!routeRequests.current.isCurrent(requestId)) return
      setStart(resolvedStart); setDestination(resolvedDestination)
      const result = await discoverRoutes(resolvedStart.coordinates, resolvedDestination.coordinates, blockedRoads, disasterZones, pointImpactRadiusMeters)
      if (!routeRequests.current.isCurrent(requestId)) return
      const recommendationIndex = result.recommended ? result.assessments.indexOf(result.recommended) : 0
      setRouteAssessments(result.assessments); setRoutes(result.assessments.map((item) => item.route)); setSelectedRoute(recommendationIndex)
      setError(result.error)
    } catch (reason) {
      if (routeRequests.current.isCurrent(requestId)) {
        setError(reason instanceof Error ? reason.message : 'Something went wrong. Please try again.')
      }
    } finally {
      if (routeRequests.current.isCurrent(requestId)) setLoading(false)
    }
  }

  const activeRoute = routes[selectedRoute]
  const activeAssessment = routeAssessments[selectedRoute]
  const recommendedRouteIndex = routeAssessments.findIndex((item) => item.riskLevel === 'Relatively safe' || item.riskLevel === 'Caution')

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <header className="brand">
          <div className="brand-mark" aria-hidden="true"><span>R</span><i /></div>
          <div><strong>ResQ<span>AI</span></strong><small>RESPONSE SYSTEMS</small></div>
        </header>

        <div className="panel-content">
          <div className="eyebrow"><span className="eyebrow-line" /> MODEL 03 · FIELD OPERATIONS</div>
          <h1>Emergency route<br />optimization</h1>
          <p className="intro">Plan a response route to an affected area.</p>

          <form onSubmit={calculateRoute}>
            <div className="location-field">
              <label htmlFor="start-location"><span className="field-dot field-dot--start" />Starting location</label>
              <input id="start-location" value={startQuery} onChange={(event) => updateLocationQuery('start', event.target.value)} placeholder="Enter rescue centre or starting location" autoComplete="off" />
            </div>
            <div className="route-connector" />
            <div className="location-field location-field--destination">
              <label htmlFor="destination-location"><span className="field-dot field-dot--destination" />Destination</label>
              <input id="destination-location" value={destinationQuery} onChange={(event) => updateLocationQuery('destination', event.target.value)} placeholder="Enter disaster-affected location" autoComplete="off" />
            </div>

            <div className="form-actions">
              <button className="swap-button" type="button" onClick={swapLocations} aria-label="Swap locations" title="Swap locations"><SwapIcon /></button>
              <button className="primary-button" type="submit" disabled={loading}>
                {loading ? <><span className="spinner" />Finding route…</> : <><RouteIcon />Calculate route</>}
              </button>
            </div>
          </form>

          {error && <div className="error-message" role="alert"><span className="error-symbol">!</span><p>{error}</p></div>}

          {routes.length > 0 ? (
            <section className="route-results" aria-live="polite">
              <div className="section-heading"><span>ROUTE SUMMARY</span><button className="text-button" onClick={clearRoute} type="button">Clear</button></div>
              <div className="summary-card">
              <div className="summary-label"><span className={`status-dot ${activeAssessment?.riskLevel === 'Blocked' ? 'status-dot--blocked' : ''}`} /> {selectedRoute === recommendedRouteIndex ? 'Recommended route' : activeAssessment?.riskLevel === 'Blocked' ? 'Blocked candidate' : activeAssessment?.riskLevel === 'Unsafe' ? 'Unsafe candidate' : `Candidate route · Option ${selectedRoute + 1}`}<span className={`risk-badge risk-${activeAssessment?.riskLevel.toLowerCase().replaceAll(' ', '-')}`}>{activeAssessment?.riskLevel} · {activeAssessment?.riskScore}/100</span></div>
                <div className="metrics"><div><strong>{formatDistance(activeRoute.distanceMeters)}</strong><small>Distance</small></div><div className="metric-divider" /><div><strong>{formatDuration(activeRoute.durationSeconds)}</strong><small>Est. travel time</small></div></div>
                <p className="recommendation-reason">{activeAssessment?.riskLevel === 'Blocked' ? `Intersects ${activeAssessment.impassableZones.length} area marked impassable; excluded from recommendation.` : activeAssessment?.riskLevel === 'Unsafe' ? 'Exposure exceeds the configured acceptable threshold; this route is not recommended.' : selectedRoute === recommendedRouteIndex ? (activeAssessment?.exposedMeters ? `${formatDistance(activeAssessment.exposedMeters)} estimated exposure; preferred by severity-weighted risk and distance.` : 'No overlap with marked disaster zones was detected; preferred by risk and distance.') : (activeAssessment?.exposedMeters ? `${formatDistance(activeAssessment.exposedMeters)} estimated exposure; another eligible route ranked higher.` : 'No overlap detected; another eligible route ranked higher.')} Estimates support planning and do not guarantee safety.</p>
                {routes.length > 1 && <div className="alternatives"><p>ROUTE CANDIDATES</p>{routes.map((route, index) => {
                  const assessment = routeAssessments[index]
                  const isRecommended = index === recommendedRouteIndex
                  const status = assessment?.riskLevel === 'Blocked' ? 'Blocked' : isRecommended ? 'Recommended' : assessment?.riskLevel === 'Unsafe' ? 'Unsafe' : 'Not recommended'
                  const explanation = assessment?.riskLevel === 'Blocked' ? `Intersects ${assessment.impassableZones.length} impassable zone(s).` : assessment?.riskLevel === 'Unsafe' ? `${formatDistance(assessment.exposedMeters)} exposure; exceeds the eligible risk threshold.` : isRecommended ? 'Best eligible balance of exposure risk and distance.' : 'Eligible, but ranked below the preferred route.'
                  return <button type="button" key={index} className={`alternative-option ${index === selectedRoute ? 'is-selected' : ''} ${assessment?.riskLevel === 'Blocked' ? 'route-option--blocked' : assessment?.riskLevel === 'Unsafe' ? 'route-option--unsafe' : ''}`} onClick={() => setSelectedRoute(index)}><span className="route-option-status">{status} · {assessment?.riskLevel} ({assessment?.riskScore}/100)<small>{explanation}</small></span><span className="route-option-metrics">{formatDistance(route.distanceMeters)} · {formatDuration(route.durationSeconds)}</span></button>
                })}</div>}
              </div>
              <div className="location-confirmations"><p><span className="mini-dot mini-dot--start" />{start?.label}</p><p><span className="mini-dot mini-dot--destination" />{destination?.label}</p></div>
            </section>
          ) : (
            <div className="empty-state"><div className="empty-icon"><RouteIcon /></div><div><strong>Your route will appear here</strong><p>Enter two locations to find a drivable route and travel estimate.</p></div></div>
          )}

          <section className="blocked-roads-panel" aria-label="Known blocked roads">
            <div className="blocked-heading"><span>KNOWN BLOCKED ROADS</span><span className="blocked-count">{blockedRoads.length}</span></div>
            <p>Mark a segment with two points on the map. Returned route options within 15 m are excluded.</p>
            {blockedRoads.length > 0 && <ul className="blocked-list">{blockedRoads.map((road, index) => (
              <li key={road.id}><span><i />Blocked segment {index + 1}</span><button type="button" disabled={loading} onClick={() => void calculateForBlockedRoads(blockedRoads.filter((item) => item.id !== road.id))} aria-label={`Remove blocked segment ${index + 1}`} title="Remove blocked segment">×</button></li>
            ))}</ul>}
            {selectingBlockedRoad ? (
              <div className="block-selection-status"><span>{pendingBlockedPoint ? 'Click a second point to finish the segment' : 'Click the first point on the blocked road'}</span><button type="button" onClick={() => { setSelectingBlockedRoad(false); setPendingBlockedPoint(null) }}>Cancel</button></div>
            ) : (
              <button className="add-blocked-button" type="button" disabled={loading} onClick={() => { setZoneMode(null); setPolygonDraft([]); setPendingBlockedPoint(null); setSelectingBlockedRoad(true) }}>＋ Mark segment on map</button>
            )}
          </section>

          <section className="blocked-roads-panel disaster-panel" aria-label="Disaster affected areas">
            <div className="blocked-heading"><span>DISASTER ZONES</span><span className="blocked-count">{disasterZones.length}</span></div>
            <p>Add point hazards, radius areas, or draw polygons on the map. Zone data is saved in this browser.</p>
            <div className="zone-properties">
              <label>Type<select value={zoneType} onChange={(event) => setZoneType(event.target.value)}><option>Flood</option><option>Fire</option><option>Earthquake</option><option>Landslide</option><option>Storm</option><option>Other</option></select></label>
              <label>Severity<select value={zoneSeverity} onChange={(event) => setZoneSeverity(event.target.value as DisasterZone['severity'])}><option>Low</option><option>Moderate</option><option>High</option><option>Critical</option></select></label>
            </div>
          <label className="zone-radius">Circle radius (m)<input type="number" min="50" max="100000" value={zoneRadius} onChange={(event) => setZoneRadius(Math.max(50, Math.min(100000, Number(event.target.value) || 50)))} /></label>
            <label className="zone-radius">Point impact radius (m)<input type="number" min="25" max="5000" value={pointImpactRadiusMeters} onChange={(event) => setPointImpactRadiusMeters(Math.max(25, Math.min(5000, Number(event.target.value) || 25)))} /></label>
            <div className="zone-tools">
              <button type="button" className={zoneMode === 'point' ? 'is-active' : ''} onClick={() => { setSelectingBlockedRoad(false); setZoneMode(zoneMode === 'point' ? null : 'point') }}>＋ Point</button>
              <button type="button" className={zoneMode === 'circle' ? 'is-active' : ''} onClick={() => { setSelectingBlockedRoad(false); setZoneMode(zoneMode === 'circle' ? null : 'circle') }}>＋ Circle</button>
              <button type="button" className={zoneMode === 'polygon' ? 'is-active' : ''} onClick={() => { setSelectingBlockedRoad(false); setPolygonDraft([]); setZoneMode(zoneMode === 'polygon' ? null : 'polygon') }}>＋ Polygon</button>
            </div>
            {zoneMode && <div className="block-selection-status"><span>{zoneMode === 'polygon' ? `Click map to add points (${polygonDraft.length}); add at least 3` : `Click map to place ${zoneMode}`}</span>{zoneMode === 'polygon' && <button type="button" disabled={polygonDraft.length < 3} onClick={() => addZone({ type: 'Polygon', coordinates: polygonDraft })}>Finish</button>}<button type="button" onClick={() => { setZoneMode(null); setPolygonDraft([]) }}>Cancel</button></div>}
            {disasterZones.length > 0 && <ul className="zone-list">{disasterZones.map((zone, index) => <li key={zone.id}>
              <div className="zone-list-title"><span><i className={`severity-${zone.severity.toLowerCase()}`} />Zone {index + 1} · {zone.geometry.type}</span><button type="button" onClick={() => saveZones(disasterZones.filter((item) => item.id !== zone.id))} aria-label={`Remove zone ${index + 1}`}>×</button></div>
              <div className="zone-edit"><select aria-label={`Zone ${index + 1} disaster type`} value={zone.disasterType} onChange={(event) => saveZones(disasterZones.map((item) => item.id === zone.id ? { ...item, disasterType: event.target.value } : item))}><option>Flood</option><option>Fire</option><option>Earthquake</option><option>Landslide</option><option>Storm</option><option>Other</option></select><select aria-label={`Zone ${index + 1} severity`} value={zone.severity} onChange={(event) => saveZones(disasterZones.map((item) => item.id === zone.id ? { ...item, severity: event.target.value as DisasterZone['severity'] } : item))}><option>Low</option><option>Moderate</option><option>High</option><option>Critical</option></select></div>
              <label className="impassable-toggle"><input type="checkbox" checked={Boolean(zone.impassable)} onChange={(event) => saveZones(disasterZones.map((item) => item.id === zone.id ? { ...item, impassable: event.target.checked } : item))} /> Impassable</label>
              <small>{JSON.stringify(zone.geometry)}</small>
            </li>)}</ul>}
          </section>

          <div className="safety-note"><span className="note-icon">i</span><p>Route exposure reflects only the disaster zones and blocked segments marked here. No live hazard feed is used, and estimates cannot guarantee safety. Verify conditions before dispatch.</p></div>
        </div>

        <footer className="sidebar-footer"><span className="footer-pulse" /> ROUTE DATA BY OSRM <span className="footer-separator">·</span> MAP DATA © OSM</footer>
      </aside>

      <section className="map-panel" aria-label="Interactive route map">
        <div className="map-topbar"><div className="map-title"><span className="map-title-icon"><MapIcon /></span><div><strong>Response map</strong><small>{activeRoute ? 'Route overview' : start && destination ? 'Selected locations' : 'India · OpenStreetMap'}</small></div></div><div className="map-status"><span />{error ? 'No suitable route' : loading ? 'Calculating route' : activeRoute ? 'Routes evaluated' : 'Ready for planning'}</div></div>
        <div className="map-frame"><MapView start={start} destination={destination} routes={routes} routeAssessments={routeAssessments} recommendedRouteIndex={recommendedRouteIndex} pointImpactRadiusMeters={pointImpactRadiusMeters} selectedRoute={selectedRoute} blockedRoads={blockedRoads} selectingBlockedRoad={selectingBlockedRoad} pendingBlockedPoint={pendingBlockedPoint} onBlockedPoint={handleBlockedMapPoint} disasterZones={disasterZones} zoneMode={zoneMode} polygonDraft={polygonDraft} onZonePoint={handleZoneMapPoint} />
          {!activeRoute && !loading && <div className="map-empty-overlay"><div className="map-empty-pin"><MapIcon /></div><strong>{error ? 'Route unavailable' : 'Ready when you are'}</strong><span>{error ? 'Review the planner message for details' : 'Enter locations to plan a response route'}</span></div>}
          {loading && <div className="map-loading-overlay"><span className="spinner" />Locating places and calculating route…</div>}
          <div className="map-legend"><span><i className="legend-start" /> Start</span><span><i className="legend-destination" /> Destination</span><span><i className="legend-route legend-route--recommended" /> Recommended</span><span><i className="legend-route" /> Candidate</span>{routeAssessments.some((item) => item.riskLevel === 'Unsafe') && <span><i className="legend-risk" /> High risk</span>}{(blockedRoads.length > 0 || routeAssessments.some((item) => item.riskLevel === 'Blocked')) && <span><i className="legend-blocked" /> Blocked</span>}<span><i className="legend-zone" /> Disaster zone</span></div>
        </div>
        <div className="map-footer"><span>For planning support only · Verify local conditions before dispatch</span><span>© OpenStreetMap contributors</span></div>
      </section>
    </main>
  )
}

function SwapIcon() { return <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 3v13m0 0-3-3m3 3 3-3M14 17V4m0 0 3 3m-3-3-3 3" /></svg> }
function RouteIcon() { return <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="5" cy="15" r="2.2" /><circle cx="15" cy="5" r="2.2" /><path d="M7 15h2.5a2 2 0 0 0 2-2V7a2 2 0 0 1 2-2h1.3" /></svg> }
function MapIcon() { return <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m2.5 4.5 5-2 5 2 5-2v13l-5 2-5-2-5 2zM7.5 2.5v13m5-11v13" /></svg> }

export default App
