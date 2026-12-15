import test from 'node:test'
import assert from 'node:assert/strict'
import { PAGE_CHECKS, chrome, runInChrome } from './browser-harness.js'

// Step 8.22.11: the recruiter Cohorts route opens through the connected host (a platform URL is set) in real Chrome and draws
// server data only. The test fails if a demonstration fixture or the not-connected line appears.
const probe = async () => {
  /* PAGE_CHECKS */
  const until = async (fn) => { for (let n = 0; n < 300; n++) { if (fn()) return; await new Promise((resolve) => setTimeout(resolve, 20)) } throw Error('The page did not settle') }
  try {
    localStorage.clear()
    const mode = new URL(location.href).searchParams.get('mode')
    const { recruitingModule, enrollmentManagerModule, talentLeadModule } = await import('/src/index.js')
    const { createHost } = await import('@highered/ui-kernel')
    const { mountHost } = await import('@highered/ui-kernel/bootstrap')
    for (const [language, dir] of [['en-US', 'ltr'], ['es-US', 'rtl']]) {
      localStorage.clear(); document.querySelector('#app').innerHTML = ''; document.documentElement.dir = dir
      const store = createHost({ modules: [recruitingModule, enrollmentManagerModule, talentLeadModule], preferences: { language, locale: language, textSize: 2, dir }, platform: { url: location.origin, development: true, online: navigator.onLine } })
      await store.ready
      mountHost({ root: document.querySelector('#app'), store })
      check(store.getState().remote === true, 'The host is not connected')
      store.navigate('cohorts')
      await until(() => document.querySelector('[data-cohorts-server]') && document.querySelector('[data-cohorts-server]').dataset.cohortsStatus !== 'loading')
      const label = `${mode}/${language}/${dir}`, text = document.querySelector('#main').textContent
      check(!/not yet connected to a service|no se ha conectado|todavía no está conectad/i.test(text), `${label}: the not-connected line is shown on Cohorts`)
      check(!/Intl website cohort|CHRT-|Western PA|Website inquiry|P-0\d+/.test(text) && !document.querySelector('[data-form="cohort-preview"], [data-published-cohorts], [data-cohort-preview]'), `${label}: a demonstration fixture is shown`)
      check(!document.querySelector('[data-cohorts]'), `${label}: the demonstration screen is drawn`)
      const status = document.querySelector('[data-cohorts-server]').dataset.cohortsStatus
      if (mode === 'ready') {
        check(status === 'ready' && /441/.test(text) && /122/.test(text) && /249/.test(text), `${label}: the server counts are not shown (${status})`)
        check(language === 'en-US' ? /Engaged/.test(text) : /Interesado/.test(text), `${label}: the stage names are not in ${language}`)
      } else if (mode === 'none') check(status === 'none', `${label}: status ${status}`)
      else check(status === 'unavailable', `${label}: status ${status}`)
      check(document.documentElement.dir === dir, `${label}: the page direction is ${document.documentElement.dir}`)
      oneHeading(label); named(label); fits(label)
    }
    result({ ok: true, mode })
  } catch (error) { result({ error: error.stack || error.message }) }
}
const source = probe.toString().replace('/* PAGE_CHECKS */', PAGE_CHECKS)

for (const mode of ['ready', 'none', 'unavailable']) {
  test(`connected Cohorts draws the server's counts (${mode}) and never a demonstration fixture or the not-connected line, in both languages, left to right and right to left, at 200% text, at 320 and 1024 px`, { skip: !chrome, timeout: 120000 }, async (t) => {
    const fixture = (vite) => vite.middlewares.use(async (req, res, next) => {
      const path = new URL(req.url, 'http://localhost').pathname
      const send = (body, status = 200) => { res.statusCode = status; res.setHeader('Content-Type', 'application/json'); res.setHeader('Cache-Control', 'no-store'); res.end(JSON.stringify(body)) }
      if (!path.startsWith('/v1/')) return next()
      if (path.endsWith('/auth/session')) return send({ actor: { id: 'recruiter-1', roles: ['recruiter'] } })
      if (path === '/v1/recruiting/cohort') {
        if (mode === 'none') return send({ data: { found: false, message: 'No recruiting data is on file.' } })
        if (mode === 'unavailable') return send({ error: { code: 'UNAVAILABLE' } }, 503)
        return send({ data: { found: true, size: 441, byStage: { inquiry: 122, engaged: 70, applied: 249 } } })
      }
      return send({ error: { code: 'NOT_FOUND' } }, 404)
    })
    const results = await runInChrome(t, { path: '/connected-cohorts-probe', probe: { toString: () => source }, fixture, query: `mode=${mode}` })
    for (const result of results) { assert.equal(result.error, undefined, result.error); assert.equal(result.ok, true) }
  })
}
