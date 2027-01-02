const CLASSIFIER_URL = 'http://127.0.0.1:8000/api/classify'
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp'])
const CLASS_NAMES = ['earthquake', 'fire', 'flood', 'landslide', 'normal']

export class ClassifierRequestError extends Error {
  constructor(message, kind, status = null) {
    super(message)
    this.name = 'ClassifierRequestError'
    this.kind = kind
    this.status = status
  }
}

export async function classifyImage(file) {
  if (!(file instanceof Blob)) throw new ClassifierRequestError('Choose an image file to analyze.', 'invalid-file')
  if (!ALLOWED_TYPES.has(file.type)) throw new ClassifierRequestError('Choose a JPEG, PNG, or WebP image.', 'invalid-file')
  if (file.size > MAX_UPLOAD_BYTES) throw new ClassifierRequestError('Image exceeds the 10 MB upload limit.', 'invalid-file')
  if (file.size === 0) throw new ClassifierRequestError('The selected image is empty.', 'invalid-file')
  const form = new FormData()
  form.append('file', file, file.name || 'upload')

  let response
  try {
    response = await fetch(CLASSIFIER_URL, { method: 'POST', body: form })
  } catch {
    throw new ClassifierRequestError(
      'No HTTP response reached the browser. The classifier may be unavailable, or the browser may have blocked the request because of CORS. Check that the API is running and that this page uses http://127.0.0.1:5500.',
      'network-or-cors',
    )
  }

  let body
  try { body = await response.json() } catch {
    throw new ClassifierRequestError('The classifier API returned an unreadable response.', 'invalid-response', response.status)
  }
  if (!response.ok) {
    const detail = typeof body?.detail === 'string' ? body.detail : ''
    if ([400, 413, 415].includes(response.status)) throw new ClassifierRequestError(detail || 'The uploaded file is invalid or unsupported.', 'invalid-file', response.status)
    if (response.status === 422) throw new ClassifierRequestError(detail || 'The API rejected the upload request. Confirm that the multipart field is named file.', 'validation', response.status)
    if (response.status === 503) throw new ClassifierRequestError(detail || 'The classifier model is not ready or inference is temporarily unavailable.', 'model-or-inference', response.status)
    throw new ClassifierRequestError(detail || `The classifier API returned HTTP ${response.status}.`, 'http', response.status)
  }
  if (!CLASS_NAMES.includes(body?.predicted_class) || !Number.isFinite(body?.confidence) ||
      !body?.probabilities || CLASS_NAMES.some((name) => !Number.isFinite(body.probabilities[name])) ||
      typeof body.device !== 'string' || typeof body.requires_review !== 'boolean') {
    throw new ClassifierRequestError('The classifier API returned incomplete prediction data.', 'invalid-response', response.status)
  }
  const total = CLASS_NAMES.reduce((sum, name) => sum + body.probabilities[name], 0)
  if (CLASS_NAMES.some((name) => body.probabilities[name] < 0 || body.probabilities[name] > 1) || Math.abs(total - 1) > 0.01 || body.confidence < 0 || body.confidence > 1) {
    throw new ClassifierRequestError('The classifier API returned invalid probability values.', 'invalid-response', response.status)
  }
  return body
}
