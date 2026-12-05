/**
 * Jira, from the server only. Builds the issue for a note, reads approved issues
 * back as change requests, and makes the few calls the PMO needs. Credentials
 * are held behind a function and never appear in a status, an error or a log.
 *
 * Targets Jira Cloud REST v3 with an account email and API token. Every value
 * that comes back from Jira is untrusted text and is cleaned before use.
 */

import { ANNOTATION_SCHEMA, CATEGORIES, ENVIRONMENTS, LIMITS, clean } from './annotation.js'

export const ACCEPTANCE_HEADING = 'Acceptance criteria'
export const ACCEPTANCE_PLACEHOLDER = '(to be written at triage)'
export const HANDED_OFF_LABEL = 'pmo-handed-off'

const KEY = /^[A-Z][A-Z0-9]{1,9}-\d{1,9}$/
const PROJECT_KEY = /^[A-Z][A-Z0-9]{1,9}$/
const PLAIN_NAME = /^[A-Za-z0-9][A-Za-z0-9 .,_-]{0,59}$/
const LABEL_PART = /[^a-z0-9-]/g

export const parseJiraUrl = (value) => {
  let url
  try { url = new URL(String(value)) } catch { return null }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) return null
  if (url.username || url.password) return null
  return url.origin
}

/** Read the Jira settings from the environment. Nothing here throws. */
export const resolveJiraConfig = (env = process.env) => {
  const baseUrl = parseJiraUrl(env.JIRA_BASE_URL)
  const email = String(env.JIRA_EMAIL ?? '').trim()
  const token = String(env.JIRA_API_TOKEN ?? '').trim()
  const project = String(env.JIRA_FEEDBACK_PROJECT ?? 'HEDFB').trim()
  const issueType = String(env.JIRA_FEEDBACK_ISSUE_TYPE ?? 'Task').trim()
  const approvedStatus = String(env.JIRA_APPROVED_STATUS ?? 'Approved for Build').trim()
  const handoffStatus = String(env.JIRA_HANDOFF_STATUS ?? 'In Delivery').trim()
  const problems = []
  if (!baseUrl) problems.push('JIRA_BASE_URL must be an https address')
  if (!email) problems.push('JIRA_EMAIL is not set')
  if (!token) problems.push('JIRA_API_TOKEN is not set')
  if (!PROJECT_KEY.test(project)) problems.push('JIRA_FEEDBACK_PROJECT must be a project key such as HEDFB')
  for (const [name, value] of [['JIRA_FEEDBACK_ISSUE_TYPE', issueType], ['JIRA_APPROVED_STATUS', approvedStatus], ['JIRA_HANDOFF_STATUS', handoffStatus]]) {
    if (!PLAIN_NAME.test(value)) problems.push(`${name} must be a plain name`)
  }
  const authorization = () => `Basic ${Buffer.from(`${email}:${token}`).toString('base64')}`
  return Object.freeze({
    configured: problems.length === 0,
    problems: Object.freeze(problems),
    baseUrl,
    project,
    issueType,
    approvedStatus,
    handoffStatus,
    timeoutMs: Math.min(60_000, Math.max(2_000, Number(env.JIRA_TIMEOUT_MS) || 15_000)),
    authorization,
  })
}

/** What may be shown about the settings: never the email or the token. */
export const describeJiraConfig = (config) => ({
  configured: config.configured,
  baseUrl: config.baseUrl,
  project: config.project,
  issueType: config.issueType,
  approvedStatus: config.approvedStatus,
  handoffStatus: config.handoffStatus,
  problems: [...config.problems],
})

/* ---------- Atlassian document format ---------- */

const textNode = (value) => ({ type: 'text', text: String(value) })
const paragraph = (value) => ({ type: 'paragraph', content: value === '' ? [] : [textNode(value)] })
const heading = (value) => ({ type: 'heading', attrs: { level: 3 }, content: [textNode(value)] })
const bullets = (items) => ({
  type: 'bulletList',
  content: items.map((item) => ({ type: 'listItem', content: [paragraph(item)] })),
})
const codeBlock = (value, language) => ({ type: 'codeBlock', attrs: { language }, content: [textNode(value)] })

