import { RequestSequence } from '../services/requestSequence.mjs'
import { isDisasterZone } from '../services/routingTypes.mjs'

export function loadDisasterZones(storage) {
  try {
    const targetStorage = storage ?? globalThis.localStorage
    const zones = JSON.parse(targetStorage?.getItem('resqai-disaster-zones') ?? '[]')
    return Array.isArray(zones) ? zones.filter(isDisasterZone) : []
  } catch {
    return []
  }
}

export function saveDisasterZones(zones, storage) {
  const validZones = zones.filter(isDisasterZone)
  const targetStorage = storage ?? globalThis.localStorage
  targetStorage?.setItem('resqai-disaster-zones', JSON.stringify(validZones))
  return validZones
}

export function createAppState() {
  return {
    classification: { status: 'idle', result: null, error: '' },
    routing: {
      status: 'idle', start: null, destination: null, routes: [], assessments: [],
      selectedRoute: 0, recommendedRouteIndex: -1, usedWaypointFallback: false, pointImpactRadiusMeters: 250,
      blockedRoads: [], disasterZones: loadDisasterZones(), error: '',
      requests: new RequestSequence(),
    },
  }
}
