/**
 * Registration's decision surfaces are composed here so the application shell
 * only supplies the current person, their saved preferences, and catalog data.
 * Each surface remains independently testable and usable by another host.
 */

import { renderRegistrationStudio } from './registration-studio.js'
import { renderRegistrationRequestBoard } from './registration-request-board.js'
import { bindClassScheduleStudio, renderClassScheduleStudio } from './class-schedule-studio.js'

export const renderRegistrationDecisionStudios = ({
  user,
  scheduleOptions,
  courses,
  escapeHtml,
}) => {
  const preferences = user.schedulePreferences || {}

  return [
    renderRegistrationStudio({ scheduleOptions, preferences, user, escapeHtml }),
    renderClassScheduleStudio({ user, escapeHtml }),
    renderRegistrationRequestBoard({ user, courses, preferences, escapeHtml }),
  ].join('')
}

export const bindRegistrationDecisionStudios = (renderApp) => {
  bindClassScheduleStudio(renderApp)
}
