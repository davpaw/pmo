import http from 'node:http'
import https from 'node:https'
import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'

export const USER_AGENT = 'HigherEdCatalog/1.0'
export const isPublicAddress = (address) => {
  if (isIP(address) === 4) {
    const [a, b, c] = address.split('.').map(Number)
    return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && (b === 168 || b === 0 || (b === 2))) || (a === 198 && (b === 18 || b === 19 || b === 51)) || (a === 203 && b === 0 && c === 113))
  }
  return isIP(address) === 6 && /^[23][0-9a-f]{3}:/i.test(address) && !/^(?:2001:(?:0*:|db8:)|2002:)/i.test(address) && !address.includes('.')
}

export const assertRemoteUrl = (reference, profile, { robots = false } = {}) => {
  const url = new URL(reference)
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || (url.port && !['80', '443'].includes(url.port))) throw new Error('Only public HTTP(S) URLs without credentials or custom ports are allowed')
  if (!profile.allowedHosts.includes(url.hostname) || (isIP(url.hostname.replace(/^\[|\]$/g, '')) && !isPublicAddress(url.hostname.replace(/^\[|\]$/g, '')))) throw new Error('Host is outside the allowed public source')
  const path = decodeURIComponent(url.pathname)
  if ([...url.searchParams.keys()].some((key) => /token|api.?key|secret|password|authorization|signature|credential/i.test(key))) throw new Error('Credential-bearing URLs require an authenticated connector, not public extraction')
  if ([...url.searchParams].some(([key, value]) => /(?:cart|checkout|login|logout|register|registration|signin|addtocart)/i.test(`${key}=${value}`))) throw new Error('Transactional queries are not catalog sources')
  if (!robots && !profile.allowedPaths.some((allowed) => allowed === '/' ? path === '/' : allowed.endsWith('/') ? path.startsWith(allowed) : path === allowed)) throw new Error('Path is outside the configured source')
  if (/\b(?:cart|checkout|login|logout|register|registration|signin)\b/i.test(path)) throw new Error('Transactional paths are not catalog sources')
  url.hash = ''
  return url
}

/** DNS is validated AND pinned into the socket lookup to prevent rebinding. */
export const requestPublic = async (url, { timeoutMs, maxBytes }, resolve = lookup) => {
  const addresses = await resolve(url.hostname, { all: true, verbatim: true })
  if (!addresses.length || addresses.some(({ address }) => !isPublicAddress(address))) throw new Error('DNS resolved to a non-public address')
  const selected = addresses[0]
  return new Promise((done, reject) => {
    const client = url.protocol === 'https:' ? https : http
    const request = client.get(url, { headers: { 'user-agent': USER_AGENT, accept: 'text/html,application/json,text/csv,text/plain,*/*;q=0.5', 'accept-encoding': 'identity' }, lookup: (_host, options, callback) => options.all ? callback(null, [selected]) : callback(null, selected.address, selected.family) }, (response) => {
      const chunks = []; let bytes = 0
      if (Number(response.headers['content-length']) > maxBytes) { response.destroy(new Error('Response exceeds maxBytes')); return }
      response.on('data', (chunk) => { bytes += chunk.length; if (bytes > maxBytes) response.destroy(new Error('Response exceeds maxBytes')); else chunks.push(chunk) })
      response.on('error', reject)
      response.on('end', () => done({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks) }))
    })
    const deadline = setTimeout(() => request.destroy(new Error('Source request timed out')), timeoutMs)
    request.on('error', reject)
    request.on('close', () => clearTimeout(deadline))
  })
}

