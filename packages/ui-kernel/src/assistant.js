import { routeLabelText } from './route-label.js'

/**
 * An assistant that routes a plain-language question to a screen the role can
 * open. Each role module declares its own intents, so a module only answers
 * for what it owns and never mentions another role's screens.
 *
 *   intents  [{ id, match: RegExp, route, describe?(ctx, routeItem) => { title, lines, action? } }]
 *   hint     what to suggest when nothing matches
 */
export const routeAssistant = ({ placeholder, intents, hint }) => {
  const interpret = (text) => {
    const t = String(text || '').toLowerCase()
    return intents.find((intent) => intent.match.test(t))?.id || 'unknown'
  }

  const ask = (ctx, utterance) => {
    const at = ctx.nowIso()
    const base = { kind: 'info', utterance, scopesUsed: [], at }
    const id = interpret(utterance)
    if (id === 'unknown') return { ok: true, patch: { answer: { ...base, title: 'Try asking for a screen', lines: [hint] } } }
    const intent = intents.find((entry) => entry.id === id)
    const item = ctx.routes().find((entry) => entry.id === intent.route)
    if (!item) return { ok: true, patch: { answer: { ...base, title: 'That is not part of your role', lines: ['Your role cannot open that screen. Ask the person who owns it.'] } } }
    const screen = routeLabelText(item.label, ctx.get?.())
    const detail = intent.describe?.(ctx, item) || {
      title: `Open ${screen}`,
      lines: [`This question is answered on the ${screen} screen.`],
      action: { label: `Open ${screen}`, route: item.id },
    }
    return { ok: true, patch: { answer: { ...base, ...detail } } }
  }

  return { placeholder, interpret, ask }
}
