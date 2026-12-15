import { drawChart, formatValue } from './chart.js'

const $ = selector => document.querySelector(selector)
const canvas = $('canvas')
const settings = $('#series')
const colors = ['#2861df', '#e67722', '#098772', '#9746c5', '#ce406a', '#357f9d', '#94731f']
const series = new Map()
const history = []
const windowMs = 60000
let frozen = null
let dragging = null
let hover = null
let timeAtX
let returnFocus

function selected() {
  return [...series.values()].filter(item => item.checked)
}

function openSettings(trigger) {
  returnFocus = trigger
  const list = $('#seriesList')
  list.replaceChildren()
  for (const item of selected()) {
    const row = document.createElement('div')
    row.className = 'seriesRow'
    const swatch = document.createElement('input')
    swatch.type = 'color'
    swatch.value = item.color
    swatch.setAttribute('aria-label', 'Color ' + item.path)
    swatch.oninput = () => {
      item.color = swatch.value
      item.line.style.background = item.color
      render()
    }
    const name = document.createElement('span')
    name.textContent = item.path
    const axis = document.createElement('select')
    axis.add(new Option('Left axis', 'left'))
    axis.add(new Option('Right axis', 'right'))
    axis.value = item.axis
    axis.setAttribute('aria-label', 'Axis ' + item.path)
    axis.onchange = () => {
      item.axis = axis.value
      render()
    }
    row.append(swatch, name, axis)
    list.append(row)
  }
  if (!list.childElementCount) list.textContent = 'Tick a parameter to add a series.'
  settings.hidden = false
  $('#settings').setAttribute('aria-expanded', 'true')
  $('#closeSettings').focus({ preventScroll: true })
  if (matchMedia('(max-width:950px)').matches) {
    settings.scrollIntoView({ block: 'nearest' })
  }
}

function closeSettings() {
  settings.hidden = true
  $('#settings').setAttribute('aria-expanded', 'false')
}

$('#settings').onclick = event => {
  if (settings.hidden) openSettings(event.currentTarget)
  else closeSettings()
}
$('#closeSettings').onclick = () => {
  closeSettings()
  returnFocus?.focus({ preventScroll: true })
}
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !settings.hidden) $('#closeSettings').click()
})
document.addEventListener('pointerdown', event => {
  if (!settings.contains(event.target) && !$('#settings').contains(event.target)) closeSettings()
})

export function configurePlot(data) {
  closeSettings()
  history.length = 0
  series.clear()
  $('#legend').replaceChildren()
  setPaused(false)
  const entries = Object.entries(data)
  // Give initially visible series distinct colors even if other paths sort between them.
  entries.sort((a, b) => Number(b[1].plot === true) - Number(a[1].plot === true))
  for (const [path, parameter] of entries) {
    const button = document.createElement('button')
    const line = document.createElement('i')
    const reading = document.createElement('b')
    const color = colors[series.size % colors.length]
    line.style.background = color
    button.append(line, path, reading)
    button.title = 'Plot settings for ' + path
    button.onclick = () => openSettings(button)
    button.hidden = parameter.plot !== true
    $('#legend').append(button)
    series.set(path, {
      path, color, button, line, reading, axis: 'left', checked: !button.hidden,
      unit: parameter.unit || '', binary: typeof parameter.value === 'boolean'
    })
  }
}

export function selectSeries(path, checked, trigger) {
  const item = series.get(path)
  item.checked = checked
  item.button.hidden = !checked
  render()
  if (checked) openSettings(trigger)
  else closeSettings()
}

// The paused view retains references to immutable samples. Live history keeps
// advancing so resuming immediately shows the most recent minute.
export function sample(values) {
  const now = performance.now()
  history.push({ time: now, timestamp: Date.now(), values })
  while (history[0].time < now - windowMs) history.shift()
  if (!frozen) render()
}

function resetRange() {
  $('#from').value = -60
  $('#to').value = 0
}

function setPaused(paused) {
  frozen = paused ? history.slice() : null
  hover = null
  dragging = null
  $('#pauseButton use').setAttribute('href', paused ? '#play' : '#pause')
  $('#pauseButton span').textContent = paused ? 'Resume' : 'Pause'
  $('#chartTitle').textContent = paused ? 'Paused plot' : 'Live plot'
  if (!paused) resetRange()
}

$('#pauseButton').onclick = () => {
  setPaused(!frozen)
  render()
}

function timeRange() {
  const start = $('#from').valueAsNumber
  const end = $('#to').valueAsNumber
  if (!(start >= -60 && end <= 0 && start < end)) return null
  return { start, end }
}

function inRange(samples, range) {
  if (!range || !samples.length) return []
  const latest = samples.at(-1).time
  return samples.filter(sample => {
    const seconds = (sample.time - latest) / 1000
    return seconds >= range.start && seconds <= range.end
  })
}

function render() {
  const samples = frozen || history
  const items = selected()
  const range = timeRange()
  const custom = !range || range.start !== -60 || range.end !== 0
  $('#reset').hidden = !custom
  $('#pauseButton').disabled = !samples.length
  $('#empty').hidden = items.length > 0
  if (samples.length) {
    for (const item of items) {
      const value = samples.at(-1).values[item.path]
      const side = item.axis === 'left' ? 'L' : 'R'
      item.reading.textContent = formatValue(item, value) + ' · ' + side
    }
  }
  timeAtX = drawChart(canvas, samples, items, custom ? range : null, hover)
  const count = inRange(samples, range).length
  $('#download').disabled = !count || !items.length
  let summary = count + ' samples · 0 s is the latest plotted sample'
  if (!range) summary = 'Use increasing offsets between −60 and 0 seconds.'
  else if (!count) summary = 'No samples in this range.'
  $('#summary').textContent = summary
}

$('#reset').onclick = () => {
  resetRange()
  render()
}
for (const input of [$('#from'), $('#to')]) {
  input.oninput = () => {
    if (!frozen && history.length) setPaused(true)
    render()
  }
}

function selectInterval(x) {
  const end = timeAtX(x)
  $('#from').value = Math.min(dragging, end).toFixed(3)
  $('#to').value = Math.max(dragging, end).toFixed(3)
  render()
}

canvas.onpointerdown = event => {
  if (!timeAtX || event.button !== 0) return
  canvas.setPointerCapture(event.pointerId)
  if (!frozen) setPaused(true)
  dragging = timeAtX(event.offsetX)
  hover = null
  render()
}
canvas.onpointermove = event => {
  if (dragging !== null) {
    selectInterval(event.offsetX)
  } else {
    hover = event.offsetX
    render()
  }
}
canvas.onlostpointercapture = () => {
  dragging = null
}
canvas.onpointerleave = () => {
  hover = null
  render()
}

$('#download').onclick = () => {
  const samples = inRange(frozen || history, timeRange())
  const items = selected()
  if (!samples.length || !items.length) return

  const paths = items.map(item => '"' + item.path.replaceAll('"', '""') + '"')
  const lines = [['timestamp_utc', ...paths].join(',')]
  for (const sample of samples) {
    const values = items.map(item => sample.values[item.path])
    lines.push([new Date(sample.timestamp).toISOString(), ...values].join(','))
  }
  const csv = new Blob([lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(csv)
  link.download = 'parameters-' + samples[0].timestamp + '.csv'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

new ResizeObserver(render).observe(canvas)
