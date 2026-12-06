/**
 * Recorded mode: the same `complete` the gateway offers, answered from a file of recordings, so a demo works offline and
 * deterministically.
 *
 * The key of a recording is a hash of the task, the system prompt and the user text exactly as the caller built them
 * (before the gateway masks anything), so the same question always finds the same answer and a different question never
 * finds a wrong one. A request with no recording FAILS CLOSED: it is refused with RECORDING_MISSING and nothing is invented.
 *
 * Each recording says where it came from, so what a person is told about it is true:
 *   - 'live-recording'    a real model answered this once and it was kept (mode 'record')
 *   - 'authored-fixture'  written by a person to stand in until a live recording is made
 * A caller that shows a proposal to a person must show `route.label`, which says which of the two it is.
 *
 * Modes:
 *   'replay'  answer from recordings only (the default when no model connection is configured)
 *   'live'    pass every request to the real gateway
 *   'record'  pass every request to the real gateway and keep each answer through `onRecord`
 */
import { createHash } from 'node:crypto'

export const RECORDING_VERSION = 1
export const RECORDING_SOURCES = Object.freeze(['live-recording', 'authored-fixture'])

/** The key of a request: stable for the same task, system prompt and user text. */
export const requestKey = ({ system = '', user = '', task = '' } = {}) =>
  createHash('sha256').update(JSON.stringify([String(task || ''), String(system || ''), String(user || '')])).digest('hex')

const LABELS = Object.freeze({
  'live-recording': 'Recorded response from a live model, replayed; not answering now',
  'authored-fixture': 'Demonstration response written for this demo, not from a live model',
})

/** @returns {string[]} the problems with a recordings file; empty when it is usable */
export const recordingProblems = (recordings) => {
  const problems = []
  if (!recordings || typeof recordings !== 'object') return ['the recordings are missing']
  if (recordings.version !== RECORDING_VERSION) problems.push(`the recordings must be version ${RECORDING_VERSION}`)
  const entries = recordings.entries
  if (!entries || typeof entries !== 'object') return [...problems, 'the recordings have no entries']
  for (const [key, entry] of Object.entries(entries)) {
    if (!/^[0-9a-f]{64}$/.test(key)) problems.push(`${key.slice(0, 12)}: the key is not a request hash`)
    if (!RECORDING_SOURCES.includes(entry?.source)) problems.push(`${key.slice(0, 12)}: source must be one of ${RECORDING_SOURCES.join(', ')}`)
    if (typeof entry?.text !== 'string' || !entry.text) problems.push(`${key.slice(0, 12)}: the recorded text is empty`)
  }
  return problems
}

/**
 * @param {{ recordings?: { version: number, entries: Record<string, { source: string, text: string }> }, gateway?: { complete: Function } | null,
 *   mode?: 'replay'|'live'|'record', onRecord?: (key: string, entry: object) => void, now?: () => string }} options
 */
export const createRecordedGateway = ({ recordings = { version: RECORDING_VERSION, entries: {} }, gateway = null, mode = 'replay', onRecord = null, now = () => new Date().toISOString() } = {}) => {
  if (!['replay', 'live', 'record'].includes(mode)) throw new Error(`unknown mode ${mode}`)
  if (mode !== 'replay' && !gateway) throw new Error(`mode ${mode} needs a gateway`)
  const problems = recordingProblems(recordings)
  if (problems.length) throw new Error(`the recordings are not usable: ${problems.join('; ')}`)

  const replay = (request) => {
    const key = requestKey(request)
    const hit = recordings.entries[key]
    if (!hit) {
      return { ok: false, code: 'RECORDING_MISSING', message: 'No recording matches this request, so nothing was answered. Record it with a live model or write a fixture.', route: { connection: 'recorded', kind: 'recorded', fallbackUsed: false, mode: 'replay', label: 'No recording' } }
    }
    return { ok: true, data: { text: hit.text }, route: { connection: 'recorded', kind: 'recorded', fallbackUsed: false, mode: 'replay', source: hit.source, label: LABELS[hit.source] } }
  }

  return Object.freeze({
    mode,
    complete: async (request = {}) => {
      if (mode === 'replay') return replay(request)
      const done = await gateway.complete(request)
      if (mode === 'record' && done.ok && typeof done.data?.text === 'string') {
        onRecord?.(requestKey(request), { source: 'live-recording', recordedAt: now(), route: { connection: done.route?.connection ?? null, kind: done.route?.kind ?? null }, text: done.data.text })
      }
      return mode === 'live' || mode === 'record'
        ? { ...done, route: { ...(done.route || {}), mode, label: done.route?.label ?? (mode === 'live' ? 'Live model' : 'Live model (being recorded)') } }
        : done
    },
    /** What an operator may see. */
    status: () => ({ mode, recordings: Object.keys(recordings.entries).length, bySource: Object.fromEntries(RECORDING_SOURCES.map((s) => [s, Object.values(recordings.entries).filter((e) => e.source === s).length])) }),
  })
}
