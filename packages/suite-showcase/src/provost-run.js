import { DEMO_LOGINS, JOURNEYS } from './provost-journeys.js'

/**
 * Signs in as a simulated person the way a browser does (the demo server's stand-in identity provider), and returns a
 * `call(path, init)` that sends the session cookie. `base` is the origin the browser would use: the suite's address on a
 * running demo, or the server's own address. Nothing is stored; a new sign-in makes a new session.
 */
export const signIn = async (base, login) => {
  const jar = new Map()
  const cookies = () => [...jar.values()].join('; ')
  const keep = (response) => {
    for (const line of response.headers.getSetCookie()) {
      const pair = line.split(';')[0]
      if (!pair.endsWith('=')) jar.set(pair.split('=')[0], pair)
    }
  }
  const started = await fetch(`${base}/v1/platform/auth/login?login_hint=${encodeURIComponent(login)}&returnTo=/`, { redirect: 'manual' })
  keep(started)
  if (started.status !== 302) throw new Error(`sign-in as ${login} did not start (${started.status})`)
  const authorized = await fetch(started.headers.get('location'), { redirect: 'manual', headers: { cookie: cookies() } })
  if (authorized.status !== 302) throw new Error(`the stand-in provider refused ${login} (${authorized.status})`)
  const finished = await fetch(authorized.headers.get('location'), { redirect: 'manual', headers: { cookie: cookies() } })
  keep(finished)
  if (finished.status !== 302 || !jar.size) throw new Error(`sign-in as ${login} did not finish (${finished.status})`)
  const call = async (path, { method = 'GET', body } = {}) => {
    const response = await fetch(`${base}${path}`, {
      method,
      headers: { cookie: cookies(), origin: base, ...(body ? { 'content-type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    const text = await response.text()
    let parsed
    try { parsed = JSON.parse(text) } catch { parsed = text }
    return { status: response.status, body: parsed }
  }
  return { login, call }
}

/**
 * Runs journeys against `base`. Each step signs in as its person (once per person per run), sends its request, checks the
 * answer and, where it has one, keeps a figure. A step whose earlier step failed is skipped, not guessed.
 * @returns {Promise<{ journeys: { id: string, title: string, ok: boolean, steps: { id: string, actor: string, ok: boolean, skipped?: boolean, failures: string[], figure?: object }[] }[] }>}
 */
export const runJourneys = async (base, { journeys = JOURNEYS, sign = signIn } = {}) => {
  const sessions = new Map()
  const session = async (login) => {
    if (!sessions.has(login)) sessions.set(login, await sign(base, login))
    return sessions.get(login)
  }
  const out = []
  for (const journey of journeys) {
    const context = {}
    const steps = []
    let healthy = true
    for (const step of journey.steps) {
      if (!healthy) { steps.push({ id: step.id, actor: step.actor, ok: false, skipped: true, failures: ['skipped: an earlier step failed'] }); continue }
      try {
        const who = await session(step.actor)
        const response = await who.call(...(() => { const r = step.request(context); return [r.path, { method: r.method, body: r.body }] })())
        const failures = step.check(response, context)
        if (!failures.length) step.remember?.(response, context)
        steps.push({ id: step.id, actor: step.actor, ok: failures.length === 0, failures, ...(failures.length === 0 && step.figure ? { figure: step.figure(response, context) } : {}) })
        if (failures.length) healthy = false
      } catch (error) {
        steps.push({ id: step.id, actor: step.actor, ok: false, failures: [error.message] })
        healthy = false
      }
    }
    out.push({ id: journey.id, title: journey.title, ok: steps.every((s) => s.ok), steps })
  }
  return { journeys: out }
}

/** The people a run signs in as, with the role the live session reports, to check DEMO_LOGINS against the server. */
export const sessionRoles = async (base) => {
  const roles = {}
  for (const login of Object.keys(DEMO_LOGINS)) {
    const who = await signIn(base, login)
    const session = await who.call('/v1/platform/auth/session')
    roles[login] = session.body?.actor?.roles || []
  }
  return roles
}
