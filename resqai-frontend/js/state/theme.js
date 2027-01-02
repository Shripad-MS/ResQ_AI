const THEME_STORAGE_KEY = 'resqai-theme'

export function initializeTheme({
  root = globalThis.document?.documentElement ?? { dataset: { theme: 'dark' } },
  toggle = globalThis.document?.querySelector('#theme-toggle'),
  sunIcon = globalThis.document?.querySelector('#theme-icon-sun'),
  moonIcon = globalThis.document?.querySelector('#theme-icon-moon'),
  storage,
} = {}) {
  let selectedTheme = root.dataset.theme === 'light' ? 'light' : 'dark'

  try {
    const savedTheme = (storage ?? globalThis.localStorage).getItem(THEME_STORAGE_KEY)
    if (savedTheme === 'light' || savedTheme === 'dark') selectedTheme = savedTheme
  } catch {
    // Keep the current/default theme when browser storage is disabled.
  }

  function applyTheme(theme) {
    selectedTheme = theme === 'light' ? 'light' : 'dark'
    root.dataset.theme = selectedTheme
    const actionLabel = selectedTheme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'
    if (toggle) {
      toggle.setAttribute('aria-label', actionLabel)
      toggle.setAttribute('title', actionLabel)
    }
    if (sunIcon) sunIcon.hidden = selectedTheme !== 'dark'
    if (moonIcon) moonIcon.hidden = selectedTheme !== 'light'

    try {
      ;(storage ?? globalThis.localStorage).setItem(THEME_STORAGE_KEY, selectedTheme)
    } catch {
      // Theme switching still works for this page when persistence is unavailable.
    }
  }

  applyTheme(selectedTheme)
  toggle?.addEventListener('click', () => applyTheme(selectedTheme === 'dark' ? 'light' : 'dark'))
  return { getTheme: () => selectedTheme, setTheme: applyTheme }
}
