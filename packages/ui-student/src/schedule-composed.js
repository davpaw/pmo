import { html } from '@highered/shared-ui'
import { generatedOf, registrationOf } from './registration-model.js'
import { registrationUiOf, confirmDemo } from './registration-view.js'
import { SCHEDULE_UNIT, confirmServer, noticeServer } from './registration-server-view.js'
import { accountPreferencesResource } from './preferences-view.js'
import { scheduleGroupFor, selectedOptionFor } from './data.js'
import { clockText, formattersFor, itemsOn, plainDayText, shownDay, timeRange, weekDays } from './schedule-model.js'
import { scheduleModel } from './schedule-view.js'
import { SAMPLE_PLANS, renderAdvisorCard, renderMySchedule, renderPlanCards } from './schedule-plans.js'

/**
 * The Schedule screen composed (8.27.60): the advisor card, My schedule (a class list, or the calendar that was here before), the
 * alternatives and the roles line. Demonstration: the classes and the three alternatives are labelled sample data. Connected: the
 * classes are the college's schedule read and the alternatives are the options the server built; a figure it did not send is not shown.
 */
const viewOf = (state) => (registrationUiOf(state).classView === 'calendar' ? 'calendar' : 'list')
const WEEKDAYS = ['Su', 'M', 'Tu', 'W', 'Th', 'F', 'Sa']
const consentOf = (state) => {
  const held = state.resources?.[accountPreferencesResource.id]
  if (!held || held.status !== 'loaded') return null
  return (held.data?.data ?? held.data)?.kept === true
}

export const renderScheduleDemo = (state, calendar) => {
  const key = shownDay(state), seen = new Set(), classes = []
  for (const day of weekDays(key, formattersFor(state).locale)) for (const item of itemsOn(state, day).filter((entry) => entry.kind === 'class')) {
    if (seen.has(item.title)) continue
    seen.add(item.title); classes.push({ code: item.title.split(' · ')[0], time: `${plainDayText(state, day, { weekday: 'short' })} ${timeRange(state, item)}` })
  }
  const group = scheduleGroupFor(state), selected = selectedOptionFor(state), ui = registrationUiOf(state)
  return html`<div class="stack" data-schedule-screen="demo">
    <header><h1>${calendar.title}</h1></header>
    ${renderAdvisorCard(state, { context: null })}
    ${renderMySchedule(state, { classes: classes.length ? classes : SAMPLE_PLANS.classes, primary: Boolean(selected), view: viewOf(state), calendar: calendar.body })}
    ${confirmDemo(state, group, ui.pending)}
    ${renderPlanCards(state, { options: SAMPLE_PLANS.options, primaryId: selected ?? null, prototype: true })}
  </div>`
}

export const renderScheduleConnected = (state, data, calendar) => {
  const registration = registrationOf(state), generated = generatedOf(state, registration), ui = registrationUiOf(state)
  const model = scheduleModel(data), { locale } = formattersFor(state)
  const classes = model.meetings.map((item) => {
    const days = (Array.isArray(item.days) ? item.days : []).filter((token) => WEEKDAYS.includes(token)).join('/')
    return { code: item.courseId ?? '', time: days && item.start ? `${days} ${clockText(item.start, locale)}` : null }
  })
  const options = generated?.status === 'generated' ? generated.options : []
  const heldOptions = options.map((option) => ({ ...option, strategy: option.strategy ?? null }))
  return html`<div class="stack" data-schedule-screen="connected">
    ${renderAdvisorCard(state, { context: consentOf(state) })}
    ${renderMySchedule(state, { classes, primary: Boolean(ui.sent), view: viewOf(state), calendar })}
    ${noticeServer(state, ui)}
    ${registration && ui.pending ? confirmServer(state, registration, heldOptions, model, ui.pending) : ''}
    ${generated ? renderPlanCards(state, { options: heldOptions, primaryId: ui.sent ?? null, withheld: generated.withheld }) : ''}
  </div>`
}
