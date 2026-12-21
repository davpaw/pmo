import { DEPOSIT, PROGRAM, SEATS, STAGES, TERM, matriculation } from '@highered/ui-lifecycle'
import { formatText, sayPlain } from './enrollment-copy.js'

/**
 * What the Enrollment screen works out before it draws (G-036, G-037): the program and term chosen, the counts for
 * them, each student's checklist with its owners, the holds and who owns them, and a drafted reason. Nothing here
 * writes: clearing a hold stays the module's existing governed `clearHold` action, after the registrar confirms.
 */
export const PIPELINE_STAGES = Object.freeze(['admitted', 'waitlisted', 'enrolled', 'registered'])
export const emptyEnrollmentUi = () => ({ program: null, term: null, holdsOnly: false, open: null, drafts: {}, pending: null, error: null })
export const enrollmentUiOf = (state) => ({ ...emptyEnrollmentUi(), ...state.enrollmentUi })

const distinct = (values) => [...new Set(values.filter(Boolean))]

/** The programs and terms the data holds, the pair shown, and the applications in it. */
export const selectionOf = (state) => {
  const ui = enrollmentUiOf(state), applications = state.applications ?? []
  const programs = distinct([PROGRAM, ...applications.map((app) => app.program)])
  const terms = distinct([TERM, ...applications.map((app) => app.term)])
  const program = programs.includes(ui.program) ? ui.program : PROGRAM
  const term = terms.includes(ui.term) ? ui.term : TERM
  const inPair = applications.filter((app) => app.program === program && app.term === term)
  // Seats are held for one program and term in this data. For any other pair they have not been loaded.
  const seatsKnown = program === PROGRAM && term === TERM && Number.isFinite(state.seatsLeft)
  return { programs, terms, program, term, applications: inPair, seatsKnown, seatsLeft: seatsKnown ? state.seatsLeft : null, seats: seatsKnown ? SEATS : null, loaded: inPair.length > 0 || seatsKnown }
}

export const countsOf = (applications) => {
  const count = (stage) => applications.filter((app) => app.stage === stage).length
  return { offers: count('admitted'), waitlisted: count('waitlisted'), enrolled: count('enrolled'), registered: count('registered') }
}

export const stageOf = (app) => (app.offer?.status === 'declined' ? { id: 'declined', tone: 'neutral' } : { id: app.stage, tone: STAGES[app.stage]?.[1] ?? 'neutral' })

/** A hold the registrar's office owns, or one with no owner on record, can be cleared here. Another office's cannot. */
export const ownedElsewhere = (hold) => Boolean(String(hold.owner ?? '').trim()) && !/^registrar/i.test(String(hold.owner).trim())

/** Checklist items with their owner: the record's own `owner` when it has one, else the student, since each item is theirs to do. */
export const checklistOf = (app) => matriculation(app).items.map((item) => ({ id: item.id, label: item.label, done: Boolean(item.done), owner: item.owner ?? null }))
export const checklistCount = (app) => { const items = checklistOf(app); return { done: items.filter((item) => item.done).length, total: items.length } }

export const depositOf = (app) => app.offer?.deposit ?? DEPOSIT

const DAY_MS = 86400000
/** Whole days a hold has been open, or null when the record has no date for it. */
export const holdAgeDays = (hold, nowMs = Date.now()) => {
  const placed = Date.parse(hold.placedAt ?? hold.at ?? '')
  return Number.isFinite(placed) ? Math.max(0, Math.floor((nowMs - placed) / DAY_MS)) : null
}

/** Every hold in a list of applications, with the student it belongs to. */
export const holdsOf = (applications) => applications.flatMap((app) => (app.holds ?? []).map((hold) => ({ app, hold })))

/** Draft reason text from what is on file: the hold and the checklist. It is a draft only; the registrar edits and confirms it. */
export const draftReason = (state, app, hold) => sayPlain(state)('draft.text', { label: hold.label, done: formatText(state).number(checklistCount(app).done), total: formatText(state).number(checklistCount(app).total) })

export const findHold = (state, appId, holdId) => {
  const app = (state.applications ?? []).find((item) => item.id === appId)
  const hold = app?.holds?.find((item) => item.id === holdId)
  return app && hold ? { app, hold } : null
}
