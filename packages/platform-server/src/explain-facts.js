/**
 * The facts a screen explanation may be given about the person (step 8.2.68). A closed list, in the manner of the AI context
 * field rules: only a read work unit named here can contribute, only the facts written here are taken from it, and each fact is
 * a count, an amount, a yes/no or a date, never a name, an identifier or free text. A class needs the person's own consent
 * (the same ai-context scopes as the AIRouter context) before any of its facts leave; without it the source is still named,
 * and the model is told nothing of its values. Anything not listed, and every restricted field, is never sent (G-006).
 */
const count = (value) => (Array.isArray(value) ? value.length : null)
const number = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null)
const flag = (value) => (typeof value === 'boolean' ? value : null)
const dollars = (cents) => (number(cents) === null ? null : Math.round(cents) / 100)

export const EXPLAIN_FACTS = Object.freeze({
  'highered.registration.schedule': Object.freeze({
    consentScope: 'ai-context:registration',
    facts: Object.freeze({
      credits: { label: 'Credits registered', value: (data) => number(data.credits) },
      classMeetings: { label: 'Class meetings', value: (data) => count(data.meetings) },
      holds: { label: 'Holds', value: (data) => count(data.holds) },
      waitlisted: { label: 'Waitlisted classes', value: (data) => count(data.waitlist) },
      canRegister: { label: 'Can register', value: (data) => flag(data.canRegister) },
    }),
  }),
  'highered.finances.account-balance': Object.freeze({
    consentScope: 'ai-context:financial',
    facts: Object.freeze({
      balance: { label: 'Account balance (dollars)', value: (data) => dollars(data.balanceCents) },
    }),
  }),
})

/**
 * The facts to send for one read: `{ facts: [{ name, label, value }], withheld }`. `data` is what the governed read returned;
 * `held` is the person's own consent scopes. A fact with no value in the data is skipped, not guessed.
 */
export const factsFrom = (unitId, data, held) => {
  const entry = EXPLAIN_FACTS[unitId]
  if (!entry || !data || typeof data !== 'object' || data.found === false) return { facts: [], withheld: entry ? Object.keys(entry.facts).length : 0 }
  if (!held.includes(entry.consentScope)) return { facts: [], withheld: Object.keys(entry.facts).length }
  const facts = []
  for (const [name, fact] of Object.entries(entry.facts)) {
    const value = fact.value(data)
    if (value !== null) facts.push({ name, label: fact.label, value })
  }
  return { facts, withheld: 0 }
}
