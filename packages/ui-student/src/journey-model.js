import { offerState, tasksView } from './acceptance-model.js'

/**
 * The accepted student's journey as pure data: one stop per thing to do, in the order that works best, each with a state.
 * The four stops with an owner (deposit, housing, meal plan, student ID) read the acceptance tasks, so this list and the
 * offer card never disagree. The other three are links to the area that finishes them and carry no state of their own.
 * Nothing here reads the DOM or the clock, and nothing completes a task: a stop only points.
 */
export const STOPS = Object.freeze([
  { id: 'deposit', owned: true, go: { kind: 'route', route: 'money' } },
  { id: 'housing', owned: true, go: { kind: 'route', route: 'housing' } },
  { id: 'meal-plan', owned: true, go: { kind: 'focus' } },
  { id: 'student-id', owned: true, go: { kind: 'focus' } },
  { id: 'parking', owned: false, go: { kind: 'ask' } },
  { id: 'registration', owned: false, go: { kind: 'route', route: 'registration' } },
  { id: 'aid', owned: false, go: { kind: 'route', route: 'money' } },
])
/** The stops whose work happens on Home, in the section a focus opens. */
export const FOCUS_STOPS = Object.freeze(STOPS.filter((stop) => stop.go.kind === 'focus').map((stop) => stop.id))

/** Started but not finished: a saved choice the owner has not yet confirmed. */
const started = (acc, id) => (id === 'housing' ? Boolean(acc.housing?.request) : id === 'meal-plan' ? Boolean(acc.mealPlan) : id === 'student-id' ? Boolean(acc.idCard) : false)

const stateOf = (acc, task) => {
  if (!task) return 'todo'
  if (task.status === 'completed') return 'done'
  if (task.status === 'overdue') return 'overdue'
  return started(acc, task.id) ? 'progress' : 'todo'
}

/**
 * The stops, the progress over the stops that are tracked, and which stop is next. Before an offer is accepted the stops
 * are a preview: ordered, with no state. After it, `next` is the first tracked stop not done.
 */
export const journeyModel = (acc, nowMs) => {
  const status = offerState(acc, nowMs)
  if (status !== 'accepted' && status !== 'open') return null
  const preview = status === 'open'
  const tasks = preview ? [] : tasksView(acc, nowMs)
  const stops = STOPS.map((stop) => {
    const task = tasks.find((item) => item.id === stop.id)
    return { id: stop.id, owned: stop.owned, go: stop.go, dueAt: task?.dueAt ?? null, state: preview ? 'preview' : stop.owned ? stateOf(acc, task) : 'todo', tracked: stop.owned }
  })
  const tracked = stops.filter((stop) => stop.tracked)
  const done = tracked.filter((stop) => stop.state === 'done').length
  const next = preview ? null : (tracked.find((stop) => stop.state !== 'done') ?? null)
  return { preview, stops: stops.map((stop) => ({ ...stop, next: stop.id === next?.id })), done, total: tracked.length, next: next?.id ?? null, allDone: !preview && done === tracked.length }
}

/** Which stop's work is open on Home: the one the student chose, else the next stop that has a section. */
export const focusOf = (model, ui) => {
  if (!model || model.preview) return null
  if (ui?.focus && FOCUS_STOPS.includes(ui.focus)) return ui.focus
  return model.stops.find((stop) => stop.next && FOCUS_STOPS.includes(stop.id))?.id ?? model.stops.find((stop) => FOCUS_STOPS.includes(stop.id) && stop.state !== 'done')?.id ?? null
}
