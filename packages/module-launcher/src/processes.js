import { spawn as nodeSpawn } from 'node:child_process'
import net from 'node:net'

/**
 * Starts, watches and stops the allowlisted modules. Each module runs at most once; a child runs in its own process
 * group so stopping it stops its children too (vite starts a second process); nothing is run through a shell; and
 * every child is stopped when the launcher goes.
 *
 * States: stopped, starting (alive, its port not answering yet), running (alive and answering, or alive with no
 * port to check), failed (it exited on its own) and external (something else already answers on its port, so
 * the launcher neither starts a second copy nor claims to be able to stop it).
 */
const MAX_LOG_LINES = 200
const MAX_LINE = 500
const NO_PORT_RUNNING_AFTER_MS = 1500

/**
 * Whether something accepts connections on this port of this machine. Both loopback addresses are tried: vite listens
 * on "localhost", which is ::1 on many machines, and a server on one is not reachable on the other.
 */
const probeOne = (port, host, timeoutMs) => new Promise((resolve) => {
  const socket = net.connect({ port, host })
  const done = (answered) => { socket.destroy(); resolve(answered) }
  socket.setTimeout(timeoutMs, () => done(false))
  socket.once('connect', () => done(true))
  socket.once('error', () => done(false))
})
export const LOOPBACK_ADDRESSES = Object.freeze(['127.0.0.1', '::1'])
export const probePort = async (port, timeoutMs = 300) => (await Promise.all(LOOPBACK_ADDRESSES.map((host) => probeOne(port, host, timeoutMs)))).some(Boolean)

export class LauncherError extends Error {
  constructor(message, code, status = 409) {
    super(message)
    this.name = 'LauncherError'
    this.code = code
    this.status = status
  }
}

export const createProcessManager = ({
  entries, root, spawn = nodeSpawn, probe = probePort, killGraceMs = 4000, now = () => Date.now(), env = process.env,
  launch = (entry) => entry.launch,
} = {}) => {
  const byId = new Map(entries.map((entry) => [entry.id, entry]))
  const running = new Map()
  const exited = new Map()

  const get = (id) => {
    const entry = byId.get(id)
    if (!entry) throw new LauncherError('There is no such module.', 'UNKNOWN_MODULE', 404)
    return entry
  }
  const addLog = (state, chunk) => {
    for (const line of String(chunk).split(/\r?\n/)) {
      if (!line) continue
      state.log.push(line.length > MAX_LINE ? `${line.slice(0, MAX_LINE)}...` : line)
    }
    if (state.log.length > MAX_LOG_LINES) state.log.splice(0, state.log.length - MAX_LOG_LINES)
  }
  const signalGroup = (pid, signal) => {
    try { process.kill(-pid, signal) } catch { /* already gone */ }
  }

  const status = async (id) => {
    const entry = get(id)
    const state = running.get(id)
    const answering = entry.port ? await probe(entry.port) : false
    if (state) {
      const alive = !state.exited
      if (alive) {
        const up = entry.port ? answering : now() - state.startedAt >= NO_PORT_RUNNING_AFTER_MS
        return { id, state: up ? 'running' : 'starting', pid: state.pid, startedAt: state.startedAt }
      }
    }
    const last = exited.get(id)
    if (answering) return { id, state: 'external' }
    if (last && !last.stopped && last.code !== 0) return { id, state: 'failed', exitCode: last.code, signal: last.signal }
    return { id, state: 'stopped' }
  }

  return {
    get,
    status,
    list: () => Promise.all(entries.map((entry) => status(entry.id))),
    log: (id) => { get(id); return [...(running.get(id)?.log ?? exited.get(id)?.log ?? [])] },

    async start(id) {
      const entry = get(id)
      if (!entry.startable) throw new LauncherError('This command is not one the launcher runs.', 'NOT_ALLOWED', 403)
      const current = await status(id)
      if (current.state === 'running' || current.state === 'starting') throw new LauncherError('It is already started.', 'ALREADY_STARTED')
      if (current.state === 'external') throw new LauncherError(`Something is already answering on port ${entry.port}; it was not started from here.`, 'PORT_IN_USE')
      const { file, args } = launch(entry)
      const child = spawn(file, [...args], { cwd: root, shell: false, detached: true, stdio: ['ignore', 'pipe', 'pipe'], env })
      const state = { pid: child.pid, startedAt: now(), log: [], exited: false, child }
      running.set(id, state)
      exited.delete(id)
      child.stdout?.on('data', (chunk) => addLog(state, chunk))
      child.stderr?.on('data', (chunk) => addLog(state, chunk))
      child.once('error', (error) => { addLog(state, `Could not start: ${error.code || 'error'}`); state.exited = true; exited.set(id, { code: 1, signal: null, log: state.log }) })
      child.once('exit', (code, signal) => { state.exited = true; exited.set(id, { code, signal, stopped: Boolean(state.stopping), log: state.log }); if (running.get(id) === state) running.delete(id) })
      return status(id)
    },

    async stop(id) {
      get(id)
      const state = running.get(id)
      if (!state || state.exited) throw new LauncherError('It was not started from here.', 'NOT_STARTED')
      state.stopping = true
      signalGroup(state.pid, 'SIGTERM')
      await new Promise((resolve) => {
        const timer = setTimeout(() => { signalGroup(state.pid, 'SIGKILL'); resolve() }, killGraceMs)
        state.child.once('exit', () => { clearTimeout(timer); resolve() })
        if (state.exited) { clearTimeout(timer); resolve() }
      })
      return status(id)
    },

    /** Stops everything started here; used when the launcher exits. */
    stopAll() {
      for (const state of running.values()) if (!state.exited) { state.stopping = true; signalGroup(state.pid, 'SIGTERM') }
      setTimeout(() => { for (const state of running.values()) if (!state.exited) signalGroup(state.pid, 'SIGKILL') }, killGraceMs).unref?.()
    },
    stopAllNow() {
      for (const state of running.values()) if (!state.exited) signalGroup(state.pid, 'SIGKILL')
    },
    startedHere: () => [...running.entries()].filter(([, state]) => !state.exited).map(([id]) => id),
  }
}
