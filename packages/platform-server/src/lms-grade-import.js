import { randomUUID } from 'node:crypto'
import { createEvent } from '../../../src/contracts/event.js'
import { LETTERS, COURSE } from './educator-grades.js'
import { isInstructorOf, rosterOfClass } from './educator-classes.js'

/**
 * Grades and assignments from a learning management system such as Blackboard (step 8.81.10).
 *
 * Owner decision (2026-12-14): a college supplies them by a file the instructor uploads, by the LMS REST API, or both. Both
 * paths do the same thing and share every rule:
 *   - nothing is read unless the college configured that path in setup; an unconfigured path refuses and reads nothing;
 *   - rows are STAGED for review, never written: each is matched to the class roster, and unmatched students, unknown
 *     assignments, bad grades and repeats are flagged and cannot be confirmed; a grade that differs from the recorded one is
 *     flagged "changed";
 *   - rows become records (source "lms", with the path "file" or "api") only when the instructor confirms them, one by one;
 *   - a class that is waiting for the registrar, or final, refuses the import at both steps (the grade store decides);
 *   - every stage, confirmation and refusal is audited without grades or names.
 * The REST credentials arrive from the platform's configuration (setup holds only vault references) and are used only to
 * obtain a token; they are never stored, logged or returned.
 */
export const MAX_CSV_BYTES = 200 * 1024
export const MAX_ROWS = 500
export const STAGE_TTL_MS = 60 * 60 * 1000
export const STAGED_STORE = 'lms-staged-v1'
export const LAST_RUN_STORE = 'lms-last-run-v1'
const API_TIMEOUT_MS = 10000
const GRADE_HEADERS = ['class_code', 'student_id', 'assignment_code', 'grade']
const ASSIGNMENT_HEADERS = ['class_code', 'assignment_code', 'title']

export class LmsImportError extends Error {
  constructor(message, code, details = undefined) { super(message); this.name = 'LmsImportError'; this.code = code; this.details = details }
}

/** A small RFC 4180 reader: quoted cells, doubled quotes, CRLF or LF. Returns rows of strings. */
export const parseCsv = (text) => {
  const rows = []; let row = [], cell = '', quoted = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++ } else quoted = false } else cell += ch
    } else if (ch === '"' && cell === '') quoted = true
    else if (ch === ',') { row.push(cell); cell = '' }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = '' }
    else cell += ch
  }
  if (quoted) throw new LmsImportError('The file has an unclosed quote.', 'LMS_FILE_INVALID')
  if (cell !== '' || row.length) { row.push(cell); rows.push(row) }
  return rows.filter((items) => items.some((item) => item.trim() !== ''))
}

const objectsFrom = (text, headers) => {
  if (typeof text !== 'string' || text.length === 0 || Buffer.byteLength(text) > MAX_CSV_BYTES) throw new LmsImportError('Send a CSV file of up to 200 KB.', 'LMS_FILE_INVALID')
  const [head, ...body] = parseCsv(text.replace(/^﻿/, ''))
  const names = (head ?? []).map((item) => item.trim().toLowerCase().replace(/[\s-]+/g, '_'))
  for (const need of headers) if (!names.includes(need)) throw new LmsImportError(`The file needs a ${need} column.`, 'LMS_FILE_INVALID')
  if (body.length === 0 || body.length > MAX_ROWS) throw new LmsImportError('The file needs between 1 and 500 rows.', 'LMS_FILE_INVALID')
  return body.map((cells) => Object.fromEntries(names.map((name, index) => [name, String(cells[index] ?? '').trim()])))
}

/**
 * Read from the Blackboard Learn REST API: an OAuth client-credentials token from the application key and secret, then the
 * course's gradebook columns and each column's scores. Returns rows in the template shape. Written to Blackboard's public
 * REST shape and tested with a fake fetch; it has not been run against a live Blackboard site.
 */
