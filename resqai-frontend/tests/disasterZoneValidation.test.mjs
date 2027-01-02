import assert from 'node:assert/strict'
import test from 'node:test'
import { isDisasterZone } from '../js/services/routingTypes.mjs'

const validPoint = { id: 'zone-1', disasterType: 'Flood', severity: 'High', geometry: { type: 'Point', coordinates: [12.5, 77.5] } }

test('accepts valid stored zones in latitude/longitude order', () => {
  assert.equal(isDisasterZone(validPoint), true)
})

test('rejects invalid coordinates, radii, severities, and undersized polygons', () => {
  assert.equal(isDisasterZone({ ...validPoint, geometry: { type: 'Point', coordinates: [95, 77] } }), false)
  assert.equal(isDisasterZone({ ...validPoint, geometry: { type: 'Circle', center: [12, 77], radiusMeters: -1 } }), false)
  assert.equal(isDisasterZone({ ...validPoint, severity: 'Extreme' }), false)
  assert.equal(isDisasterZone({ ...validPoint, geometry: { type: 'Polygon', coordinates: [[0, 0], [1, 1]] } }), false)
})
