import type { Location } from '../types/routing'

const GEOCODING_URL = 'https://nominatim.openstreetmap.org/search'

export async function geocodeLocation(query: string): Promise<Location> {
  const params = new URLSearchParams({ q: query, format: 'jsonv2', limit: '1' })
  let response: Response
  try {
    response = await fetch(`${GEOCODING_URL}?${params}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(15_000),
    })
  } catch (reason) {
    if (reason instanceof DOMException && reason.name === 'TimeoutError') {
      throw new Error('Location search timed out. Check your connection and try again.')
    }
    throw new Error('Could not reach the location search service. Check your connection and try again.')
  }

  if (!response.ok) {
    throw new Error('Location search is temporarily unavailable. Please try again shortly.')
  }

  let results: Array<{ lat: string; lon: string; display_name: string }>
  try {
    results = await response.json()
  } catch {
    throw new Error('The location search service returned an unreadable response. Please try again.')
  }
  const result = results[0]
  if (!result) throw new Error(`We couldn't find “${query}”. Try a nearby town, landmark, or full address.`)

  const latitude = Number(result.lat)
  const longitude = Number(result.lon)
  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
      !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    throw new Error('The location search service returned invalid coordinates. Please try again.')
  }

  return { label: result.display_name, coordinates: [latitude, longitude] }
}

export function waitForGeocodingLimit(): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, 1100))
}
