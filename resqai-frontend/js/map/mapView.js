const ROUTE_COLORS = { recommended: '#16834d', candidate: '#4777b8', caution: '#c48b2e', unsafe: '#df741f', blocked: '#c33f47' }
const SEVERITY_COLORS = { Low: '#4d9a77', Moderate: '#d0a232', High: '#e47b38', Critical: '#c33f47' }

export function initializeMap() {
  const mapElement = document.querySelector('#response-map')
  const emptyElement = document.querySelector('#map-empty')
  const statusElement = document.querySelector('.map-status')
  if (!globalThis.L || !mapElement) {
    if (statusElement) statusElement.textContent = 'Map library unavailable'
    return { ready: false, setOnRouteSelect() {}, setOnMapClick() {}, setOnHazardSelect() {}, render() {}, selectRoute() {}, clear() {} }
  }

  const map = L.map(mapElement, { scrollWheelZoom: true }).setView([20.5937, 78.9629], 5)
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' }).addTo(map)
  const routeLayer = L.layerGroup().addTo(map), markerLayer = L.layerGroup().addTo(map), toolsLayer = L.layerGroup().addTo(map)
  const routeLines = new Map()
  let resizeObserver = null
  let onRouteSelect = () => {}, onMapClick = () => {}, onHazardSelect = () => {}
  map.on('click', (event) => onMapClick([event.latlng.lat, event.latlng.lng]))
  if (globalThis.ResizeObserver && mapElement.parentElement) {
    resizeObserver = new ResizeObserver(() => map.invalidateSize({ pan: false }))
    resizeObserver.observe(mapElement.parentElement)
  }

  function selectRoute(index) {
    for (const [routeIndex, line] of routeLines) line.setStyle({ weight: routeIndex === index ? 8 : 4, opacity: routeIndex === index ? 1 : 0.68 })
    routeLines.get(index)?.bringToFront()
  }

  function clear() {
    routeLayer.clearLayers(); markerLayer.clearLayers(); toolsLayer.clearLayers(); routeLines.clear()
    if (emptyElement) emptyElement.hidden = false
  }

  function render({ start, destination, assessments = [], selectedRoute = 0, recommendedRouteIndex = -1, blockedRoads = [], disasterZones = [], drawing = null, selectedHazardId = '' }) {
    clear()
    const points = []
    if (start?.coordinates) {
      points.push(start.coordinates)
      L.circleMarker(start.coordinates, { radius: 7, color: '#fff', weight: 2, fillColor: '#37a875', fillOpacity: 1 }).bindTooltip(`Start · ${start.label}`).addTo(markerLayer)
    }
    if (destination?.coordinates) {
      points.push(destination.coordinates)
      L.circleMarker(destination.coordinates, { radius: 7, color: '#fff', weight: 2, fillColor: '#d95852', fillOpacity: 1 }).bindTooltip(`Destination · ${destination.label}`).addTo(markerLayer)
    }
    for (const road of blockedRoads) {
      L.polyline([road.start, road.end], { color: '#bd343c', weight: 7, opacity: .9, dashArray: '8 6' }).bindTooltip('User-marked blocked road segment').addTo(toolsLayer)
    }
    for (const zone of disasterZones) {
      const severityColor = SEVERITY_COLORS[zone.severity] ?? '#c33f47'
      const color = zone.impassable ? '#c33f47' : severityColor
      const options = { color, weight: zone.id === selectedHazardId ? 4 : 2.5, fillColor: severityColor, fillOpacity: zone.impassable ? .3 : .2, dashArray: zone.impassable ? '5 4' : undefined }
      let layer
      if (zone.geometry.type === 'Point') {
        const center = zone.geometry.coordinates
        const radius = L.circle(center, { ...options, radius: zone.geometry.impactRadiusMeters ?? 250 })
        const marker = L.circleMarker(center, { radius: zone.id === selectedHazardId ? 8 : 6, color: '#fff', weight: 2, fillColor: severityColor, fillOpacity: 1 })
        for (const pointLayer of [radius, marker]) {
          pointLayer.bindTooltip(`${zone.disasterType} · ${zone.severity}${zone.impassable ? ' · impassable' : ''}`)
          pointLayer.on('click', (event) => { L.DomEvent.stopPropagation(event); onHazardSelect(zone.id) })
          pointLayer.addTo(toolsLayer)
        }
        continue
      }
      else if (zone.geometry.type === 'Circle') layer = L.circle(zone.geometry.center, { ...options, radius: zone.geometry.radiusMeters })
      else layer = L.polygon(zone.geometry.coordinates, options)
      layer.bindTooltip(`${zone.disasterType} · ${zone.severity}${zone.impassable ? ' · impassable' : ''}`)
      layer.on('click', (event) => { L.DomEvent.stopPropagation(event); onHazardSelect(zone.id) })
      layer.addTo(toolsLayer)
    }
    if (drawing?.coordinates?.length) {
      const { geometryType, coordinates } = drawing
      if (geometryType === 'blocked') L.polyline(coordinates, { color: '#e2333c', weight: 4, dashArray: '4 5' }).addTo(toolsLayer)
      else if (geometryType === 'Point') L.circleMarker(coordinates[0], { radius: 9, color: '#fff', weight: 2, fillColor: '#e47b38', fillOpacity: .85 }).addTo(toolsLayer)
      else if (geometryType === 'Circle') L.circle(coordinates[0], { radius: drawing.radiusMeters, color: '#e47b38', fillOpacity: .15 }).addTo(toolsLayer)
      else {
        if (coordinates.length === 1) L.circleMarker(coordinates[0], { radius: 7, color: '#e47b38' }).addTo(toolsLayer)
        else L.polyline(coordinates, { color: '#e47b38', weight: 3, dashArray: '5 5' }).addTo(toolsLayer)
      }
    }
    const ordered = assessments.map((assessment, index) => ({ assessment, index })).sort((a, b) => Number(a.index === selectedRoute) - Number(b.index === selectedRoute))
    for (const { assessment, index } of ordered) {
      const geometry = assessment.route.geometry
      if (!Array.isArray(geometry) || geometry.length < 2) continue
      points.push(...geometry)
      const isRecommended = index === recommendedRouteIndex
      const color = isRecommended ? ROUTE_COLORS.recommended : assessment.riskLevel === 'Blocked' ? ROUTE_COLORS.blocked : assessment.riskLevel === 'Unsafe' ? ROUTE_COLORS.unsafe : assessment.riskLevel === 'Caution' ? ROUTE_COLORS.caution : ROUTE_COLORS.candidate
      const line = L.polyline(geometry, { color, weight: index === selectedRoute ? 8 : isRecommended ? 6 : 4, opacity: index === selectedRoute ? 1 : .68, dashArray: assessment.riskLevel === 'Blocked' ? '6 7' : assessment.riskLevel === 'Unsafe' ? '9 7' : undefined, lineCap: 'round', lineJoin: 'round' }).addTo(routeLayer)
      line.bindTooltip(`${isRecommended ? 'Recommended candidate' : `Route option ${index + 1}`} · ${assessment.riskLevel}`)
      line.on('click', (event) => { L.DomEvent.stopPropagation(event); onRouteSelect(index) })
      routeLines.set(index, line)
    }
    if (emptyElement) emptyElement.hidden = Boolean(start || destination || assessments.length || blockedRoads.length || disasterZones.length || drawing)
    selectRoute(selectedRoute)
    if (points.length) map.fitBounds(L.latLngBounds(points), { padding: [38, 38], maxZoom: 14 })
    requestAnimationFrame(() => map.invalidateSize())
  }

  return { ready: true, map, resizeObserver, setOnRouteSelect(callback) { onRouteSelect = callback }, setOnMapClick(callback) { onMapClick = callback }, setOnHazardSelect(callback) { onHazardSelect = callback }, render, selectRoute, clear }
}
