import test from 'node:test'
import assert from 'node:assert/strict'
import { initializeTheme } from '../js/state/theme.js'

function createElement(initialAttributes = {}) {
  const attributes = new Map(Object.entries(initialAttributes))
  const listeners = new Map()
  return {
    dataset: {},
    hidden: false,
    addEventListener(name, callback) { listeners.set(name, callback) },
    setAttribute(name, value) { attributes.set(name, value) },
    getAttribute(name) { return attributes.get(name) ?? null },
    click() { listeners.get('click')?.() },
  }
}

function fixture(saved = null) {
  const values = new Map(saved === null ? [] : [['resqai-theme', saved]])
  const storage = {
    getItem(key) { return values.get(key) ?? null },
    setItem(key, value) { values.set(key, value) },
    get(key) { return values.get(key) },
  }
  const root = createElement()
  root.dataset = { theme: 'dark' }
  const toggle = createElement()
  const sunIcon = createElement()
  const moonIcon = createElement()
  const controller = initializeTheme({ root, toggle, sunIcon, moonIcon, storage })
  return { root, toggle, sunIcon, moonIcon, controller, storage }
}

test('theme defaults to dark and exposes the light-theme action', () => {
  const { root, toggle, sunIcon, moonIcon, controller } = fixture()
  assert.equal(controller.getTheme(), 'dark')
  assert.equal(root.dataset.theme, 'dark')
  assert.equal(toggle.getAttribute('aria-label'), 'Switch to light theme')
  assert.equal(sunIcon.hidden, false)
  assert.equal(moonIcon.hidden, true)
})

test('theme toggle switches both ways and persists without changing other keys', () => {
  const { root, toggle, controller, storage } = fixture()
  storage.setItem('resqai-disaster-zones', '[{"id":"keep"}]')
  toggle.click()
  assert.equal(root.dataset.theme, 'light')
  assert.equal(toggle.getAttribute('aria-label'), 'Switch to dark theme')
  assert.equal(storage.get('resqai-theme'), 'light')
  toggle.click()
  assert.equal(root.dataset.theme, 'dark')
  assert.equal(storage.get('resqai-theme'), 'dark')
  assert.equal(storage.get('resqai-disaster-zones'), '[{"id":"keep"}]')
})

test('saved theme is restored', () => {
  const { root, toggle, moonIcon, controller } = fixture('light')
  assert.equal(controller.getTheme(), 'light')
  assert.equal(root.dataset.theme, 'light')
  assert.equal(toggle.getAttribute('aria-label'), 'Switch to dark theme')
  assert.equal(moonIcon.hidden, false)
})

test('storage failures do not prevent the theme from switching', () => {
  const root = createElement()
  root.dataset = { theme: 'dark' }
  const toggle = createElement()
  const unavailableStorage = {
    getItem() { throw new Error('storage disabled') },
    setItem() { throw new Error('storage disabled') },
  }
  const controller = initializeTheme({ root, toggle, storage: unavailableStorage })
  toggle.click()
  assert.equal(controller.getTheme(), 'light')
  assert.equal(root.dataset.theme, 'light')
})
