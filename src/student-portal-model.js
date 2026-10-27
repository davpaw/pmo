import { friendCourseSharingModel, friendCourseSharingChannelModel } from './portal-data-platform.js'
import { studentDomainModel } from './portal-data-core.js'
import {
  STORAGE_KEYS,
  STUDENT_PORTAL_CALENDAR_PHASE_OPTIONS,
  replaceTemplateTokens,
  getLocalizedStudentActionCopy,
} from './app-constants.js'
import { renderPillRow } from './render-helpers.js'

export const normalizeMonthDayToDayOfYear = (monthDay) => {
  const [monthText, dayText] = String(monthDay || '').split('-')
  const month = Number.parseInt(monthText || '', 10)
  const day = Number.parseInt(dayText || '', 10)

  if (Number.isNaN(month) || Number.isNaN(day) || month < 1 || month > 12 || day < 1 || day > 31) {
    return null
  }

  const date = new Date(2024, month - 1, day)
  const start = new Date(2024, 0, 1)
  const delta = date.getTime() - start.getTime()
  return Math.floor(delta / 86400000) + 1
}

export const detectAcademicCalendarPhase = (date = new Date(), windows = studentDomainModel.academicCalendarWindows) => {
  const dayOfYearStart = new Date(date.getFullYear(), 0, 1)
  const dayOfYear = Math.floor((date.getTime() - dayOfYearStart.getTime()) / 86400000) + 1

  if (Array.isArray(windows) && windows.length) {
    const matchedWindow = windows.find((window) => {
      const startDay = normalizeMonthDayToDayOfYear(window.start)
      const endDay = normalizeMonthDayToDayOfYear(window.end)

      if (!window.phase || startDay === null || endDay === null) {
        return false
      }

      if (startDay <= endDay) {
        return dayOfYear >= startDay && dayOfYear <= endDay
      }

      return dayOfYear >= startDay || dayOfYear <= endDay
    })

    if (matchedWindow && STUDENT_PORTAL_CALENDAR_PHASE_OPTIONS.some((option) => option.value === matchedWindow.phase)) {
      return matchedWindow.phase
    }
  }

  const month = date.getMonth() + 1
  if ([1, 2, 8, 9].includes(month)) return 'add_drop'
  if ([3, 4, 10, 11].includes(month)) return 'midterm'
  if ([5, 12].includes(month)) return 'finals'
  return 'break'
}

export const buildStudentSuccessRiskModel = (user = {}, portalState = {}) => {
  let score = 86
  const actionCopy = getLocalizedStudentActionCopy(portalState.language)
  const triggers = []

  const holdCount = Number(user.status?.activeHolds || 0)
  if (holdCount > 0) {
    score -= holdCount * 12
    triggers.push(replaceTemplateTokens(actionCopy.trigger_holds, {
      count: holdCount,
      suffix: holdCount === 1 ? '' : 's',
    }))
  }

  const severity = String(user.status?.holdSeverity || 'none')
  if (severity === 'high') {
    score -= 16
    triggers.push(actionCopy.trigger_hold_high)
  } else if (severity === 'medium') {
    score -= 9
  } else if (severity === 'low') {
    score -= 4
  }

  const openTasks = Number(user.status?.openTasks || 0)
  if (openTasks > 0) {
    score -= Math.min(openTasks * 3, 18)
    triggers.push(replaceTemplateTokens(actionCopy.trigger_open_tasks, {
      count: openTasks,
    }))
  }

  const waitlistOffers = Number(user.status?.waitlistOffers || 0)
  if (waitlistOffers > 0) {
    score -= Math.min(waitlistOffers * 5, 12)
    const expiryHours = Number(user.status?.waitlistExpiryHours)
    if (!Number.isNaN(expiryHours) && expiryHours <= 6) {
      score -= 8
      triggers.push(replaceTemplateTokens(actionCopy.trigger_waitlist_expiry, {
        hours: expiryHours,
        suffix: expiryHours === 1 ? '' : 's',
      }))
    }
  }

  const aidState = String(user.status?.financialAid || '').toLowerCase()
  if (aidState.includes('pending') || aidState.includes('review')) {
    score -= 8
    triggers.push(actionCopy.trigger_financial_aid)
  }

  if (portalState.timeContext === 'late_night') {
    score -= 4
  }

  const supportCount = Array.isArray(portalState.supportContexts) ? portalState.supportContexts.length : 0
  if (supportCount >= 2) {
    score -= 4
  }

  const clampedScore = Math.max(0, Math.min(100, Math.round(score)))
  let level = 'stable'
  if (clampedScore < 50) {
    level = 'high-risk'
  } else if (clampedScore < 70) {
    level = 'watch'
  }

  const escalationPlan = level === 'high-risk'
    ? [actionCopy.escalation_high_1, actionCopy.escalation_high_2]
    : level === 'watch'
    ? [actionCopy.escalation_watch_1, actionCopy.escalation_watch_2]
    : [actionCopy.escalation_stable_1, actionCopy.escalation_stable_2]

  return {
    score: clampedScore,
    level,
    triggers,
    escalationPlan,
  }
}

