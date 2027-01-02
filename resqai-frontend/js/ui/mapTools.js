import { createBlockedRoad, createDisasterZone, validBlockedRoad } from '../services/mapTools.mjs'
import { isDisasterZone } from '../services/routingTypes.mjs'
import { saveDisasterZones } from '../state/appState.js'

export function initializeMapTools(routing, mapView, onHazardChange) {
  const startBlocked = document.querySelector('#start-blocked-draw')
  const startZone = document.querySelector('#start-zone-draw')
  const finish = document.querySelector('#finish-map-draw')
  const cancel = document.querySelector('#cancel-map-draw')
  const instructions = document.querySelector('#tool-instructions')
  const list = document.querySelector('#hazard-list')
  const shape = document.querySelector('#zone-shape')
  const radiusField = document.querySelector('#zone-radius-field')
  let drawing = null
  let selectedHazardId = ''

  function refresh() {
    const canFinish = drawing && (drawing.geometryType === 'blocked' ? drawing.coordinates.length === 2 : drawing.geometryType === 'Polygon' ? drawing.coordinates.length >= 3 : drawing.coordinates.length === 1)
    finish.disabled = !canFinish
    cancel.disabled = !drawing
    startBlocked.disabled = Boolean(drawing)
    startZone.disabled = Boolean(drawing)
    startBlocked.setAttribute('aria-pressed', String(drawing?.geometryType === 'blocked'))
    startZone.setAttribute('aria-pressed', String(Boolean(drawing && drawing.geometryType !== 'blocked')))
    instructions.textContent = drawing
      ? drawing.geometryType === 'blocked' ? `Click the map to set the ${drawing.coordinates.length ? 'second' : 'first'} endpoint${drawing.coordinates.length ? '' : ' of the'} user-marked blocked road segment.`
        : drawing.geometryType === 'Polygon' ? `Click at least three polygon vertices; ${drawing.coordinates.length} placed.`
          : 'Click the map to place this hazard, then finish and save it.'
      : 'Choose a map tool to mark a segment or hazard area.'
    document.querySelector('#map-tool-count').textContent = String(routing.blockedRoads.length + routing.disasterZones.length)
    list.replaceChildren()
    for (const road of routing.blockedRoads) list.append(makeItem('Blocked road segment · user marked', road.id, () => remove('blocked', road.id)))
    for (const zone of routing.disasterZones) list.append(makeItem(`${zone.disasterType} · ${zone.severity}${zone.impassable ? ' · impassable' : ''} · ${zone.geometry.type}`, zone.id, () => remove('zone', zone.id)))
    radiusField.hidden = shape.value !== 'Circle'
    mapView.render({ start: routing.start, destination: routing.destination, assessments: routing.assessments, selectedRoute: routing.selectedRoute, recommendedRouteIndex: routing.recommendedRouteIndex, blockedRoads: routing.blockedRoads, disasterZones: routing.disasterZones, drawing, selectedHazardId })
  }

  function makeItem(label, id, removeItem) {
    const row = document.createElement('div')
    row.className = 'hazard-list-item'
    row.setAttribute('aria-label', label)
    const text = document.createElement('span')
    text.textContent = label
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = 'Remove'
    button.setAttribute('aria-label', `Remove ${label}`)
    button.addEventListener('click', removeItem)
    row.append(text, button)
    return row
  }

  function invalidateRoutes() {
    onHazardChange()
    refresh()
  }

  function remove(kind, id) {
    if (kind === 'blocked') routing.blockedRoads = routing.blockedRoads.filter((road) => road.id !== id)
    else {
      routing.disasterZones = routing.disasterZones.filter((zone) => zone.id !== id)
      try { saveDisasterZones(routing.disasterZones) } catch { /* Keep the in-memory edit active; the browser may have storage disabled. */ }
    }
    if (selectedHazardId === id) selectedHazardId = ''
    invalidateRoutes()
  }

  startBlocked.addEventListener('click', () => { drawing = { geometryType: 'blocked', coordinates: [] }; refresh() })
  startZone.addEventListener('click', () => { drawing = { geometryType: shape.value, coordinates: [], radiusMeters: Number(document.querySelector('#zone-radius').value) }; refresh() })
  shape.addEventListener('change', () => { radiusField.hidden = shape.value !== 'Circle' })
  mapView.setOnMapClick((coordinate) => {
    if (!drawing) return
    if (drawing.geometryType === 'blocked' && drawing.coordinates.length >= 2) return
    if (['Point', 'Circle'].includes(drawing.geometryType) && drawing.coordinates.length >= 1) return
    drawing.coordinates.push(coordinate)
    refresh()
  })
  mapView.setOnHazardSelect((id) => { selectedHazardId = id; refresh() })
  finish.addEventListener('click', () => {
    if (!drawing) return
    let persistenceWarning = ''
    try {
      if (drawing.geometryType === 'blocked') routing.blockedRoads.push(createBlockedRoad(...drawing.coordinates))
      else {
        const zone = createDisasterZone({
          geometryType: drawing.geometryType,
          coordinates: drawing.coordinates,
          radiusMeters: drawing.radiusMeters,
          severity: document.querySelector('#zone-severity').value,
          disasterType: document.querySelector('#zone-type').value,
          impassable: document.querySelector('#zone-impassable').checked,
        })
        if (!isDisasterZone(zone)) throw new TypeError('Invalid disaster zone.')
        routing.disasterZones.push(zone)
        try { saveDisasterZones(routing.disasterZones) } catch { persistenceWarning = 'Zone added for this session, but browser storage could not be updated.' }
        selectedHazardId = zone.id
      }
      drawing = null
      invalidateRoutes()
      if (persistenceWarning) instructions.textContent = persistenceWarning
    } catch (error) {
      instructions.textContent = error instanceof Error ? error.message : 'Could not save the map mark.'
    }
  })
  cancel.addEventListener('click', () => { drawing = null; refresh() })
  refresh()
  return { refresh, cancel() { drawing = null; refresh() } }
}
