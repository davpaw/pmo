import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHost, renderAppHtml } from '@highered/ui-kernel'
import { FORECAST_MESSAGES, SAVED_LIMIT, messagesFor, executiveModule, forecastAssistant, scenarioFromSentence, segmentsFromSentence } from './index.js'

// Step 8.16.2: the Forecast screen says where its figures come from, shows current against scenario, saves and compares two
// scenarios, shows each recommendation's assumption and counts, and its assistant only suggests settings for the executive to confirm.
const clock = () => new Date('2026-10-18T14:00:00Z')
const store = (preferences) => createHost({ modules: [executiveModule], clock, preferences })
const page = (s) => renderAppHtml(s.getState(), s.meta)
const flat = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&#39;/g, "'").replace(/\s+/g, ' ')

test('every figure group states its basis and as-of date', () => {
  const out = page(store())
  const lines = [...out.matchAll(/data-basis="(modeled|observed)"/g)].map((match) => match[1])
  assert.deepEqual(lines, ['modeled', 'modeled', 'observed', 'modeled', 'modeled'], 'forecast, demand, funnel, risk and recommendations each say so')
  assert.match(flat(out), /Basis: modeled estimate from admit, yield and seat counts\. Data as of Oct 18, 2026\./)
  assert.match(flat(out), /Basis: observed counts\. Data as of Oct 18, 2026\./)
  assert.match(flat(out), /sample figures for the demonstration/)
})

test('each slider shows the scenario and the current value, outreach shows its scale, and the totals are explained', () => {
  const s = store()
  s.setScenario('aidPct', 42); s.setScenario('outreach', 3); s.setScenario('sections', 2)
  const out = flat(page(s))
  assert.match(out, /Scenario: 42%\. Current: 38%\./)
  assert.match(out, /Scenario: Maximum\. Current: Standard\./)
  assert.match(out, /Scenario: 2 sections, 120 seats\. Current: none\./)
  assert.match(out, /Scale: None, Standard, Enhanced, Maximum\./)
  assert.match(out, /Demand is how many admitted students would enroll if there were no seat limit/)
  assert.match(out, /In plain words/)
})

test('reset returns to the current settings and is not offered when already there', () => {
  const s = store()
  assert.match(page(s), /data-action="reset-scenario" disabled/)
  s.setScenario('aidPct', 45)
  assert.doesNotMatch(page(s), /data-action="reset-scenario" disabled/)
  s.resetScenario()
  assert.deepEqual(s.getState().scenario, { aidPct: 38, outreach: 1, sections: 0 })
})

test('two scenarios can be saved and compared, a third is refused, and one can be removed', () => {
  const s = store()
  assert.match(flat(page(s)), /Save a scenario to compare it with the sliders/)
  s.setScenario('aidPct', 44); assert.equal(s.saveScenario().ok, true)
  assert.equal(s.saveScenario().changed, false, 'the same settings are not stored twice')
  s.setScenario('sections', 3); assert.equal(s.saveScenario().ok, true)
  s.setScenario('outreach', 0)
  assert.equal(s.saveScenario().code, 'SCENARIO_LIMIT')
  assert.equal(s.getState().forecastSaved.length, SAVED_LIMIT)
  const out = page(s)
  assert.match(out, /Saved 1/); assert.match(out, /Saved 2/); assert.match(out, /On the sliders/)
  assert.equal((out.match(/<th scope="col" class="num">/g) || []).length >= 3, true)
  assert.match(out, /data-action="save-scenario"[^>]*\sdisabled/)
  assert.equal(s.removeScenario(0).ok, true)
  assert.equal(s.getState().forecastSaved.length, 1)
  assert.equal(s.removeScenario(9).code, 'NOT_FOUND')
})

test('each recommendation shows its assumption and the counts behind it, and sending is still a request', () => {
  const s = store()
  const out = page(s)
  assert.equal((out.match(/data-assumption/g) || []).length, 3)
  assert.equal((out.match(/data-counts/g) || []).length, 3)
  assert.match(flat(out), /Assumption: Half of the Biology admits/)
  assert.match(flat(out), /Counts behind it: 340 Biology admits, 14 seats left now, 120 seats added\./)
  assert.equal(s.proposeIntervention('int-bio').ok, true)
  assert.match(page(s), /With the registrar/)
})

test('a sentence becomes suggested settings and nothing moves until the executive confirms', () => {
  const s = store()
  const requests = s.getState().proposals.length
  const read = scenarioFromSentence('what if the aid discount is 35% and we open one more BIO section', s.getState().scenario)
  assert.deepEqual(read.settings, { aidPct: 35, outreach: 1, sections: 1 })
  s.ask('What if the aid discount is 35% and we open one more BIO section')
  assert.deepEqual(s.getState().scenario, { aidPct: 38, outreach: 1, sections: 0 }, 'asking changed nothing')
  assert.deepEqual(s.getState().forecastSuggestion.settings, { aidPct: 35, outreach: 1, sections: 1 })
  const out = flat(page(s))
  assert.match(out, /The assistant suggests these settings/)
  assert.match(out, /Aid discount rate: 38% → 35%/)
  assert.match(out, /Extra sections: none → 1 section, 60 seats/)
  assert.match(out, /Nothing changes until you confirm/)
  assert.equal(s.getState().proposals.length, requests, 'it sent no request')
  s.applyScenarioSuggestion()
  assert.deepEqual(s.getState().scenario, { aidPct: 35, outreach: 1, sections: 1 })
  assert.equal(s.getState().forecastSuggestion, null)
  assert.equal(s.applyScenarioSuggestion().code, 'NO_SUGGESTION')
  s.ask('what if aid is 45%'); s.dismissScenarioSuggestion()
  assert.equal(s.getState().forecastSuggestion, null)
  assert.equal(s.getState().scenario.aidPct, 35)
})

