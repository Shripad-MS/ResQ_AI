import assert from 'node:assert/strict'
import test from 'node:test'
import { discoverRoutes } from '../js/services/routePlanningService.mjs'

const route = (distanceMeters, geometry) => ({ distanceMeters, durationSeconds: Math.round(distanceMeters / 10), geometry })
const direct = route(2200, [[0, -0.01], [0, 0.01]])
const clearDetour = route(3100, [[0.01, -0.01], [0.01, 0.01]])
const impassableCircle = { id: 'closed', disasterType: 'Fire', severity: 'Critical', impassable: true, geometry: { type: 'Circle', center: [0, 0], radiusMeters: 250 } }
const providers = (initial, detours = []) => ({ getRoutes: async () => initial, getDetourRoutes: async () => detours })

test('no disaster zones recommends the shortest available route without fallback', async () => {
  const result = await discoverRoutes([0, -0.01], [0, 0.01], [], [], 250, providers([direct, clearDetour]))
  assert.equal(result.recommended?.route, direct)
  assert.equal(result.recommended?.riskLevel, 'Relatively safe')
  assert.equal(result.usedWaypointFallback, false)
  assert.equal(result.error, '')
})

test('a point hazard near the candidate route contributes exposure', async () => {
  const point = { id: 'point', disasterType: 'Flood', severity: 'High', geometry: { type: 'Point', coordinates: [0, 0.001] } }
  const result = await discoverRoutes([0, -0.01], [0, 0.01], [], [point], 250, providers([direct, clearDetour]))
  const exposed = result.assessments.find((item) => item.route === direct)
  assert.ok(exposed.exposedMeters >= 400)
  assert.equal(result.recommended?.route, clearDetour)
})

test('the shortest impassable route remains visible as blocked while a longer route is recommended', async () => {
  const result = await discoverRoutes([0, -0.01], [0, 0.01], [], [impassableCircle], 250, providers([direct, clearDetour]))
  assert.equal(result.recommended?.route, clearDetour)
  assert.equal(result.assessments.find((item) => item.route === direct)?.riskLevel, 'Blocked')
  assert.equal(result.assessments.length, 2)
  assert.equal(result.usedWaypointFallback, false)
})

test('all available unsafe or blocked routes produce no recommendation and a clear error', async () => {
  const unsafe = { ...impassableCircle, id: 'intense', impassable: false }
  const result = await discoverRoutes([0, -0.01], [0, 0.01], [], [unsafe], 250, providers([direct], [direct]))
  assert.equal(result.recommended, null)
  assert.equal(result.assessments[0].riskLevel, 'Unsafe')
  assert.match(result.error, /No relatively safe or caution-level route/)
})

test('no additional alternative is handled when OSRM detours return none', async () => {
  const result = await discoverRoutes([0, -0.01], [0, 0.01], [], [impassableCircle], 250, providers([direct], []))
  assert.equal(result.usedWaypointFallback, true)
  assert.equal(result.recommended, null)
  assert.match(result.error, /marked impassable/)
})

test('detour provider failure preserves and reports the initial candidates', async () => {
  const failingProvider = { getRoutes: async () => [direct], getDetourRoutes: async () => { throw new Error('routing fallback unavailable') } }
  const result = await discoverRoutes([0, -0.01], [0, 0.01], [], [impassableCircle], 250, failingProvider)
  assert.equal(result.assessments.length, 1)
  assert.equal(result.recommended, null)
  assert.match(result.error, /marked impassable/)
})
