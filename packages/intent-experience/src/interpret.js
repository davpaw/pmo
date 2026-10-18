import { DEMO_CATALOG } from '@highered/institution-twin'

/**
 * Utterance to a typed reading. Deterministic and dependency-free: a stand-in
 * for the AI Router's classification that is good enough to route the demo
 * capabilities and, more importantly, fixes the contract. A reading never
 * grants anything; the desk turns it into an Intent and a Proposal, and policy
 * decides what may happen.
 *
 * kind: 'program-change' | 'capacity-review' | 'status' | 'inbox' | 'clarify' | 'answer'
 */
export const STAFF_ROLES = Object.freeze(['advisor', 'registrar', 'financial_aid_reviewer', 'institution-admin', 'staff'])

const PROGRAM_ALIASES = Object.freeze({ cs: 'cs-bs', 'comp sci': 'cs-bs', compsci: 'cs-bs', bio: 'bio-bs', chem: 'chem-bs' })

export const DEFAULT_PROGRAMS = Object.freeze(DEMO_CATALOG.academicPlans
  .filter((plan) => plan.type === 'major')
  .map((plan) => Object.freeze({ id: plan.programId, label: plan.title })))

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
const SEASON_END = Object.freeze({ spring: [5, 31], summer: [8, 31], fall: [12, 31], autumn: [12, 31] })

const pad = (value) => String(value).padStart(2, '0')
const lastDay = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate()

/** "by May 2029", "by spring 2028", "by 2029" to an ISO date, or null. */
export const parseDeadline = (utterance = '') => {
  const text = String(utterance).toLowerCase()
  const month = text.match(new RegExp(`\\b(${MONTHS.join('|')})\\s+(?:of\\s+)?(20\\d{2})\\b`))
  if (month) {
    const number = MONTHS.indexOf(month[1]) + 1
    return `${month[2]}-${pad(number)}-${pad(lastDay(Number(month[2]), number))}`
  }
  const season = text.match(/\b(spring|summer|fall|autumn)\s+(?:of\s+)?(20\d{2})\b/)
  if (season) {
    const [number, day] = SEASON_END[season[1]]
    return `${season[2]}-${pad(number)}-${pad(day)}`
  }
  const year = text.match(/\b(?:by|before|in|within)\s+(20\d{2})\b/)
  return year ? `${year[1]}-05-31` : null
}

const findProgram = (utterance, programs) => {
  const text = String(utterance).toLowerCase()
  for (const [alias, id] of Object.entries(PROGRAM_ALIASES)) {
    if (new RegExp(`\\b${alias}\\b`).test(text) && programs.some((program) => program.id === id)) return programs.find((program) => program.id === id)
  }
  return programs.find((program) => {
    const name = program.label.toLowerCase().replace(/^b[as]\s+/, '')
    return text.includes(name) || text.includes(name.split(' ')[0])
  }) || null
}

const isStaff = (subject = {}) => (subject.roles || []).some((role) => STAFF_ROLES.includes(role))

export const interpretUtterance = ({ utterance = '', subject = {}, programs = DEFAULT_PROGRAMS } = {}) => {
  const text = String(utterance).trim()
  const lower = text.toLowerCase()
  if (!text) return { kind: 'clarify', missing: ['utterance'], question: 'What would you like to do?' }

  const staff = isStaff(subject)
  const wantsChange = /\b(switch|change|move|transfer|declare|swap)\b/.test(lower) && /\b(major|program|degree|to)\b/.test(lower)
  if (wantsChange && !staff) {
    const program = findProgram(text, programs)
    const deadline = parseDeadline(text)
    if (!program) return { kind: 'clarify', missing: ['program'], question: `Which program would you like to switch to? Options: ${programs.map((item) => item.label).join(', ')}.` }
    if (!deadline) return { kind: 'clarify', missing: ['deadline'], question: `By when would you like to graduate in ${program.label}? For example "by May 2029".` }
    return { kind: 'program-change', toProgramId: program.id, programLabel: program.label, deadline }
  }

  if (/\b(my|the)\s+(requests?|proposals?|changes?)\b|\bwhere is\b.*\b(request|change|approval)\b|\bwhat happened to\b/.test(lower) || /\bstatus of (my|the)\b/.test(lower)) {
    return { kind: 'status' }
  }
  if (staff && /\b(needs?|waiting|pending|awaiting)\b.*\b(approval|decision|review|me)\b|\bmy (inbox|queue)\b/.test(lower)) return { kind: 'inbox' }
  if (staff && /\b(capacity|seats?|sections?|bottlenecks?|at[- ]risk|on[- ]track|graduate on time|graduation)\b/.test(lower)) return { kind: 'capacity-review' }
  return { kind: 'answer' }
}
