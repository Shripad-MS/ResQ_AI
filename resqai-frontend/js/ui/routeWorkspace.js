import { calculateRouteRequest, selectRoute } from '../services/routeWorkflow.mjs'

export function initializeRouteWorkspace(state, mapView) {
  const routing = state.routing
  const form = document.querySelector('#route-form')
  const startInput = document.querySelector('#start-location')
  const destinationInput = document.querySelector('#destination-location')
  const submitButton = document.querySelector('#calculate-route')
  const results = document.querySelector('#route-results')

  mapView.setOnRouteSelect((index) => {
    if (selectRoute(routing, index, mapView)) render()
  })

  function render() {
    const isLoading = routing.status === 'loading'
    submitButton.disabled = isLoading
    submitButton.querySelector('.button-spinner').hidden = !isLoading
    submitButton.querySelector('span:nth-child(2)').textContent = isLoading ? 'Finding routes…' : 'Find routes'
    document.querySelector('#map-loading').hidden = !isLoading

    const error = document.querySelector('#route-error')
    error.textContent = routing.error
    error.hidden = !routing.error

    const stateMessage = document.querySelector('#route-state')
    if (isLoading) {
      stateMessage.hidden = false
      stateMessage.innerHTML = '<span class="state-symbol" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M12 3.5v17M3.5 12h17" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><circle cx="12" cy="12" r="7.5" stroke="currentColor" stroke-width="1.4"/></svg></span><strong>Finding candidate routes</strong><p>Resolving both locations, then checking provider routes against the current marked hazards.</p>'
    } else if (routing.assessments.length) {
      stateMessage.hidden = true
    } else if (routing.status === 'empty' || routing.status === 'error') {
      stateMessage.hidden = true
    } else {
      stateMessage.hidden = false
      stateMessage.innerHTML = '<span class="state-symbol" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M12 3.5v17M3.5 12h17" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><circle cx="12" cy="12" r="7.5" stroke="currentColor" stroke-width="1.4"/></svg></span><strong>Route comparison is ready</strong><p>Enter a start and destination to request candidate routes.</p>'
    }

    results.hidden = !routing.assessments.length
    results.replaceChildren()
    if (routing.assessments.length) {
      const heading = document.createElement('div')
      heading.className = 'results-heading'
      const title = document.createElement('strong')
      title.textContent = `${routing.assessments.length} route ${routing.assessments.length === 1 ? 'option' : 'options'}`
      const hint = document.createElement('span')
      hint.textContent = routing.recommendedRouteIndex >= 0 ? 'Ranked by marked-hazard exposure and distance' : 'No option meets the configured recommendation threshold'
      heading.append(title, hint)
      results.append(heading)
      if (routing.usedWaypointFallback) {
        const fallback = document.createElement('p')
        fallback.className = 'detour-note'
        fallback.textContent = 'Waypoint detour candidates were included in this comparison.'
        results.append(fallback)
      }
      routing.assessments.forEach((assessment, index) => {
        const card = createRouteCard(assessment, index, index === routing.recommendedRouteIndex)
        card.setAttribute('aria-pressed', String(index === routing.selectedRoute))
        if (index === routing.selectedRoute) card.classList.add('is-selected')
        card.addEventListener('click', () => {
          selectRoute(routing, index, mapView)
          render()
        })
        results.append(card)
      })
    }

    mapView.render({
      start: routing.start,
      destination: routing.destination,
      assessments: routing.assessments,
      selectedRoute: routing.selectedRoute,
      recommendedRouteIndex: routing.recommendedRouteIndex,
      blockedRoads: routing.blockedRoads,
      disasterZones: routing.disasterZones,
    })
  }

  async function submit(event) {
    event.preventDefault()
    const pending = calculateRouteRequest({
      state: routing,
      startQuery: startInput.value,
      destinationQuery: destinationInput.value,
    })
    render()
    const outcome = await pending
    if (!outcome.stale) render()
  }

  form.addEventListener('submit', submit)
  for (const input of [startInput, destinationInput]) {
    input.addEventListener('input', () => {
      routing.requests.invalidate()
      routing.status = 'idle'
      routing.start = null
      routing.destination = null
      routing.routes = []
      routing.assessments = []
      routing.selectedRoute = 0
      routing.recommendedRouteIndex = -1
      routing.usedWaypointFallback = false
      routing.error = ''
      render()
    })
  }
  document.querySelector('#swap-locations').addEventListener('click', () => {
    const previousStart = startInput.value
    startInput.value = destinationInput.value
    destinationInput.value = previousStart
    routing.requests.invalidate()
    routing.status = 'idle'
    routing.start = null
    routing.destination = null
    routing.routes = []
    routing.assessments = []
    routing.selectedRoute = 0
    routing.recommendedRouteIndex = -1
    routing.usedWaypointFallback = false
    routing.error = ''
    render()
  })

  render()
  function hazardsChanged() {
    routing.requests.invalidate()
    routing.status = 'idle'
    routing.routes = []
    routing.assessments = []
    routing.selectedRoute = 0
    routing.recommendedRouteIndex = -1
    routing.usedWaypointFallback = false
    routing.error = 'Marked hazards changed. Recalculate routes to apply the updated assessment.'
    render()
  }
  return { render, submit, hazardsChanged }
}

