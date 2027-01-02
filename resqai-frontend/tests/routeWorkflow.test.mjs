import assert from 'node:assert/strict'
import test from 'node:test'
import { RequestSequence } from '../js/services/requestSequence.mjs'
import { calculateRouteRequest, selectRoute } from '../js/services/routeWorkflow.mjs'

function createState() {
  return {
    requests: new RequestSequence(),
    status: 'idle',
    start: null,
    destination: null,
    routes: [],
    assessments: [],
    selectedRoute: 0,
    recommendedRouteIndex: -1,
    usedWaypointFallback: false,
    blockedRoads: [{ id: 'closed-road' }],
    disasterZones: [{ id: 'zone-1' }],
    pointImpactRadiusMeters: 450,
    error: '',
  }
}

const route = (distanceMeters) => ({ distanceMeters, durationSeconds: distanceMeters / 10, geometry: [[12, 77], [12.1, 77.1]] })
const assessment = (distanceMeters, riskLevel = 'Relatively safe') => ({
  route: route(distanceMeters), riskLevel, riskScore: riskLevel === 'Relatively safe' ? 0 : 35,
  exposedMeters: 0, impassableZones: [], rankingScore: distanceMeters / 1000,
})

test('route request validates both inputs before calling providers', async () => {
  const state = createState()
  let calls = 0
  const outcome = await calculateRouteRequest({
    state,
    startQuery: ' Rescue centre ',
    destinationQuery: '  ',
    geocode: async () => { calls += 1 },
    waitForLimit: async () => { calls += 1 },
    discover: async () => { calls += 1 },
  })
  assert.equal(outcome.error, 'Enter both a starting location and a destination to continue.')
  assert.equal(state.status, 'error')
  assert.equal(state.error, outcome.error)
  assert.equal(calls, 0)
})

test('successful request geocodes sequentially, discovers routes, and selects the recommendation', async () => {
  const state = createState()
  const calls = []
  const first = assessment(2200)
  const recommended = assessment(3100, 'Caution')
  const result = { assessments: [first, recommended], recommended, usedWaypointFallback: true, error: '' }
  const outcome = await calculateRouteRequest({
    state,
    startQuery: ' Rescue centre ',
    destinationQuery: 'Affected town',
    geocode: async (query) => { calls.push(`geocode:${query}`); return { label: query, coordinates: query === 'Rescue centre' ? [12, 77] : [13, 78] } },
    waitForLimit: async () => { calls.push('spacing') },
    discover: async (...args) => { calls.push('discover'); assert.deepEqual(args, [[12, 77], [13, 78], state.blockedRoads, state.disasterZones, 450]); return result },
  })
  assert.deepEqual(calls, ['geocode:Rescue centre', 'spacing', 'geocode:Affected town', 'discover'])
  assert.equal(outcome.stale, false)
  assert.equal(state.status, 'results')
  assert.equal(state.start.label, 'Rescue centre')
  assert.deepEqual(state.routes, [first.route, recommended.route])
  assert.equal(state.recommendedRouteIndex, 1)
  assert.equal(state.selectedRoute, 1)
  assert.equal(state.usedWaypointFallback, true)
})

test('geocoding provider errors become a visible route error state', async () => {
  const state = createState()
  const outcome = await calculateRouteRequest({
    state,
    startQuery: 'Nowhere',
    destinationQuery: 'Somewhere',
    geocode: async () => { throw new Error('Location search is temporarily unavailable.') },
  })
  assert.equal(outcome.error, 'Location search is temporarily unavailable.')
  assert.equal(state.status, 'error')
  assert.match(state.error, /temporarily unavailable/)
})

test('no eligible routes remain available for comparison but none is recommended', async () => {
  const state = createState()
  const unsafe = assessment(2200, 'Unsafe')
  const blocked = { ...assessment(3000, 'Blocked'), impassableZones: ['zone-1'] }
  await calculateRouteRequest({
    state,
    startQuery: 'Start',
    destinationQuery: 'End',
    geocode: async (query) => ({ label: query, coordinates: query === 'Start' ? [1, 2] : [3, 4] }),
    waitForLimit: async () => {},
    discover: async () => ({ assessments: [unsafe, blocked], recommended: null, usedWaypointFallback: true, error: 'No suitable candidate is available.' }),
  })
  assert.equal(state.status, 'results')
  assert.equal(state.recommendedRouteIndex, -1)
  assert.equal(state.selectedRoute, 0)
  assert.deepEqual(state.assessments, [unsafe, blocked])
  assert.equal(state.error, 'No suitable candidate is available.')
})

test('stale geocoding responses cannot overwrite a newer calculation', async () => {
  const state = createState()
  let resolveOldStart
  const oldStart = new Promise((resolve) => { resolveOldStart = resolve })
  const geocode = async (query) => {
    if (query === 'Old start') return oldStart
    return { label: query, coordinates: query === 'New start' ? [10, 20] : [30, 40] }
  }
  const oldRequest = calculateRouteRequest({
    state, startQuery: 'Old start', destinationQuery: 'Old end', geocode,
    waitForLimit: async () => {}, discover: async () => { throw new Error('Old response should not reach routing') },
  })
  const newRequest = calculateRouteRequest({
    state, startQuery: 'New start', destinationQuery: 'New end', geocode,
    waitForLimit: async () => {},
    discover: async () => {
      const result = { assessments: [assessment(2500)], recommended: null, usedWaypointFallback: false, error: '' }
      return result
    },
  })
  await newRequest
  resolveOldStart({ label: 'Old start', coordinates: [1, 1] })
  assert.equal((await oldRequest).stale, true)
  assert.equal(state.start.label, 'New start')
  assert.equal(state.destination.label, 'New end')
})

test('stale route-provider responses cannot overwrite a newer completed route set', async () => {
  const state = createState()
  let resolveOldDiscovery
  let markOldDiscoveryCalled
  const oldDiscovery = new Promise((resolve) => { resolveOldDiscovery = resolve })
  const oldDiscoveryCalled = new Promise((resolve) => { markOldDiscoveryCalled = resolve })
  const geocode = async (query) => ({ label: query, coordinates: query === 'Old start' ? [1, 1] : query === 'New start' ? [10, 20] : [30, 40] })
  const oldRequest = calculateRouteRequest({
    state, startQuery: 'Old start', destinationQuery: 'Old end', geocode,
    waitForLimit: async () => {}, discover: async () => { markOldDiscoveryCalled(); return oldDiscovery },
  })
  await oldDiscoveryCalled
  const newAssessment = assessment(3400)
  await calculateRouteRequest({
    state, startQuery: 'New start', destinationQuery: 'New end', geocode,
    waitForLimit: async () => {},
    discover: async () => ({ assessments: [newAssessment], recommended: newAssessment, usedWaypointFallback: false, error: '' }),
  })
  resolveOldDiscovery({ assessments: [assessment(1200)], recommended: null, usedWaypointFallback: false, error: 'old error' })
  assert.equal((await oldRequest).stale, true)
  assert.equal(state.start.label, 'New start')
  assert.equal(state.routes[0], newAssessment.route)
  assert.equal(state.error, '')
})

test('route selection updates both application and map selection state', () => {
  const state = createState()
  state.assessments = [assessment(2000), assessment(3000)]
  let mapSelection = null
  const changed = selectRoute(state, 1, { selectRoute(index) { mapSelection = index } })
  assert.equal(changed, true)
  assert.equal(state.selectedRoute, 1)
  assert.equal(mapSelection, 1)
  assert.equal(selectRoute(state, 2, { selectRoute() { throw new Error('invalid route should not be selected') } }), false)
})
