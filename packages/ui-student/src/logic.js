import { personOf } from '@highered/ui-kernel'
import { buildProgramChange, minimizationFor } from '@highered/ui-requests'
import { FINANCE, degreeFor, scheduleGroupFor, selectedOptionFor } from './data.js'
import { scheduleMessage } from './schedule-copy.js'
import { acceptanceText } from './acceptance-copy.js'
import { PLAN_CATALOG, dueNotices, offerState, tasksView } from './acceptance-model.js'
import { dueLines } from './due-view.js'
import { FOCUS_STOPS, journeyModel } from './journey-model.js'
import { assignmentOf } from './housing-model.js'
import { whereAnswer } from './where-request.js'
const PLAN_NAMES = Object.fromEntries(PLAN_CATALOG.map((plan) => [plan.id, plan.name]))
import { dayLines, eventsFor, formattersFor, plainDayText, todayKey, weekDays } from './schedule-model.js'
import { plainOf } from './schedule-copy.js'

/** The consent each kind of question needs before the assistant may use personal data. */
export const REQUIRED_SCOPES = Object.freeze({
  'program-change': ['ai-context:registration'],
  status: ['ai-context:registration'],
  left: ['ai-context:registration'],
  owe: ['ai-context:financial'],
  schedule: ['ai-context:registration'],
  offer: ['ai-context:guidance'],
  dorm: ['ai-context:guidance'],
  where: ['ai-context:guidance'],
  due: ['ai-context:guidance'],
  id: ['ai-context:guidance'],
  meal: ['ai-context:guidance'],
  next: ['ai-context:guidance'],
})

/** Lower-case text without accents or inverted punctuation, so “¿Cuál es mi horario hoy?” and “cual es mi horario hoy” read the same. */
const plainQuestion = (text) => String(text || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[¿¡]/g, '')

/** The schedule questions in Spanish (today, this week, add to my calendar); each answers as the English question does. */
const SCHEDULE_ES = /\b(mi|mis|el|su)\s+(horario|clases|calendario)\b|\b(horario|clases)\b.*\b(hoy|semana)\b|\bque (clases|tengo|hago)\b.*\b(hoy|semana)\b|\b(agregar|agrega|anadir|anade|exportar|poner)\b.*\bcalendario\b/
const SCHEDULE_EN_CALENDAR = /\b(add|put|export)\b.*\bcalendar\b/
const asksForWeek = (text) => /\bweek\b|\bsemana\b/.test(plainQuestion(text))

