import assert from 'node:assert/strict'
import test from 'node:test'
import { loadDisasterZones, saveDisasterZones } from '../js/state/appState.js'

function fakeStorage(initial = '[]') {
  let value = initial
  return {
    getItem() { return value },
    setItem(_key, next) { value = next },
    read() { return value },
  }
}

const validZone = { id: 'zone-1', disasterType: 'Flood', severity: 'High', geometry: { type: 'Point', coordinates: [12, 77] } }

test('saved disaster zones are restored and invalid stored entries are filtered', () => {
  const storage = fakeStorage(JSON.stringify([validZone, { ...validZone, severity: 'Extreme' }]))
  assert.deepEqual(loadDisasterZones(storage), [validZone])
})

test('saving zones keeps only validated zones in the existing storage key', () => {
  const storage = fakeStorage()
  assert.deepEqual(saveDisasterZones([validZone, { ...validZone, geometry: { type: 'Circle', center: [95, 77], radiusMeters: 30 } }], storage), [validZone])
  assert.deepEqual(JSON.parse(storage.read()), [validZone])
})