export const readBlackboard = async ({ url, appKey, appSecret, classId, fetchImpl = globalThis.fetch }) => {
  const call = async (path, init = {}) => {
    const response = await fetchImpl(`${url.replace(/\/$/, '')}${path}`, { ...init, signal: AbortSignal.timeout(API_TIMEOUT_MS), redirect: 'error' })
    if (!response.ok) throw new LmsImportError('The learning management system did not answer the request.', 'LMS_READ_FAILED', { status: response.status })
    return response.json()
  }
  const token = await call('/learn/api/public/v1/oauth2/token', { method: 'POST', headers: { authorization: `Basic ${Buffer.from(`${appKey}:${appSecret}`).toString('base64')}`, 'content-type': 'application/x-www-form-urlencoded' }, body: 'grant_type=client_credentials' })
  if (typeof token?.access_token !== 'string') throw new LmsImportError('The learning management system gave no access token.', 'LMS_READ_FAILED')
  const headers = { authorization: `Bearer ${token.access_token}` }
  const course = `externalId:${encodeURIComponent(classId)}`
  const columns = await call(`/learn/api/public/v2/courses/${course}/gradebook/columns`, { headers })
  const rows = []
  for (const column of (columns?.results ?? []).slice(0, 30)) {
    const scores = await call(`/learn/api/public/v2/courses/${course}/gradebook/columns/${encodeURIComponent(column.id)}/users`, { headers })
    for (const score of scores?.results ?? []) rows.push({ class_code: classId, student_id: String(score.externalId ?? score.userId ?? ''), assignment_code: String(column.externalId ?? column.id), assignment_title: String(column.name ?? ''), grade: String(score.text ?? '').trim() })
  }
  return rows
}

