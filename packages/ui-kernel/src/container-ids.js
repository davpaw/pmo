import { toHtml } from '@highered/shared-ui'
import { shellMessage } from './shell-copy.js'

/** A message as plain text, for attributes and live regions set through the DOM. */
const t = (state, key, values, doc) => new (doc.defaultView.DOMParser)().parseFromString(toHtml(shellMessage(state, key, values)), 'text/html').body.textContent

/**
 * UAT container IDs (8.2.22). A container is any element the shell or a shared pattern marks with `data-container="<name>"`. The name is
 * fixed in code (never translated), so the full ID, `<module>.<role>.<route>.<name>`, is the same on every render and in every
 * language. A name that repeats on a page gets `-2`, `-3`, in document order, so IDs are unique within the page.
 * In UAT mode a small badge is added as the last child of each container, at its logical end (bottom right in ltr). It is a
 * button outside the tab order (tabindex -1) with an accessible name, so it never changes tab order or layout; outside UAT mode
 * nothing is added.
 */
const slug = (value) => String(value ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'none'

/** The page prefix: module, role and route (or the host view). */
export const containerPrefix = (state, meta) => {
  const role = state.role
  const module = meta?.moduleIds?.[role] || role
  const route = state.atlasChallenge ? 'key-challenge' : state.hostView ? `view-${state.hostView}` : state.route
  return [module, role || 'host', route].map(slug).join('.')
}

/** The unique ID of every container under `root`, in document order. */
export const containerIds = (root, prefix) => {
  const seen = new Map()
  return [...root.querySelectorAll('[data-container]')].map((element) => {
    const name = slug(element.getAttribute('data-container'))
    const count = (seen.get(name) || 0) + 1
    seen.set(name, count)
    return { element, id: `${prefix}.${count > 1 ? `${name}-${count}` : name}` }
  })
}

/** Adds the badges in UAT mode; removes any in other modes. Returns the IDs shown. */
export const decorateContainerIds = (root, state, meta) => {
  root.querySelectorAll('.cid-badge, [data-container-status]').forEach((node) => node.remove())
  if (!state.runtime?.uatMode) return []
  const doc = root.ownerDocument
  const entries = containerIds(root, containerPrefix(state, meta))
  for (const { element, id } of entries) {
    if (doc.defaultView?.getComputedStyle(element).position === 'static') { element.style.position = 'relative'; element.style.inset = 'auto' } // insets did nothing on a static box; they must not offset it now
    const badge = doc.createElement('button')
    badge.type = 'button'
    badge.className = 'cid-badge'
    badge.tabIndex = -1
    badge.dataset.action = 'copy-container-id'
    badge.dataset.text = id
    badge.textContent = id
    const label = t(state, 'cid.copy', { id }, doc)
    badge.title = label
    badge.setAttribute('aria-label', label)
    element.append(badge)
  }
  const status = doc.createElement('div')
  status.className = 'sr-only'
  status.setAttribute('role', 'status')
  status.setAttribute('aria-live', 'polite')
  status.dataset.containerStatus = ''
  root.append(status)
  return entries.map((entry) => entry.id)
}

/** Says, politely, that an ID was copied. */
export const announceCopied = (root, state, id) => {
  const status = root.querySelector('[data-container-status]')
  if (status) status.textContent = t(state, 'cid.copied', { id }, root.ownerDocument)
}
