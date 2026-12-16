import fs from 'node:fs'
import path from 'node:path'
import net from 'node:net'
import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { buildAllowlist, ENTRY_ID } from './allowlist.js'
import { probePort } from './processes.js'

const read = file => JSON.parse(fs.readFileSync(file, 'utf8'))
const fail = message => { throw new Error(message) }
const urlOf = value => {
  let url
  try { url = new URL(value) } catch { fail('Each external tool needs an absolute HTTP(S) URL.') }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search) fail('Tool URLs must use HTTP(S), without credentials or query parameters.')
  return url
}
const loopback = url => ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)

export function externalTools(file) {
  if (!fs.existsSync(file)) fail('External tool config was not found. See docs/UI-LAUNCHER.md.')
  let data
  try { data = read(file) } catch { fail('External tool config must be valid JSON.') }
  if (data.version !== 1 || !Array.isArray(data.tools)) fail('External tool config requires version: 1 and a tools array.')
  const ids = new Set()
  return data.tools.map(tool => {
    if (!tool || typeof tool.id !== 'string' || !ENTRY_ID.test(tool.id) || tool.id.includes(':') || ids.has(tool.id)) fail('External tool IDs must be unique simple IDs, without colons.')
    ids.add(tool.id)
    const url = urlOf(tool.url)
    if (typeof tool.title !== 'string' || !tool.title.trim() || /[\r\n\x00-\x1f]/.test(tool.title)) fail('Each external tool needs a one-line title.')
    const entry = { id: `external:${tool.id}`, title: tool.title, url: url.href, external: true, timeoutMs: 30000 }
    const allowed = ['id', 'title', 'url', 'command', 'args', 'cwd', 'timeoutMs']
    if (Object.keys(tool).some(key => !allowed.includes(key))) fail('Unsupported external tool field. Keep credentials in the tool’s existing secret configuration.')
    if (tool.command !== undefined) {
      if (!loopback(url)) fail('A tool launched locally needs a loopback URL.')
      if (typeof tool.command !== 'string' || !tool.command || /[\x00\r\n]/.test(tool.command) || !Array.isArray(tool.args) || tool.args.some(arg => typeof arg !== 'string' || arg.includes('\0'))) fail('Local tools need a command and an array of separate string arguments.')
      if (typeof tool.cwd !== 'string' || !tool.cwd) fail('A local tool needs its checkout directory (cwd).')
      const cwd = path.resolve(path.dirname(file), tool.cwd)
      if (!fs.existsSync(cwd) || !fs.statSync(cwd).isDirectory()) fail(`Checkout directory is missing for ${entry.id}.`)
      entry.command = tool.command; entry.args = tool.args; entry.cwd = cwd
      entry.port = Number(url.port || (url.protocol === 'https:' ? 443 : 80))
    } else if (tool.args !== undefined || tool.cwd !== undefined) fail('Open-only tools must omit command, args and cwd.')
    if (tool.timeoutMs !== undefined) {
      if (!Number.isInteger(tool.timeoutMs) || tool.timeoutMs < 100 || tool.timeoutMs > 120000) fail('timeoutMs must be an integer from 100 to 120000.')
      entry.timeoutMs = tool.timeoutMs
    }
    return entry
  })
}

export function inventory(root, configFile) {
  const catalog = read(path.join(root, 'packages/pmo/data/catalog.generated.json'))
  const entries = buildAllowlist({ catalog }).map(entry => {
    const dir = entry.id === 'root-app' ? root : path.join(root, 'packages', entry.id)
    const pkg = read(path.join(dir, 'package.json'))
    if (!entry.startable || !(pkg.scripts?.dev === 'vite' || (entry.id === 'pmo' && pkg.scripts?.dev?.endsWith('&& vite')))) fail(`Unsupported UI dev command for ${entry.id}; update its launcher configuration.`)
    // Invoke the installed Vite CLI directly: PMO's Vite plugin serves plan assets, without its dev script's generated-facts build.
    return { ...entry, cwd: dir, sourcePath: dir, command: process.execPath, args: [path.join(root, 'node_modules/vite/bin/vite.js')], builtin: true, timeoutMs: 30000 }
  })
  const defaultFile = path.join(root, '.data/ui-launcher/tools.json')
  if (configFile || fs.existsSync(defaultFile)) entries.push(...externalTools(path.resolve(root, configFile || defaultFile)))
  return entries
}

const aliases = { atlas: 'module-atlas', workflow: 'ui-workflow', suite: 'ui-suite', demo: 'root-app', ingestor: 'file-ingestion-manager' }
export function select(entries, input) {
  const tokens = input.flatMap(value => value.split(/[\s,]+/)).filter(Boolean)
  if (!tokens.length) fail('Select at least one surface.')
  const chosen = tokens.map(token => {
    const id = /^\d+$/.test(token) ? entries[Number(token) - 1]?.id : aliases[token] || token
    return entries.find(entry => entry.id === id) || fail(`Unknown selection: ${token}. Use --list.`)
  })
  return [...new Set(chosen)]
}