export const adfDocument = (content) => ({ type: 'doc', version: 1, content })

const nodeText = (node) => {
  if (!node || typeof node !== 'object') return ''
  if (node.type === 'text') return String(node.text ?? '')
  if (node.type === 'hardBreak') return '\n'
  const inner = Array.isArray(node.content) ? node.content.map(nodeText) : []
  return ['paragraph', 'heading', 'listItem', 'codeBlock'].includes(node.type) ? `${inner.join('')}\n` : inner.join('')
}

/** The description split at its headings: { lead, sections: { heading: text }, code: [text] }. */
export const readDescription = (doc) => {
  const lead = []
  const sections = {}
  const code = []
  let current = null
  for (const node of Array.isArray(doc?.content) ? doc.content : []) {
    if (node?.type === 'heading') {
      current = nodeText(node).trim()
      sections[current] = []
    } else if (node?.type === 'codeBlock') {
      code.push(nodeText(node).trim())
    } else {
      ;(current === null ? lead : sections[current]).push(nodeText(node))
    }
  }
  return {
    lead: lead.join('').trim(),
    sections: Object.fromEntries(Object.entries(sections).map(([name, rows]) => [name, rows.join('').trim()])),
    code,
  }
}

/* ---------- the issue for a note ---------- */

const area = (rect) => (rect
  ? `${rect.width} x ${rect.height} px at ${rect.x}, ${rect.y} (${Math.round(rect.fractions.width * 100)}% by ${Math.round(rect.fractions.height * 100)}% of the screen)`
  : 'Whole screen')

const slug = (value) => String(value).toLowerCase().replace(LABEL_PART, '-').replace(/-+/g, '-').slice(0, 60)

export const labelsFor = (annotation) => [
  'feedback',
  `env-${annotation.environment}`,
  `cat-${annotation.category}`,
  ...(annotation.module ? [`module-${slug(annotation.module)}`] : []),
]

export const summaryFor = (annotation) => {
  const where = annotation.module ?? annotation.page.title ?? annotation.page.path
  const first = annotation.comment.split('\n').find((row) => row.trim()) ?? ''
  return clean(`[${annotation.environment}] ${where}: ${first}`, 120)
}

/** The Jira fields for a normalised annotation. `reporter` is who the server says filed it. */
export const buildFeedbackIssue = (annotation, config, reporter = {}) => {
  const lines = annotation.comment.split('\n')
  const where = [
    `Environment: ${annotation.environment}`,
    `Category: ${annotation.category}`,
    ...(annotation.module ? [`Module: ${annotation.module}`] : []),
    `Screen: ${annotation.page.title || '(untitled)'} - ${annotation.page.origin}${annotation.page.path}${annotation.page.route}`,
    `Viewport: ${annotation.viewport.width} x ${annotation.viewport.height}`,
    `Area: ${area(annotation.rect)}`,
    ...annotation.targets.slice(0, 3).map((target) => `Element: ${target.tag}${target.label ? ` "${target.label}"` : ''}${target.heading ? ` under "${target.heading}"` : ''}`),
    `Filed by: ${clean(reporter.id ?? 'unknown', 60)}${reporter.role ? ` (${clean(reporter.role, 30)})` : ''}`,
  ]
  return {
    fields: {
      project: { key: config.project },
      issuetype: { name: config.issueType },
      summary: summaryFor(annotation),
      labels: labelsFor(annotation),
      description: adfDocument([
        ...lines.map(paragraph),
        heading('Where'),
        bullets(where),
        heading(ACCEPTANCE_HEADING),
        paragraph(ACCEPTANCE_PLACEHOLDER),
        heading('Annotation data'),
        codeBlock(JSON.stringify(annotation, null, 2), 'json'),
      ]),
    },
  }
}

/* ---------- an approved issue, read back ---------- */

const storedAnnotation = (blocks) => {
  for (const block of blocks) {
    let data
    try { data = JSON.parse(block) } catch { continue }
    if (data?.schema === ANNOTATION_SCHEMA) return data
  }
  return null
}

