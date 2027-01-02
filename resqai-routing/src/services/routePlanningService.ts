import { filterRoutesAvoidingBlockedRoads } from './blockedRoadService.ts'
import { evaluateRoutes, type EvaluatedRoute } from './disasterRiskService.ts'
import { getDetourRoutes, getRoutes } from './routingService.ts'
import type { BlockedRoad, Coordinates, DisasterZone, RouteOption } from '../types/routing.ts'

export interface RouteDiscoveryResult {
  assessments: EvaluatedRoute[]
  recommended: EvaluatedRoute | null
  usedWaypointFallback: boolean
  error: string
}

export interface RouteProviders {
  getRoutes: (start: Coordinates, destination: Coordinates) => Promise<RouteOption[]>
  getDetourRoutes: (start: Coordinates, destination: Coordinates) => Promise<RouteOption[]>
}

const defaultProviders: RouteProviders = { getRoutes, getDetourRoutes }
const isEligible = (assessment: EvaluatedRoute) => assessment.riskLevel === 'Relatively safe' || assessment.riskLevel === 'Caution'
const routeKey = (route: RouteOption) => route.geometry.map(([lat, lon]) => `${lat.toFixed(4)},${lon.toFixed(4)}`).join(';')

/** Gets OSRM candidates, rejects marked road segments, scores disaster exposure, and only recommends eligible routes. */
export async function discoverRoutes(
  start: Coordinates,
  destination: Coordinates,
  blockedRoads: BlockedRoad[],
  disasterZones: DisasterZone[],
  pointImpactRadiusMeters: number,
  providers: RouteProviders = defaultProviders,
): Promise<RouteDiscoveryResult> {
  const rules = { pointImpactRadiusMeters }
  const initial = filterRoutesAvoidingBlockedRoads(await providers.getRoutes(start, destination), blockedRoads)
  let combined = initial
  let assessments = evaluateRoutes(combined, disasterZones, rules)
  let recommended = assessments.find(isEligible) ?? null
  let usedWaypointFallback = false

  if (!recommended) {
    usedWaypointFallback = true
    let detours: RouteOption[] = []
    try { detours = filterRoutesAvoidingBlockedRoads(await providers.getDetourRoutes(start, destination), blockedRoads) } catch { /* Keep initial candidates and report their suitability below. */ }
    const unique = new Map<string, RouteOption>()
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
