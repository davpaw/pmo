/**
 * Smoke-test runner.
 *
 * Drives each built surface in headless Chrome and reports what it found. This
 * exists because the largest surface in the repo (src/main.js, ~13.8k lines) had
 * no tests at all, and the defects that matter for a demo — the app not
 * rendering, a stylesheet never being loaded, a stored payload executing — are
 * invisible to any assertion that does not load the real page.
 *
 * Chrome is located from CHROME_PATH or the usual install locations. When it is
 * absent the caller skips rather than fails, so a machine without a browser can
 * still run the rest of the suite.
 */

import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, copyFileSync, mkdtempSync, rmSync } from 'node:fs'
import { join, dirname, resolve } from 'node:path'
import { connect } from 'node:net'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
export const REPO = join(HERE, '..', '..')

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean)

export const findChrome = () => CHROME_CANDIDATES.find((path) => existsSync(path)) || null

// Running each probe against Chrome's default profile is fragile on macOS: a
// desktop Chrome instance can retain the profile lock and headless Chrome exits
// with SIGABRT before it has loaded the probe. An isolated, disposable profile
// also keeps cookies, extensions, and local browser state out of assertions.
const runChrome = (chrome, args) => {
  const profile = mkdtempSync(join(tmpdir(), 'highered-smoke-chrome-'))

  try {
    return execFileSync(chrome, [
      `--user-data-dir=${resolve(profile)}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-dev-shm-usage',
      ...args,
    ], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] })
  } catch (error) {
    const stderr = String(error.stderr || '').trim()
    if (stderr) {
      error.message += `\nChrome stderr: ${stderr}`
    }
    throw error
  } finally {
    rmSync(profile, { recursive: true, force: true })
  }
}

/**
 * The four demo surfaces, with the ports pinned in their vite configs and the
 * localStorage keys the probe should poison with markup payloads.
 */
const X = (label) => `__XSS__:${label}`          // content-position payload
const XT = (label) => `__XSSESC__:${label}`      // textarea-breakout payload

/**
 * The four demo surfaces, with the ports pinned in their vite configs and
 * fixtures shaped to each app's real persisted schema.
 *
 * The schemas matter: every app normalizes what it reads from localStorage, so
 * a generic payload object is discarded and the probe reports a false pass.
 * These were derived by reading each app's normalizer.
 */
/**
 * The dedicated marketing pages (step 2.3.7). Each is its own static entry of
 * the root build (platform.html, ai.html, …), served off the root path, sharing
 * the landing's navigation shell. They render cards and cross-page navigation
 * only — no runtime, so no fixtures.
 */
const MARKETING_PAGE_FLOORS = {
  platform: 200,
  ai: 60,
  policy: 60,
  workflow: 60,
  integration: 60,
  features: 200,
}

const MARKETING_PAGE_SURFACES = Object.keys(MARKETING_PAGE_FLOORS).map((page) => ({
  name: `marketing-${page}`,
  minNodes: { '': MARKETING_PAGE_FLOORS[page] },
  workspace: null,
  dist: 'dist',
  // the root path serves these entries; the probe loads the page's own .html
  mount: '/',
  entry: `${page}.html`,
  routes: [''],
}))

export const SURFACES = [
  {
    name: 'opening-portal',
    // healthy node-count floor per route: a large drop means the render broke
    minNodes: {
      '': 500, overview: 1200, inbox: 500, 'student/records': 500, 'teacher/records': 1200,
      'student/support': 400, 'institution/recruiting': 1800,
      'work-portal': 500, 'teacher-portal': 400,
    },
    workspace: null,
    dist: 'dist',
    // served under this path by scripts/serve-demo.mjs, so every surface
    // shares one origin and therefore shares state
    mount: '/',
    // The interactive demo lives at its own entry (demo.html) off the root
    // path; the probe loads it from here while the root index.html is free to
    // become a different page.
    entry: 'demo.html',
    // gradebook fields are user-typed, persisted, and rendered unescaped;
    // rosterText/ocrText sit inside <textarea>, so they need a breakout payload
    routes: ['', 'overview', 'inbox', 'student/records', 'teacher/records', 'student/support',
             'institution/recruiting', 'work-portal', 'teacher-portal'],
    fixtures: {
      // gradebookOverrides is a map keyed by user id, not a flat state object.
      // Seeding the flat shape produces a false pass, because the app's own
      // lookup misses it entirely.
      'highered-grades-state': Object.fromEntries(
        ['student-part-staff', 'student-full', 'educator', 'institution-admin'].map((userId) => [
          userId,
          {
            teacherName: X('grades.teacherName'),
            className: X('grades.className'),
            importStatus: X('grades.importStatus'),
            finalizedBy: X('grades.finalizedBy'),
            finalized: true,
            finalizedAt: '2026-01-01T00:00:00.000Z',
            // these two render inside <textarea>, so they need a breakout
            rosterText: XT('grades.rosterText'),
            ocrText: XT('grades.ocrText'),
            students: [{ name: X('grades.studentName'), grade: 'A' }],
            activeIndex: 0,
          },
        ])
      ),
      // Every other user-id-keyed store the root app persists. Each one holds
      // free text that reaches markup, so each needs its own fixture.
      'highered-student-portal-state': Object.fromEntries(
        ['student-part-staff', 'student-full', 'educator', 'institution-admin'].map((userId) => [userId, {
          activeQuestion: X('portal.activeQuestion'),
          memoryDraft: X('portal.memoryDraft'),
          messages: [{
            id: 'm1', source: X('portal.msgSource'), subject: X('portal.msgSubject'),
            preview: X('portal.msgPreview'), sentAt: '2026-01-01T00:00:00.000Z',
            channel: 'financial-aid',
          }],
          escalationStatus: X('portal.escalationStatus'),
          escalationChannel: X('portal.escalationChannel'),
        }])
      ),
      'highered-lifecycle-simulations': Object.fromEntries(
        ['student-part-staff', 'student-full', 'educator', 'institution-admin'].map((userId) => [userId, {
          scenarios: [{ id: 's1', result: X('sim.result'), note: X('sim.note'),
                        actor: X('sim.actor'), action: X('sim.action') }],
        }])
      ),
      'highered-friend-share-state': Object.fromEntries(
        ['student-part-staff', 'student-full', 'educator', 'institution-admin'].map((userId) => [userId, { name: X('friend.name'), note: X('friend.note') }])
      ),
      'highered-friend-ai-state': Object.fromEntries(
        ['student-part-staff', 'student-full', 'educator', 'institution-admin'].map((userId) => [userId, { activeQuestion: X('friendAi.question'),
                                      lastSummary: X('friendAi.summary') }])
      ),
    },
  },
  {
    name: 'student-portal',
    // healthy node-count floor per route: a large drop means the render broke
    minNodes: { '': 110 },
    workspace: '@highered/student-portal',
    dist: 'packages/student-portal/dist',
    // served under this path by scripts/serve-demo.mjs, so every surface
    // shares one origin and therefore shares state
    mount: '/portal/',
    routes: [''],
    fixtures: {
      'highered-student-portal-branding-v1': {
        enrollee: {
          motto: X('brand.motto'),
          headingFont: X('brand.headingFont'),
          bodyFont: X('brand.bodyFont'),
          brandingSourceDomain: X('brand.sourceDomain'),
          brandingLogoUrl: 'javascript:parent.__xss("brand.logoUrl")',
          brandingBackgroundUrl: 'javascript:parent.__xss("brand.bgUrl")',
        },
      },
      'highered-student-portal-support-ticket-v1': {
        enrollee: {
          projectKey: X('ticket.projectKey'),
          summary: X('ticket.summary'),
          description: X('ticket.description'),
          labels: X('ticket.labels'),
        },
      },
    },
  },
  {
    name: 'campus-life',
    // healthy node-count floor per route: a large drop means the render broke
    minNodes: { '': 50 },
    workspace: '@highered/campus-life',
    dist: 'packages/campus-life/dist',
    // served under this path by scripts/serve-demo.mjs, so every surface
    // shares one origin and therefore shares state
    mount: '/campus/',
    routes: [''],
    fixtures: {
      'campus-life-messages-v1': [{
        id: 'probe-1',
        title: X('message.title'),
        body: X('message.body'),
        type: X('message.type'),
        source: 'campus-office',
        audience: X('message.audience'),
        status: 'pending_admin',
        startDate: '2020-01-01',
        endDate: '2099-01-01',
        aiReview: { summary: X('message.aiReview'), risk: 'high', requiresAdmin: true },
        createdAt: '2020-01-01T00:00:00.000Z',
      }],
    },
  },
  {
    name: 'file-ingestion-manager',
    // healthy node-count floor per route: a large drop means the render broke
    minNodes: { '': 200 },
    workspace: '@highered/file-ingestion-manager',
    dist: 'packages/file-ingestion-manager/dist',
    // served under this path by scripts/serve-demo.mjs, so every surface
    // shares one origin and therefore shares state
    mount: '/ingest/',
    routes: [''],
    fixtures: {
      'highered-file-ingestion-manager': {
        statusMessage: X('fim.statusMessage'),
        archiveSearch: '" onfocus="parent.__xss(\'fim.archiveSearch\')" autofocus x="',
        recordSearch: '',
        sourceLoadSummary: X('fim.loadSummary'),
        stagedRecords: [{
          id: 's1', externalId: X('fim.externalId'), integrationId: X('fim.integrationId'),
          version: '1', processDate: '2026-01-01', processed: false, duplicate: true,
          status: 'error', message: X('fim.recordMessage'),
        }],
        archivedFiles: [{
          fileName: X('fim.fileName'), integrationId: 'registrar-student-status',
          version: '1', archivedAt: '', processDate: '2026-01-01',
          status: X('fim.archiveStatus'), records: 1,
        }],
      },
    },
  },
  {
    name: 'commercial-landing',
    // The root entry is now the public static marketing page (index.html). It
    // renders a topbar, hero, the data-driven #platform showcase, the concept
    // sections and the outcomes row — well above this floor.
    minNodes: { '': 150 },
    workspace: null,
    dist: 'dist',
    // the root path serves the landing; the interactive demo lives on the
    // demo.html entry (see the opening-portal surface above)
    mount: '/',
    entry: '',
    routes: [''],
  },
  ...MARKETING_PAGE_SURFACES,
]

export const buildSurface = (surface) => {
  const args = surface.workspace
    ? ['--workspace', surface.workspace, 'run', 'build']
    : ['run', 'build']
  execFileSync('npm', args, { cwd: REPO, stdio: 'pipe' })
}

/** Copy the probe pages into the built output, which is what preview serves. */
const installProbe = (surface, page = 'probe.html', extras = []) => {
  const target = join(REPO, surface.dist, '_smoke')
  mkdirSync(target, { recursive: true })
  copyFileSync(join(HERE, page), join(target, page))
  for (const extra of extras) {
    copyFileSync(join(HERE, extra), join(target, extra))
  }
  return () => rmSync(target, { recursive: true, force: true })
}

// A raw TCP connect, not fetch: repeated rapid start/stop cycles made undici
// throw EINVAL from inside its socket setup, which no try/catch around the
// await could contain.
const portAnswers = (port) => new Promise((resolve) => {
  const socket = connect({ host: '127.0.0.1', port, timeout: 1000 })
  const done = (result) => {
    socket.removeAllListeners()
    socket.destroy()
    resolve(result)
  }
  socket.once('connect', () => done(true))
  socket.once('error', () => done(false))
  socket.once('timeout', () => done(false))
})

const waitForPort = async (port, timeoutMs = 25000) => {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await portAnswers(port)) {
      // give vite a beat to finish wiring its middleware
      await new Promise((resolve) => setTimeout(resolve, 250))
      return true
    }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  return false
}

export const DEMO_PORT = Number(process.env.DEMO_PORT) || 4188

/**
 * One origin for every surface.
 *
 * The surfaces used to be probed on separate vite preview ports. That cannot
 * exercise shared state at all: localStorage and BroadcastChannel are scoped to
 * an origin and a port is part of it, so reading across ports throws
 * SecurityError. This serves all four from one port, which is also how the demo
 * itself runs.
 */
const startServer = () =>
  spawn(process.execPath, [join(REPO, 'scripts', 'serve-demo.mjs'), '--port', String(DEMO_PORT)],
    { cwd: REPO, stdio: 'ignore', detached: true })

const stopServer = (server) => {
  if (!server?.pid) return
  try { server.kill('SIGKILL') } catch { /* already gone */ }
}

/**
 * Load a surface in headless Chrome and return the probe's findings.
 *
 * @param {typeof SURFACES[number]} surface
 * @param {{ width?: number, settle?: number, seed?: boolean }} [options]
 */
export const probeSurface = async (surface, { width = 1280, settle = 2500, seed = true, route = '' } = {}) => {
  const chrome = findChrome()
  if (!chrome) throw new Error('no Chrome available')

  const removeProbe = installProbe(surface)
  const server = startServer()

  try {
    if (!(await waitForPort(DEMO_PORT))) {
      throw new Error(`demo server did not answer on ${DEMO_PORT}`)
    }

    const query = new URLSearchParams({ w: String(width), settle: String(settle), route, mount: surface.mount, entry: surface.entry || '' })
    if (seed && surface.fixtures) {
      query.set('fixtures', Buffer.from(JSON.stringify(surface.fixtures), 'utf8').toString('base64'))
    }
    const url = `http://127.0.0.1:${DEMO_PORT}${surface.mount}_smoke/probe.html?${query}`

    const dom = runChrome(chrome, [
      '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
      `--window-size=${width + 60},1200`,
      `--virtual-time-budget=${settle + 7000}`,
      '--dump-dom', url,
    ])

    const match = dom.match(/<pre id="result">([\s\S]*?)<\/pre>/)
    if (!match) throw new Error(`${surface.name}: probe produced no result block`)
    const raw = match[1]
      .replace(/&quot;/g, '"').replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'")
      .trim()
    if (raw === 'PENDING') throw new Error(`${surface.name}: probe never reported (page may not have loaded)`)
    return JSON.parse(raw)
  } finally {
    stopServer(server)
    removeProbe()
  }
}


/**
 * Walk every route the app advertises and report the ones that render nothing.
 *
 * Two routes in the root app rendered zero nodes — `work-portal` threw a
 * ReferenceError and `institution/recruiting` a TypeError — and nothing caught
 * it, because no test loaded them. This enumerates routes from the app's own
 * markup, so new routes are covered automatically.
 *
 * @param {typeof SURFACES[number]} surface
 * @returns {Promise<{checked: number, dead: Array<{route: string, nodes: number, err: string}>}>}
 */
export const sweepRoutes = async (surface) => {
  const chrome = findChrome()
  if (!chrome) throw new Error('no Chrome available')

  const removeProbe = installProbe(surface, 'sweep.html')
  const server = startServer()
  try {
    if (!(await waitForPort(DEMO_PORT))) {
      throw new Error(`demo server did not answer on ${DEMO_PORT}`)
    }
    const dom = runChrome(chrome, [
      '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
      '--window-size=1260,600', '--virtual-time-budget=90000', '--dump-dom',
      `http://127.0.0.1:${DEMO_PORT}${surface.mount}_smoke/sweep.html?mount=${encodeURIComponent(surface.mount)}&entry=${encodeURIComponent(surface.entry || '')}`,
    ])

    const match = dom.match(/<pre id="out">([\s\S]*?)<\/pre>/)
    if (!match) throw new Error('sweep produced no result block')
    const text = match[1]
      .replace(/&quot;/g, '"').replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'")
    const dead = [...text.matchAll(/^DEAD\s+(\S+)\s+nodes=(\d+)\s*(.*)$/gm)]
      .map((m) => ({ route: m[1], nodes: Number(m[2]), err: m[3].trim() }))
    const checked = Number((text.match(/checked (\d+) routes/) || [])[1] || 0)
    return { checked, dead }
  } finally {
    stopServer(server)
    removeProbe()
  }
}


/**
 * Walk narrative B across the student portal and the shell at the same time.
 *
 * @returns {Promise<{beats: Array<Record<string, unknown>>, unapprovedLeaked: boolean}>}
 */
export const walkNarrativeB = async () => {
  const chrome = findChrome()
  if (!chrome) throw new Error('no Chrome available')

  // the probe lives on the root mount and reaches the portal mount by path,
  // which is only possible because both are one origin
  const shell = SURFACES.find((surface) => surface.name === 'opening-portal')
  const removeProbe = installProbe(shell, 'narrative.html', ['demo-state.js'])
  const server = startServer()
  try {
    if (!(await waitForPort(DEMO_PORT))) {
      throw new Error(`demo server did not answer on ${DEMO_PORT}`)
    }
    const dom = runChrome(chrome, [
      '--headless=new', '--disable-gpu', '--no-sandbox', '--hide-scrollbars',
      '--window-size=1400,1100', '--virtual-time-budget=45000', '--dump-dom',
      `http://127.0.0.1:${DEMO_PORT}/_smoke/narrative.html`,
    ])

    const match = dom.match(/<pre id="result">([\s\S]*?)<\/pre>/)
    if (!match) throw new Error('narrative probe produced no result block')
    const raw = match[1]
      .replace(/&quot;/g, '"').replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'")
      .trim()
    if (raw === 'PENDING') throw new Error('narrative probe never reported')
    return JSON.parse(raw)
  } finally {
    stopServer(server)
    removeProbe()
  }
}
