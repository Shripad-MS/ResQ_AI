import { createAppState } from './state/appState.js'
import { initializeMap } from './map/mapView.js'
import { initializeClassificationPanel } from './ui/classificationPanel.js'
import { initializeRouteWorkspace } from './ui/routeWorkspace.js'
import { initializeMapTools } from './ui/mapTools.js'
import { initializeTheme } from './state/theme.js'

const state = createAppState()
initializeTheme()
const mapView = initializeMap()
initializeClassificationPanel(state)
const routeWorkspace = initializeRouteWorkspace(state, mapView)
initializeMapTools(state.routing, mapView, routeWorkspace.hazardsChanged)

document.querySelectorAll('.topnav-link').forEach((link) => {
  link.addEventListener('click', () => {
    document.querySelectorAll('.topnav-link').forEach((item) => item.classList.remove('is-active'))
    link.classList.add('is-active')
  })
})