test('the assistant explains the screen on first use only, and says when it cannot read a scenario', () => {
  const s = store()
  s.ask('what is this screen for')
  assert.match(s.getState().answer.lines.join(' '), /counts only and never opens a student record/)
  const t = store()
  t.ask('explain what changed')
  assert.match(t.getState().answer.lines[0], /counts only and never opens a student record/, 'the purpose leads the first answer')
  t.ask('explain what changed')
  assert.doesNotMatch(t.getState().answer.lines.join(' '), /never opens a student record\. Figures/, 'and is not repeated')
  assert.equal(scenarioFromSentence('hello there'), null)
})

test('what changed is narrated with the counts on the screen, and a risk cause is explained on request', () => {
  const s = store()
  const requests = s.getState().proposals.length
  s.setScenario('aidPct', 44); s.setScenario('outreach', 2)
  s.ask('explain what changed')
  const lines = s.getState().answer.lines.join(' ')
  const onScreen = flat(page(s))
  assert.match(lines, /Yield moves from 31% to 34\.6%\. Aid explains \+2\.7 points of that change and outreach explains \+0\.9 points\./)
  const skip = new Set(['101'])
  for (const figure of lines.match(/[+]?\d[\d,]*(?:\.\d+)?%?/g)) assert.ok(onScreen.includes(figure) || skip.has(figure), `${figure} is a figure the screen shows`)
  s.ask('why is the first generation group at risk')
  assert.match(s.getState().answer.lines.join(' '), /First-generation admits: 212 admits\. 18% likely to not enroll\. Cause: Aid gap above \$2,000\./)
  assert.deepEqual(segmentsFromSentence('late deposit').map((item) => item.id), ['seg-late'])
  assert.equal(s.getState().proposals.length, requests)
})

test('an unrelated question still routes to its screen', () => {
  assert.equal(forecastAssistant.interpret('show the enrollment forecast'), 'forecast')
  assert.equal(forecastAssistant.interpret('report subscription delivery'), 'report-subscriptions')
})

test('the screen reads in Spanish with no English left, and the catalogs match', () => {
  const s = store({ language: 'es-US', locale: 'es-US' })
  s.setScenario('aidPct', 42)
  const out = flat(page(s))
  assert.match(out, /Pronóstico de matrícula/); assert.match(out, /Acciones recomendadas/); assert.match(out, /Base: estimación modelada/)
  assert.match(out, /Escenario: 42%\. Actual: 38%\./)
  for (const english of ['Expected enrolled', 'Recommended actions', 'Where the risk is', 'Reset to current', 'Data as of', 'Assumption:']) assert.doesNotMatch(out, new RegExp(english), english)
  s.ask('qué pasa si el descuento de ayuda es 40 % y dos secciones más')
  assert.deepEqual(s.getState().forecastSuggestion.settings, { aidPct: 40, outreach: 1, sections: 2 })
  assert.match(flat(page(s)), /El asistente sugiere estos ajustes/)
  const keys = (locale) => Object.keys(FORECAST_MESSAGES[locale]).sort()
  assert.deepEqual(keys('es-US'), keys('en-US'))
  // The values a message asks for, found by supplying them one at a time: both languages must ask for the same.
  const asked = (language, key) => {
    const messages = messagesFor({ language, locale: language })
    const values = {}
    for (let round = 0; round < 12; round += 1) {
      try { messages.message(key, values); break } catch (error) { const name = /Missing message value: (\w+)/.exec(error.message)?.[1]; if (!name) throw error; values[name] = 1 }
    }
    return Object.keys(values).sort().join()
  }
  for (const key of keys('en-US')) assert.equal(asked('es-US', key), asked('en-US', key), key)
})

test('the sources are right-to-left safe: no physical sides, no colours, no innerHTML', () => {
  for (const file of ['views.js', 'forecast-copy.js', 'forecast-assistant.js']) {
    const source = readFileSync(new URL(`./${file}`, import.meta.url), 'utf8')
    assert.doesNotMatch(source, /(?:margin|padding|border)-(?:left|right)|text-align:\s*(?:left|right)|\bfloat:\s*(?:left|right)/, file)
    assert.doesNotMatch(source, /#[0-9a-fA-F]{3,8}\b(?![^<]*>)(?=[;"'\s])/.source ? /style="[^"]*#[0-9a-f]{3,6}/i : /x/, file)
    assert.doesNotMatch(source, /innerHTML/, file)
  }
})
