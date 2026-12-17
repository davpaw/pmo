import ccac from '../data/catalog-sources/ccac.json' with { type: 'json' }

const clone = (value) => JSON.parse(JSON.stringify(value))
const freeze = (value) => { for (const child of Object.values(value)) if (child && typeof child === 'object') freeze(child); return Object.freeze(value) }
export const CCAC_CATALOG_SOURCE = freeze(ccac)

/** Programmatic local-tool setup. No credential values or activation side effects. */
export const createCatalogExtractionProfile = (input = {}) => {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { profile: null, errors: ['A source profile object is required'] }
  const profile = clone(input)
  const errors = []
  const inspect = (value) => { for (const [key, child] of Object.entries(value || {})) { if (/token|secret|password|authorization|credential/i.test(key)) errors.push('Public extraction profiles cannot contain credential fields'); if (child && typeof child === 'object') inspect(child) } }
  inspect(profile)
  if (profile.version !== 1) errors.push('profile.version must be 1')
  for (const field of ['id', 'institution', 'name', 'parserVersion', 'timeZone', 'currency']) {
    if (typeof profile[field] !== 'string' || !profile[field].trim()) errors.push(`${field} is required`)
  }
  if (!['website', 'download', 'file'].includes(profile.transport)) errors.push('transport must be website, download or file')
  if (!['ccac-html', 'json', 'csv', 'tsv', 'document_package'].includes(profile.format)) errors.push('format is unsupported; use document_package for documents')
  if (profile.transport === 'website' && (profile.format !== 'ccac-html' || !Array.isArray(profile.categories) || !profile.categories.length)) errors.push('website requires the ccac-html adapter and explicit categories')
  if (profile.transport === 'website' && Array.isArray(profile.categories) && profile.categories.some((category) => !category?.name || !category?.url)) errors.push('each category needs a name and URL')
  if (profile.format === 'ccac-html' && profile.transport !== 'website') errors.push('ccac-html requires website transport')
  if (profile.preferredDownload && (!profile.preferredDownload.url || !['json', 'csv', 'tsv'].includes(profile.preferredDownload.format))) errors.push('preferredDownload requires a URL and supported JSON/CSV/TSV format')
  if (!/^[A-Z]{3}$/.test(profile.currency || '')) errors.push('currency must be an ISO currency code')
  try { new Intl.DateTimeFormat('en', { timeZone: profile.timeZone }).format() } catch { errors.push('timeZone must be an IANA timezone') }
  if (profile.transport !== 'file') {
    if (!Array.isArray(profile.allowedHosts) || !profile.allowedHosts.length || profile.allowedHosts.some((host) => !/^[a-z0-9.-]+$/i.test(host))) errors.push('explicit allowedHosts are required')
    if (!Array.isArray(profile.allowedPaths) || !profile.allowedPaths.length || profile.allowedPaths.some((path) => !path.startsWith('/'))) errors.push('explicit allowedPaths are required')
    for (const reference of [profile.entryUrl, profile.source, profile.preferredDownload?.url, ...(Array.isArray(profile.categories) ? profile.categories.map((item) => item?.url) : [])].filter(Boolean)) {
      try {
        const url = new URL(reference)
        if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || !profile.allowedHosts?.includes(url.hostname)) errors.push('source URLs must use allowed HTTP(S) hosts without credentials')
        if ([...url.searchParams.keys()].some((key) => /token|api.?key|secret|password|authorization|signature|credential/i.test(key))) errors.push('source URLs cannot contain credentials')
      } catch { errors.push('source URL is invalid') }
    }
  }
  if (profile.refresh !== 'manual') errors.push('refresh must be manual')
  if (profile.publicationPolicy !== 'stage_review_publish') errors.push('publicationPolicy must be stage_review_publish')
  const limits = { delayMs: 500, timeoutMs: 20000, retries: 2, maxPages: 1000, maxBytes: 3000000, maxRedirects: 4, maxRetryAfterMs: 60000, ...profile.limits }
  for (const [key, max] of Object.entries({ delayMs: 60000, timeoutMs: 120000, retries: 5, maxPages: 10000, maxBytes: 20000000, maxRedirects: 8, maxRetryAfterMs: 60000 })) {
    if (!Number.isInteger(limits[key]) || limits[key] < (['timeoutMs', 'maxPages', 'maxBytes'].includes(key) ? 1 : 0) || limits[key] > max) errors.push(`limits.${key} is outside its supported bounds`)
  }
  if (profile.creditsAssumption && (!Number.isFinite(profile.creditsAssumption.value) || profile.creditsAssumption.value < 0 || !profile.creditsAssumption.basis)) errors.push('creditsAssumption requires a nonnegative value and basis')
  profile.limits = limits
  return { profile: errors.length ? null : profile, errors }
}
