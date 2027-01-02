export type Coordinates = [latitude: number, longitude: number]

export interface Location {
  label: string
  coordinates: Coordinates
}

export interface RouteOption {
  distanceMeters: number
  durationSeconds: number
  geometry: Coordinates[]
}

export interface BlockedRoad {
  id: string
  start: Coordinates
  end: Coordinates
}

export type DisasterGeometry =
  | { type: 'Point'; coordinates: Coordinates; impactRadiusMeters?: number }
  | { type: 'Circle'; center: Coordinates; radiusMeters: number }
  | { type: 'Polygon'; coordinates: Coordinates[] }

export interface DisasterZone {
  id: string
  disasterType: string
  severity: 'Low' | 'Moderate' | 'High' | 'Critical'
  impassable?: boolean
  geometry: DisasterGeometry
}

export function isCoordinate(value: unknown): value is Coordinates {
  return Array.isArray(value) && value.length === 2 &&
    Number.isFinite(value[0]) && value[0] >= -90 && value[0] <= 90 &&
    Number.isFinite(value[1]) && value[1] >= -180 && value[1] <= 180
}

export function isDisasterZone(value: unknown): value is DisasterZone {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Partial<DisasterZone>
  if (typeof candidate.id !== 'string' || !candidate.id || typeof candidate.disasterType !== 'string' || !candidate.disasterType ||
      !['Low', 'Moderate', 'High', 'Critical'].includes(candidate.severity ?? '') ||
      (candidate.impassable !== undefined && typeof candidate.impassable !== 'boolean') || !candidate.geometry) return false
  const geometry = candidate.geometry
  if (geometry.type === 'Point') return isCoordinate(geometry.coordinates) &&
    (geometry.impactRadiusMeters === undefined || (Number.isFinite(geometry.impactRadiusMeters) && geometry.impactRadiusMeters >= 0 && geometry.impactRadiusMeters <= 100_000))
  if (geometry.type === 'Circle') return isCoordinate(geometry.center) && Number.isFinite(geometry.radiusMeters) && geometry.radiusMeters > 0 && geometry.radiusMeters <= 100_000
  return geometry.type === 'Polygon' && Array.isArray(geometry.coordinates) && geometry.coordinates.length >= 3 && geometry.coordinates.every(isCoordinate)
}
