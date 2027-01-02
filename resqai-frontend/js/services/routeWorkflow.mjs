import { geocodeLocation, waitForGeocodingLimit } from './geocodingService.mjs'
import { discoverRoutes } from './routePlanningService.mjs'

/** Runs one route request and commits only the newest result to the supplied UI state. */
export async function calculateRouteRequest({
  state,
  startQuery,
  destinationQuery,
  geocode = geocodeLocation,
  waitForLimit = waitForGeocodingLimit,
  discover = discoverRoutes,
}) {
  const requestId = state.requests.begin()
  state.status = 'loading'
  state.error = ''
  state.routes = []
  state.assessments = []
  state.start = null
  state.destination = null
  state.selectedRoute = 0
  state.recommendedRouteIndex = -1
  state.usedWaypointFallback = false

  const startText = startQuery.trim()
  const destinationText = destinationQuery.trim()
  if (!startText || !destinationText) {
    const error = 'Enter both a starting location and a destination to continue.'
    state.status = 'error'
    state.error = error
    return { stale: false, error }
  }

  try {
    const start = await geocode(startText)
    if (!state.requests.isCurrent(requestId)) return { stale: true }
    await waitForLimit()
    if (!state.requests.isCurrent(requestId)) return { stale: true }
    const destination = await geocode(destinationText)
    if (!state.requests.isCurrent(requestId)) return { stale: true }

    state.start = start
    state.destination = destination
    const result = await discover(
      start.coordinates,
      destination.coordinates,
      state.blockedRoads,
      state.disasterZones,
      state.pointImpactRadiusMeters,
    )
    if (!state.requests.isCurrent(requestId)) return { stale: true }

    state.assessments = result.assessments
    state.routes = result.assessments.map((item) => item.route)
    state.recommendedRouteIndex = result.recommended ? result.assessments.indexOf(result.recommended) : -1
    state.selectedRoute = state.recommendedRouteIndex >= 0 ? state.recommendedRouteIndex : 0
    state.usedWaypointFallback = result.usedWaypointFallback
    state.error = result.error
    state.status = result.assessments.length ? 'results' : result.error ? 'empty' : 'results'
    return { stale: false, result }
  } catch (reason) {
    if (!state.requests.isCurrent(requestId)) return { stale: true }
    const error = reason instanceof Error ? reason.message : 'Something went wrong. Please try again.'
    state.status = 'error'
    state.error = error
    return { stale: false, error }
  }
}

/** Keeps UI state and the map's selected polyline in sync. */
export function selectRoute(state, index, mapView) {
  if (!Number.isInteger(index) || index < 0 || index >= state.assessments.length) return false
  state.selectedRoute = index
  mapView?.selectRoute(index)
  return true
}
