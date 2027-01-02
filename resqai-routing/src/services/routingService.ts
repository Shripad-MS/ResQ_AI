import type { Coordinates, RouteOption } from '../types/routing'

const ROUTING_URL = 'https://router.project-osrm.org/route/v1/driving'

interface OsrmResponse {
  code: string
  routes?: Array<{
    distance: number
    duration: number
    geometry: { coordinates: Array<[number, number]> }
  }>
}

export async function getRoutes(start: Coordinates, destination: Coordinates): Promise<RouteOption[]> {
  const coordinates = `${start[1]},${start[0]};${destination[1]},${destination[0]}`
  const params = new URLSearchParams({ overview: 'full', geometries: 'geojson', alternatives: '3' })
  let response: Response
  try {
    response = await fetch(`${ROUTING_URL}/${coordinates}?${params}`, {
      signal: AbortSignal.timeout(15_000),
    })
  } catch (reason) {
    if (reason instanceof DOMException && reason.name === 'TimeoutError') {
      throw new Error('Route calculation timed out. Check your connection and try again.')
    }
    throw new Error('Could not reach the routing service. Check your connection and try again.')
  }

  if (!response.ok) throw new Error('The routing service is temporarily unavailable. Please try again.')
  let data: OsrmResponse
  try {
    data = await response.json()
  } catch {
    throw new Error('The routing service returned an unreadable response. Please try again.')
  }
  if (data.code !== 'Ok' || !data.routes?.length) {
    throw new Error('No drivable route was found between these locations. Check the locations and try again.')
  }

  const hasInvalidRoute = data.routes.some((route) =>
    !Number.isFinite(route.distance) || route.distance < 0 ||
    !Number.isFinite(route.duration) || route.duration < 0 ||
    !route.geometry?.coordinates || route.geometry.coordinates.length < 2 ||
    route.geometry.coordinates.some(([longitude, latitude]) =>
      !Number.isFinite(longitude) || longitude < -180 || longitude > 180 ||
      !Number.isFinite(latitude) || latitude < -90 || latitude > 90),
  )
  if (hasInvalidRoute) throw new Error('The routing service returned incomplete route data. Please try again.')

  return data.routes.map((route) => ({
    distanceMeters: route.distance,
    durationSeconds: route.duration,
    geometry: route.geometry.coordinates.map(([longitude, latitude]) => [latitude, longitude]),
  }))
}

/** OSRM may return only one candidate. Request distinct, modest waypoint detours as a fallback. */
export async function getDetourRoutes(start: Coordinates, destination: Coordinates): Promise<RouteOption[]> {
  const latDelta = destination[0] - start[0]
  const lonDelta = (destination[1] - start[1]) * Math.cos(((start[0] + destination[0]) / 2) * Math.PI / 180)
  const magnitude = Math.hypot(latDelta, lonDelta) || 1
  const offsetMeters = Math.min(20_000, Math.max(1_500, magnitude * 111_320 * 0.12))
  const normalLat = -lonDelta / magnitude * offsetMeters / 111_320
  const normalLon = latDelta / magnitude * offsetMeters / (111_320 * Math.cos(((start[0] + destination[0]) / 2) * Math.PI / 180) || 1)
  const midLat = (start[0] + destination[0]) / 2, midLon = (start[1] + destination[1]) / 2
  const waypoints = ([
    [midLat + normalLat, midLon + normalLon], [midLat - normalLat, midLon - normalLon],
    [midLat + normalLat * 2, midLon + normalLon * 2], [midLat - normalLat * 2, midLon - normalLon * 2],
  ] as Coordinates[]).filter(([lat, lon]) => lat >= -85 && lat <= 85 && lon >= -180 && lon <= 180)

  const results = await Promise.allSettled(waypoints.map(async (waypoint) => {
    const path = [start, waypoint, destination].map(([lat, lon]) => `${lon},${lat}`).join(';')
    const params = new URLSearchParams({ overview: 'full', geometries: 'geojson', steps: 'false' })
    const response = await fetch(`${ROUTING_URL}/${path}?${params}`, { signal: AbortSignal.timeout(12_000) })
    if (!response.ok) throw new Error('Detour route unavailable')
    const data = await response.json() as OsrmResponse
    const candidate = data.code === 'Ok' ? data.routes?.[0] : undefined
    if (!candidate || !Number.isFinite(candidate.distance) || !candidate.geometry?.coordinates?.length) return null
    return { distanceMeters: candidate.distance, durationSeconds: candidate.duration, geometry: candidate.geometry.coordinates.map(([lon, lat]) => [lat, lon] as Coordinates) }
  }))
  const routes = results.flatMap((result) => result.status === 'fulfilled' && result.value ? [result.value] : [])
  const unique = new Map<string, RouteOption>()
  for (const route of routes) unique.set(route.geometry.map(([lat, lon]) => `${lat.toFixed(4)},${lon.toFixed(4)}`).join(';'), route)
  return [...unique.values()]
}