export async function freePort(preferred) {
  if (preferred && await probePort(preferred)) return freePort(0)
  return new Promise((resolve, reject) => {
    const server = net.createServer()
    server.once('error', error => {
      if (preferred && error.code === 'EADDRINUSE') resolve(freePort(0))
      else reject(new Error('Could not reserve a free localhost port.'))
    })
    server.listen(preferred || 0, 'localhost', () => {
      const port = server.address().port
      server.close(error => error ? reject(error) : resolve(port))
    })
  })
}

export async function openBrowser(url) {
  const file = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer.exe' : 'xdg-open'
  await new Promise((resolve, reject) => {
    const child = spawn(file, [url], { shell: false, stdio: 'ignore' })
    const timer = setTimeout(() => { child.kill(); reject(new Error('Browser opener timed out.')) }, 5000)
    child.once('error', () => { clearTimeout(timer); reject(new Error('Browser opener unavailable.')) })
    child.once('exit', code => { clearTimeout(timer); code === 0 ? resolve() : reject(new Error('Browser opener failed.')) })
  })
}

/** The session owns exactly these children, never preexisting port listeners. */
export function createSession({ open = openBrowser, report = console.log, probe = probePort, wait = delay } = {}) {
  const children = []
  let stopping = false, stopPromise, failureHandler = () => {}
  const signal = (state, type) => {
    if (state.exited && process.platform === 'win32') return
    try { process.platform === 'win32' ? state.child.kill(type) : process.kill(-state.child.pid, type) } catch { /* exited */ }
  }
  const stop = () => stopPromise ||= (async () => {
    stopping = true
    for (const state of children) signal(state, 'SIGTERM')
    await Promise.race([Promise.all(children.map(state => state.closed)), delay(1000)])
    for (const state of children) signal(state, 'SIGKILL')
    await Promise.all(children.map(state => state.closed))
  })()
  return {
    stop,
    onFailure(handler) { failureHandler = handler },
    async start(entries, { noOpen = false } = {}) {
      try {
        // Validate every executable and external collision before starting any process.
        for (const entry of entries) if (entry.command) {
          const candidates = entry.command.includes('/') || entry.command.includes('\\') ? [path.resolve(entry.cwd, entry.command)] : (process.env.PATH || '').split(path.delimiter).map(dir => path.join(dir, entry.command))
          if (!candidates.some(file => { try { fs.accessSync(file, fs.constants.X_OK); return fs.statSync(file).isFile() } catch { return false } })) fail(`Executable is missing for ${entry.id}. Install its dependencies or correct the configured command.`)
        }
        for (const entry of entries) if (entry.external && entry.command && await probe(entry.port)) fail(`Port ${entry.port} for ${entry.id} is occupied. Use an open-only entry for an existing service.`)
        const results = []
        for (const entry of entries) {
          if (stopping) fail('Launch cancelled.')
          let url = entry.url
          if (entry.command) {
            let args = [...entry.args]
            if (entry.builtin) {
              const port = await freePort(entry.port)
              url = `http://localhost:${port}${entry.base}`
              args.push('--host', 'localhost', '--port', String(port), '--strictPort')
            }
            if (stopping) fail('Launch cancelled.')
            const child = spawn(entry.command, args, { cwd: entry.cwd, shell: false, detached: process.platform !== 'win32', stdio: 'ignore' })
            const state = { child, exited: false, ready: false }
            state.closed = new Promise(resolve => {
              const done = code => {
                if (state.exited) return
                state.exited = true; state.code = code; resolve()
                if (state.ready && !stopping) failureHandler(new Error(`${entry.id} exited. Check its normal dev command and configuration.`))
              }
              child.once('error', () => done('spawn error'))
              child.once('exit', done)
            })
            children.push(state)
            const until = Date.now() + entry.timeoutMs
            let ready = false
            while (!ready && Date.now() < until && !stopping) {
              if (state.exited) fail(`${entry.id} failed to start (${state.code}). Check its executable, dependencies and configuration.`)
              try {
                const response = await fetch(url, { signal: AbortSignal.timeout(750), redirect: 'follow' })
                ready = response.ok
                await response.body?.cancel()
              } catch { /* wait for this owned server, without overriding TLS trust */ }
              if (!ready) await wait(100)
            }
            if (!ready || state.exited || stopping) fail(`${entry.id} did not become ready. Check its URL and normal dev command.`)
            state.ready = true
          }
          results.push({ id: entry.id, url })
          report(`${entry.id}: ${url}${entry.command ? ` (checkout: ${entry.sourcePath || entry.cwd})` : ' (open only)'}`)
          if (!noOpen) {
            try { await open(url) } catch { report(`Could not open the browser for ${entry.id}. Open the URL above manually.`) }
          }
        }
        return results
      } catch (error) { await stop(); throw error }
    },
  }
}
