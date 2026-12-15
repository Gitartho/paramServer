export function formatValue(item, value) {
  if (item.binary) return value ? 'On' : 'Off'
  return Number(value.toPrecision(6)) + (item.unit ? ' ' + item.unit : '')
}

// Each side uses only its own visible traces. A constant trace needs a
// nonzero interval, including when every value is zero.
function bounds(samples, items) {
  let min = Infinity
  let max = -Infinity
  for (const sample of samples) {
    for (const item of items) {
      const value = sample.values[item.path]
      min = Math.min(min, value)
      max = Math.max(max, value)
    }
  }
  if (min > max) return null
  const margin = max === min ? Math.abs(max) * 0.1 || 1 : (max - min) * 0.1
  return { min: min - margin, max: max + margin }
}

function tick(value, step) {
  const places = Math.max(0, 1 - Math.floor(Math.log10(step)))
  if (places > 5 || Math.abs(value) >= 1e6) return value.toExponential(2)
  return String(Number(value.toFixed(places)))
}

// Time offsets are relative to the final sample. Fill the graph progressively
// on startup, then maintain a rolling 60-second view.
export function drawChart(canvas, samples, items, range, hover) {
  const width = canvas.clientWidth
  const height = canvas.clientHeight
  const ratio = window.devicePixelRatio
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio)
    canvas.height = Math.round(height * ratio)
  }
  const ctx = canvas.getContext('2d')
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
  ctx.clearRect(0, 0, width, height)
  const tip = document.querySelector('#tip')
  tip.hidden = true
  if (!items.length || !samples.length || !width) return null

  const axes = {
    left: bounds(samples, items.filter(item => item.axis === 'left')),
    right: bounds(samples, items.filter(item => item.axis === 'right'))
  }
  const bottom = height - 30
  const top = 12
  const rows = 5
  ctx.font = '12px system-ui'
  ctx.fillStyle = '#60718a'
  ctx.textBaseline = 'middle'

  function labels(axis) {
    if (!axis) return []
    const step = (axis.max - axis.min) / rows
    return Array.from({ length: rows + 1 }, (_, i) => tick(axis.min + step * i, step))
  }

  const leftLabels = labels(axes.left)
  const rightLabels = labels(axes.right)
  function gutter(values) {
    return Math.max(14, ...values.map(value => ctx.measureText(value).width + 16))
  }
  const left = gutter(leftLabels)
  const right = width - gutter(rightLabels)
  const latest = samples.at(-1).time
  const elapsed = (latest - samples[0].time) / 1000
  const seconds = Math.min(60, Math.max(5, Math.ceil(elapsed / 5) * 5))
  const offset = sample => (sample.time - latest) / 1000
  const x = time => right + time / seconds * (right - left)
  const timeAtX = pixel => Math.max(-seconds, Math.min(0, seconds * (pixel - right) / (right - left)))

  ctx.strokeStyle = '#e3e9f1'
  ctx.lineWidth = 1
  ctx.beginPath()
  for (let i = 0; i <= rows; i++) {
    const y = bottom - (bottom - top) * i / rows
    ctx.moveTo(left, y)
    ctx.lineTo(right, y)
    ctx.textAlign = 'right'
    if (axes.left) ctx.fillText(leftLabels[i], left - 9, y)
    ctx.textAlign = 'left'
    if (axes.right) ctx.fillText(rightLabels[i], right + 9, y)
  }
  const columns = width < 430 ? 3 : 5
  ctx.textAlign = 'center'
  for (let i = 0; i <= columns; i++) {
    const t = -seconds * i / columns
    ctx.moveTo(x(t), top)
    ctx.lineTo(x(t), bottom)
    ctx.fillText(Number(t.toFixed(1)) + 's', x(t), bottom + 19)
  }
  ctx.stroke()

  if (range) {
    const start = Math.max(left, x(range.start))
    const end = Math.max(left, x(range.end))
    ctx.fillStyle = '#2459d31a'
    ctx.fillRect(start, top, end - start, bottom - top)
  }

  ctx.lineJoin = 'round'
  ctx.lineWidth = 2.3
  for (const item of items) {
    const axis = axes[item.axis]
    const y = value => bottom - (value - axis.min) / (axis.max - axis.min) * (bottom - top)
    ctx.strokeStyle = item.color
    ctx.beginPath()
    let previous
    for (const sample of samples) {
      const px = x(offset(sample))
      const py = y(sample.values[item.path])
      if (previous === undefined) ctx.moveTo(px, py)
      else if (item.binary) ctx.lineTo(px, previous)
      ctx.lineTo(px, py)
      previous = py
    }
    ctx.stroke()
    ctx.fillStyle = item.color
    ctx.beginPath()
    ctx.arc(right, previous, 3.5, 0, Math.PI * 2)
    ctx.fill()
  }

  if (hover !== null && hover >= x(-elapsed) && hover <= right) {
    const time = timeAtX(hover)
    const nearest = samples.reduce((a, b) =>
      Math.abs(offset(a) - time) < Math.abs(offset(b) - time) ? a : b)
    const pos = x(offset(nearest))
    ctx.fillStyle = '#75849a'
    ctx.fillRect(pos, top, 1, bottom - top)
    const readings = items.map(item => item.path + '  ' + formatValue(item, nearest.values[item.path]))
    tip.textContent = [offset(nearest).toFixed(2) + ' s', ...readings].join('\n')
    tip.hidden = false
    tip.style.top = '14px'
    tip.style.left = Math.max(0, Math.min(pos + 12, width - tip.offsetWidth)) + 'px'
  }
  return timeAtX
}
