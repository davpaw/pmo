import { COMMENT_MAX, GRADES, validGrade } from './gradebook.js'

/**
 * Grade intake (step 8.81.4): spreadsheet text, scanned or pasted OCR text, a reviewed voice transcript, and a
 * default grade with named exceptions. Everything here is a parser's PROPOSAL: rows are matched to the roster and
 * flagged, and nothing is a grade until the teacher confirms the row (G-003). All of it runs on this device; no
 * roster data or pasted text is sent to a model (G-006). Pasted text is untrusted and size limited (G-010).
 */
export const METHODS = Object.freeze(['csv', 'ocr', 'voice', 'default'])
export const MAX_CHARS = 20000
export const MAX_ROWS = 200

const SPOKEN = { plus: '+', minus: '-' }
const FULL = { pass: 'P', 'no pass': 'NP', incomplete: 'I' }
const CONFUSED = { 8: 'B', 4: 'A', 0: 'D', 1: 'I' }

/** `{ grade }` when the text is a grade, `{ suggestion }` when it is probably one, else `{}`. */
export const readGrade = (raw) => {
  const value = String(raw ?? '').trim().replace(/\s+/g, ' ')
  if (!value) return {}
  const upper = value.toUpperCase()
  if (validGrade(upper)) return { grade: upper }
  const lower = value.toLowerCase()
  if (FULL[lower]) return { grade: FULL[lower] }
  const spoken = /^([a-f]) (plus|minus)$/i.exec(value) ?? /^([a-f])[- ](plus|minus)$/i.exec(value)
  if (spoken && validGrade(spoken[1].toUpperCase() + SPOKEN[spoken[2].toLowerCase()])) return { grade: spoken[1].toUpperCase() + SPOKEN[spoken[2].toLowerCase()] }
  const slash = /^([A-F][+-]?)\s*[/|]\s*([A-F][+-]?)$/i.exec(value)
  if (slash) return { suggestion: slash[1].toUpperCase() }
  const maybe = /^([A-F][+-]?)\s*\?$/i.exec(value)
  if (maybe && validGrade(maybe[1].toUpperCase())) return { suggestion: maybe[1].toUpperCase() }
  if (CONFUSED[value]) return { suggestion: CONFUSED[value] }
  return {}
}

