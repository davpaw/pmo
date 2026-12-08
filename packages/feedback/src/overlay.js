/**
 * The rubber-band annotation overlay. Drag a box around part of the screen,
 * write what should change, send it. Built with DOM calls and textContent only
 * (no innerHTML), inside a shadow root so the page's styles cannot reach it.
 *
 * Privacy: it never reads field values. Landmark text (headings, buttons,
 * labels) is read only when `captureText` is on, never inside an element marked
 * data-private or data-sensitive, and is off by default for production.
 */

import { captureScreenshot } from './screenshot.js'

export const HOST_ID = 'highered-feedback'
const MIN_AREA = 8
const MAX_TARGETS = 6
const LANDMARK = 'h1,h2,h3,h4,h5,h6,button,summary,th,legend,label,[role="tab"],[role="heading"]'
const PRIVATE = '[data-private],[data-sensitive]'
const REGION = 'section,article,form,main,[role="region"]'

const STYLE = `
:host { all: initial; }
* { box-sizing: border-box; }
[hidden] { display: none !important; }
.layer { position: fixed; inset: 0; z-index: 2147483646; cursor: crosshair; touch-action: none; background: color-mix(in srgb, CanvasText 28%, transparent); font: var(--size-sm, 15px)/1.4 var(--font-body, system-ui, sans-serif); color: var(--text, CanvasText); }
.layer.done { cursor: default; }
.bar { position: fixed; z-index: 2147483647; font: var(--size-sm, 15px)/1.4 var(--font-body, system-ui, sans-serif); top: var(--space-3, 12px); left: 50%; transform: translateX(-50%); display: flex; gap: var(--space-2, 8px); align-items: center; padding: var(--space-2, 8px) var(--space-3, 12px); background: var(--surface-1, Canvas); color: var(--text, CanvasText); border: var(--border-width, 1px) solid var(--border, GrayText); border-radius: var(--radius-pill, 999px); }
.box { position: fixed; z-index: 2147483647; border: 2px solid var(--accent, Highlight); border-radius: var(--radius-sm, 6px); background: color-mix(in srgb, var(--accent, Highlight) 14%, transparent); pointer-events: none; }
.composer { position: fixed; z-index: 2147483647; font: var(--size-sm, 15px)/1.4 var(--font-body, system-ui, sans-serif); width: min(360px, calc(100vw - 24px)); display: grid; gap: var(--space-2, 8px); padding: var(--space-3, 12px); background: var(--surface-1, Canvas); color: var(--text, CanvasText); border: var(--border-width, 1px) solid var(--border, GrayText); border-radius: var(--radius-md, 10px); }
.composer label { font-weight: var(--weight-semibold, 600); }
textarea, select { width: 100%; font: inherit; color: inherit; background: var(--surface-2, Canvas); border: var(--border-width, 1px) solid var(--border, GrayText); border-radius: var(--radius-sm, 6px); padding: var(--space-2, 8px); }
textarea { min-height: 96px; resize: vertical; }
.row { display: flex; gap: var(--space-2, 8px); justify-content: flex-end; align-items: center; }
.hint { color: var(--text-muted, GrayText); font-size: var(--size-xs, 13px); }
button { font: inherit; min-height: var(--tap-min, 44px); padding: 0 var(--space-4, 16px); border-radius: var(--radius-md, 10px); border: var(--border-width, 1px) solid var(--border, GrayText); background: var(--surface-1, Canvas); color: var(--text, CanvasText); cursor: pointer; }
button.primary { background: var(--accent, Highlight); color: var(--on-accent, HighlightText); border-color: var(--accent, Highlight); }
button:disabled { opacity: .6; cursor: progress; }
:focus-visible { outline: 2px solid var(--accent, Highlight); outline-offset: 2px; }
.status { min-height: 1.4em; }
.status.error { color: var(--danger, CanvasText); font-weight: var(--weight-semibold, 600); }
a { color: var(--accent, LinkText); }
`

const el = (doc, tag, props = {}, children = []) => {
  const node = doc.createElement(tag)
  for (const [key, value] of Object.entries(props)) {
    if (key === 'class') node.className = value
    else if (key === 'text') node.textContent = value
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value)
    else node.setAttribute(key, value)
  }
  for (const child of children) node.append(child)
  return node
}

const isPrivate = (node) => Boolean(node.closest?.(PRIVATE))
const squeeze = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max)

const selectorFor = (node) => {
  const parts = []
  for (let current = node; current && current.nodeType === 1 && parts.length < 5; current = current.parentElement) {
    const tag = current.localName
    if (tag === 'html' || tag === 'body') break
    const id = current.id && /^[\w-]{1,40}$/.test(current.id) ? `#${current.id}` : ''
    const classes = id ? '' : [...current.classList].filter((name) => /^[\w-]{1,30}$/.test(name)).slice(0, 2).map((name) => `.${name}`).join('')
    parts.unshift(`${tag}${id}${classes}`)
    if (id) break
  }
  return parts.join(' > ')
}