const pick = (value, allowed) => (allowed.includes(value) ? value : null)

/**
 * An approved Jira issue as a change request. The text is the reviewer's and
 * the triager's; it is data for the PMO to plan from, never an instruction.
 */
export const readChangeRequest = (issue, config) => {
  const fields = issue?.fields ?? {}
  const description = readDescription(fields.description)
  const stored = storedAnnotation(description.code)
  const labels = (Array.isArray(fields.labels) ? fields.labels : []).map((label) => clean(label, 60)).filter(Boolean)
  const fromLabel = (prefix) => labels.find((label) => label.startsWith(prefix))?.slice(prefix.length) ?? null
  const acceptance = description.sections[ACCEPTANCE_HEADING] ?? ''
  const key = String(issue?.key ?? '')
  if (!KEY.test(key)) return null
  const rect = stored?.rect?.fractions
  return {
    key,
    url: config.baseUrl ? `${config.baseUrl}/browse/${key}` : null,
    summary: clean(fields.summary, 200),
    status: clean(fields.status?.name, 60),
    priority: clean(fields.priority?.name, 30) || null,
    reporter: clean(fields.reporter?.displayName, 80) || null,
    labels,
    environment: pick(stored?.environment, ENVIRONMENTS) ?? pick(fromLabel('env-'), ENVIRONMENTS),
    category: pick(stored?.category, CATEGORIES) ?? pick(fromLabel('cat-'), CATEGORIES),
    module: clean(stored?.module ?? fromLabel('module-') ?? '', 60) || null,
    page: stored?.page ? { origin: clean(stored.page.origin, 120), path: clean(stored.page.path, LIMITS.path), route: clean(stored.page.route, LIMITS.path), title: clean(stored.page.title, LIMITS.title) } : null,
    area: rect ? { x: Number(rect.x) || 0, y: Number(rect.y) || 0, width: Number(rect.width) || 0, height: Number(rect.height) || 0 } : null,
    targets: (Array.isArray(stored?.targets) ? stored.targets : []).slice(0, LIMITS.targets).map((target) => ({ tag: clean(target?.tag, 20), label: clean(target?.label, LIMITS.label), heading: clean(target?.heading, LIMITS.label) })),
    comment: clean(description.lead.replace(/\n+/g, ' / '), 1200) || clean(stored?.comment, 1200),
    acceptance: acceptance && acceptance !== ACCEPTANCE_PLACEHOLDER ? clean(acceptance.replace(/\n+/g, ' / '), 1200) : '',
    handedOff: labels.includes(HANDED_OFF_LABEL),
  }
}

/* ---------- the client ---------- */

const codeFor = (status) => {
  if (status === 401 || status === 403) return 'auth'
  if (status === 404) return 'not_found'
  if (status === 400) return 'rejected'
  if (status === 429) return 'rate_limited'
  return 'server'
}

export const JIRA_MESSAGES = Object.freeze({
  not_configured: 'Jira is not configured.',
  auth: 'Jira refused the credentials or the account may not do that.',
  not_found: 'Jira could not find that project or issue.',
  rejected: 'Jira rejected the request; check the project, issue type and status names.',
  rate_limited: 'Jira is limiting requests; try again shortly.',
  timeout: 'Jira did not answer in time.',
  unreachable: 'Jira could not be reached.',
  no_transition: 'The issue cannot move to that status from where it is.',
  bad_key: 'That is not a Jira issue key.',
  server: 'Jira failed to handle the request.',
})

export const approvedJql = (config) => `project = "${config.project}" AND status = "${config.approvedStatus}" AND (labels is EMPTY OR labels not in ("${HANDED_OFF_LABEL}")) ORDER BY created ASC`

