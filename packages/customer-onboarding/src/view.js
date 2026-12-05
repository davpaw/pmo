import { WORKING_DAY_MINUTES, formatMinutes } from './plan.js'

const OWNER_LABEL = Object.freeze({ automated: 'Automatic', ai: 'AI proposes', human: 'College staff', customer: 'College (outside the platform)' })
const SUPPORT_LABEL = Object.freeze({ ready: 'Tool ready', manual: 'Tool ready, a person runs it', gap: 'Not built yet' })

/** The plan as display strings, so a screen renders it without knowing minutes, owners or support codes. */
export const planToView = (plan) => {
  const critical = new Set(plan.criticalPath)
  const { totals } = plan
  return {
    lifecycle: (plan.data?.lifecycle || []).map(item => ({ id: item.id, owner: item.owner, source: item.source, note: item.note, privacy: item.privacy })),
    summary: {
      typical: formatMinutes(totals.elapsed.typical),
      best: formatMinutes(totals.elapsed.min),
      worst: formatMinutes(totals.elapsed.max),
      attention: formatMinutes(totals.attention),
      approvals: totals.gates,
      steps: totals.steps,
      gaps: totals.support.gap,
      note: `Planning estimates in working time (a day is ${WORKING_DAY_MINUTES / 60} hours), not measurements.`,
    },
    phases: plan.phases.map((phase, index) => {
      const inPhase = plan.steps.filter((item) => item.phase === phase.id)
      if (!inPhase.length) return null
      const start = Math.min(...inPhase.map((item) => plan.schedule[item.id].start))
      const end = Math.max(...inPhase.map((item) => plan.schedule[item.id].end))
      return {
        id: phase.id,
        number: index + 1,
        title: phase.title,
        window: `${formatMinutes(start)} to ${formatMinutes(end)}`,
        steps: inPhase.map((item) => ({
          id: item.id,
          title: item.title,
          owner: item.owner,
          ownerLabel: OWNER_LABEL[item.owner],
          time: formatMinutes(item.minutes.typical),
          range: `${formatMinutes(item.minutes.min)} to ${formatMinutes(item.minutes.max)}`,
          tool: item.tool,
          how: item.how,
          approval: item.gate,
          critical: critical.has(item.id),
          support: item.support,
          supportLabel: SUPPORT_LABEL[item.support],
          gap: item.gap,
        })),
      }
    }).filter(Boolean),
  }
}