/** Interface landmarks for one element. Never a value, never body text. */
export const describeTarget = (node, { captureText = true } = {}) => {
  // Exclude private ancestors and descendants before accessing labels or text.
  if (isPrivate(node) || node.querySelector?.(PRIVATE)) return { tag: node.localName }
  const target = { tag: node.localName, selector: selectorFor(node) }
  if (node.id && /^[\w-]{1,60}$/.test(node.id)) target.id = node.id
  const role = node.getAttribute('role')
  if (role) target.role = squeeze(role, 30)
  const testId = node.getAttribute('data-testid') ?? node.getAttribute('data-feedback-id')
  if (testId) target.testId = squeeze(testId, 60)
  const module = node.closest('[data-module]')?.getAttribute('data-module')
  if (module) target.module = squeeze(module, 60)

  const named = node.getAttribute('aria-label') ?? node.getAttribute('data-feedback-label')
  if (named) target.label = squeeze(named, 80)
  else if (captureText && node.matches(LANDMARK) && !isPrivate(node)) target.label = squeeze(node.textContent, 80)

  if (captureText && !isPrivate(node)) {
    const region = node.closest(REGION)
    const title = region?.querySelector('h1,h2,h3,h4')
    if (title && !isPrivate(title) && !title.querySelector?.(PRIVATE)) target.heading = squeeze(title.textContent, 80)
  }
  return target
}

/** The elements under the corners and centre of the box, topmost first, skipping the overlay itself. */
export const targetsAt = (doc, rect, host, options) => {
  const x0 = rect ? rect.x : doc.defaultView.innerWidth / 2
  const y0 = rect ? rect.y : doc.defaultView.innerHeight / 2
  const points = rect
    ? [[x0 + rect.width / 2, y0 + rect.height / 2], [x0 + 2, y0 + 2], [x0 + rect.width - 2, y0 + 2], [x0 + 2, y0 + rect.height - 2], [x0 + rect.width - 2, y0 + rect.height - 2]]
    : [[x0, y0]]
  const seen = new Set()
  const found = []
  for (const [x, y] of points) {
    const top = (doc.elementsFromPoint?.(x, y) ?? []).find((node) => node !== host && !host.contains(node) && node.localName !== 'html' && node.localName !== 'body')
    if (top && !seen.has(top) && found.length < MAX_TARGETS) { seen.add(top); found.push(describeTarget(top, options)) }
  }
  return found
}

export const collectContext = ({ doc, rect, host, captureText }) => {
  const win = doc.defaultView
  return {
    page: { url: win.location.href, title: doc.title },
    viewport: { width: win.innerWidth, height: win.innerHeight, scrollX: Math.round(win.scrollX), scrollY: Math.round(win.scrollY), pixelRatio: win.devicePixelRatio || 1 },
    rect,
    targets: targetsAt(doc, rect, host, { captureText }),
  }
}

const safeHref = (value) => {
  try { const url = new URL(value); return ['https:', 'http:'].includes(url.protocol) ? url.href : null } catch { return null }
}

/**
 * Open the overlay.
 * @param {object} options
 * @param {(note: object) => Promise<{ok: boolean, key?: string, url?: string, error?: string}>} options.send
 * @param {string} options.environment  pilot, demo or prod
 * @param {string} [options.module]
 * @param {boolean} [options.captureText]  defaults to on except in prod
 * @param {() => void} [options.onClose]
 * @returns {{ close: () => void } | null}
 */
