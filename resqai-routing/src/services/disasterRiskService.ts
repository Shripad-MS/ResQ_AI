import type { Coordinates, DisasterZone, RouteOption } from '../types/routing'

/** Transparent defaults; callers may override them for local operating policy. */
export const DEFAULT_RISK_RULES = {
  pointImpactRadiusMeters: 250,
  severityWeights: { Low: 1, Moderate: 2, High: 4, Critical: 8 },
  riskPointsPerWeightedKilometer: 10,
  maxRiskScore: 100,
  cautionMaxScore: 10,
  distancePenaltyPerExtraKm: 0.25,
} as const

export type RouteRiskLevel = 'Relatively safe' | 'Caution' | 'Unsafe' | 'Blocked'
export interface EvaluatedRoute {
  route: RouteOption
  riskScore: number
  riskLevel: RouteRiskLevel
  exposedMeters: number
  impassableZones: string[]
  rankingScore: number
}

type Rules = {
  pointImpactRadiusMeters: number
  severityWeights: Record<DisasterZone['severity'], number>
  riskPointsPerWeightedKilometer: number
  maxRiskScore: number
  cautionMaxScore: number
  distancePenaltyPerExtraKm: number
}

const METERS_PER_DEGREE = 111_320
const MIN_INTERSECTION_EXPOSURE_METERS = 1
type XY = [number, number]

function project([lat, lon]: Coordinates, referenceLat: number): XY {
  return [lon * METERS_PER_DEGREE * Math.cos(referenceLat * Math.PI / 180), lat * METERS_PER_DEGREE]
}
function pointSegmentDistance(p: XY, a: XY, b: XY) {
  const dx = b[0] - a[0], dy = b[1] - a[1]
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy))
}
function circleExposure(a: XY, b: XY, center: XY, radius: number) {
  const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy)
  if (!length) return Math.hypot(a[0] - center[0], a[1] - center[1]) <= radius ? MIN_INTERSECTION_EXPOSURE_METERS : 0
  const fx = a[0] - center[0], fy = a[1] - center[1]
  const A = dx * dx + dy * dy, B = 2 * (fx * dx + fy * dy), C = fx * fx + fy * fy - radius * radius
  const discriminant = B * B - 4 * A * C
  if (discriminant < 0) return C <= 0 ? length : 0
  if (discriminant < 1e-8) {
    const t = -B / (2 * A)
    return t >= 0 && t <= 1 ? MIN_INTERSECTION_EXPOSURE_METERS : 0
  }
  const root = Math.sqrt(discriminant)
  const from = Math.max(0, (-B - root) / (2 * A)), to = Math.min(1, (-B + root) / (2 * A))
  return Math.max(0, to - from) * length
}
function onSegment(a: XY, p: XY, b: XY) {
  return pointSegmentDistance(p, a, b) < 0.01 && p[0] >= Math.min(a[0], b[0]) - .01 && p[0] <= Math.max(a[0], b[0]) + .01 && p[1] >= Math.min(a[1], b[1]) - .01 && p[1] <= Math.max(a[1], b[1]) + .01
}
function intersectionT(a: XY, b: XY, c: XY, d: XY): number | null {
  const rx = b[0] - a[0], ry = b[1] - a[1], sx = d[0] - c[0], sy = d[1] - c[1]
  const cross = (x: number, y: number, u: number, v: number) => x * v - y * u
  const denominator = cross(rx, ry, sx, sy), qx = c[0] - a[0], qy = c[1] - a[1]
  if (Math.abs(denominator) < 1e-8) {
    if (Math.abs(cross(qx, qy, rx, ry)) > 1e-8) return null
    const lengthSquared = rx * rx + ry * ry || 1
    const t0 = (qx * rx + qy * ry) / lengthSquared, t1 = t0 + (sx * rx + sy * ry) / lengthSquared
    return Math.max(0, Math.min(t0, t1, 1))
  }
  const t = cross(qx, qy, sx, sy) / denominator, u = cross(qx, qy, rx, ry) / denominator
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null
}
function insidePolygon(p: XY, ring: XY[]) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    if (onSegment(ring[j], p, ring[i])) return true
    const crosses = (ring[i][1] > p[1]) !== (ring[j][1] > p[1]) && p[0] < (ring[j][0] - ring[i][0]) * (p[1] - ring[i][1]) / (ring[j][1] - ring[i][1]) + ring[i][0]
    if (crosses) inside = !inside
  }
  return inside
}
function polygonExposure(a: XY, b: XY, ring: XY[]) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1])
  const cuts = [0, 1]
  let touchesBoundary = false
  for (let i = 0; i < ring.length; i += 1) {
    const t = intersectionT(a, b, ring[i], ring[(i + 1) % ring.length])
    if (t !== null) { cuts.push(t); touchesBoundary = true }
  }
  cuts.sort((x, y) => x - y)
  let insideLength = 0
  for (let i = 1; i < cuts.length; i += 1) {
    const from = cuts[i - 1], to = cuts[i], mid = (from + to) / 2
    if (insidePolygon([a[0] + (b[0] - a[0]) * mid, a[1] + (b[1] - a[1]) * mid], ring)) insideLength += (to - from) * length
  }
  return insideLength || (touchesBoundary ? MIN_INTERSECTION_EXPOSURE_METERS : 0)
}