const fold = (value) => String(value ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
const flip = (name) => { const [last, first] = name.split(',').map((part) => part.trim()); return first ? `${first} ${last}` : name }
const distance = (a, b) => {
  const row = Array.from({ length: b.length + 1 }, (_value, index) => index)
  for (let i = 1; i <= a.length; i += 1) { let prev = row[0]; row[0] = i; for (let j = 1; j <= b.length; j += 1) { const keep = row[j]; row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = keep } }
  return row[b.length]
}

/** Match a typed name or id to the roster: exact, or one close candidate (flagged), or none. */
export const matchStudent = (input, roster) => {
  const text = String(input ?? '').trim()
  const byId = roster.find((student) => student.id.toLowerCase() === text.toLowerCase())
  if (byId) return { student: byId }
  const wanted = fold(text.includes(',') ? flip(text) : text)
  if (!wanted) return {}
  const exact = roster.filter((student) => fold(student.name) === wanted)
  if (exact.length === 1) return { student: exact[0] }
  const close = roster.filter((student) => distance(fold(student.name), wanted) <= 2 || fold(student.name).split(' ').every((part) => wanted.split(' ').includes(part)) && wanted.split(' ').length >= 2)
  return close.length === 1 ? { student: close[0], fuzzy: true } : {}
}

/** Split spreadsheet text into cells: comma or tab separated, double quotes allowed, one record per line. */
export const parseDelimited = (text) => {
  const lines = String(text).split(/\r?\n/).filter((line) => line.trim())
  const tab = (lines[0] ?? '').includes('\t')
  return lines.map((line) => {
    const cells = []; let cell = '', quoted = false
    for (let i = 0; i < line.length; i += 1) {
      const char = line[i]
      if (quoted) { if (char === '"' && line[i + 1] === '"') { cell += '"'; i += 1 } else if (char === '"') quoted = false; else cell += char }
      else if (char === '"') quoted = true
      else if (char === (tab ? '\t' : ',')) { cells.push(cell.trim()); cell = '' }
      else cell += char
    }
    cells.push(cell.trim())
    return cells
  })
}

const tail = (line, count) => { const words = line.trim().split(/\s+/); return { head: words.slice(0, -count).join(' ').replace(/[\s,.:;_-]+$/, ''), phrase: words.slice(-count).join(' ') } }
/** One line of OCR or voice text: a name, then a grade at the end, as typed or as spoken ("B plus", "no pass"). */
const splitLine = (line) => {
  const words = line.trim().split(/\s+/)
  for (const count of [2, 1]) {
    if (words.length <= count) continue
    const { head, phrase } = tail(line, count)
    const read = readGrade(phrase)
    if (read.grade || read.suggestion) return { name: head, raw: phrase, ...read }
  }
  return words.length > 1 ? { name: words.slice(0, -1).join(' '), raw: words.at(-1) } : null
}

const build = (key, line, source, input, raw, read, comment, roster, taken) => {
  const reasons = []
  let status = 'ready', suggestion = null
  const match = matchStudent(input, roster)
  if (!match.student) { status = 'unmatched'; reasons.push('NAME_UNMATCHED') }
  else if (taken.has(match.student.id)) { status = 'duplicate'; reasons.push('DUPLICATE') }
  else if (match.fuzzy) { status = 'ambiguous'; reasons.push('NAME_FUZZY') }
  if (!read.grade && !read.suggestion) { if (status !== 'unmatched' && status !== 'duplicate') status = 'invalid'; reasons.push('GRADE_INVALID') }
  else if (!read.grade) { if (status === 'ready') status = 'ambiguous'; reasons.push('GRADE_AMBIGUOUS'); suggestion = read.suggestion }
  if (String(comment ?? '').length > COMMENT_MAX) { status = 'invalid'; reasons.push('COMMENT_TOO_LONG') }
  if (match.student && !taken.has(match.student.id) && status !== 'invalid') taken.add(match.student.id)
  return { key, line, source, input: String(input ?? '').slice(0, 80), raw: String(raw ?? '').slice(0, 40), studentId: match.student?.id ?? null, name: match.student?.name ?? null, grade: read.grade ?? suggestion, suggestion, comment: String(comment ?? '').slice(0, COMMENT_MAX), status, reasons, confirmed: false }
}

export const confirmable = (row) => row.status === 'ready' || row.status === 'ambiguous'

/**
 * Turn pasted text into proposed rows. Returns `{ ok: true, rows }` or `{ ok: false, code }`.
 * `defaultGrade` is used by the default-with-exceptions method: every student without a grade gets it, and each
 * exception line ("Name: grade") overrides it.
 */
export const stageRows = ({ method, text, defaultGrade, roster, graded = {} }) => {
  if (!METHODS.includes(method)) return { ok: false, code: 'INTAKE_METHOD' }
  const body = String(text ?? '')
  if (body.length > MAX_CHARS) return { ok: false, code: 'INTAKE_TOO_LARGE' }
  const taken = new Set(), rows = []
  const add = (...args) => rows.push(build(`r${rows.length + 1}`, ...args))
  if (method === 'default') {
    const start = readGrade(defaultGrade)
    if (!start.grade) return { ok: false, code: 'GRADE_INVALID' }
    const exceptions = body.split(/\r?\n/).filter((line) => line.trim()).map((line) => { const at = line.lastIndexOf(':'); return at < 0 ? splitLine(line) && { ...splitLine(line) } : { name: line.slice(0, at).trim(), raw: line.slice(at + 1).trim(), ...readGrade(line.slice(at + 1)) } })
    if (exceptions.length > MAX_ROWS) return { ok: false, code: 'INTAKE_TOO_LARGE' }
    exceptions.forEach((item, index) => { if (!item) add(index + 1, 'exception', body.split(/\r?\n/).filter((line) => line.trim())[index], '', {}, '', roster, taken); else add(index + 1, 'exception', item.name, item.raw, item, '', roster, taken) })
    for (const student of roster) if (!taken.has(student.id) && !graded[student.id]?.grade) add(0, 'default', student.id, start.grade, start, '', roster, taken)
    return { ok: true, rows }
  }
  const lines = method === 'csv' ? parseDelimited(body) : body.split(/\r?\n/).filter((line) => line.trim())
  if (lines.length === 0) return { ok: false, code: 'INTAKE_EMPTY' }
  if (lines.length > MAX_ROWS + 1) return { ok: false, code: 'INTAKE_TOO_LARGE' }
  let data = lines, columns = { name: 0, grade: 1, comment: 2 }
  if (method === 'csv') {
    const head = lines[0].map((cell) => cell.toLowerCase())
    if (head.some((cell) => /^(student|name|id)/.test(cell)) && head.some((cell) => /grade|score|mark/.test(cell))) {
      columns = { name: Math.max(0, head.findIndex((cell) => /^(student|name|id)/.test(cell))), grade: head.findIndex((cell) => /grade|score|mark/.test(cell)), comment: head.findIndex((cell) => /comment|note/.test(cell)) }
      data = lines.slice(1)
    }
  }
  data.forEach((line, index) => {
    const number = index + 1
    if (method === 'csv') { const cells = line; add(number, 'import', cells[columns.name], cells[columns.grade], readGrade(cells[columns.grade]), columns.comment >= 0 ? cells[columns.comment] : '', roster, taken); return }
    const parts = splitLine(line)
    if (!parts) { rows.push({ key: `r${rows.length + 1}`, line: number, source: method, input: String(line).slice(0, 80), raw: '', studentId: null, name: null, grade: null, suggestion: null, comment: '', status: 'invalid', reasons: ['LINE_UNREADABLE'], confirmed: false }); return }
    add(number, method, parts.name, parts.raw, parts, '', roster, taken)
  })
  return rows.length ? { ok: true, rows } : { ok: false, code: 'INTAKE_EMPTY' }
}

export { GRADES }
