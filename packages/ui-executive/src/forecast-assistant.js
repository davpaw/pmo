import { routeAssistant } from '@highered/ui-kernel'
import { createFormatters } from '@highered/shared-ui'
import { DEFAULT_SCENARIO, forecast } from './data.js'
import { messagesFor, plainOf } from './forecast-copy.js'
import { scenarioFromSentence, segmentsFromSentence } from './scenario-model.js'
import { scenarioWords } from './views.js'

/**
 * The Forecast screen's assistant (8.16.2, G-037). It explains the screen on first use, narrates what changed and why with the
 * counts the screen shows, explains a risk cause on request, and reads a sentence as scenario settings. It only suggests: a
 * sentence becomes `forecastSuggestion` for the executive to confirm on the screen, and it never changes a section or opens a
 * record. Everything it cites is a count or modeled estimate already on the page.
 */
const base = routeAssistant({
  placeholder: 'Ask, e.g. “What if the aid discount is 35% and we open one more section”',
  hint: 'For example: show the enrollment forecast.',
  intents: [{ id: 'forecast', match: /forecast|enroll|yield|seat|deposit|admit|scenario/, route: 'forecast' }, { id: 'report-subscriptions', match: /report subscription|delivery|scheduled report/, route: 'report-subscriptions' }],
})

const EXPLAIN = /what changed|why|explain|narrate|difference|cambi|por qu[eé]|explica|diferencia/
const RISK = /risk|riesgo|cause|causa/
const PURPOSE = /what is this|what does this|purpose|how (?:do|does)|about this|para qu[eé]|qu[eé] es esto|c[oó]mo funciona|acerca de/

export const forecastAssistant = {
  placeholder: base.placeholder,
  interpret(text) {
    const lower = String(text || '').toLowerCase()
    if (PURPOSE.test(lower)) return 'purpose'
    if (scenarioFromSentence(lower)) return 'scenario'
    if (RISK.test(lower)) return 'risk'
    if (EXPLAIN.test(lower)) return 'explain'
    return base.interpret(text)
  },
  ask(ctx, utterance) {
    const id = forecastAssistant.interpret(utterance)
    if (!['purpose', 'scenario', 'risk', 'explain'].includes(id)) return base.ask(ctx, utterance)
    const state = ctx.get(), messages = messagesFor(state.preferences), formats = createFormatters(state.preferences)
    const plain = (key, values) => plainOf(messages.message(key, values))
    const n = (value, options) => plainOf(formats.number(value, options))
    const pct = (value, digits = 0) => n(value / 100, { style: 'percent', maximumFractionDigits: digits })
    const money = (millions) => plainOf(formats.currency(millions * 1e6, 'USD', { notation: 'compact', maximumFractionDigits: 1 }))
    const at = ctx.nowIso()
    const answer = { kind: 'info', utterance, scopesUsed: [], at, action: { label: plain('ai.openForecast'), route: 'forecast' } }
    // First use: the screen's purpose comes before the answer, once.
    const intro = state.forecastIntroSeen || id === 'purpose' ? [] : [plain('ai.purpose')]
    const seen = { forecastIntroSeen: true }
    if (id === 'purpose') return { ok: true, patch: { ...seen, answer: { ...answer, title: plain('ai.purposeTitle'), lines: [plain('ai.purpose'), plain('ai.hint')] } } }
    if (id === 'scenario') {
      const read = scenarioFromSentence(utterance, state.scenario)
      if (!read) return { ok: true, patch: { ...seen, answer: { ...answer, title: plain('ai.scenarioTitle'), lines: [...intro, plain('ai.scenarioNone')] } } }
      const words = scenarioWords(state, read.settings)
      const settings = plain('ai.scenarioSettings', { aid: words.aidPct, outreach: words.outreach, sections: words.sections })
      const lines = [...intro, plain('ai.scenarioLine', { text: utterance, settings }), plain('ai.scenarioConfirm')]
      return { ok: true, patch: { ...seen, forecastSuggestion: { text: utterance, settings: read.settings, changes: read.changes, clamped: read.clamped, at }, answer: { ...answer, title: plain('ai.scenarioTitle'), lines, action: { label: plain('ai.scenarioOpen'), route: 'forecast' } } } }
    }
    if (id === 'risk') {
      const lines = segmentsFromSentence(utterance).map((segment) => plain('ai.riskLine', { name: plain(`seg.${segment.id}.name`), size: n(segment.size), risk: plain(`seg.${segment.id}.risk`), cause: plain(`seg.${segment.id}.cause`) }))
      return { ok: true, patch: { ...seen, answer: { ...answer, title: plain('ai.riskTitle'), lines: [...intro, ...lines, plain('ai.explainCounts')] } } }
    }
    // explain: the sliders against the current settings, in the counts the screen shows.
    const before = forecast(DEFAULT_SCENARIO), now = forecast(state.scenario)
    const same = before.scenario.aidPct === now.scenario.aidPct && before.scenario.outreach === now.scenario.outreach && before.scenario.sections === now.scenario.sections
    const lines = same
      ? [plain('ai.explainSame', { enrolled: n(now.expected), yield: pct(now.yieldPct, 1) })]
      : [
        plain('ai.explainYield', { from: pct(before.yieldPct, 1), to: pct(now.yieldPct, 1), aid: n(now.aidPoints, { signDisplay: 'exceptZero' }), outreach: n(now.outreachPoints, { signDisplay: 'exceptZero' }) }),
        plain('ai.explainEnrolled', { from: n(before.expected), to: n(now.expected), tuitionFrom: money(before.netRevenueM), tuitionTo: money(now.netRevenueM) }),
        ...(now.unmet > 0 ? [plain('ai.explainSeats', { seats: n(now.seats), enrolled: n(now.expected), demand: n(now.demand) })] : []),
      ]
    return { ok: true, patch: { ...seen, answer: { ...answer, title: plain('ai.explainTitle'), lines: [...intro, ...lines, plain('ai.explainCounts')] } } }
  },
}
