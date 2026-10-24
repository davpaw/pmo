/**
 * What the launcher may run. The list is built from data the PMO already keeps (the catalog's dev commands and the
 * project's servers) and a command is accepted only if it is exactly `npm run <script>` or
 * `npm --workspace @highered/<name> run <script>`. A request names a module id, never a command, so there is
 * nothing in a request to turn into something else.
 */
const SCRIPT = '[a-z0-9][a-z0-9:_-]{0,60}'
const NPM_RUN = new RegExp(`^npm run (${SCRIPT})$`)
const NPM_WORKSPACE = new RegExp(`^npm --workspace (@highered/[a-z0-9][a-z0-9-]{0,60}) run (${SCRIPT})$`)
export const ENTRY_ID = /^[a-z0-9][a-z0-9:._-]{0,80}$/

/** @returns {{ file: 'npm', args: string[] } | null} */
export const parseCommand = (command) => {
  if (typeof command !== 'string') return null
  const run = NPM_RUN.exec(command)
  if (run) return { file: 'npm', args: ['run', run[1]] }
  const workspace = NPM_WORKSPACE.exec(command)
  if (workspace) return { file: 'npm', args: ['--workspace', workspace[1], 'run', workspace[2]] }
  return null
}

const portOf = (value) => (Number.isInteger(value) && value >= 1024 && value <= 65535 ? value : null)
const baseOf = (value) => (typeof value === 'string' && /^\/[A-Za-z0-9/_-]*$/.test(value) ? value : '/')

const entry = ({ id, title, kind, command, port, base, source }) => {
  const parsed = parseCommand(command)
  return Object.freeze({
    id, title, kind, source, command, port: portOf(port), base: baseOf(base),
    startable: Boolean(parsed && ENTRY_ID.test(id)),
    ...(parsed ? { launch: Object.freeze({ file: parsed.file, args: Object.freeze(parsed.args) }) } : {}),
  })
}

/**
 * @param {{ catalog?: { modules?: object[] }, project?: { services?: Record<string, { command?: string|null, port?: number|null }> } }} data
 * @returns {readonly object[]} one entry per module with a dev command and per project server with a command
 */
export const buildAllowlist = ({ catalog = {}, project = {} } = {}) => {
  const modules = (catalog.modules || []).filter((module) => module?.dev?.command)
    .map((module) => entry({ id: module.id, title: module.title || module.id, kind: module.kind || 'module', command: module.dev.command, port: module.dev.port, base: module.dev.base, source: 'module' }))
  const services = Object.entries(project.services || {}).filter(([, service]) => service?.command)
    .map(([name, service]) => entry({ id: `service:${name}`, title: name, kind: 'service', command: service.command, port: service.port, base: '/', source: 'service' }))
  const seen = new Set()
  return Object.freeze([...modules, ...services].filter((item) => !seen.has(item.id) && seen.add(item.id)))
}
