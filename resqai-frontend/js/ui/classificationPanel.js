import { classifyImage } from '../services/classifierApi.mjs'

const CLASS_LABELS = { earthquake: 'Earthquake', fire: 'Fire', flood: 'Flood', landslide: 'Landslide', normal: 'Normal' }
const CLASS_ICONS = { earthquake: '🌎', fire: '🔥', flood: '🌊', landslide: '⛰️', normal: '🌿' }

export function initializeClassificationPanel(state) {
  const form = document.querySelector('#classification-form')
  const input = document.querySelector('#image-file')
  const choose = document.querySelector('#choose-image')
  const remove = document.querySelector('#remove-image')
  const replace = document.querySelector('#replace-image')
  const button = document.querySelector('#classify-button')
  const empty = document.querySelector('#upload-empty')
  const previewWrap = document.querySelector('#image-preview-wrap')
  const preview = document.querySelector('#image-preview')
  const error = document.querySelector('#classification-error')
  const output = document.querySelector('#classification-output')
  let selectedFile = null
  let previewUrl = null

  function clearResult() {
    state.classification = { status: 'idle', result: null, error: '' }
    setServiceStatus('API status unknown')
    error.hidden = true
    output.hidden = true
    const status = document.querySelector('#classification-state')
    status.hidden = false
    status.innerHTML = '<span class="state-symbol" aria-hidden="true">⌁</span><strong>Ready for image analysis</strong><p>Upload or drop a scene image to see its model assessment.</p>'
  }

  function setFile(file) {
    clearResult()
    selectedFile = file
    button.disabled = !file
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    if (!file) {
      previewUrl = null
      preview.removeAttribute('src')
      empty.hidden = false
      previewWrap.hidden = true
      button.querySelector('span:nth-child(2)').textContent = 'Analyze image'
      return
    }
    previewUrl = URL.createObjectURL(file)
    preview.src = previewUrl
    document.querySelector('#image-filename').textContent = `${file.name} · ${(file.size / (1024 * 1024)).toFixed(2)} MB`
    empty.hidden = true
    previewWrap.hidden = false
    const status = document.querySelector('#classification-state')
    status.hidden = false
    status.innerHTML = '<span class="state-symbol" aria-hidden="true">✓</span><strong>Image ready to analyze</strong><p>Review the preview, then run the classifier when ready.</p>'
  }

  choose.addEventListener('click', () => input.click())
  replace.addEventListener('click', () => { input.value = ''; input.click() })
  input.addEventListener('change', () => setFile(input.files?.[0] ?? null))
  remove.addEventListener('click', () => { input.value = ''; setFile(null) })
  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    if (!selectedFile || state.classification.status === 'loading') return
    state.classification = { status: 'loading', result: null, error: '' }
    error.hidden = true
    output.hidden = true
    const status = document.querySelector('#classification-state')
    status.hidden = false
    status.innerHTML = '<span class="state-symbol state-symbol--loading" aria-hidden="true"><span class="button-spinner"></span></span><strong>Analyzing selected image</strong><p>Waiting for the local classifier response.</p>'
    button.disabled = true
    button.querySelector('.button-spinner').hidden = false
    button.querySelector('span:nth-child(2)').textContent = 'Analyzing image…'
    try {
      const result = await classifyImage(selectedFile)
      state.classification = { status: 'success', result, error: '' }
      renderClassificationResult(result)
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Could not analyze this image.'
      state.classification = { status: 'error', result: null, error: message }
      const statusText = reason?.kind === 'network-or-cors' ? 'API unreachable / CORS' :
        reason?.kind === 'model-or-inference' ? 'Model unavailable' :
          reason?.kind === 'invalid-file' ? 'Check image file' : 'API request error'
      setServiceStatus(statusText, true)
      error.textContent = message
      error.hidden = false
      status.hidden = true
    } finally {
      button.disabled = !selectedFile
      button.querySelector('.button-spinner').hidden = true
      button.querySelector('span:nth-child(2)').textContent = state.classification.status === 'error' ? 'Try again' : 'Analyze again'
    }
  })

  form.addEventListener('click', (event) => {
    if (event.target === form || (event.target.closest('#upload-empty') && !event.target.closest('button'))) input.click()
  })
  form.addEventListener('keydown', (event) => {
    if ((event.key === 'Enter' || event.key === ' ') && event.target === form) { event.preventDefault(); input.click() }
  })
  form.addEventListener('dragover', (event) => { event.preventDefault(); form.classList.add('is-dragover') })
  form.addEventListener('dragleave', (event) => { if (!form.contains(event.relatedTarget)) form.classList.remove('is-dragover') })
  form.addEventListener('drop', (event) => {
    event.preventDefault()
    form.classList.remove('is-dragover')
    const file = event.dataTransfer?.files?.[0]
    if (file) setFile(file)
  })
}

function renderClassificationResult(result) {
  const status = document.querySelector('#classification-state')
  status.hidden = true
  document.querySelector('#classification-error').hidden = true
  const output = document.querySelector('#classification-output')
  output.hidden = false
  output.classList.toggle('is-review', result.requires_review)
  document.querySelector('#prediction-icon').textContent = CLASS_ICONS[result.predicted_class]
  document.querySelector('#predicted-class').textContent = CLASS_LABELS[result.predicted_class]
  const confidencePercent = result.confidence * 100
  document.querySelector('#confidence-value').textContent = `${confidencePercent.toFixed(1)}%`
  const confidenceMeter = document.querySelector('.confidence-meter')
  confidenceMeter.setAttribute('aria-valuenow', confidencePercent.toFixed(1))
  const confidenceFill = document.querySelector('#confidence-meter-fill')
  confidenceFill.style.width = '0%'
  requestAnimationFrame(() => { confidenceFill.style.width = `${confidencePercent}%` })
  document.querySelector('#device-value').textContent = `Processed on ${result.device}`
  document.querySelector('#review-note').hidden = !result.requires_review
  const list = document.querySelector('#probability-list')
  list.replaceChildren()
  Object.entries(result.probabilities).forEach(([name, probability]) => {
    const row = document.createElement('div')
    row.className = 'probability-row'
    if (name === result.predicted_class) row.classList.add('is-predicted')
    const label = document.createElement('span')
    label.textContent = CLASS_LABELS[name] || name
    const track = document.createElement('span')
    track.className = 'probability-track'
    const fill = document.createElement('span')
    const targetWidth = `${Math.max(0, Math.min(1, probability)) * 100}%`
    fill.style.width = '0%'
    track.append(fill)
    const value = document.createElement('strong')
    value.textContent = `${(probability * 100).toFixed(1)}%`
    row.append(label, track, value)
    list.append(row)
    requestAnimationFrame(() => { fill.style.width = targetWidth })
  })
  setServiceStatus('Model ready', false, true)
}

function setServiceStatus(label, isError = false, isReady = false) {
  const pill = document.querySelector('#classifier-service-status')
  pill.textContent = ''
  const dot = document.createElement('i')
  const text = document.createElement('span')
  text.textContent = label
  pill.append(dot, text)
  pill.classList.toggle('is-error', isError)
  pill.classList.toggle('is-ready', isReady)
}