export const robotsAllows = (text, reference) => {
  const groups = []; let current = { agents: [], rules: [] }; let hasRules = false
  for (const line of text.split(/\r?\n/)) {
    const match = line.replace(/#.*/, '').trim().match(/^([\w-]+)\s*:\s*(.*)$/)
    if (!match) continue
    const [, key, value] = match
    if (key.toLowerCase() === 'user-agent') {
      if (hasRules) { groups.push(current); current = { agents: [], rules: [] }; hasRules = false }
      current.agents.push(value.toLowerCase())
    } else if (['allow', 'disallow'].includes(key.toLowerCase()) && current.agents.length) {
      hasRules = true
      if (value) current.rules.push({ allow: key.toLowerCase() === 'allow', path: value })
    }
  }
  groups.push(current)
  const agent = USER_AGENT.toLowerCase().split('/')[0]
  const specific = groups.filter((group) => group.agents.some((name) => name !== '*' && agent.includes(name)))
  const selected = specific.length ? specific : groups.filter((group) => group.agents.includes('*'))
  const url = new URL(reference); const path = url.pathname + url.search
  const rules = selected.flatMap((group) => group.rules).filter((rule) => {
    const escaped = rule.path.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replaceAll('*', '.*').replace(/\\\$$/, '$')
    return new RegExp(`^${escaped}`).test(path)
  }).sort((a, b) => b.path.replaceAll('*', '').length - a.path.replaceAll('*', '').length || Number(b.allow) - Number(a.allow))
  return !rules.length || rules[0].allow
}

/** One sequential acquisition queue per run. Every response is handed to immutable capture. */
export const createAcquirer = ({ profile, capture, request = requestPublic, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)) }) => {
  const robotsCache = new Map(); const cache = new Map(); let requests = 0; let notBefore = 0
  const getResponse = async (reference, role, robots = false) => {
    let url = assertRemoteUrl(reference, profile, { robots })
    for (let redirects = 0; redirects <= profile.limits.maxRedirects; redirects++) {
      let response
      for (let retry = 0; retry <= profile.limits.retries; retry++) {
        if (++requests > profile.limits.maxPages) throw new Error('Source request limit exceeded')
        if (notBefore > Date.now()) await sleep(notBefore - Date.now())
        try { response = await request(url, profile.limits) }
        catch (error) {
          if (retry === profile.limits.retries) throw error
          await sleep(Math.min(profile.limits.maxRetryAfterMs, 1000 * 2 ** retry))
          continue
        } finally { notBefore = Date.now() + profile.limits.delayMs }
        if (response.body.length > profile.limits.maxBytes) throw new Error('Response exceeds maxBytes')
        response.record = await capture({ requestedUrl: reference, finalUrl: url.href, role, status: response.status, mediaType: String(response.headers['content-type'] || 'application/octet-stream'), fetchedAt: new Date().toISOString(), headers: { location: response.headers.location || null, retryAfter: response.headers['retry-after'] || null } }, response.body)
        if (![429, 502, 503, 504].includes(response.status) || retry === profile.limits.retries) break
        const header = response.headers['retry-after']
        const wait = header ? /^\d+$/.test(header) ? Number(header) * 1000 : Math.max(0, Date.parse(header) - Date.now()) : 1000 * 2 ** retry
        if (!Number.isFinite(wait) || wait > profile.limits.maxRetryAfterMs) throw new Error('Retry-After exceeds this run budget; retry a later run')
        await sleep(wait)
      }
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        if (!response.headers.location || redirects === profile.limits.maxRedirects) throw new Error('Missing redirect destination or redirect limit exceeded')
        const next = assertRemoteUrl(new URL(response.headers.location, url).href, profile, { robots })
        if (next.origin !== url.origin) throw new Error('Cross-origin redirects require a separate source profile')
        if (!robots) await checkRobots(next.href)
        url = next
        continue
      }
      return { ...response, url: url.href }
    }
    throw new Error('Redirect limit exceeded')
  }
  const checkRobots = async (reference) => {
    const root = new URL('/robots.txt', reference).href
    if (!robotsCache.has(root)) {
      const result = await getResponse(root, 'robots', true)
      if (result.status === 404) robotsCache.set(root, '')
      else if (result.status >= 200 && result.status < 300) robotsCache.set(root, result.body.toString('utf8'))
      else throw new Error(`Cannot establish robots permission: HTTP ${result.status}`)
    }
    if (!robotsAllows(robotsCache.get(root), reference)) throw new Error('robots.txt disallows this source URL')
  }
  return async (reference, role) => {
    assertRemoteUrl(reference, profile)
    if (cache.has(reference)) return cache.get(reference)
    await checkRobots(reference)
    const response = await getResponse(reference, role)
    if (response.status < 200 || response.status >= 300) throw new Error(`Source returned HTTP ${response.status}`)
    cache.set(reference, response)
    return response
  }
}
