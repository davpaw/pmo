/**
 * Wire formats. A direct connection speaks the OpenAI-compatible API; AIRouter
 * speaks its own text contract. A provider's reply body is never copied into an
 * error, so nothing a provider echoes (including a key) reaches a log or a client.
 */
const MAX_REPLY_BYTES = 10 * 1024 * 1024

export const ERROR_MESSAGES = Object.freeze({
  auth: 'The provider refused the credentials.',
  rate_limited: 'The provider is limiting requests.',
  server: 'The provider had an error.',
  bad_request: 'The provider could not use the request.',
  timeout: 'The provider did not answer in time.',
  unreachable: 'The provider could not be reached.',
  bad_response: 'The provider returned something unreadable.',
})

export class ProviderError extends Error {
  constructor(code, status = null) {
    super(ERROR_MESSAGES[code] || 'The provider failed.')
    this.name = 'ProviderError'
    this.code = code
    this.status = status
  }
}

const classifyStatus = (status) => (status === 401 || status === 403 ? 'auth' : status === 429 ? 'rate_limited' : status >= 500 ? 'server' : 'bad_request')

/** One HTTP call, bounded in time, never following a redirect (which could carry the key elsewhere). */
const call = async ({ fetch, timeoutMs }, url, { headers, body }, read) => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, { method: 'POST', headers, body, signal: controller.signal, redirect: 'error' })
    if (!response.ok) throw new ProviderError(classifyStatus(response.status), response.status)
    return await read(response)
  } catch (error) {
    if (error instanceof ProviderError) throw error
    throw new ProviderError(controller.signal.aborted ? 'timeout' : 'unreachable')
  } finally {
    clearTimeout(timer)
  }
}

const readJson = async (response) => {
  try { return await response.json() } catch { throw new ProviderError('bad_response') }
}

const authHeader = (connection, scheme = 'Bearer') => (connection.secret() ? { authorization: `${scheme} ${connection.secret()}` } : {})

const AUDIO_EXTENSIONS = Object.freeze({
  'audio/webm': 'webm', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/mpeg': 'mp3', 'audio/mp3': 'mp3',
  'audio/mp4': 'mp4', 'audio/m4a': 'm4a', 'audio/ogg': 'ogg', 'audio/flac': 'flac',
})
export const AUDIO_MIME_TYPES = Object.freeze(Object.keys(AUDIO_EXTENSIONS))

const openai = {
  async complete(connection, { system, user, preferredModel }, io) {
    const body = await call(io, `${connection.baseUrl}/chat/completions`, {
      headers: { 'content-type': 'application/json', ...authHeader(connection) },
      body: JSON.stringify({ model: connection.tiers?.[preferredModel] || connection.model, temperature: 0, messages: [{ role: 'system', content: system }, { role: 'user', content: user }] }),
    }, readJson)
    const content = body?.choices?.[0]?.message?.content
    if (typeof content !== 'string' || !content.trim()) throw new ProviderError('bad_response')
    return { text: content }
  },

  async transcribe(connection, { bytes, mime, language }, io) {
    const form = new FormData()
    form.append('file', new Blob([bytes], { type: mime }), `speech.${AUDIO_EXTENSIONS[mime] || 'webm'}`)
    form.append('model', connection.speechModel)
    if (language) form.append('language', language)
    const body = await call(io, `${connection.baseUrl}/audio/transcriptions`, { headers: authHeader(connection), body: form }, readJson)
    if (typeof body?.text !== 'string') throw new ProviderError('bad_response')
    return { text: body.text.trim(), language: typeof body.language === 'string' ? body.language : language || null }
  },

  async speak(connection, { text, voice }, io) {
    const bytes = await call(io, `${connection.baseUrl}/audio/speech`, {
      headers: { 'content-type': 'application/json', ...authHeader(connection) },
      body: JSON.stringify({ model: connection.voiceModel, input: text, voice: voice || connection.voice, response_format: 'mp3' }),
    }, async (response) => {
      const buffer = new Uint8Array(await response.arrayBuffer())
      if (!buffer.length || buffer.length > MAX_REPLY_BYTES) throw new ProviderError('bad_response')
      return buffer
    })
    return { bytes, mime: 'audio/mpeg' }
  },
}

/**
 * AIRouter's text contract. Its published operations are student conversations;
 * a gateway operation is not among them yet, so `operation` below is this
 * package's own name and the service has to accept it.
 */
const airouter = {
  async complete(connection, { system, user, task, preferredModel }, io) {
    const body = await call(io, `${connection.baseUrl}${connection.endpointPath}`, {
      headers: { 'content-type': 'application/json', ...authHeader(connection, connection.authScheme) },
      body: JSON.stringify({
        operation: 'text_processing',
        reason: 'Read a request and choose the service it is for.',
        systemPrompt: system,
        history: [{ role: 'user', content: user }],
        task: task || 'nlp',
        ...(preferredModel ? { preferredModel } : {}),
        route: { system: 'AIRouter', domain: 'platform_gateway', source: 'HigherEd model gateway', interaction: 'service_request' },
      }),
    }, readJson)
    if (typeof body?.text !== 'string' || !body.text.trim()) throw new ProviderError('bad_response')
    return { text: body.text }
  },

  /** A complete AIRouter request, already minimized by the caller, sent as it is; the reply comes back as JSON. */
  async relay(connection, { body: request }, io) {
    const body = await call(io, `${connection.baseUrl}${connection.endpointPath}`, {
      headers: { 'content-type': 'application/json', ...authHeader(connection, connection.authScheme) },
      body: JSON.stringify(request),
    }, readJson)
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new ProviderError('bad_response')
    return { body }
  },
}

export const ADAPTERS = Object.freeze({ direct: openai, airouter })
