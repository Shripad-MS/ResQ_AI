import assert from 'node:assert/strict'
import test from 'node:test'
import { createBlockedRoad, createDisasterZone, validBlockedRoad } from '../js/services/mapTools.mjs'
import { isDisasterZone } from '../js/services/routingTypes.mjs'

test('blocked segment constructor preserves latitude/longitude coordinate order', () => {
  const road = createBlockedRoad([12.3, 77.4], [12.31, 77.42], 'road-1')
  assert.deepEqual(road, { id: 'road-1', start: [12.3, 77.4], end: [12.31, 77.42] })
  assert.equal(validBlockedRoad(road), true)
})

test('blocked segment rejects invalid and identical endpoints', () => {
  assert.throws(() => createBlockedRoad([91, 0], [0, 0]), /distinct valid map points/)
  assert.throws(() => createBlockedRoad([1, 2], [1, 2]), /distinct valid map points/)
})

test('hazard constructors validate point defaults, circle radius, polygon points, and severity', () => {
  const point = createDisasterZone({ geometryType: 'Point', coordinates: [[12, 77]], severity: 'High', disasterType: 'Flood', id: 'point' })
  assert.deepEqual(point.geometry, { type: 'Point', coordinates: [12, 77] })
  assert.equal(isDisasterZone(point), true)
  const circle = createDisasterZone({ geometryType: 'Circle', coordinates: [[12, 77]], radiusMeters: 800, severity: 'Critical', disasterType: 'Fire', impassable: true, id: 'circle' })
  assert.equal(circle.geometry.radiusMeters, 800)
  assert.equal(circle.impassable, true)
  const polygon = createDisasterZone({ geometryType: 'Polygon', coordinates: [[12, 77], [12.1, 77], [12.1, 77.1]], severity: 'Moderate', disasterType: 'Landslide', id: 'polygon' })
  assert.equal(isDisasterZone(polygon), true)
  assert.throws(() => createDisasterZone({ geometryType: 'Circle', coordinates: [[12, 77]], radiusMeters: 0, severity: 'Extreme', disasterType: 'Flood' }), /invalid/)
  assert.throws(() => createDisasterZone({ geometryType: 'Polygon', coordinates: [[12, 77], [12.1, 77]], severity: 'Low', disasterType: 'Flood' }), /invalid/)
})