export const startAnnotation = ({ doc = document, send, environment, module = null, captureText = environment !== 'prod', onClose = () => {} } = {}) => {
  if (doc.getElementById(HOST_ID)) return null
  const win = doc.defaultView
  const previousFocus = doc.activeElement
  const host = el(doc, 'div', { id: HOST_ID })
  const shadow = host.attachShadow({ mode: 'open' })
  shadow.append(el(doc, 'style', { text: STYLE }))

  const layer = el(doc, 'div', { class: 'layer' })
  const box = el(doc, 'div', { class: 'box', hidden: '' })
  const hint = el(doc, 'span', { text: 'Drag to circle the area you mean.' })
  const wholeScreen = el(doc, 'button', { type: 'button', text: 'Whole screen', onclick: (event) => { event.stopPropagation(); compose(null) } })
  const bar = el(doc, 'div', { class: 'bar', role: 'status' }, [
    hint,
    wholeScreen,
    el(doc, 'button', { type: 'button', text: 'Cancel', onclick: (event) => { event.stopPropagation(); close() } }),
  ])
  layer.append(box, bar)
  shadow.append(layer)
  doc.body.append(host)
  wholeScreen.focus()

  let start = null
  let area = null
  let composer = null

  const place = (rect) => {
    box.hidden = !rect
    if (!rect) return
    Object.assign(box.style, { left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.width}px`, height: `${rect.height}px` })
  }

  const close = () => {
    win.removeEventListener('keydown', onKey, true)
    host.remove()
    previousFocus?.focus?.()
    onClose()
  }
  const onKey = (event) => { if (event.key === 'Escape') { event.stopPropagation(); close() } }
  win.addEventListener('keydown', onKey, true)

  const compose = (rect) => {
    if (composer) return
    area = rect
    layer.classList.add('done')
    bar.hidden = true
    place(rect)
    const text = el(doc, 'textarea', { id: 'note', maxlength: '2000', required: '' })
    const category = el(doc, 'select', { id: 'category', 'aria-label': 'Kind of feedback' }, [
      ['change', 'A change I want'], ['bug', 'Something is broken'], ['content', 'Wording or content'], ['question', 'A question'],
    ].map(([value, label]) => el(doc, 'option', { value, text: label })))
    const status = el(doc, 'div', { class: 'status', role: 'status', 'aria-live': 'polite' })
    const submit = el(doc, 'button', { type: 'submit', class: 'primary', text: 'Send' })
    const cancel = el(doc, 'button', { type: 'button', text: 'Cancel', onclick: close })
    const screenshot = el(doc, 'input', { type: 'checkbox', id: 'screenshot' })
    const screenshotChoice = el(doc, 'label', { for: 'screenshot', class: 'hint' }, [screenshot, doc.createTextNode(' Attach a screenshot (private regions and fields are masked; external media is omitted)')])

    composer = el(doc, 'form', { class: 'composer', role: 'dialog', 'aria-label': 'Send feedback about this screen' }, [
      el(doc, 'label', { for: 'note', text: rect ? 'What should change in this area?' : 'What should change on this screen?' }),
      text,
      category,
      el(doc, 'div', { class: 'hint', text: 'Describe the screen, not a person. Leave out names, IDs and grades.' }),
      screenshotChoice,
      status,
      el(doc, 'div', { class: 'row' }, [cancel, submit]),
    ])
    composer.addEventListener('submit', async (event) => {
      event.preventDefault()
      if (text.value.trim().length < 3) { status.className = 'status error'; status.textContent = 'Write a few words first.'; return }
      submit.disabled = true
      status.className = 'status'
      status.textContent = 'Sending...'
      const context = collectContext({ doc, rect: area, host, captureText })
      let result, attachment
      try { attachment = screenshot.checked ? await captureScreenshot({ doc, rect: area }) : null } catch {
        status.className = 'status error'
        status.textContent = 'Could not capture this area safely. Choose a smaller area or clear the screenshot checkbox to send only the note.'
        submit.disabled = false
        return
      }
      if (!host.isConnected) return
      try {
        result = await send({ ...context, comment: text.value, category: category.value, environment, module, ...(attachment ? { screenshot: attachment } : {}) })
      } catch {
        result = { ok: false, error: 'Could not send. Check the connection and try again.' }
      }
      if (!result?.ok) {
        status.className = 'status error'
        status.textContent = result?.error ?? 'Could not send. Try again.'
        submit.disabled = false
        return
      }
      status.className = 'status'
      status.textContent = `Sent as ${result.key ?? 'a new issue'}. ${result.attachmentError ? 'The screenshot could not be attached. The note was saved. ' : ''}`
      screenshot.disabled = true
      const href = safeHref(result.url)
      if (href) status.append(el(doc, 'a', { href, target: '_blank', rel: 'noopener noreferrer', text: 'Open it' }))
      text.disabled = true
      category.disabled = true
      cancel.textContent = 'Close'
      submit.hidden = true
      cancel.focus()
    })

    const width = Math.min(360, win.innerWidth - 24)
    const below = rect ? rect.y + rect.height + 12 : win.innerHeight / 3
    const top = rect && below + 300 > win.innerHeight ? Math.max(12, rect.y - 312) : below
    composer.style.left = `${Math.max(12, Math.min(rect ? rect.x : (win.innerWidth - width) / 2, win.innerWidth - width - 12))}px`
    composer.style.top = `${Math.max(12, top)}px`
    shadow.append(composer)
    text.focus()
  }

  layer.addEventListener('pointerdown', (event) => {
    if (composer || event.button !== 0) return
    start = { x: event.clientX, y: event.clientY }
    layer.setPointerCapture?.(event.pointerId)
    place({ x: start.x, y: start.y, width: 0, height: 0 })
  })
  layer.addEventListener('pointermove', (event) => {
    if (!start || composer) return
    place({ x: Math.min(start.x, event.clientX), y: Math.min(start.y, event.clientY), width: Math.abs(event.clientX - start.x), height: Math.abs(event.clientY - start.y) })
  })
  layer.addEventListener('pointerup', (event) => {
    if (!start || composer) return
    const rect = {
      x: Math.max(0, Math.min(start.x, event.clientX)),
      y: Math.max(0, Math.min(start.y, event.clientY)),
      width: Math.abs(event.clientX - start.x),
      height: Math.abs(event.clientY - start.y),
    }
    start = null
    if (rect.width < MIN_AREA || rect.height < MIN_AREA) { place(null); hint.textContent = 'That box was too small. Drag a larger area.'; return }
    compose(rect)
  })
  layer.addEventListener('pointercancel', () => { start = null; place(null) })

  return { close }
}