export const interpret = (text) => {
  const t = String(text || '').toLowerCase()
  const es = plainQuestion(text)
  // Where a request stands, in either language, whatever the request is about ("where is my housing request?").
  if (/\bwhere\b.*\b(my|the)\b.*\brequests?\b|\bstatus of (my|the) .*\brequests?\b|\bmy .*\brequests?\b.*\b(status|stand)\b/.test(t) || /\b(donde|como va|como van|estado de)\b.*\bsolicitud(es)?\b/.test(es)) return 'status'
  if (SCHEDULE_ES.test(es) && !/opcion|comparar|ciencias de la computacion|cambiar/.test(es)) return 'schedule'
  if (SCHEDULE_EN_CALENDAR.test(t) && !/option|compare/.test(t)) return 'schedule'
  if (/\bwhat(?:'s| is| are)?\b.*\bdue\b|\bdue (?:dates?|soon)\b|\bwhat do i (?:still )?(?:need|have) to (?:do|finish)\b/.test(t) && !/\b(owe|balance|bill|tuition|pay)\b/.test(t)) return 'due'
  if (/\b(student id|id card|my id|get my id)\b/.test(t) && !/\b(lost|replace|damaged|stolen)\b/.test(t)) return 'id'
  if (/\b(meal plan|dining plan|meal swipes plan)\b/.test(t)) return 'meal'
  if (/\bwhere\b.*\b(am i|do i)\b.*\b(assigned|living|live|staying)\b|\b(who(?:'s| is)) my (roommate|room ?mate)s?\b|\bmy (room|roommate|dorm|housing) assignment\b/.test(t)) return 'where'
  if (/\b(dorm|dorms|housing|residence|roommate)\b.*\b(preferences?|prefer|request|choose|set|give)\b|\b(preferences?)\b.*\b(dorm|dorms|housing|residence)\b/.test(t)) return 'dorm'
  if (/\b(accept|decline|reject)\b.*\b(offer|admission)\b|\b(my|the)\s+(offer|admission offer)\b/.test(t)) return 'offer'
  if (/\b(my|today'?s?|this week'?s?)\s+(schedule|classes|timetable)\b|\b(schedule|classes)\b.*\b(today|this week)\b|what.*\b(do i have|am i doing)\b.*\b(today|this week)\b/.test(t) && !/option|compare|computer science|switch/.test(t)) return 'schedule'
  if (/switch|change (my )?(major|program)|computer science|transfer to/.test(t)) return 'program-change'
  if (/\b(owe|balance|bill|tuition due|pay)\b/.test(t)) return 'owe'
  if (/where.*request|request.*status|status of/.test(t)) return 'status'
  if (/left|remain|still need|graduat/.test(t)) return 'left'
  // Spanish questions the mobile home suggests (8.27.28), read without accents like the schedule questions above.
  if (/\bciencias de la computacion\b|\bcambiar (de|mi) (programa|carrera)\b/.test(es)) return 'program-change'
  if (/\bpreferencias de (vivienda|alojamiento)\b|\bmi (vivienda|alojamiento)\b/.test(es)) return 'dorm'
  if (/\bmi oferta\b|\bmi admision\b/.test(es)) return 'offer'
  if (/\b(cuanto debo|lo que debo|mi saldo|saldo pendiente|mi factura)\b/.test(es)) return 'owe'
  if (/\bmi solicitud\b|\bmis solicitudes\b|\bestado de (mi|la) solicitud\b/.test(es)) return 'status'
  if (/\bme falta(n)?\b|\bpara graduarme\b|\bcreditos que faltan\b/.test(es)) return 'left'
  return 'next'
}

/** A dated event's day and the whole days left to it, from the same list the events widget shows, so one deadline has one date. */
const deadlineOf = (state, id) => {
  const event = eventsFor(state).find((item) => item.id === id)
  if (!event) return { date: '', days: 0 }
  const days = Math.round((Date.parse(`${event.day}T00:00:00Z`) - Date.parse(`${todayKey(state)}T00:00:00Z`)) / 86400000)
  return { date: plainDayText(state, event.day, { month: 'long', day: 'numeric' }), days }
}

const closeText = (state) => acceptanceText(state, 'home.whyClose', { count: deadlineOf(state, 'registration-closes').days })

export const nextMoveFor = (state) => {
  if (!state.consent['ai-context:guidance']) {
    return {
      personalised: false,
      title: 'Choose a question to get started',
      detail: 'Personalised ranking is off, so your tasks are not being ordered for you.',
      why: ['Guidance permission is off, so the assistant only sees a generic question.', 'Turn it on in Privacy to get a ranked next step.'],
      scopes: [], action: { label: 'Open Privacy', route: 'trust' },
    }
  }
  const scopes = ['ai-context:guidance', 'ai-context:registration'].filter((scope) => state.consent[scope])
  const pending = state.proposals.find((p) => p.subjectIsYou && p.status === 'pending')
  if (pending) {
    return {
      personalised: true, title: `Your request is with ${personOf('advisor')}`,
      detail: `${pending.title}. A decision is due within ${pending.due}.`,
      why: ['You have an open request that only your advisor can decide.', 'Nothing else is blocked on you until it is decided.'],
      scopes, action: { label: 'View request', route: 'requests' },
    }
  }
  if (!selectedOptionFor(state)) {
    if (scheduleGroupFor(state).generated) {
      return {
        personalised: true, title: 'Choose your Spring Computer Science schedule',
        detail: `${personOf('advisor')} approved your change. Three new options show your Computer Science classes.`,
        why: ['Your advisor approved the program change, so the schedule was generated again for Computer Science.', 'Your earlier Biology options no longer apply.', closeText(state)],
        scopes, action: { label: 'Compare options', route: 'registration' },
      }
    }
    return {
      personalised: true, title: acceptanceText(state, 'home.nextRegistrationTitle'), detail: acceptanceText(state, 'home.nextRegistration', { date: deadlineOf(state, 'registration-closes').date }),
      why: [closeText(state), 'Every other task waits on your schedule.', 'You have no holds blocking registration.'],
      scopes, action: { label: 'Compare options', route: 'registration' },
    }
  }
  return {
    personalised: true, title: acceptanceText(state, 'home.nextOwe', { date: deadlineOf(state, 'payment-due').date }), detail: 'Your schedule is saved. The balance is the last open item this term.',
    why: [acceptanceText(state, 'home.whyPay', { date: deadlineOf(state, 'payment-due').date }), 'A late balance can place a registration hold.'],
    scopes, action: { label: 'Ask what I owe', ask: 'What do I owe?' },
  }
}

/**
 * Decides what the assistant may say. It checks consent first, uses only the
 * fields each scope releases, and never changes a record: a program change
 * becomes a proposal that the advisor decides.
 */
const plainDate = (state, value) => plainOf(formattersFor(state).date(value, { dateStyle: 'long' }))

export const answerFor = (ctx, kind, utterance) => {
  const state = ctx.get()
  const at = ctx.nowIso()
  const scopes = REQUIRED_SCOPES[kind] || []
  const missing = scopes.filter((scope) => !state.consent[scope])
  if (missing.length && kind !== 'next') {
    return { answer: { kind: 'blocked', utterance, code: 'CONSENT_REQUIRED', missing, scopesUsed: [], at }, lastAI: null }
  }
  if (kind === 'next' && missing.length) {
    return {
      answer: { kind: 'generic', utterance, title: scheduleMessage(state, 'assistant.genericTitle'), lines: [scheduleMessage(state, 'assistant.genericHolds'), scheduleMessage(state, 'assistant.genericOptions'), scheduleMessage(state, 'assistant.genericDue')], note: scheduleMessage(state, 'assistant.genericNote'), scopesUsed: [], at },
      lastAI: { question: 'What should I do next?', ...minimizationFor([]) },
    }
  }
  if (kind === 'next' && state.acceptance) {
    // For a student with an offer the question is about the checklist: name the next step and say why, from the same journey as Home.
    const now = Date.parse(at), journey = journeyModel(state.acceptance, now), say = (id, values) => acceptanceText(state, id, values)
    if (journey && !journey.preview) {
      const next = journey.stops.find((stop) => stop.next)
      const due = next?.dueAt ? [say('assistant.journeyDue', { date: plainDate(state, next.dueAt) })] : []
      const lines = next
        ? [say('assistant.journeyNext', { step: say({ deposit: 'task.deposit', housing: 'task.housing', 'meal-plan': 'task.mealPlan', 'student-id': 'task.studentId', parking: 'task.parking', registration: 'task.registration', aid: 'task.aid' }[next.id], { deposit: plainOf(formattersFor(state).currency(state.acceptance.depositCents / 100)) }), why: say(`journey.why.${next.id}`) }), ...due, say('assistant.journeyProgress', { done: journey.done, total: journey.total })]
        : [say('assistant.journeyDone')]
      // The question only points at the step: focusing it opens its section, and the student confirms any action themselves.
      if (next && FOCUS_STOPS.includes(next.id)) ctx.set({ acceptanceUi: { ...state.acceptanceUi, focus: next.id } })
      return {
        answer: { kind: 'info', utterance, title: say('assistant.journeyTitle'), lines: [...lines, say('assistant.journeyNote')], action: { label: say('assistant.open'), route: 'registration' }, scopesUsed: scopes, at },
        lastAI: { question: utterance, ...minimizationFor(scopes) },
      }
    }
  }
  if (kind === 'program-change') {
    const existing = state.proposals.find((p) => p.subjectIsYou && p.kind === 'program-change' && p.status === 'pending')
    if (!existing && ctx.degraded()) {
      return { answer: { kind: 'blocked', utterance, code: 'LEDGER_INTEGRITY', missing: [], scopesUsed: [], at }, lastAI: null }
    }
    const proposal = existing || buildProgramChange({ at, id: ctx.newId('prop') })
    return {
      proposal: existing ? null : proposal,
      answer: { kind: 'proposal', utterance, title: existing ? 'You already have this request open' : 'I drafted a request for your advisor', lines: ['I cannot change your program myself. Your advisor decides.', `Graduation: ${proposal.impact.graduation}.`], proposalId: proposal.id, scopesUsed: scopes, at },
      lastAI: { question: utterance, ...minimizationFor(scopes) },
    }
  }
  if (kind === 'status') {
    // Where a request stands (8.30.4): read from the student's own requests only; it says who has it, when it is due and what happens next.
    return { answer: whereAnswer(state, utterance, scopes, at), lastAI: { question: utterance, ...minimizationFor(scopes) } }
  }
  if (kind === 'due') {
    // The same data as the Registration and important events widget and the Home notice.
    const clocked = { ...state, scheduleNow: at }, notices = state.acceptance ? dueNotices(state.acceptance, Date.parse(at)) : []
    return {
      answer: { kind: 'info', utterance, title: acceptanceText(state, 'assistant.dueTitle'), lines: dueLines(clocked, notices), ...(state.acceptance ? { action: { label: acceptanceText(state, 'assistant.open'), route: 'registration' } } : {}), scopesUsed: scopes, at },
      lastAI: { question: utterance, ...minimizationFor(scopes) },
    }
  }
  if (kind === 'where') {
    // Read from the same dorms reads as the Housing screen: your own room and how many roommates, never who they are or anyone else's room.
    const mine = assignmentOf(state), say = (id, values) => acceptanceText(state, id, values)
    const lines = mine.found ? [say('assistant.whereRoom', { building: mine.building, room: mine.roomId }), say('assistant.whereRoommates', { count: mine.roommates }), say('assistant.wherePrivate')] : [say('assistant.whereNone'), say('assistant.wherePrivate')]
    return {
      answer: { kind: 'info', utterance, title: say('assistant.whereTitle'), lines, action: { label: say('assistant.housingOpenScreen'), route: 'housing' }, scopesUsed: scopes, at },
      lastAI: { question: utterance, ...minimizationFor(scopes) },
    }
  }
  if (['offer', 'dorm', 'id', 'meal'].includes(kind)) {
    // The assistant only points at the screen: each of these is the student's own confirmed action, never done for them.
    const acc = state.acceptance, now = Date.parse(at), status = offerState(acc, now), deadline = acc ? plainDate(state, acc.deadline) : ''
    const say = (id, values) => acceptanceText(state, id, values)
    const task = (id) => tasksView(acc, now).find((item) => item.id === id)
    const accepted = status === 'accepted'
    const lines = {
      offer: !acc ? [say('assistant.noOffer')] : status === 'open' ? [say('assistant.offerOpen', { deadline }), say('assistant.confirmNote')] : [say(accepted ? 'assistant.offerAccepted' : 'assistant.offerClosed')],
      dorm: !accepted ? [say('assistant.housingNone')] : task('housing')?.status === 'completed' ? [say('assistant.housingDone'), say('assistant.housingNote')] : [say('assistant.housingOpen', { deadline }), say('assistant.housingNote')],
      id: !accepted ? [say('assistant.idNone')] : task('student-id')?.status === 'completed' ? [say('assistant.idDone'), say('assistant.idNote')] : [say('assistant.idOpen', { deadline }), say('assistant.idNote')],
      meal: !accepted ? [say('assistant.mealNone')] : task('meal-plan')?.status === 'completed' ? [say('assistant.mealDone', { plan: PLAN_NAMES[acc.mealPlan.planId] ?? '' }), say('assistant.mealNote')] : [say('assistant.mealOpen', { deadline }), say('assistant.mealNote')],
    }[kind]
    const title = say({ offer: 'offer.title', dorm: 'housing.title', id: 'id.title', meal: 'meal.title' }[kind])
    return {
      answer: { kind: 'info', utterance, title, lines, ...(acc ? { action: { label: say(kind === 'dorm' ? 'assistant.housingOpenScreen' : 'assistant.open'), route: kind === 'dorm' ? 'housing' : 'registration' } } : {}), scopesUsed: scopes, at },
      lastAI: { question: utterance, ...minimizationFor(scopes) },
    }
  }
  if (kind === 'schedule') {
    // The same data as the Schedule route: the enrolled classes and dated events for today, or the week when asked.
    const today = todayKey(state), week = asksForWeek(utterance)
    const lines = week
      ? weekDays(today, formattersFor(state).locale).map((day) => scheduleMessage(state, 'assistant.lineDay', { day: plainDayText(state, day), summary: dayLines(state, day).join('; ') || scheduleMessage(state, 'assistant.empty') }))
      : dayLines(state, today)
    return {
      answer: { kind: 'info', utterance, title: scheduleMessage(state, week ? 'assistant.weekTitle' : 'assistant.todayTitle'), lines: lines.length ? lines : [scheduleMessage(state, 'assistant.empty')], action: { label: scheduleMessage(state, 'assistant.open'), route: 'schedule' }, calendar: true, scopesUsed: scopes, at },
      lastAI: { question: utterance, ...minimizationFor(scopes) },
    }
  }
  if (kind === 'owe') {
    return {
      answer: { kind: 'info', utterance, title: `${FINANCE.balance} due ${FINANCE.due}`, lines: [FINANCE.aid], scopesUsed: scopes, at },
      lastAI: { question: utterance, ...minimizationFor(scopes) },
    }
  }
  if (kind === 'left') {
    return {
      answer: { kind: 'info', utterance, title: degreeFor(state).remainingLabel, lines: [degreeFor(state).program, `Finish: ${degreeFor(state).finish}.`], scopesUsed: scopes, at },
      lastAI: { question: utterance, ...minimizationFor(scopes) },
    }
  }
  const move = nextMoveFor(state)
  return {
    answer: { kind: 'info', utterance, title: move.title, lines: [move.detail], action: move.action, scopesUsed: move.scopes, at },
    lastAI: { question: utterance, ...minimizationFor(move.scopes) },
  }
}

/** The kind of answer each mobile card asks for. */
export const CARD_KINDS = Object.freeze({ 'next-class': 'schedule', offer: 'offer', balance: 'owe', decision: 'status', degree: 'left' })

/** The student assistant, as the module plugs it into the host. */
export const studentAssistant = {
  placeholder: 'Ask or tell me anything, e.g. “What do I owe?”',
  interpret,
  // `about` is the mobile card the question was asked from (8.2.8): the card names its subject, so the answer does not depend on the
  // words or the language of the question. It adds no authority: the same consent check and the same governed paths apply (G-037).
  ask(ctx, utterance, about) {
    const result = answerFor(ctx, CARD_KINDS[about?.card] ?? interpret(utterance), utterance)
    const patch = { answer: result.answer, lastAI: result.lastAI ?? ctx.get().lastAI }
    if (result.proposal) {
      Object.assign(patch, ctx.services.requests.propose(result.proposal), ctx.flash('Request sent to your advisor'))
    }
    return { ok: result.answer.kind !== 'blocked', code: result.answer.code, patch }
  },
}