function createRouteCard(assessment, index, recommended) {
  const { route, riskLevel, riskScore, exposedMeters, impassableZones } = assessment
  const card = document.createElement('button')
  card.type = 'button'
  card.className = 'route-card'
  card.dataset.routeIndex = String(index)
  card.setAttribute('aria-pressed', 'false')

  const top = document.createElement('span')
  top.className = 'route-card-top'
  const name = document.createElement('strong')
  name.textContent = `Route ${index + 1}`
  const status = document.createElement('span')
  status.className = `route-status route-status--${riskLevel.toLowerCase().replaceAll(' ', '-')}`
  status.textContent = riskLevel === 'Blocked' ? 'Blocked candidate' : riskLevel === 'Unsafe' ? 'Unsafe estimate' : recommended ? 'Recommended candidate' : riskLevel === 'Caution' ? 'Caution candidate' : 'Eligible candidate'
  top.append(name, status)

  const metrics = document.createElement('span')
  metrics.className = 'route-card-metrics'
  const distance = document.createElement('span')
  distance.className = 'route-metric route-metric--distance'
  distance.innerHTML = `<strong>${formatDistance(route.distanceMeters)}</strong><small>Distance</small>`
  const duration = document.createElement('span')
  duration.className = 'route-metric route-metric--duration'
  duration.innerHTML = `<strong>${formatDuration(route.durationSeconds)}</strong><small>Estimated time</small>`
  const risk = document.createElement('span')
  risk.className = 'route-metric route-metric--risk'
  risk.innerHTML = `<strong>${riskScore}<small>/100</small></strong><small>Risk score · not probability</small><i class="risk-meter"><i style="width:${Math.max(0, Math.min(100, Number(riskScore) || 0))}%"></i></i>`
  metrics.append(distance, duration, risk)

  const reason = document.createElement('span')
  reason.className = 'route-card-reason'
  if (riskLevel === 'Blocked') reason.textContent = `Crosses ${impassableZones.length} manually marked impassable zone${impassableZones.length === 1 ? '' : 's'}; not eligible for recommendation.`
  else if (riskLevel === 'Unsafe') reason.textContent = `${formatDistance(exposedMeters)} estimated overlap with marked hazard zones; not recommended.`
  else if (riskLevel === 'Caution') reason.textContent = `${formatDistance(exposedMeters)} estimated exposure to marked hazards.`
  else reason.textContent = exposedMeters ? `${formatDistance(exposedMeters)} estimated exposure to marked hazards.` : 'No overlap with currently marked hazard zones was detected.'

  card.append(top, metrics, reason)
  return card
}

function formatDistance(meters) {
  return meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${Math.round(meters)} m`
}

function formatDuration(seconds) {
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min`
  const hours = Math.floor(minutes / 60)
  const remaining = minutes % 60
  return remaining ? `${hours} hr ${remaining} min` : `${hours} hr`
}
