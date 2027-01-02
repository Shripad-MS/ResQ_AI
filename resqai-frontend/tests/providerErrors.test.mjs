import assert from 'node:assert/strict'
import test from 'node:test'
import { geocodeLocation } from '../js/services/geocodingService.mjs'
import { getRoutes } from '../js/services/routingService.mjs'

test('geocoding reports an unrecognized starting or destination query', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('[]', { status: 200 }))

  await assert.rejects(geocodeLocation('unknown start place'), /couldn't find/)
  await assert.rejects(geocodeLocation('unknown destination place'), /couldn't find/)
})

test('routing reports when the provider returns no route', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ code: 'NoRoute' }), { status: 200 }))

  await assert.rejects(getRoutes([28.6, 77.2], [19.0, 72.8]), /No drivable route was found/)
})

test('routing reports network failures clearly', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('simulated network failure') })

  await assert.rejects(getRoutes([28.6, 77.2], [19.0, 72.8]), /Could not reach the routing service/)
})
