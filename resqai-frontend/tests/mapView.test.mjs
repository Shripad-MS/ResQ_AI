import test from 'node:test'
import assert from 'node:assert/strict'
import { initializeMap } from '../js/map/mapView.js'

function createLeafletMock() {
  const groups = []
  const shapes = []
  const map = {
    handlers: {},
    on(name, callback) { this.handlers[name] = callback; return this },
    setView() { return this },
    fitBounds(points) { this.bounds = points; return this },
    invalidateSize() {},
  }
  class Shape {
    constructor(type, coordinates, options = {}) {
      this.type = type
      this.coordinates = coordinates
      this.options = { ...options }
      this.handlers = {}
      shapes.push(this)
    }
    addTo(group) { group.layers.push(this); this.group = group; return this }
    bindTooltip(value) { this.tooltip = value; return this }
    on(name, callback) { this.handlers[name] = callback; return this }
    setStyle(style) { Object.assign(this.options, style); return this }
    bringToFront() { this.front = true; return this }
  }
  const L = {
    DomEvent: { stopPropagation() {} },
    map() { return map },
    tileLayer() { return { addTo() { return this } } },
    layerGroup() { return { layers: [], addTo() { groups.push(this); return this }, clearLayers() { this.layers = [] } } },
    polyline: (coordinates, options) => new Shape('polyline', coordinates, options),
    circle: (coordinates, options) => new Shape('circle', coordinates, options),
    circleMarker: (coordinates, options) => new Shape('circleMarker', coordinates, options),
    polygon: (coordinates, options) => new Shape('polygon', coordinates, options),
    latLngBounds: (coordinates) => coordinates,
  }
  return { L, map, groups, shapes }
}

test('renders route, blocked-road, and all hazard geometries using latitude/longitude data', () => {
  const priorL = globalThis.L
  const priorDocument = globalThis.document
  const priorAnimationFrame = globalThis.requestAnimationFrame
  const empty = { hidden: false }
  const { L, map, groups, shapes } = createLeafletMock()
  globalThis.L = L
  globalThis.document = { querySelector(selector) { return selector === '#response-map' ? {} : selector === '#map-empty' ? empty : null } }
  globalThis.requestAnimationFrame = (callback) => callback()

  try {
    const view = initializeMap()
    const routeGeometry = [[12, 77], [12.1, 77.2]]
    const roadStart = [12.02, 77.03]
    const roadEnd = [12.04, 77.08]
    const polygonCoordinates = [[12.01, 77.01], [12.02, 77.01], [12.02, 77.02]]
    const assessments = [{ route: { geometry: routeGeometry }, riskLevel: 'Caution' }]
    const disasterZones = [
      { id: 'point', disasterType: 'Flood', severity: 'High', geometry: { type: 'Point', coordinates: [12.01, 77.01], impactRadiusMeters: 400 } },
      { id: 'circle', disasterType: 'Fire', severity: 'Critical', geometry: { type: 'Circle', center: [12.03, 77.03], radiusMeters: 600 } },
      { id: 'polygon', disasterType: 'Landslide', severity: 'Moderate', impassable: true, geometry: { type: 'Polygon', coordinates: polygonCoordinates } },
    ]
    view.render({ assessments, selectedRoute: 0, blockedRoads: [{ start: roadStart, end: roadEnd }], disasterZones })

    assert.equal(groups.length, 3)
    assert.ok(groups[0].layers.some((shape) => shape.type === 'polyline' && shape.coordinates === routeGeometry))
    assert.ok(groups[2].layers.some((shape) => shape.type === 'polyline' && shape.coordinates[0] === roadStart && shape.coordinates[1] === roadEnd))
    assert.ok(groups[2].layers.some((shape) => shape.type === 'circle' && shape.coordinates[0] === 12.01 && shape.options.radius === 400))
    assert.ok(groups[2].layers.some((shape) => shape.type === 'circleMarker' && shape.coordinates[0] === 12.01))
    assert.ok(groups[2].layers.some((shape) => shape.type === 'circle' && shape.coordinates[0] === 12.03 && shape.options.radius === 600))
    assert.ok(groups[2].layers.some((shape) => shape.type === 'polygon' && shape.coordinates === polygonCoordinates))
    assert.ok(map.bounds.includes(routeGeometry[0]) && map.bounds.includes(routeGeometry[1]))
    assert.equal(empty.hidden, true)

    view.render({ assessments: [{ route: { geometry: [[13, 78], [13.1, 78.2]] }, riskLevel: 'Unsafe' }], selectedRoute: 0, disasterZones })
    assert.equal(groups[0].layers.length, 1)
    assert.equal(groups[2].layers.length, 4)
    assert.equal(shapes.find((shape) => shape.type === 'polygon').options.color, '#c33f47')
  } finally {
    globalThis.L = priorL
    globalThis.document = priorDocument
    globalThis.requestAnimationFrame = priorAnimationFrame
  }
})
