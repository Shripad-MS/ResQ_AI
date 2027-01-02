import assert from 'node:assert/strict'
import test from 'node:test'
import { filterRoutesAvoidingBlockedRoads } from '../js/services/blockedRoadService.mjs'

const route = (name, geometry) => ({ name, distanceMeters: 1000, durationSeconds: 300, geometry })
const horizontalRoute = route('horizontal', [[0, -0.002], [0, 0.002]])
const crossingBlock = { id: 'crossing', start: [-0.001, 0], end: [0.001, 0] }

test('keeps a route when a blocked segment is away from its geometry', () => {
  const horizontalBlock = { id: 'parallel', start: [0, -0.001], end: [0, 0.001] }
  const farRoute = route('far', [[0.002, -0.002], [0.002, 0.002]])
  assert.deepEqual(filterRoutesAvoidingBlockedRoads([farRoute], [horizontalBlock]), [farRoute])
})

test('rejects a route crossing a blocked segment', () => {
  assert.deepEqual(filterRoutesAvoidingBlockedRoads([horizontalRoute], [crossingBlock]), [])
})

test('rejects a nearby parallel route inside 15 m and keeps one outside the corridor', () => {
  const latitudeOffset = (distanceMeters) => distanceMeters / 111_320
  const horizontalBlock = { id: 'parallel', start: [0, -0.001], end: [0, 0.001] }
  const nearParallel = route('near-parallel', [[latitudeOffset(14), -0.002], [latitudeOffset(14), 0.002]])
  const thresholdParallel = route('threshold-parallel', [[latitudeOffset(15), -0.002], [latitudeOffset(15), 0.002]])
  const outsideCorridor = route('outside-corridor', [[latitudeOffset(16), -0.002], [latitudeOffset(16), 0.002]])

  assert.deepEqual(filterRoutesAvoidingBlockedRoads([nearParallel], [horizontalBlock]), [])
  assert.deepEqual(filterRoutesAvoidingBlockedRoads([thresholdParallel], [horizontalBlock]), [])
  assert.deepEqual(filterRoutesAvoidingBlockedRoads([outsideCorridor], [horizontalBlock]), [outsideCorridor])
})

test('multiple blocked segments filter candidates against every segment', () => {
  const firstBlock = { id: 'first', start: [-0.001, 0], end: [0.001, 0] }
  const secondBlock = { id: 'second', start: [-0.001, 0.002], end: [0.001, 0.002] }
  const crossesFirst = route('first', [[0, -0.001], [0, 0.001]])
  const crossesSecond = route('second', [[0, 0.001], [0, 0.003]])
  const clearsBoth = route('clear', [[0.003, -0.001], [0.003, 0.003]])

  assert.deepEqual(filterRoutesAvoidingBlockedRoads([crossesFirst, crossesSecond, clearsBoth], [firstBlock, secondBlock]), [clearsBoth])
})

test('removing a blocked segment makes routes that only crossed that segment eligible', () => {
  const firstBlock = { id: 'first', start: [-0.001, 0], end: [0.001, 0] }
  const secondBlock = { id: 'second', start: [-0.001, 0.002], end: [0.001, 0.002] }
  const crossesFirst = route('first', [[0, -0.001], [0, 0.001]])
  const crossesSecond = route('second', [[0, 0.001], [0, 0.003]])

  assert.deepEqual(filterRoutesAvoidingBlockedRoads([crossesFirst, crossesSecond], [firstBlock]), [crossesSecond])
  assert.deepEqual(filterRoutesAvoidingBlockedRoads([crossesFirst, crossesSecond], [secondBlock]), [crossesFirst])
})

test('removing all blocked segments leaves every provider route eligible', () => {
  const routes = [horizontalRoute]
  assert.equal(filterRoutesAvoidingBlockedRoads(routes, []), routes)
})
