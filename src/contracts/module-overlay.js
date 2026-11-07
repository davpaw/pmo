/**
 * A customer overlay: everything a customer changes, kept apart from the upstream packages so an upgrade never
 * has to merge into them. Three kinds of change, least to most invasive:
 *
 *  - `config`: title, summary, branding and free-form settings for a registered module. Nothing the package
 *    itself owns (scope, dependencies, admin overrides) can be changed this way.
 *    Free-form settings are not entity-schema authority. Reviewed entity metadata
 *    is governed separately by pmo-entities.js; this overlay API is unchanged.
 *  - `replacements`: a customer-owned package stands in for a registered module that is `replaceable`. It keeps
 *    the replaced module's side of the shell and, unless it says otherwise, its dependencies.
 *  - `patches`: a small diff to an upstream package, tied to the exact digest it was made against and the exact
 *    digest it produces, so an upgrade that moves the base is caught instead of silently mis-applied.
 *
 * This module is pure: it validates and applies an overlay to a registry. Hashing and applying patches to files
 * belongs to scripts/lib/package-integrity.mjs.
 */

export const OVERLAY_VERSION = 1
export const OVERLAY_CONFIG_KEYS = Object.freeze(['title', 'summary', 'branding', 'settings'])
const DIGEST = /^sha256-[0-9a-f]{64}$/
const UPSTREAM_PREFIX = '@highered/'

const isObject = (value) => value && typeof value === 'object' && !Array.isArray(value)
const nonEmpty = (value) => typeof value === 'string' && value.trim() !== ''
const unsafePath = (value) => !nonEmpty(value) || value.startsWith('/') || /^[a-zA-Z]:/.test(value) || value.split(/[\\/]/).includes('..')

/** Problems with an overlay against a registry; empty when it can be applied. */
export const checkOverlay = (registry, overlay) => {
  const problems = []
  if (!isObject(overlay)) return ['the overlay must be an object']
  if (overlay.version !== OVERLAY_VERSION) problems.push(`the overlay is version ${overlay.version}; this build reads version ${OVERLAY_VERSION}`)
  if (!nonEmpty(overlay.customer)) problems.push('the overlay needs a customer id')
  const index = new Map(registry.map((item) => [item.packageName, item]))

  for (const [name, change] of Object.entries(overlay.config || {})) {
    if (!index.has(name)) { problems.push(`config targets ${name}, which is not registered`); continue }
    if (!isObject(change)) { problems.push(`config for ${name} must be an object`); continue }
    for (const [key, value] of Object.entries(change)) {
      if (!OVERLAY_CONFIG_KEYS.includes(key)) problems.push(`config for ${name} may not set "${key}"; only ${OVERLAY_CONFIG_KEYS.join(', ')} can be changed (scope, dependencies and admin overrides belong to the package)`)
      else if (key === 'settings' ? !isObject(value) : typeof value !== 'string') problems.push(`config ${name}.${key} must be ${key === 'settings' ? 'an object' : 'a string'}`)
    }
  }

  const replaced = new Set()
  const replacementNames = new Set()
  for (const [position, replacement] of (overlay.replacements || []).entries()) {
    const label = `replacement ${position + 1}`
    const target = index.get(replacement?.replaces)
    if (!target) { problems.push(`${label} replaces ${replacement?.replaces}, which is not registered`); continue }
    if (target.replaceable !== true) problems.push(`${label}: ${target.packageName} is not replaceable`)
    if (replaced.has(target.packageName)) problems.push(`${target.packageName} is replaced more than once`)
    replaced.add(target.packageName)
    const name = replacement.packageName
    if (!nonEmpty(name)) problems.push(`${label} needs a packageName`)
    else if (name.startsWith(UPSTREAM_PREFIX)) problems.push(`${label}: ${name} uses the upstream ${UPSTREAM_PREFIX} namespace; a customer package needs its own`)
    else if (index.has(name) || replacementNames.has(name)) problems.push(`${label}: ${name} is already in use`)
    else replacementNames.add(name)
    if (unsafePath(replacement.entry)) problems.push(`${label} needs an entry path inside the overlay folder`)
    if (replacement.dependsOn !== undefined && !Array.isArray(replacement.dependsOn)) problems.push(`${label}: dependsOn must be a list`)
  }

  const patched = new Set()
  for (const [position, patch] of (overlay.patches || []).entries()) {
    const label = `patch ${position + 1}`
    if (!index.has(patch?.package)) { problems.push(`${label} targets ${patch?.package}, which is not registered`); continue }
    if (replaced.has(patch.package)) problems.push(`${label}: ${patch.package} is replaced, so it cannot also be patched`)
    if (patched.has(patch.package)) problems.push(`${patch.package} has more than one patch; combine them into one`)
    patched.add(patch.package)
    if (unsafePath(patch.file)) problems.push(`${label} needs a patch file inside the overlay folder`)
    if (!DIGEST.test(patch.baseDigest || '')) problems.push(`${label}: baseDigest must be a sha256 digest`)
    if (!DIGEST.test(patch.resultDigest || '')) problems.push(`${label}: resultDigest must be a sha256 digest`)
    if (!nonEmpty(patch.reason)) problems.push(`${label} needs a reason, so the change can be audited`)
  }
  return problems
}

/**
 * The registry as this customer runs it, plus the problems found. When there are problems the upstream registry
 * is returned unchanged. Customised entries carry `customizations`: any of `config`, `replaced`, `patched`.
 */
export const applyOverlay = (registry, overlay) => {
  const problems = checkOverlay(registry, overlay)
  const effective = structuredClone(registry)
  if (problems.length) return { registry: effective, problems }

  const marks = (item) => { item.customizations = item.customizations || []; return item.customizations }
  const rename = new Map()
  for (const replacement of overlay.replacements || []) {
    const item = effective.find((entry) => entry.packageName === replacement.replaces)
    rename.set(item.packageName, replacement.packageName)
    item.replacesPackage = item.packageName
    item.packageName = replacement.packageName
    if (replacement.dependsOn) item.dependsOn = [...replacement.dependsOn]
    for (const key of ['title', 'summary', 'branding']) if (typeof replacement[key] === 'string') item[key] = replacement[key]
    marks(item).push('replaced')
  }
  for (const item of effective) item.dependsOn = (item.dependsOn || []).map((name) => rename.get(name) || name)

  for (const [name, change] of Object.entries(overlay.config || {})) {
    const item = effective.find((entry) => entry.packageName === (rename.get(name) || name))
    Object.assign(item, change)
    marks(item).push('config')
  }
  for (const patch of overlay.patches || []) marks(effective.find((entry) => entry.packageName === patch.package)).push('patched')
  return { registry: effective, problems }
}