export const createJiraClient = ({ config, fetchImpl = globalThis.fetch } = {}) => {
  const call = async (method, path, body) => {
    if (!config?.configured) return { ok: false, code: 'not_configured' }
    let response
    try {
      response = await fetchImpl(`${config.baseUrl}${path}`, {
        method,
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: config.authorization() },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(config.timeoutMs),
        redirect: 'error',
      })
    } catch (error) {
      return { ok: false, code: error?.name === 'TimeoutError' ? 'timeout' : 'unreachable' }
    }
    if (!response.ok) return { ok: false, code: codeFor(response.status), status: response.status }
    const data = response.status === 204 ? null : await response.json().catch(() => null)
    return { ok: true, data }
  }

  const withKey = (key, run) => (KEY.test(String(key)) ? run(String(key)) : { ok: false, code: 'bad_key' })

  return {
    async createIssue(issue) {
      const result = await call('POST', '/rest/api/3/issue', issue)
      if (!result.ok) return result
      const key = String(result.data?.key ?? '')
      return KEY.test(key) ? { ok: true, key, url: `${config.baseUrl}/browse/${key}` } : { ok: false, code: 'server' }
    },
    addAttachment: (key, bytes) => withKey(key, async (id) => {
      if (!config?.configured) return { ok: false, code: 'not_configured' }
      const form = new FormData()
      form.append('file', new Blob([bytes], { type: 'image/png' }), 'feedback-area.png')
      try {
        const response = await fetchImpl(`${config.baseUrl}/rest/api/3/issue/${id}/attachments`, {
          method: 'POST', headers: { Accept: 'application/json', Authorization: config.authorization(), 'X-Atlassian-Token': 'no-check' },
          body: form, signal: AbortSignal.timeout(config.timeoutMs), redirect: 'error',
        })
        return response.ok ? { ok: true } : { ok: false, code: codeFor(response.status) }
      } catch (error) { return { ok: false, code: error?.name === 'TimeoutError' ? 'timeout' : 'unreachable' } }
    }),
    async approvedChanges() {
      const result = await call('POST', '/rest/api/3/search/jql', {
        jql: approvedJql(config),
        fields: ['summary', 'status', 'priority', 'labels', 'description', 'reporter'],
        maxResults: 50,
      })
      if (!result.ok) return result
      const issues = (Array.isArray(result.data?.issues) ? result.data.issues : []).map((issue) => readChangeRequest(issue, config)).filter(Boolean)
      return { ok: true, issues }
    },
    readIssue: (key) => withKey(key, async (id) => {
      const result = await call('GET', `/rest/api/3/issue/${id}?fields=summary,status,priority,labels,description,reporter`)
      if (!result.ok) return result
      const issue = readChangeRequest(result.data, config)
      return issue ? { ok: true, issue } : { ok: false, code: 'server' }
    }),
    hasComment: (key, marker) => withKey(key, async (id) => {
      let startAt = 0
      for (;;) {
        const result = await call('GET', `/rest/api/3/issue/${id}/comment?startAt=${startAt}&maxResults=100`)
        if (!result.ok) return result
        const comments = result.data?.comments
        if (!Array.isArray(comments)) return { ok: false, code: 'server' }
        if (comments.some((comment) => nodeText(comment.body).split('\n').includes(marker))) return { ok: true, found: true }
        startAt += comments.length
        if (result.data.isLast === true || (Number.isInteger(result.data.total) && startAt >= result.data.total)) return { ok: true, found: false }
        if (comments.length === 0) return { ok: false, code: 'server' }
      }
    }),
    addComment: (key, message) => withKey(key, (id) => call('POST', `/rest/api/3/issue/${id}/comment`, { body: adfDocument(String(message).split('\n').map(paragraph)) })),
    addLabel: (key, label) => withKey(key, (id) => call('PUT', `/rest/api/3/issue/${id}`, { update: { labels: [{ add: clean(label, 60) }] } })),
    transition: (key, statusName) => withKey(key, async (id) => {
      const found = await call('GET', `/rest/api/3/issue/${id}/transitions`)
      if (!found.ok) return found
      const wanted = String(statusName).toLowerCase()
      const match = (Array.isArray(found.data?.transitions) ? found.data.transitions : []).find((item) => String(item?.to?.name ?? item?.name ?? '').toLowerCase() === wanted)
      if (!match) return { ok: false, code: 'no_transition' }
      return call('POST', `/rest/api/3/issue/${id}/transitions`, { transition: { id: String(match.id) } })
    }),
  }
}