export const getFriendShareState = () => {
  try {
    return JSON.parse(window.localStorage.getItem(STORAGE_KEYS.friendShare) || '{}')
  } catch {
    return {}
  }
}

export const saveFriendShareState = (nextState) => {
  window.localStorage.setItem(STORAGE_KEYS.friendShare, JSON.stringify(nextState))
}

export const getFriendAiState = () => {
  try {
    return JSON.parse(window.localStorage.getItem(STORAGE_KEYS.friendAi) || '{}')
  } catch {
    return {}
  }
}

export const saveFriendAiState = (nextState) => {
  window.localStorage.setItem(STORAGE_KEYS.friendAi, JSON.stringify(nextState))
}

export const getFriendShareLog = () => {
  try {
    return JSON.parse(window.localStorage.getItem(STORAGE_KEYS.friendShareLog) || '[]')
  } catch {
    return []
  }
}

export const saveFriendShareLog = (nextEntries) => {
  window.localStorage.setItem(STORAGE_KEYS.friendShareLog, JSON.stringify(nextEntries))
}

export const logFriendShareStatus = (status, context = {}) => {
  const entry = {
    status,
    timestamp: new Date().toISOString(),
    ...context,
  }
  const log = [entry, ...getFriendShareLog()].slice(0, 20)
  saveFriendShareLog(log)
  console.info(`[friend-share] ${status}`, entry)
}

export const getFriendCourseAnswer = (user) => {
  const question = getFriendAiState().question || 'Which classes are my friends taking?'
  const confirmedMembers = friendCourseSharingModel.friendGroups
    .flatMap((group) => group.members.filter((member) => member.consent === 'SMS confirmed' && member.overlap))

  if (!confirmedMembers.length) {
    return 'No confirmed peer overlaps are visible yet. Request a friend confirmation by SMS to compare your schedule and find shared courses.'
  }

  const sections = confirmedMembers
    .map((member) => `${member.name} is in ${member.classes.join(', ')}`)
    .join('; ')

  return `Based on your confirmed friend groups, ${question.toLowerCase()} Your current overlap is strongest with ${sections}. That makes it easy to coordinate on ${confirmedMembers[0].classes[0]} and ${confirmedMembers[0].classes[1]} before registration.`
}

export const PEER_CALENDAR_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']
export const PEER_CALENDAR_SLOTS = ['9:00 AM', '10:00 AM', '11:00 AM', '1:00 PM', '2:00 PM', '3:00 PM']

export const buildPeerCourseOverlayModel = () => {
  const meetingPatterns = friendCourseSharingModel.courseMeetingPatterns || {}
  const mySchedule = friendCourseSharingModel.mySchedule || []
  const entries = []
  const groups = friendCourseSharingModel.friendGroups || []
  const confirmedByGroup = groups.map((group) => ({
    ...group,
    confirmedMembers: group.members.filter((member) => member.consent === 'SMS confirmed'),
  }))

  mySchedule.forEach((course) => {
    const pattern = meetingPatterns[course.code]
    if (!pattern) return
    pattern.days.forEach((day) => {
      entries.push({
        day,
        slot: pattern.slot,
        course: course.code,
        owner: 'You',
        group: 'Your schedule',
      })
    })
  })

  confirmedByGroup.forEach((group) => {
    group.confirmedMembers.forEach((member) => {
      member.classes.forEach((courseCode) => {
        const pattern = meetingPatterns[courseCode]
        if (!pattern) return
        pattern.days.forEach((day) => {
          entries.push({
            day,
            slot: pattern.slot,
            course: courseCode,
            owner: member.name,
            group: group.name,
          })
        })
      })
    })
  })

  const mySet = new Set(mySchedule.map((course) => course.code))
  const vennGroups = confirmedByGroup.slice(0, 2)
  const groupA = vennGroups[0]
  const groupB = vennGroups[1]

  const groupCourseSet = (group) => new Set(
    (group?.confirmedMembers || []).flatMap((member) => member.classes),
  )

  const setA = groupCourseSet(groupA)
  const setB = groupCourseSet(groupB)
  const intersect = (left, right) => [...left].filter((item) => right.has(item))

  const myAndA = intersect(mySet, setA)
  const myAndB = intersect(mySet, setB)
  const aAndB = intersect(setA, setB)
  const allThree = myAndA.filter((course) => setB.has(course))

  return {
    entries,
    mySet,
    groupA,
    groupB,
    setA,
    setB,
    myAndA,
    myAndB,
    aAndB,
    allThree,
  }
}

