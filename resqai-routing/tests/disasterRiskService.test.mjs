import assert from 'node:assert/strict'
import test from 'node:test'
import { evaluateRoutes, recommendRoute } from '../src/services/disasterRiskService.ts'

const route = (distanceMeters, geometry) => ({ distanceMeters, durationSeconds: distanceMeters / 10, geometry })
const crossing = route(2200, [[0, -0.01], [0, 0.01]])
const clear = route(2600, [[0.01, -0.01], [0.01, 0.01]])
const zone = (geometry, values = {}) => ({ id: 'hazard', disasterType: 'Flood', severity: 'High', geometry, ...values })

test('point hazard uses its configurable default impact radius and reports exposure', () => {
  const point = zone({ type: 'Point', coordinates: [0, 0] })
  const assessment = evaluateRoutes([crossing, clear], [point]).find((item) => item.route === crossing)
  assert.ok(assessment.exposedMeters >= 400 && assessment.exposedMeters <= 510)
  assert.equal(assessment.riskLevel, 'Unsafe')
  assert.equal(evaluateRoutes([crossing], [point], { pointImpactRadiusMeters: 20 })[0].exposedMeters, 40)
})

test('explicit point impact radius and circle geometry measure partial route exposure', () => {
  const point = zone({ type: 'Point', coordinates: [0, 0], impactRadiusMeters: 100 })
  const circle = zone({ type: 'Circle', center: [0, 0], radiusMeters: 100 })
  assert.equal(evaluateRoutes([crossing], [point])[0].exposedMeters, 200)
  assert.equal(evaluateRoutes([crossing], [circle])[0].exposedMeters, 200)
})

test('polygon geometry detects a crossing and measures only the portion inside', () => {
  const polygon = zone({ type: 'Polygon', coordinates: [[-0.001, -0.002], [-0.001, 0.002], [0.001, 0.002], [0.001, -0.002]] })
  const assessment = evaluateRoutes([crossing, clear], [polygon]).find((item) => item.route === crossing)
  assert.ok(assessment.exposedMeters >= 400 && assessment.exposedMeters <= 450)
  assert.equal(assessment.riskLevel, 'Unsafe')
})

test('impassable zone intersections are blocked and never recommended', () => {
  const impassable = zone({ type: 'Circle', center: [0, 0], radiusMeters: 100 }, { impassable: true })
  const result = recommendRoute([crossing, clear], [impassable])
  assert.equal(result.recommended?.route, clear)
  assert.equal(result.evaluated.find((item) => item.route === crossing)?.riskLevel, 'Blocked')
  assert.equal(recommendRoute([crossing], [impassable]).recommended, null)
})

test('severity-weighted risk can prefer a longer route with substantially lower exposure', () => {
  const low = route(2200, [[0, -0.01], [0, 0.01]])
  const longClear = route(3000, [[0.01, -0.01], [0.01, 0.01]])
  const assessment = recommendRoute([low, longClear], [zone({ type: 'Circle', center: [0, 0], radiusMeters: 500 }, { severity: 'Critical' })])
  assert.equal(assessment.recommended?.route, longClear)
  assert.ok(assessment.evaluated[0].rankingScore < assessment.evaluated[1].rankingScore)
})

test('an unsafe route is not returned as a recommendation, and the caution threshold is configurable', () => {
  const intense = zone({ type: 'Circle', center: [0, 0], radiusMeters: 500 }, { severity: 'Critical' })
  assert.equal(recommendRoute([crossing], [intense]).recommended, null)
  assert.equal(evaluateRoutes([crossing], [intense], { cautionMaxScore: 100 })[0].riskLevel, 'Caution')
})

test('multiple disaster zones contribute independently to the route risk score', () => {
  const first = zone({ type: 'Circle', center: [0, -0.003], radiusMeters: 80 }, { id: 'first', severity: 'Moderate' })
  const second = zone({ type: 'Circle', center: [0, 0.003], radiusMeters: 80 }, { id: 'second', severity: 'High' })
  const separate = evaluateRoutes([crossing], [first, second])[0]
  const firstOnly = evaluateRoutes([crossing], [first])[0]
  assert.ok(separate.exposedMeters > firstOnly.exposedMeters)
  assert.ok(separate.riskScore > firstOnly.riskScore)
})
