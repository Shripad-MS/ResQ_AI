import type { BlockedRoad, Coordinates, RouteOption } from '../types/routing'

const AVOIDANCE_CORRIDOR_METERS = 15
const METERS_PER_DEGREE = 111_320

function project(point: Coordinates, referenceLatitude: number): [number, number] {
  const [latitude, longitude] = point
  return [
    longitude * METERS_PER_DEGREE * Math.cos((referenceLatitude * Math.PI) / 180),
    latitude * METERS_PER_DEGREE,
  ]
}

function pointToSegmentDistance(point: [number, number], start: [number, number], end: [number, number]) {
  const [px, py] = point
  const [ax, ay] = start
  const [bx, by] = end
  const dx = bx - ax
  const dy = by - ay
  const lengthSquared = dx * dx + dy * dy
  if (lengthSquared === 0) return Math.hypot(px - ax, py - ay)
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSquared))
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy))
}

function orientation(a: [number, number], b: [number, number], c: [number, number]) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
}

function segmentsIntersect(a: [number, number], b: [number, number], c: [number, number], d: [number, number]) {
  const abC = orientation(a, b, c)
  const abD = orientation(a, b, d)
  const cdA = orientation(c, d, a)
  const cdB = orientation(c, d, b)
  const onSegment = (start: [number, number], point: [number, number], end: [number, number]) =>
    point[0] >= Math.min(start[0], end[0]) - 1e-7 && point[0] <= Math.max(start[0], end[0]) + 1e-7 &&
    point[1] >= Math.min(start[1], end[1]) - 1e-7 && point[1] <= Math.max(start[1], end[1]) + 1e-7

  if (Math.abs(abC) < 1e-7 && onSegment(a, c, b)) return true
  if (Math.abs(abD) < 1e-7 && onSegment(a, d, b)) return true
  if (Math.abs(cdA) < 1e-7 && onSegment(c, a, d)) return true
  if (Math.abs(cdB) < 1e-7 && onSegment(c, b, d)) return true
  return (abC > 0) !== (abD > 0) && (cdA > 0) !== (cdB > 0)
}

function segmentDistance(a: [number, number], b: [number, number], c: [number, number], d: [number, number]) {
  if (segmentsIntersect(a, b, c, d)) return 0
  return Math.min(
    pointToSegmentDistance(a, c, d),
    pointToSegmentDistance(b, c, d),
    pointToSegmentDistance(c, a, b),
    pointToSegmentDistance(d, a, b),
  )
}

function routeTouchesBlockedRoad(route: RouteOption, blockedRoad: BlockedRoad) {
  const referenceLatitude = (blockedRoad.start[0] + blockedRoad.end[0]) / 2
  const blockedStart = project(blockedRoad.start, referenceLatitude)
  const blockedEnd = project(blockedRoad.end, referenceLatitude)

  for (let index = 1; index < route.geometry.length; index += 1) {
    const routeStart = project(route.geometry[index - 1], referenceLatitude)
    const routeEnd = project(route.geometry[index], referenceLatitude)
    if (segmentDistance(routeStart, routeEnd, blockedStart, blockedEnd) <= AVOIDANCE_CORRIDOR_METERS) return true
  }
  return false
}

/** Rejects provider routes that cross or pass within 15 m of any marked segment. */
export function filterRoutesAvoidingBlockedRoads(routes: RouteOption[], blockedRoads: BlockedRoad[]) {
  if (blockedRoads.length === 0) return routes
  return routes.filter((route) => blockedRoads.every((blockedRoad) => !routeTouchesBlockedRoad(route, blockedRoad)))
}
