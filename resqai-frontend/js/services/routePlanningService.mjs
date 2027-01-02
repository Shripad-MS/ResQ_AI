import { filterRoutesAvoidingBlockedRoads } from './blockedRoadService.mjs'
import { evaluateRoutes } from './disasterRiskService.mjs'
import { getDetourRoutes, getRoutes } from './routingService.mjs'

const defaultProviders = { getRoutes, getDetourRoutes }
const isEligible = (assessment) => assessment.riskLevel === 'Relatively safe' || assessment.riskLevel === 'Caution'
const routeKey = (route) => route.geometry.map(([lat, lon]) => `${lat.toFixed(4)},${lon.toFixed(4)}`).join(';')

/** Gets OSRM candidates, rejects marked road segments, scores disaster exposure, and only recommends eligible routes. */
export async function discoverRoutes(start, destination, blockedRoads, disasterZones, pointImpactRadiusMeters, providers = defaultProviders) {
  const rules = { pointImpactRadiusMeters }
  const initial = filterRoutesAvoidingBlockedRoads(await providers.getRoutes(start, destination), blockedRoads)
  let combined = initial
  let assessments = evaluateRoutes(combined, disasterZones, rules)
  let recommended = assessments.find(isEligible) ?? null
  let usedWaypointFallback = false

  if (!recommended) {
    usedWaypointFallback = true
    let detours = []
    try { detours = filterRoutesAvoidingBlockedRoads(await providers.getDetourRoutes(start, destination), blockedRoads) } catch { /* Keep initial candidates and report their suitability below. */ }
    const unique = new Map()
    for (const route of [...initial, ...detours]) unique.set(routeKey(route), route)
    combined = [...unique.values()]
    assessments = evaluateRoutes(combined, disasterZones, rules)
    recommended = assessments.find(isEligible) ?? null
  }

  let error = ''
  if (!recommended && assessments.length && assessments.every((item) => item.riskLevel === 'Blocked')) {
    error = 'No suitable route is available: every route found crosses an area marked impassable. Adjust the zones or try another destination.'
  } else if (!recommended) {
    error = 'No relatively safe or caution-level route was found, including waypoint detours. Review the disaster zones or try another destination.'
  }
  return { assessments, recommended, usedWaypointFallback, error }
}
