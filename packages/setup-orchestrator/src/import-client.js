/**
 * The browser side of loading a college's data: read a CSV file, cut it into batches the platform accepts,
 * and talk to the imports API. The sign-in token is passed in by the caller and is never stored here.
 */

/** A CSV file as headers and rows. Quoted fields, doubled quotes, and line breaks inside quotes are handled. */
export const parseCsv = (text) => {
  const source = String(text ?? '').replace(/^\uFEFF/, '')
  const records = []
  let record = []
  let field = ''
  let quoted = false
  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]
    if (quoted) {
      if (char === '"' && source[index + 1] === '"') { field += '"'; index += 1 } else if (char === '"') quoted = false
      else field += char
    } else if (char === '"' && field === '') quoted = true
    else if (char === ',') { record.push(field); field = '' } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[index + 1] === '\n') index += 1
      record.push(field)
      field = ''
      if (record.some((value) => value.trim() !== '')) records.push(record)
      record = []
    } else field += char
  }
  if (quoted) return { ok: false, error: 'A quoted value is never closed.', headers: [], rows: [] }
  record.push(field)
  if (record.some((value) => value.trim() !== '')) records.push(record)
  if (!records.length) return { ok: false, error: 'The file has no rows.', headers: [], rows: [] }
  const headers = records[0].map((value) => value.trim())
  if (new Set(headers.map((value) => value.toLowerCase())).size !== headers.length) return { ok: false, error: 'Two columns have the same heading.', headers, rows: [] }
  const rows = records.slice(1).map((values) => Object.fromEntries(headers.map((name, column) => [name, (values[column] ?? '').trim()])))
  return { ok: true, headers, rows }
}

/** Batches that stay under the row limit and, by size, under the server's body limit (64 KB unless it was raised). */
export const chunkRows = (rows, { maxRows = 5000, maxBytes = 48 * 1024 } = {}) => {
  const batches = []
  let current = []
  let bytes = 2
  for (const row of rows) {
    const size = JSON.stringify(row).length + 1
    if (current.length && (current.length >= maxRows || bytes + size > maxBytes)) {
      batches.push(current)
      current = []
      bytes = 2
    }
    current.push(row)
    bytes += size
  }
  if (current.length) batches.push(current)
  return batches
}

export class ImportClientError extends Error {
  constructor(status, code, message, details) {
    super(message)
    this.name = 'ImportClientError'
    this.status = status
    this.code = code
    this.details = details
  }
}

export const createImportClient = ({ baseUrl, getToken, fetchImpl = globalThis.fetch } = {}) => {
  let origin
  try {
    const url = new URL(baseUrl)
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error('protocol')
    origin = url.origin
  } catch {
    throw new ImportClientError(0, 'BAD_ADDRESS', 'Enter the platform address, for example https://platform.college.edu.')
  }
  const call = async (method, path, body) => {
    const token = getToken?.()
    if (!token) throw new ImportClientError(401, 'AUTHENTICATION_REQUIRED', 'Enter your sign-in token first.')
    let response
    try {
      response = await fetchImpl(`${origin}${path}`, {
        method,
        headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        credentials: 'omit',
      })
    } catch {
      throw new ImportClientError(0, 'UNREACHABLE', 'The platform could not be reached. Check the address and that this page is an allowed origin.')
    }
    const payload = await response.json().catch(() => ({}))
    if (!response.ok) throw new ImportClientError(response.status, payload?.error?.code || 'ERROR', payload?.error?.message || 'The request was refused.', payload?.error?.details)
    return payload
  }
  return {
    entities: async () => (await call('GET', '/v1/platform/imports/entities')).entities,
    list: async () => (await call('GET', '/v1/platform/imports')).imports,
    reconciliation: async () => (await call('GET', '/v1/platform/imports/reconciliation')).entities,
    stage: async ({ entity, rows, headers, approvedMappings, source }) => (await call('POST', '/v1/platform/imports', { entity, rows, headers, approvedMappings, source })).import,
    get: async (id) => (await call('GET', `/v1/platform/imports/${encodeURIComponent(id)}`)).import,
    publish: async (id, { rationale, acknowledgeRejected }) => (await call('POST', `/v1/platform/imports/${encodeURIComponent(id)}/publish`, { rationale, acknowledgeRejected })).import,
    discard: async (id, { rationale }) => (await call('POST', `/v1/platform/imports/${encodeURIComponent(id)}/discard`, { rationale })).import,
  }
}

/** A file loaded in as many batches as it needs; stops at the first one the platform refuses. */
export const stageFile = async (client, { entity, headers, rows, source }) => {
  const staged = []
  const batches = chunkRows(rows)
  for (const [index, batch] of batches.entries()) {
    staged.push(await client.stage({ entity, rows: batch, headers, source: batches.length > 1 ? `${source} (part ${index + 1} of ${batches.length})` : source }))
  }
  return staged
}