export const renderPeerScheduleCalendar = (overlayModel) => {
  const cellMap = overlayModel.entries.reduce((map, entry) => {
    const key = `${entry.day}__${entry.slot}`
    map[key] = map[key] || []
    map[key].push(entry)
    return map
  }, {})

  const headerHtml = PEER_CALENDAR_DAYS
    .map((day) => `<span class="peer-calendar-day">${day}</span>`)
    .join('')

  const bodyHtml = PEER_CALENDAR_SLOTS
    .map((slot) => {
      const dayCellsHtml = PEER_CALENDAR_DAYS
        .map((day) => {
          const entries = cellMap[`${day}__${slot}`] || []
          const itemsHtml = entries.length
            ? entries
              .map((entry) => `<span class="peer-calendar-chip ${entry.owner === 'You' ? 'self' : 'peer'}">${entry.owner} · ${entry.course}</span>`)
              .join('')
            : '<span class="peer-calendar-empty">No overlap</span>'

          return `<div class="peer-calendar-cell">${itemsHtml}</div>`
        })
        .join('')

      return `
        <div class="peer-calendar-row">
          <span class="peer-calendar-time">${slot}</span>
          ${dayCellsHtml}
        </div>
      `
    })
    .join('')

  return `
    <div class="peer-calendar-grid">
      <div class="peer-calendar-header">
        <span class="peer-calendar-time">Time</span>
        ${headerHtml}
      </div>
      ${bodyHtml}
    </div>
  `
}

export const renderPeerScheduleVenn = (overlayModel) => {
  const labelA = overlayModel.groupA?.name || 'Group A'
  const labelB = overlayModel.groupB?.name || 'Group B'

  return `
    <div class="peer-venn-panel">
      <div class="peer-venn-stage">
        <div class="peer-venn-circle mine">
          <strong>You</strong>
          <span>${overlayModel.mySet.size} courses</span>
        </div>
        <div class="peer-venn-circle group-a">
          <strong>${labelA}</strong>
          <span>${overlayModel.setA.size} courses</span>
        </div>
        <div class="peer-venn-circle group-b">
          <strong>${labelB}</strong>
          <span>${overlayModel.setB.size} courses</span>
        </div>
        <div class="peer-venn-core">
          <strong>${overlayModel.allThree.length}</strong>
          <span>shared by all</span>
        </div>
      </div>
      <div class="peer-venn-summary-grid">
        <article class="catalog-card">
          <h4>You ∩ ${labelA}</h4>
          ${renderPillRow(overlayModel.myAndA.length ? overlayModel.myAndA : ['No shared courses'])}
        </article>
        <article class="catalog-card">
          <h4>You ∩ ${labelB}</h4>
          ${renderPillRow(overlayModel.myAndB.length ? overlayModel.myAndB : ['No shared courses'])}
        </article>
        <article class="catalog-card">
          <h4>${labelA} ∩ ${labelB}</h4>
          ${renderPillRow(overlayModel.aAndB.length ? overlayModel.aAndB : ['No shared courses'])}
        </article>
      </div>
    </div>
  `
}

export const buildFriendShareChannelPayload = ({ targetName, phone, code, status = 'sent' }) => ({
  ...friendCourseSharingChannelModel.examplePayload,
  status,
  recipient: phone,
  target: targetName,
  code,
  purpose: `One-time consent for peer course visibility with ${targetName}`,
  channelSystem: friendCourseSharingChannelModel.channelSystem,
})
