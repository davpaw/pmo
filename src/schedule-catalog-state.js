import { applyStudentOverride } from '@highered/demo-state'
import { sampleUsers, sampleUser } from './portal-data-core.js'
import { TIME_WINDOW_OPTIONS } from './app-constants.js'
import {
  activeScenarioId,
  schedulePreferenceOverrides,
  scheduleEditOverrides,
  setSchedulePreferenceOverrides,
  setScheduleEditOverrides,
  writeSchedulePreferenceOverrides,
  writeScheduleEditOverrides,
} from './app-state.js'

export const getUserById = (userId) => {
  return sampleUsers.find((user) => user.id === userId) || sampleUser
}

export const mergeUserSchedulePreferences = (user) => {
  const override = schedulePreferenceOverrides[user.id]

  if (!override) {
    return user
  }

  return {
    ...user,
    schedulePreferences: {
      ...(user.schedulePreferences || {}),
      ...override,
    },
  }
}

export const mergeUserScheduleEdits = (user) => {
  const override = scheduleEditOverrides[user.id]

  if (!override) {
    return user
  }

  return {
    ...user,
    scheduleEdits: {
      ...(user.scheduleEdits || {}),
      ...override,
    },
  }
}

export const getBaseSchedulePreferences = (userId) => {
  return getUserById(userId).schedulePreferences || {}
}

export const getTimeOptionIndex = (value) => {
  const index = TIME_WINDOW_OPTIONS.indexOf(value)
  return index === -1 ? 0 : index
}

export const normalizeSchedulePreferences = (schedulePreferences = {}) => {
  const earliestClassTime = schedulePreferences.earliestClassTime || '10:00 AM'
  const latestClassTime = schedulePreferences.latestClassTime || '6:00 PM'
  const earliestIndex = getTimeOptionIndex(earliestClassTime)
  const latestIndex = getTimeOptionIndex(latestClassTime)
  const normalizedStart = earliestIndex <= latestIndex ? earliestClassTime : latestClassTime
  const normalizedEnd = latestIndex >= earliestIndex ? latestClassTime : earliestClassTime

  return {
    ...schedulePreferences,
    earliestClassTime: normalizedStart,
    latestClassTime: normalizedEnd,
  }
}

export const saveSchedulePreferenceOverride = (userId, nextSchedulePreferences) => {
  setSchedulePreferenceOverrides({
    ...schedulePreferenceOverrides,
    [userId]: normalizeSchedulePreferences(nextSchedulePreferences),
  })
  writeSchedulePreferenceOverrides()
}

export const resetSchedulePreferenceOverride = (userId) => {
  setSchedulePreferenceOverrides(Object.fromEntries(
    Object.entries(schedulePreferenceOverrides).filter(([key]) => key !== userId),
  ))
  writeSchedulePreferenceOverrides()
}

export const saveScheduleEditOverride = (userId, nextScheduleEdits) => {
  setScheduleEditOverrides({
    ...scheduleEditOverrides,
    [userId]: nextScheduleEdits,
  })
  writeScheduleEditOverrides()
}

export const resetScheduleEditOverride = (userId) => {
  setScheduleEditOverrides(Object.fromEntries(
    Object.entries(scheduleEditOverrides).filter(([key]) => key !== userId),
  ))
  writeScheduleEditOverrides()
}

export const getActiveUser = () => {
  // applyStudentOverride merges @highered/demo-state last, so a stage advanced
  // on any surface is reflected here. The lifecycle stage is still derived by
  // the contract from these flags — nothing stores a stage.
  return applyStudentOverride(
    mergeUserScheduleEdits(mergeUserSchedulePreferences(getUserById(activeScenarioId)))
  )
}
