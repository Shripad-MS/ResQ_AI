import assert from 'node:assert/strict'
import test from 'node:test'
import { classifyImage } from '../js/services/classifierApi.mjs'

const prediction = {
  predicted_class: 'flood', confidence: 0.82,
  probabilities: { earthquake: 0.03, fire: 0.04, flood: 0.82, landslide: 0.06, normal: 0.05 },
  device: 'cpu', requires_review: false,
}
const image = () => new Blob(['image-bytes'], { type: 'image/png' })

async function withFetch(mock, callback) {
  const original = globalThis.fetch
  globalThis.fetch = mock
  try { return await callback() } finally { globalThis.fetch = original }
}

test('classifier sends POST multipart field file and accepts the API response contract', async () => {
  await withFetch(async (url, options) => {
    assert.equal(url, 'http://127.0.0.1:8000/api/classify')
    assert.equal(options.method, 'POST')
    assert.ok(options.body instanceof FormData)
    assert.equal(options.body.get('file').type, 'image/png')
    return new Response(JSON.stringify(prediction), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }, async () => assert.deepEqual(await classifyImage(image()), prediction))
})

test('classifier reports fetch failures as network-or-CORS without fabricating a result', async () => {
  await withFetch(async () => { throw new TypeError('Failed to fetch') }, async () => {
    await assert.rejects(classifyImage(image()), (error) => error.kind === 'network-or-cors' && /No HTTP response/.test(error.message))
  })
})

test('classifier distinguishes invalid upload, validation, and model/inference HTTP failures', async () => {
  await assert.rejects(classifyImage(new Blob(['x'], { type: 'text/plain' })), (error) => error.kind === 'invalid-file')
  for (const [status, kind] of [[415, 'invalid-file'], [422, 'validation'], [503, 'model-or-inference']]) {
    await withFetch(async () => new Response(JSON.stringify({ detail: 'API detail' }), { status }), async () => {
      await assert.rejects(classifyImage(image()), (error) => error.kind === kind && error.status === status && error.message === 'API detail')
    })
  }
})

test('classifier rejects invalid probability data instead of displaying a prediction', async () => {
  const malformed = { ...prediction, probabilities: { ...prediction.probabilities, normal: 0.4 } }
  await withFetch(async () => new Response(JSON.stringify(malformed), { status: 200 }), async () => {
    await assert.rejects(classifyImage(image()), (error) => error.kind === 'invalid-response')
  })
})
