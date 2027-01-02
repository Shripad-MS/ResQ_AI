import assert from 'node:assert/strict'
import test from 'node:test'
import { RequestSequence } from '../js/services/requestSequence.mjs'

test('a newer calculation invalidates prior request results', () => {
  const sequence = new RequestSequence()
  const first = sequence.begin()
  const second = sequence.begin()

  assert.equal(sequence.isCurrent(first), false)
  assert.equal(sequence.isCurrent(second), true)
})

test('editing or clearing locations invalidates a pending result', () => {
  const sequence = new RequestSequence()
  const pending = sequence.begin()
  sequence.invalidate()

  assert.equal(sequence.isCurrent(pending), false)
})