export const createLmsGradeImport = ({ grades, storage, audit = null, now = () => new Date().toISOString(), config = {}, readApi = readBlackboard, fetchImpl } = {}) => {
  if (!grades || !storage) throw new TypeError('createLmsGradeImport needs the grade store and storage.')
  const load = () => {
    const raw = storage.getItem(STAGED_STORE)
    if (raw === null || raw === undefined) return {}
    try { const parsed = JSON.parse(raw); if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed } catch { /* fall through */ }
    throw new LmsImportError('The staged imports are unreadable. Restore them from backup before starting.', 'LMS_STORE_CORRUPT')
  }
  let staged = load()
  const save = (next) => { storage.setItem(STAGED_STORE, JSON.stringify(next)); staged = next }
  const live = () => Object.fromEntries(Object.entries(staged).filter(([, item]) => Date.parse(now()) - Date.parse(item.createdAt) < STAGE_TTL_MS))
  // The last run per instructor: when, by which path, and what came of it. Counts only, no names, grades or credentials.
  const lastRuns = () => { try { const parsed = JSON.parse(storage.getItem(LAST_RUN_STORE) ?? '{}'); return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {} } catch { return {} } }
  const noteRun = (actorId, run) => { try { storage.setItem(LAST_RUN_STORE, JSON.stringify({ ...lastRuns(), [actorId]: { at: now(), ...run } })) } catch { /* the run itself matters more than its note */ } }
  const record = (type, actorId, classId, payload) => audit?.append({ event: createEvent({ type, entityRefs: [{ type: 'class', id: String(classId).slice(0, 40) }], actor: { kind: 'person', id: actorId }, at: now(), payload }) })
  const refuse = (actorId, classId, code, message, details) => { record('educator.lms.refused', actorId, classId, { code }); throw new LmsImportError(message, code, details) }

  const guard = (actorId, classId, via) => {
    if (typeof classId !== 'string' || !isInstructorOf(actorId, classId)) refuse(actorId, classId, 'NOT_YOUR_CLASS', 'That class is not one you teach.')
    const enabled = via === 'file' ? config.file?.enabled === true : typeof config.api?.url === 'string' && config.api.url.startsWith('https://') && Boolean(config.api.appKey) && Boolean(config.api.appSecret)
    if (!enabled) refuse(actorId, classId, 'LMS_NOT_CONFIGURED', via === 'file' ? 'The college has not turned on grade file import.' : 'The college has not connected the learning management system.')
    if (grades.lockState(classId) !== 'open') refuse(actorId, classId, 'CLASS_LOCKED', 'This gradebook is waiting for the registrar or is final.')
  }

  const stageRows = (actorId, classId, via, kind, rows) => {
    const { roster } = rosterOfClass(actorId, classId)
    const known = new Set(roster.map((student) => student.id)), names = new Map(roster.map((student) => [student.id, student.name]))
    const assignments = grades.assignments(classId)
    const seen = new Set()
    let items
    if (kind === 'assignments') {
      items = rows.map((row) => {
        const code = row.assignment_code, title = row.title
        let status = 'new'
        if (row.class_code !== classId) status = 'other-class'
        else if (!code || !title || title.length > 80 || code === COURSE) status = 'invalid'
        else if (seen.has(code)) status = 'duplicate'
        else if (assignments.some((item) => item.code === code || item.title.toLowerCase() === title.toLowerCase())) status = 'exists'
        seen.add(code)
        return { key: code, code, title, status }
      })
    } else {
      items = rows.map((row) => {
        const code = row.assignment_code
        const assignment = code === COURSE ? { id: COURSE } : assignments.find((item) => item.code === code || item.id === code)
        const key = `${row.student_id}|${code}`
        let status
        if (row.class_code !== classId) status = 'other-class'
        else if (!known.has(row.student_id)) status = 'unmatched'
        else if (!assignment) status = 'unknown-assignment'
        else if (!LETTERS.includes(row.grade)) status = 'invalid'
        else if (seen.has(key)) status = 'duplicate'
        else {
          const current = grades.gradeOf(actorId, classId, assignment.id, row.student_id)
          status = current === null ? 'new' : current === row.grade ? 'same' : 'changed'
          seen.add(key)
          return { key, studentId: row.student_id, student: names.get(row.student_id), assignmentId: assignment.id, assignmentCode: code, grade: row.grade, current, status }
        }
        seen.add(key)
        return { key, studentId: row.student_id, assignmentCode: code, grade: row.grade, status }
      })
    }
    const importId = randomUUID()
    const keep = Object.fromEntries(Object.entries(live()).filter(([, item]) => item.actorId !== actorId || item.classId !== classId))
    save({ ...keep, [importId]: { actorId, classId, via, kind, createdAt: now(), rows: items } })
    const counts = {}
    for (const item of items) counts[item.status] = (counts[item.status] ?? 0) + 1
    record('educator.lms.staged', actorId, classId, { importId, via, kind, rows: items.length, counts })
    noteRun(actorId, { classId, via, kind, outcome: 'staged', rows: items.length })
    return { importId, classId, via, kind, expiresInMinutes: STAGE_TTL_MS / 60000, counts, rows: items }
  }

  /** Hosts only: the address's host is shown, never the full address or any credential. */
  const hostOf = (value) => { try { return new URL(value).hostname } catch { return null } }
  const CONFIRMABLE = { grades: ['new', 'changed'], assignments: ['new'] }
  return {
    /**
     * Where this college's grades can come from and what the instructor last did with it. `configured` means the settings
     * are present, not that the system answered. Names, a host and counts only; never a key, a secret or a full address.
     */
    status(actorId, { missing = [], invalid = [] } = {}) {
      const api = typeof config.api?.url === 'string' && config.api.url.startsWith('https://') && Boolean(config.api.appKey) && Boolean(config.api.appSecret)
      const file = config.file?.enabled === true
      return {
        configured: api || file,
        sources: { api: api ? { system: 'Blackboard', host: hostOf(config.api.url) } : null, file },
        notConnected: api ? null : { missing: [...missing], invalid: [...invalid] },
        lastRun: lastRuns()[actorId] ?? null,
      }
    },

    /** Stage an uploaded file. `kind` is "grades" (class_grades template) or "assignments" (class_assignments template). */
    stageFile(actorId, { classId, kind = 'grades', csv } = {}) {
      guard(actorId, classId, 'file')
      if (!['grades', 'assignments'].includes(kind)) refuse(actorId, classId, 'LMS_FILE_INVALID', 'Choose grades or assignments.')
      let rows
      try { rows = objectsFrom(csv, kind === 'grades' ? GRADE_HEADERS : ASSIGNMENT_HEADERS) } catch (error) { if (error instanceof LmsImportError) refuse(actorId, classId, error.code, error.message); throw error }
      return stageRows(actorId, classId, 'file', kind, rows)
    },

    /** Read the class from the learning management system and stage its grades. */
    async stageApi(actorId, { classId } = {}) {
      guard(actorId, classId, 'api')
      let rows
      try { rows = await readApi({ url: config.api.url, appKey: config.api.appKey, appSecret: config.api.appSecret, classId, fetchImpl }) } catch (error) {
        // A failed or stale read stages nothing; neither the error text nor the credentials are returned.
        noteRun(actorId, { classId, via: 'api', kind: 'grades', outcome: 'failed', rows: 0 })
        refuse(actorId, classId, 'LMS_READ_FAILED', 'The learning management system could not be read. Nothing was staged.', error instanceof LmsImportError ? error.details : undefined)
      }
      if (!Array.isArray(rows) || rows.length === 0 || rows.length > MAX_ROWS) refuse(actorId, classId, 'LMS_READ_FAILED', 'The learning management system returned no usable rows. Nothing was staged.')
      return stageRows(actorId, classId, 'api', 'grades', rows.map((row) => ({ class_code: String(row.class_code ?? ''), student_id: String(row.student_id ?? ''), assignment_code: String(row.assignment_code ?? ''), grade: String(row.grade ?? '') })))
    },

    /**
     * Confirm staged rows. `confirm` names the rows (student ids for grades, assignment codes for assignments) the instructor
     * checked; only new or changed rows can be confirmed. The grade store decides the lock and writes with source "lms".
     */
    confirm(actorId, { classId, importId, confirm } = {}) {
      if (typeof classId !== 'string' || !isInstructorOf(actorId, classId)) refuse(actorId, classId, 'NOT_YOUR_CLASS', 'That class is not one you teach.')
      const item = live()[importId]
      if (!item || item.actorId !== actorId || item.classId !== classId) refuse(actorId, classId, 'IMPORT_NOT_FOUND', 'That import was not found or has expired. Stage it again.')
      if (!Array.isArray(confirm) || confirm.length === 0) refuse(actorId, classId, 'NOT_CONFIRMED', 'Nothing is saved until the instructor confirms rows.')
      const wanted = new Set(confirm.map(String))
      const pick = item.rows.filter((row) => wanted.has(row.key))
      if (pick.length !== wanted.size || pick.some((row) => !CONFIRMABLE[item.kind].includes(row.status))) refuse(actorId, classId, 'ROW_NOT_CONFIRMABLE', 'Only new or changed rows that match the class can be confirmed.')
      let written = 0
      if (item.kind === 'assignments') {
        for (const row of pick) { grades.addAssignment(actorId, { classId, title: row.title, code: row.code }); written++ }
      } else {
        const byAssignment = new Map()
        for (const row of pick) byAssignment.set(row.assignmentId, [...(byAssignment.get(row.assignmentId) ?? []), { studentId: row.studentId, grade: row.grade, comment: '', confirmed: true }])
        for (const [assignmentId, entries] of byAssignment) written += grades.write(actorId, { classId, assignmentId, entries, source: 'lms', via: item.via, importId }).written
      }
      const remaining = Object.fromEntries(Object.entries(live()).filter(([id]) => id !== importId))
      save(remaining)
      record('educator.lms.confirmed', actorId, classId, { importId, via: item.via, kind: item.kind, written })
      noteRun(actorId, { classId, via: item.via, kind: item.kind, outcome: 'confirmed', rows: written })
      return { classId, importId, via: item.via, kind: item.kind, written, source: 'lms' }
    },
  }
}
