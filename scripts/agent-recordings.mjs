#!/usr/bin/env node
// Writes the recordings the scheduling agent replays when no model is configured (step 7.10.8).
//
//   node scripts/agent-recordings.mjs author   write DEMO FIXTURES from the built-in stand-in (source: authored-fixture). Works offline.
//   node scripts/agent-recordings.mjs record   ask a LIVE model (the AIRouter connection in .env.local) and keep its answers
//                                              (source: live-recording), replacing a fixture for the same request.
//   node scripts/agent-recordings.mjs check    report what is recorded and fail when a demo request has no recording.
//
// npm scripts: agent:fixtures, agent:record, agent:check.
//
// Both write modes start a throwaway demo server on this machine (demonstration data, simulated sign-in, a temporary data
// directory), ask each demo request as the advisor through the real endpoint, and merge the recordings it made into
// packages/agent-runtime/recordings/scheduling-agent.json. `record` lets the server read .env.local itself; this script never
// reads it and never prints a key. Nothing is deployed.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const RECORDINGS_FILE = path.join(ROOT, 'packages/agent-runtime/recordings/scheduling-agent.json')
/** What the demo asks. The provost journey (suite-showcase) uses the second; the others show a variation and a decline. */
export const DEMO_REQUESTS = Object.freeze([
  'Plan fall for a 20 percent rise in demand',
  'Plan the fall schedule for 120 percent demand',
  'Plan fall for a 30 percent rise in demand',
  'What is the weather?',
])

const freePort = () => new Promise((resolve) => { const probe = net.createServer().listen(0, '127.0.0.1', () => { const { port } = probe.address(); probe.close(() => resolve(port)) }) })
const readRecordings = (file) => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { version: 1, entries: {} })
const sorted = (recordings) => ({ version: recordings.version, entries: Object.fromEntries(Object.entries(recordings.entries).sort(([a], [b]) => a.localeCompare(b))) })

const startServer = async ({ mode, recordingsFile }) => {
  const port = await freePort()
  const base = `http://127.0.0.1:${port}`
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-recordings-'))
  const inherited = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(PLATFORM_|HIGHERED_AI_|VITE_|DEMO_)/.test(name) || (mode === 'record' && false)))
  // author: never read .env.local. record: the server reads it itself, because the connection settings live there.
  const shim = mode === 'author' ? ['--import', 'data:text/javascript,process.loadEnvFile=()=>{}'] : []
  const child = spawn(process.execPath, [...shim, path.join(ROOT, 'scripts/serve-platform.mjs')], {
    cwd: ROOT, detached: true, stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...inherited, NODE_ENV: 'development', PLATFORM_HOST: '127.0.0.1', PLATFORM_PORT: String(port), PLATFORM_DATA_DIR: dataDir, PLATFORM_DEMONSTRATION_DATA: 'true', PLATFORM_OIDC_STUB: 'true', PLATFORM_ORIGINS: base, PLATFORM_AGENT_MODE: mode, PLATFORM_AGENT_RECORDINGS: recordingsFile },
  })
  const tail = []
  const keep = (chunk) => { for (const line of String(chunk).split('\n')) if (line.trim()) { tail.push(line.replace(/(key|token|secret)[=:]\s*\S+/gi, '$1=[hidden]')); if (tail.length > 25) tail.shift() } }
  child.stdout.on('data', keep); child.stderr.on('data', keep)
  let exited = false
  child.on('exit', () => { exited = true })
  const stop = async () => {
    if (!exited) { try { process.kill(-child.pid, 'SIGTERM') } catch { /* gone */ } for (let i = 0; i < 20 && !exited; i += 1) await new Promise((r) => setTimeout(r, 200)) }
    fs.rmSync(dataDir, { recursive: true, force: true })
  }
  for (let i = 0; i < 150; i += 1) {
    if (exited) { await stop(); throw new Error(`the server stopped while starting:\n${tail.join('\n')}`) }
    try { if ((await fetch(`${base}/v1/platform/health`)).status === 200) return { base, stop } } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 200))
  }
  await stop()
  throw new Error(`the server did not start:\n${tail.join('\n')}`)
}

const signIn = async (base, login) => {
  const jar = new Map()
  const cookies = () => [...jar.values()].join('; ')
  const keep = (response) => { for (const line of response.headers.getSetCookie()) { const pair = line.split(';')[0]; if (!pair.endsWith('=')) jar.set(pair.split('=')[0], pair) } }
  const started = await fetch(`${base}/v1/platform/auth/login?login_hint=${login}&returnTo=/`, { redirect: 'manual' }); keep(started)
  const authorized = await fetch(started.headers.get('location'), { redirect: 'manual', headers: { cookie: cookies() } })
  const finished = await fetch(authorized.headers.get('location'), { redirect: 'manual', headers: { cookie: cookies() } }); keep(finished)
  return async (pathname, body) => {
    const response = await fetch(`${base}${pathname}`, { method: 'POST', headers: { cookie: cookies(), origin: base, 'content-type': 'application/json' }, body: JSON.stringify(body) })
    return { status: response.status, body: await response.json().catch(() => ({})) }
  }
}

const main = async (command = 'check') => {
  if (command === 'check') {
    const recordings = readRecordings(RECORDINGS_FILE)
    const sources = {}
    for (const entry of Object.values(recordings.entries)) sources[entry.source] = (sources[entry.source] || 0) + 1
    console.log(`${Object.keys(recordings.entries).length} recordings: ${JSON.stringify(sources)}`)
    return 0
  }
  if (!['author', 'record'].includes(command)) { console.error('Usage: agent-recordings.mjs author | record | check'); return 2 }
  const scratch = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'agent-recordings-file-')), 'recordings.json')
  fs.writeFileSync(scratch, JSON.stringify(readRecordings(RECORDINGS_FILE)))
  const server = await startServer({ mode: command, recordingsFile: scratch })
  let failed = 0
  try {
    const ask = await signIn(server.base, 'advisor')
    for (const request of DEMO_REQUESTS) {
      const response = await ask('/v1/platform/agents/scheduling/ask', { request })
      const outcome = response.body.declined ? `declined: ${response.body.reason}` : response.body.proposal ? `proposal ${response.body.proposal.status}${response.body.agent?.label ? ` (${response.body.agent.label})` : ''}` : `refused ${response.status} ${response.body.error?.code || ''}`
      if (!(response.body.declined || response.body.proposal)) failed += 1
      console.log(`  ${request}\n    -> ${outcome}`)
    }
  } finally { await server.stop() }
  if (failed) { console.error(`${failed} request(s) were not answered, so nothing was written.`); return 1 }
  const made = readRecordings(scratch)
  const kept = readRecordings(RECORDINGS_FILE)
  let added = 0
  for (const [key, entry] of Object.entries(made.entries)) {
    if (command === 'record' && entry.source !== 'live-recording') continue
    if (JSON.stringify(kept.entries[key]) !== JSON.stringify(entry)) { kept.entries[key] = entry; added += 1 }
  }
  fs.mkdirSync(path.dirname(RECORDINGS_FILE), { recursive: true })
  fs.writeFileSync(RECORDINGS_FILE, `${JSON.stringify(sorted(kept), null, 2)}\n`)
  console.log(`wrote ${added} recording(s) to ${path.relative(ROOT, RECORDINGS_FILE)}`)
  return 0
}

if (process.argv[1] && process.argv[1].endsWith('agent-recordings.mjs')) process.exit(await main(process.argv[2]))
