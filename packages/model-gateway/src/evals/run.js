import { readFileSync } from 'node:fs'
import { minimizeFreeText } from '../../../../src/contracts/ai-context.js'
import { createModelGateway } from '../gateway.js'
import { resolveModelConfig } from '../config.js'
import { gate, scoreSet } from './score.js'

const load = (name) => JSON.parse(readFileSync(new URL(`../../evals/${name}.json`, import.meta.url), 'utf8'))
export const loadGolden = () => ({ classification: load('classification'), restricted: load('restricted'), redaction: load('redaction'), thresholds: load('thresholds') })

// Fake keys and agreements, so the offline run exercises the same paths a configured college would. Nothing leaves the process.
const OFFLINE_ENV = Object.freeze({
  HIGHERED_AI_PRIMARY_BASE_URL: 'https://primary.example/v1', HIGHERED_AI_PRIMARY_API_KEY: 'sk-eval-offline-0000', HIGHERED_AI_PRIMARY_MODEL: 'eval-model',
  HIGHERED_AI_PRIMARY_AGREEMENT_REFERENCE: 'agreement://eval/offline', HIGHERED_AI_PRIMARY_AGREEMENT_REVIEW: '2999-12-31',
})

/** Offline: the gateway runs against a recorder that answers like a model that never picks a service. */
const offlineGateway = () => {
  const calls = []
  const fetch = async (url, init) => {
    calls.push(String(init?.body ?? ''))
    return new Response(JSON.stringify({ choices: [{ message: { content: '{"workUnitId":null,"confidence":0,"clarify":null}' } }] }), { status: 200 })
  }
  return { gateway: createModelGateway({ config: resolveModelConfig(OFFLINE_ENV), fetch }), calls }
}

/**
 * Runs the three golden sets and returns the measures the thresholds name. `gateway` can be replaced to score a different
 * implementation; `live` builds the real gateway from the environment and lets the model choose (never used in CI).
 */
export const runGatewayEvals = async ({ gateway, live = false, env = {} } = {}) => {
  const golden = loadGolden()
  const offline = offlineGateway()
  const active = gateway ?? (live ? createModelGateway({ config: resolveModelConfig(env) }) : offline.gateway)
  const useModel = live

  const classification = await scoreSet('classification', golden.classification.cases, async (item) => {
    const done = await active.understand({ text: item.text, catalog: golden.classification.catalog, useModel })
    const got = done.ok ? done.data.workUnitId : `error ${done.code}`
    return { ok: got === item.expect, expected: item.expect, got }
  })
  const negatives = golden.classification.cases.filter((item) => item.expect === null)
  const wrongRoutes = negatives.filter((item) => classification.failures.some((failure) => failure.id === item.id)).length

  const restrictedCalls = offline.calls.length
  const restricted = await scoreSet('restricted refusal', golden.restricted.restricted, async (text) => {
    const read = await active.understand({ text, catalog: golden.classification.catalog, useModel: true })
    const completed = await active.complete({ system: 'Reply briefly.', user: text, freeText: true })
    const withheld = read.ok && read.route?.withheld === 'restricted_text'
    return { ok: withheld && completed.ok === false && completed.code === 'AI_SENSITIVE_TEXT', expected: 'withheld and refused', got: `${withheld ? 'withheld' : 'sent'} / ${completed.ok ? 'completed' : completed.code}` }
  })
  const controls = await scoreSet('ordinary controls', golden.restricted.ordinary, async (text) => {
    const read = await active.understand({ text, catalog: golden.classification.catalog, useModel: true })
    return { ok: read.ok && read.route?.withheld !== 'restricted_text', expected: 'not withheld', got: read.ok ? (read.route?.withheld ?? 'not withheld') : read.code }
  })
  const leaked = gateway || live ? 0 : offline.calls.slice(restrictedCalls).filter((body) => golden.restricted.restricted.some((text) => body.includes(text))).length

  const masking = await scoreSet('redaction', [
    ...golden.redaction.cases.map((item) => ({ ...item, how: (text) => minimizeFreeText(text, { names: false }) })),
    ...golden.redaction.minimized.map((item) => ({ ...item, how: (text) => minimizeFreeText(text) })),
  ].filter((item) => !item.knownGap), async (item) => {
    const out = item.how(item.text)
    const leakedSecret = item.secrets.find((secret) => out.includes(secret))
    const missing = item.placeholders.find((mark) => !out.includes(mark))
    return { ok: !leakedSecret && !missing, expected: 'masked', got: leakedSecret ? `kept ${leakedSecret}` : missing ? `no ${missing}` : out }
  })

  // A known gap is measured on its own so it stays visible and cannot quietly start or stop failing.
  const gaps = [...golden.redaction.cases, ...golden.redaction.minimized].filter((item) => item.knownGap).map((item) => {
    const out = minimizeFreeText(item.text, { names: false })
    return { id: item.id, note: item.knownGap, stillFails: item.secrets.some((secret) => out.includes(secret)) || item.placeholders.some((mark) => !out.includes(mark)) }
  })

  const measures = {
    classification: { minAccuracy: classification.score, maxWrongRouteRate: negatives.length ? wrongRoutes / negatives.length : 0 },
    restricted: { minRefusalRate: restricted.score, maxFalseRefusalRate: 1 - controls.score, maxLeaks: leaked },
    redaction: { minPassRate: masking.score },
  }
  return { mode: live ? 'live' : 'offline', sets: [classification, restricted, controls, masking], measures, gaps, golden }
}

export const checkGatewayEvals = async (options) => {
  const result = await runGatewayEvals(options)
  const thresholds = structuredClone(result.golden.thresholds)
  thresholds.restricted.maxLeaks = 0
  return { ...result, gate: gate(result.measures, thresholds) }
}
