import { Fragment, useEffect } from 'react'
import { Circle, CircleMarker, MapContainer, Marker, Polygon, Polyline, TileLayer, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import L from 'leaflet'
import type { BlockedRoad, Coordinates, DisasterZone, Location, RouteOption } from '../types/routing'
import type { EvaluatedRoute } from '../services/disasterRiskService'

const makeMarker = (tone: 'start' | 'destination') => L.divIcon({
  className: 'map-marker-wrap',
  html: `<span class="map-marker map-marker--${tone}"><span></span></span>`,
  iconSize: [30, 38],
  iconAnchor: [15, 34],
})

const startIcon = makeMarker('start')
const destinationIcon = makeMarker('destination')

function FitRoute({ route, start, destination }: { route: RouteOption | null; start: Location | null; destination: Location | null }) {
  const map = useMap()
  useEffect(() => {
    if (route && start && destination) {
      map.fitBounds([start.coordinates, ...route.geometry, destination.coordinates], { padding: [72, 72], maxZoom: 15 })
    }
  }, [map, route, start, destination])
  return null
}

function MapClickHandler({ enabled, onPoint, onZonePoint, zoneMode }: { enabled: boolean; onPoint: (point: Coordinates) => void; onZonePoint: (point: Coordinates) => void; zoneMode: 'point' | 'circle' | 'polygon' | null }) {
  const map = useMapEvents({
    click(event) {
      const point: Coordinates = [event.latlng.lat, event.latlng.lng]
      if (zoneMode) onZonePoint(point)
      else if (enabled) onPoint(point)
    },
  })
  useEffect(() => {
    map.getContainer().classList.toggle('is-selecting-blocked-road', enabled || Boolean(zoneMode))
    return () => map.getContainer().classList.remove('is-selecting-blocked-road')
  }, [enabled, map, zoneMode])
  return null
}

export default function MapView({
  start, destination, routes, routeAssessments, recommendedRouteIndex, pointImpactRadiusMeters, selectedRoute, blockedRoads, selectingBlockedRoad, pendingBlockedPoint, onBlockedPoint, disasterZones, zoneMode, polygonDraft, onZonePoint,
}: {
  start: Location | null
  destination: Location | null
  routes: RouteOption[]
  routeAssessments: EvaluatedRoute[]
  recommendedRouteIndex: number
  pointImpactRadiusMeters: number
  selectedRoute: number
  blockedRoads: BlockedRoad[]
  selectingBlockedRoad: boolean
  pendingBlockedPoint: Coordinates | null
  onBlockedPoint: (point: Coordinates) => void
  disasterZones: DisasterZone[]
  zoneMode: 'point' | 'circle' | 'polygon' | null
  polygonDraft: Coordinates[]
  onZonePoint: (point: Coordinates) => void
}) {
  const route = routes[selectedRoute] ?? null
  return (
    <MapContainer center={[20.5937, 78.9629]} zoom={5} scrollWheelZoom className="map-canvas">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      {routes.map((option, index) => ({ option, index })).sort((a, b) => Number(a.index === recommendedRouteIndex) - Number(b.index === recommendedRouteIndex)).map(({ option, index }) => {
        const riskLevel = routeAssessments[index]?.riskLevel
        const recommended = index === recommendedRouteIndex
        const color = recommended ? '#16834d' : riskLevel === 'Blocked' ? '#c21e2b' : riskLevel === 'Unsafe' ? '#e56a16' : '#547ca6'
        const dashArray = recommended ? undefined : riskLevel === 'Blocked' ? '5 5' : '9 7'
        return <Polyline key={index} positions={option.geometry} pathOptions={{ color, weight: recommended ? 8 : index === selectedRoute ? 7 : 5, opacity: recommended || index === selectedRoute ? .96 : .76, dashArray }} />
      })}
      {blockedRoads.map((road) => <Polyline key={road.id} positions={[road.start, road.end]} pathOptions={{ color: '#d93636', weight: 8, opacity: 0.9, dashArray: '9 7' }} />)}
      {blockedRoads.flatMap((road) => [road.start, road.end].map((point, index) => (
        <CircleMarker key={`${road.id}-${index}`} center={point} radius={4} pathOptions={{ color: '#fff', weight: 2, fillColor: '#d93636', fillOpacity: 1 }} />
      )))}
      {disasterZones.map((zone) => {
        const color = zone.severity === 'Critical' ? '#a61b1b' : zone.severity === 'High' ? '#dc4542' : zone.severity === 'Moderate' ? '#e69a34' : '#4387c7'
        const zoneColor = zone.impassable ? '#9f1724' : color
        const label = `${zone.disasterType} · ${zone.severity}${zone.impassable ? ' · Impassable' : ''}`
        if (zone.geometry.type === 'Point') return <Fragment key={zone.id}><Circle center={zone.geometry.coordinates} radius={zone.geometry.impactRadiusMeters ?? pointImpactRadiusMeters} pathOptions={{ color: zoneColor, weight: 1.5, fillColor: zoneColor, fillOpacity: .14 }}><Tooltip>{label} · {zone.geometry.impactRadiusMeters ?? pointImpactRadiusMeters} m impact radius</Tooltip></Circle><CircleMarker center={zone.geometry.coordinates} radius={6} pathOptions={{ color: '#fff', weight: 2, fillColor: zoneColor, fillOpacity: 1 }}><Tooltip>{label}</Tooltip></CircleMarker></Fragment>
        if (zone.geometry.type === 'Circle') return <Circle key={zone.id} center={zone.geometry.center} radius={zone.geometry.radiusMeters} pathOptions={{ color: zoneColor, weight: 2, fillColor: zoneColor, fillOpacity: .2 }}><Tooltip>{label} · {zone.geometry.radiusMeters} m radius</Tooltip></Circle>
        return <Polygon key={zone.id} positions={zone.geometry.coordinates} pathOptions={{ color: zoneColor, weight: 2, fillColor: zoneColor, fillOpacity: .2 }}><Tooltip>{label}</Tooltip></Polygon>
      })}
      {polygonDraft.length > 0 && <><Polyline positions={polygonDraft} pathOptions={{ color: '#a644c7', weight: 3, dashArray: '6 6' }} />{polygonDraft.map((point, index) => <CircleMarker key={`draft-${index}`} center={point} radius={4} pathOptions={{ color: '#fff', weight: 1, fillColor: '#a644c7', fillOpacity: 1 }} />)}</>}
      {pendingBlockedPoint && <CircleMarker center={pendingBlockedPoint} radius={6} pathOptions={{ color: '#fff', weight: 2, fillColor: '#e6a42b', fillOpacity: 1 }} />}
      {start && <Marker position={start.coordinates} icon={startIcon} />}
      {destination && <Marker position={destination.coordinates} icon={destinationIcon} />}
      <FitRoute route={route} start={start} destination={destination} />
      <MapClickHandler enabled={selectingBlockedRoad} onPoint={onBlockedPoint} zoneMode={zoneMode} onZonePoint={onZonePoint} />
    </MapContainer>
  )
}
