/**
 * Where the PMO Agent's model is and how to reach it. Read on the server only;
 * no name here carries the VITE_ prefix, so no bundler can ship it to a browser.
 *
 *   PMO_AGENT_API_KEY    the key (required)
 *   PMO_AGENT_MODEL      the model id (required)
 *   PMO_AGENT_BASE_URL   an OpenAI-compatible API (default https://api.openai.com/v1)
 *   PMO_AGENT_TIMEOUT_MS default 30000
 *   PMO_AGENT_MAX_TOKENS default 1200, at most 4000
 *
 * When PMO_AGENT_* is empty, HIGHERED_AI_PRIMARY_* is used so one key can serve
 * both. The key sits behind a function so a config can be logged or spread
 * without carrying it.
 */

export const DEFAULT_BASE_URL = 'https://api.openai.com/v1'
export const KEY_NAMES = Object.freeze(['PMO_AGENT_API_KEY', 'PMO_AGENT_MODEL', 'PMO_AGENT_BASE_URL', 'PMO_AGENT_TIMEOUT_MS', 'PMO_AGENT_MAX_TOKENS'])

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

/** An https URL, or http for a model server on this machine. No credentials, query or fragment. */
export const parseBaseUrl = (value) => {
  let url
  try { url = new URL(String(value).trim()) } catch { return { error: 'is not a URL' } }
  if (url.username || url.password) return { error: 'must not carry a user name or password' }
  if (url.search || url.hash) return { error: 'must not carry a query or fragment' }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname))) return { error: 'must use https' }
  return { url: `${url.origin}${url.pathname.replace(/\/+$/, '')}` }
}

const boundedInt = (value, fallback, max) => {
  const parsed = Number.parseInt(value, 10)
  return Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, max) : fallback
}

const hold = (value) => () => value

/** @returns {{ configured: boolean, issues: string[], source: string, baseUrl: string, model: string, timeoutMs: number, maxTokens: number, secret: () => string }} */
export const resolveAgentConfig = (env = {}) => {
  const read = (name) => (typeof env[name] === 'string' ? env[name].trim() : '')
  const own = ['API_KEY', 'MODEL'].some((suffix) => read(`PMO_AGENT_${suffix}`))
  const prefix = own ? 'PMO_AGENT_' : 'HIGHERED_AI_PRIMARY_'
  const apiKey = read(`${prefix}API_KEY`)
  const model = read(`${prefix}MODEL`)
  const rawBase = read(`${prefix}BASE_URL`) || (own ? DEFAULT_BASE_URL : '')

  const issues = []
  if (!apiKey && !model && !rawBase) {
    return Object.freeze({ configured: false, issues: ['No key is set. Run: npm exec pmo -- agent setup'], source: 'none', baseUrl: '', model: '', timeoutMs: 30_000, maxTokens: 1200, secret: hold('') })
  }
  if (!apiKey) issues.push(`${prefix}API_KEY is missing.`)
  if (!model) issues.push(`${prefix}MODEL is missing.`)
  const parsed = rawBase ? parseBaseUrl(rawBase) : { error: 'is missing' }
  if (parsed.error) issues.push(`Base URL ${parsed.error}.`)

  return Object.freeze({
    configured: issues.length === 0,
    issues,
    source: own ? 'PMO_AGENT_*' : 'HIGHERED_AI_PRIMARY_*',
    baseUrl: parsed.url ?? '',
    model,
    timeoutMs: boundedInt(read('PMO_AGENT_TIMEOUT_MS'), 30_000, 120_000),
    maxTokens: boundedInt(read('PMO_AGENT_MAX_TOKENS'), 1200, 4000),
    secret: hold(apiKey),
  })
}

/** What may be shown to a person: everything except the key. */
export const describeAgentConfig = (config) => ({
  configured: config.configured,
  source: config.source,
  model: config.model,
  host: config.baseUrl ? new URL(config.baseUrl).host : '',
  keySet: Boolean(config.secret()),
  issues: [...config.issues],
})
