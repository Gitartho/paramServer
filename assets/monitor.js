import { configurePlot, selectSeries, sample } from './plot.js'

const api = '/api/parameters'
const folders = document.querySelector('#folders')
const collapse = document.querySelector('#collapse')
const status = document.querySelector('#status')
const rows = new Map()
let noticeTimer

function notify(message, warning = false) {
  const notice = document.querySelector('#notice')
  notice.textContent = message
  notice.classList.toggle('warning', warning)
  notice.hidden = false
  clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => { notice.hidden = true }, 3000)
}

function append(parent, tag, className, text = '') {
  const element = document.createElement(tag)
  element.className = className
  element.textContent = text
  parent.append(element)
  return element
}

function icon(parent, name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  const use = document.createElementNS(svg.namespaceURI, 'use')
  use.setAttribute('href', '#' + name)
  svg.append(use)
  parent.append(svg)
}

// Live updates never replace an edit in progress. Escape or leaving the field
// restores the most recent sample, including any changes from other clients.
function display(row) {
  if (row.editing || row.saving) return
  if (typeof row.value === 'boolean') {
    row.input.value = row.value ? 'On' : 'Off'
  } else {
    row.input.value = String(Number(row.value.toPrecision(6)))
  }
}

async function save(row) {
  if (row.saving) return
  const { input, path, min, max } = row
  const binary = typeof row.value === 'boolean'
  const value = binary ? input.value === 'On' : Number(input.value)
  if (!binary && (!input.value.trim() || !Number.isFinite(value) || value < min || value > max)) {
    notify('Enter a value from ' + min + ' to ' + max + '.', true)
    return
  }

  row.saving = true
  input.disabled = true
  try {
    const response = await fetch(api, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path, value })
    })
    if (!response.ok) throw new Error()
    row.value = value
    notify(path + ' updated')
  } catch {
    notify('Could not save ' + path, true)
  } finally {
    input.disabled = false
    row.saving = false
    row.editing = false
    display(row)
  }
}

function buildField(parent, path, parameter) {
  const binary = typeof parameter.value === 'boolean'
  const field = append(parent, 'div', 'field')
  const input = append(field, binary && parameter.writable ? 'select' : 'input', '')
  input.setAttribute('aria-label', path)
  if (parameter.unit) append(field, 'small', '', parameter.unit)

  const row = { path, input, value: parameter.value, min: parameter.min, max: parameter.max }
  if (!parameter.writable) {
    field.classList.add('locked')
    input.readOnly = true
    input.title = 'Read only'
    const warn = () => notify(path + ' is read only.', true)
    field.onclick = warn
    input.onkeydown = event => {
      if (event.key === 'Enter' || event.key === 'Backspace' || event.key === 'Delete' ||
          (event.key.length === 1 && !event.ctrlKey && !event.metaKey)) warn()
    }
  } else {
    input.title = binary ? 'Choose On or Off' : parameter.min + ' to ' + parameter.max
    if (binary) {
      input.add(new Option('Off', 'Off'))
      input.add(new Option('On', 'On'))
      input.onchange = () => save(row)
    } else {
      input.inputMode = 'decimal'
    }
    input.onfocus = () => {
      row.editing = true
      if (!binary) {
        input.value = String(row.value)
        input.select()
      }
    }
    input.onblur = () => {
      row.editing = false
      display(row)
    }
    input.onkeydown = event => {
      if (event.key === 'Escape') input.blur()
      if (event.key === 'Enter' && !binary) save(row)
    }
  }
  display(row)
  return row
}

// A collapsed parent can contain open children that are currently invisible.
function hasOpenFolder() {
  return folders.querySelector(':scope > details[open]') !== null
}

function updateCollapseButton() {
  collapse.disabled = !folders.querySelector('details')
  collapse.textContent = hasOpenFolder() ? 'Collapse all' : 'Expand all'
}

collapse.onclick = () => {
  const expand = !hasOpenFolder()
  for (const folder of folders.querySelectorAll('details')) folder.open = expand
  updateCollapseButton()
}

// Use the full path as the identity even when folders contain identical leaf names.
function setup(data) {
  rows.clear()
  folders.replaceChildren()
  const groups = new Map()
  configurePlot(data)
  for (const [path, parameter] of Object.entries(data)) {
    const parts = path.slice(1).split('/')
    const name = parts.pop()
    let parent = folders
    let prefix = ''
    for (const [depth, part] of parts.entries()) {
      prefix += '/' + part
      if (!groups.has(prefix)) {
        const folder = append(parent, 'details', '')
        folder.open = true
        folder.ontoggle = updateCollapseButton
        folder.style.setProperty('--depth', depth)
        const summary = append(folder, 'summary', '')
        icon(summary, 'chevron')
        icon(summary, 'folder')
        append(summary, 'span', '', part)
        const count = append(summary, 'small', '')
        groups.set(prefix, { folder, count, total: 0 })
      }
      const group = groups.get(prefix)
      group.count.textContent = ++group.total
      parent = group.folder
    }

    const line = append(parent, 'div', 'row parameter')
    line.style.setProperty('--depth', parts.length)
    const label = append(line, 'span', 'name', name)
    label.title = path
    if (!parameter.writable) icon(label, 'lock')
    const row = buildField(line, path, parameter)
    const check = append(line, 'input', '')
    check.type = 'checkbox'
    check.checked = parameter.plot === true
    check.setAttribute('aria-label', 'Plot ' + path)
    check.onchange = () => selectSeries(path, check.checked, check)
    rows.set(path, row)
  }
  document.querySelector('#count').textContent = rows.size
  if (!rows.size) folders.textContent = 'No parameters configured.'
  updateCollapseButton()
}

let configured = false
async function poll() {
  try {
    const response = await fetch(api, { cache: 'no-store', signal: AbortSignal.timeout(5000) })
    if (!response.ok) throw new Error('Parameter request failed')
    const data = await response.json()
    const paths = Object.keys(data)
    if (!configured || paths.length !== rows.size || paths.some(path => !rows.has(path))) {
      setup(data)
      configured = true
    }
    const values = {}
    for (const path of paths) {
      const row = rows.get(path)
      row.value = data[path].value
      display(row)
      values[path] = Number(row.value)
    }
    sample(values)
    status.textContent = 'Connected'
    status.classList.add('online')
  } catch (error) {
    console.error(error)
    status.textContent = 'Disconnected'
    status.classList.remove('online')
  }
  // Start the next request after this one completes to avoid overlapping polls.
  setTimeout(poll, 200)
}
poll()
