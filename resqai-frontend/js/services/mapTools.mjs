import { isCoordinate, isDisasterZone } from './routingTypes.mjs'

export function createBlockedRoad(start, end, id = globalThis.crypto?.randomUUID?.() ?? `blocked-${Date.now()}`) {
  if (!isCoordinate(start) || !isCoordinate(end) || (start[0] === end[0] && start[1] === end[1])) {
    throw new TypeError('Choose two distinct valid map points for the blocked segment.')
  }
  return { id, start: [...start], end: [...end] }
}

export function createDisasterZone({ geometryType, coordinates, radiusMeters, severity, disasterType, impassable = false, id = globalThis.crypto?.randomUUID?.() ?? `hazard-${Date.now()}` }) {
  let geometry
  if (geometryType === 'Point') geometry = { type: 'Point', coordinates: [...coordinates[0]] }
  else if (geometryType === 'Circle') geometry = { type: 'Circle', center: [...coordinates[0]], radiusMeters: Number(radiusMeters) }
  else if (geometryType === 'Polygon') geometry = { type: 'Polygon', coordinates: coordinates.map((point) => [...point]) }
  else throw new TypeError('Choose a supported hazard shape.')

  const zone = { id, disasterType, severity, impassable: Boolean(impassable), geometry }
  if (!isDisasterZone(zone)) throw new TypeError('The hazard geometry or settings are invalid. Check its map points, radius, and severity.')
  return zone
}

export function validBlockedRoad(road) {
  return Boolean(road && typeof road.id === 'string' && isCoordinate(road.start) && isCoordinate(road.end) &&
    (road.start[0] !== road.end[0] || road.start[1] !== road.end[1]))
}