function segmentZoneExposure(aCoord: Coordinates, bCoord: Coordinates, zone: DisasterZone, rules: Rules) {
  const refLat = (aCoord[0] + bCoord[0]) / 2
  const a = project(aCoord, refLat), b = project(bCoord, refLat)
  const geometry = zone.geometry
  if (geometry.type === 'Point') return circleExposure(a, b, project(geometry.coordinates, refLat), geometry.impactRadiusMeters ?? rules.pointImpactRadiusMeters)
  if (geometry.type === 'Circle') return circleExposure(a, b, project(geometry.center, refLat), Math.max(0, geometry.radiusMeters))
  if (geometry.coordinates.length < 3) return 0
  return polygonExposure(a, b, geometry.coordinates.map((point) => project(point, refLat)))
}

function exposureForZone(route: RouteOption, zone: DisasterZone, rules: Rules) {
  let meters = 0
  for (let i = 1; i < route.geometry.length; i += 1) meters += segmentZoneExposure(route.geometry[i - 1], route.geometry[i], zone, rules)
  return meters
}

export function evaluateRoutes(routes: RouteOption[], zones: DisasterZone[], overrides: Partial<Rules> = {}): EvaluatedRoute[] {
  const rules: Rules = { ...DEFAULT_RISK_RULES, ...overrides, severityWeights: { ...DEFAULT_RISK_RULES.severityWeights, ...overrides.severityWeights } }
  const evaluated = routes.map((route) => {
    let weightedExposureKm = 0, exposedMeters = 0
    const impassableZones: string[] = []
    for (const zone of zones) {
      const exposure = exposureForZone(route, zone, rules)
      if (exposure <= 0) continue
      exposedMeters += exposure
      weightedExposureKm += exposure / 1000 * rules.severityWeights[zone.severity]
      if (zone.impassable) impassableZones.push(zone.id)
    }
    const rawRiskScore = weightedExposureKm * rules.riskPointsPerWeightedKilometer
    const riskScore = Math.min(rules.maxRiskScore, rawRiskScore > 0 ? Math.max(1, Math.round(rawRiskScore)) : 0)
    const riskLevel: RouteRiskLevel = impassableZones.length ? 'Blocked' : riskScore === 0 ? 'Relatively safe' : riskScore <= rules.cautionMaxScore ? 'Caution' : 'Unsafe'
    return { route, riskScore, riskLevel, exposedMeters: Math.round(exposedMeters), impassableZones, rankingScore: riskScore }
  })
  const shortestDistance = evaluated.length ? Math.min(...evaluated.map((item) => item.route.distanceMeters)) : 0
  for (const item of evaluated) item.rankingScore += Math.max(0, item.route.distanceMeters - shortestDistance) / 1000 * rules.distancePenaltyPerExtraKm
  return evaluated.sort((a, b) => Number(a.riskLevel === 'Blocked') - Number(b.riskLevel === 'Blocked') || a.rankingScore - b.rankingScore || a.route.distanceMeters - b.route.distanceMeters)
}

export function recommendRoute(routes: RouteOption[], zones: DisasterZone[], rules?: Partial<Rules>) {
  const evaluated = evaluateRoutes(routes, zones, rules)
  return { evaluated, recommended: evaluated.find((item) => item.riskLevel === 'Relatively safe' || item.riskLevel === 'Caution') ?? null }
}
