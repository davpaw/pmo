/**
 * The annotation: what a reviewer circled and said. Pure: no files, no network.
 *
 * Everything here arrives from a browser, so it is treated as untrusted:
 * validated, clipped, stripped of control characters and masked for obvious
 * identifiers before it goes anywhere. The overlay never reads field values or
 * body text; only interface landmarks (headings, labels, buttons, ids).
 */

import { redactText } from '@highered/model-gateway'

export const ANNOTATION_SCHEMA = 'highered.feedback/1'
export const ENVIRONMENTS = Object.freeze(['pilot', 'demo', 'prod'])
export const CATEGORIES = Object.freeze(['change', 'bug', 'content', 'question'])

export const LIMITS = Object.freeze({
  comment: 2000,
  minComment: 3,
  minArea: 8,
  targets: 6,
  label: 80,
  selector: 160,
  title: 120,
  path: 200,
})

const MODULE_ID = /^[a-z0-9][a-z0-9-]{0,59}$/

/** One line of safe text: control characters gone, whitespace collapsed, masked, clipped. */
export const clean = (value, max) => redactText(
  String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim(),
).slice(0, max)

/** Free text keeps its line breaks. */
const cleanBlock = (value, max) => redactText(
  String(value ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ').trim(),
).slice(0, max)

const whole = (value, low, high) => {
  const number = Math.round(Number(value))
  return Number.isFinite(number) ? Math.min(high, Math.max(low, number)) : null
}

const parseUrl = (raw) => {
  try { return new URL(String(raw)) } catch { return null }
}

const normalizePage = (page = {}) => {
  const url = parseUrl(page.url)
  if (!url || !['http:', 'https:'].includes(url.protocol)) return null
  // Query strings are dropped: they carry tokens and ids. A hash route is kept.
  const hash = url.hash.startsWith('#/') ? url.hash.split('?')[0] : ''
  return {
    origin: url.origin,
    path: clean(url.pathname, LIMITS.path),
    route: clean(hash, LIMITS.path),
    title: clean(page.title, LIMITS.title),
  }
}

const normalizeViewport = (viewport = {}) => {
  const width = whole(viewport.width, 1, 20000)
  const height = whole(viewport.height, 1, 20000)
  if (!width || !height) return null
  return {
    width,
    height,
    scrollX: whole(viewport.scrollX, 0, 1_000_000) ?? 0,
    scrollY: whole(viewport.scrollY, 0, 1_000_000) ?? 0,
    pixelRatio: Math.min(8, Math.max(0.5, Number(viewport.pixelRatio) || 1)),
  }
}

/** The circled area in viewport CSS pixels, kept inside the viewport. A missing area means the whole screen. */
const normalizeRect = (rect, viewport) => {
  if (rect === null || rect === undefined) return { value: null }
  const x = whole(rect.x, 0, viewport.width)
  const y = whole(rect.y, 0, viewport.height)
  const width = whole(rect.width, 0, viewport.width)
  const height = whole(rect.height, 0, viewport.height)
  if ([x, y, width, height].includes(null)) return { error: 'area must be numbers' }
  const clipped = { x, y, width: Math.min(width, viewport.width - x), height: Math.min(height, viewport.height - y) }
  if (clipped.width < LIMITS.minArea || clipped.height < LIMITS.minArea) return { error: 'area is too small' }
  return {
    value: {
      ...clipped,
      fractions: {
        x: Number((clipped.x / viewport.width).toFixed(4)),
        y: Number((clipped.y / viewport.height).toFixed(4)),
        width: Number((clipped.width / viewport.width).toFixed(4)),
        height: Number((clipped.height / viewport.height).toFixed(4)),
      },
    },
  }
}

const normalizeTarget = (target) => {
  if (!target || typeof target !== 'object') return null
  const tag = clean(target.tag, 20).toLowerCase()
  if (!/^[a-z][a-z0-9-]*$/.test(tag)) return null
  const entry = { tag }
  for (const [key, max] of [['id', 60], ['role', 30], ['testId', 60], ['label', LIMITS.label], ['heading', LIMITS.label], ['selector', LIMITS.selector]]) {
    const text = clean(target[key], max)
    if (text) entry[key] = text
  }
  const module = clean(target.module, 60)
  if (MODULE_ID.test(module)) entry.module = module
  return entry
}

/**
 * Check and tidy an annotation from the browser.
 * @returns {{ ok: true, annotation: object } | { ok: false, errors: string[] }}
 */
export const normalizeAnnotation = (input) => {
  const errors = []
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { ok: false, errors: ['the note must be an object'] }

  const comment = cleanBlock(input.comment, LIMITS.comment)
  if (typeof input.comment !== 'string' || comment.length < LIMITS.minComment) errors.push(`the comment needs at least ${LIMITS.minComment} characters`)

  const environment = String(input.environment ?? '')
  if (!ENVIRONMENTS.includes(environment)) errors.push(`environment must be one of ${ENVIRONMENTS.join(', ')}`)

  const category = input.category === undefined ? 'change' : String(input.category)
  if (!CATEGORIES.includes(category)) errors.push(`category must be one of ${CATEGORIES.join(', ')}`)

  const module = input.module === undefined || input.module === null || input.module === '' ? null : String(input.module)
  if (module !== null && !MODULE_ID.test(module)) errors.push('module must be a package id such as pilot-student')

  const page = normalizePage(input.page)
  if (!page) errors.push('page.url must be an http or https address')

  const viewport = normalizeViewport(input.viewport)
  if (!viewport) errors.push('viewport needs a width and height')

  let rect = null
  if (viewport) {
    const result = normalizeRect(input.rect, viewport)
    if (result.error) errors.push(result.error)
    else rect = result.value
  }

  if (errors.length) return { ok: false, errors }

  const targets = (Array.isArray(input.targets) ? input.targets : []).slice(0, LIMITS.targets).map(normalizeTarget).filter(Boolean)
  return {
    ok: true,
    annotation: {
      schema: ANNOTATION_SCHEMA,
      comment,
      category,
      environment,
      module: module ?? targets.find((target) => target.module)?.module ?? null,
      page,
      viewport,
      rect,
      targets,
    },
  }
}
