import { forecastCohort } from './forecast.js'
import { withAddedSeats } from './supply.js'

/**
 * Capacity interventions: which sections to open so students who are late only
 * because of seats can make their deadline.
 *
 * Candidates are ranked by students blocked per section opened, discounted by
 * what calibration says earlier recommendations of this kind actually
 * delivered. Because one student is often short of several courses at once,
 * the effect of a single section can be zero while the set rescues everyone;
 * `cumulative` shows the result after each prefix so an approver sees that.
 */

export const INTERVENTION_KIND = 'open_section'

export const recommendInterventions = ({ forecast, cohort, supply, sectionSeats = () => 30, calibration = null, courseCredits, now = forecast.asOf } = {}) => {
  const factor = calibration ? calibration.factor(INTERVENTION_KIND) : 1
  const candidates = forecast.summary.byCourse.map((entry) => {
    const seatsPerSection = Math.max(1, sectionSeats(entry.courseId))
    const sectionsToOpen = Math.max(1, Math.ceil(entry.studentsBlocked / seatsPerSection))
    const benefit = Number((entry.studentsBlocked * factor).toFixed(3))
    return {
      id: `${INTERVENTION_KIND}:${entry.courseId}:${entry.termId}`,
      kind: INTERVENTION_KIND,
      courseId: entry.courseId,
      termId: entry.termId,
      sectionsToOpen,
      seatsPerSection,
      seatsAdded: sectionsToOpen * seatsPerSection,
      studentsBlocked: entry.studentsBlocked,
      benefit,
      score: Number((benefit / sectionsToOpen).toFixed(3)),
    }
  }).sort((left, right) => right.score - left.score || left.termId.localeCompare(right.termId) || left.courseId.localeCompare(right.courseId))
    .map((item, index) => ({ ...item, rank: index + 1 }))

  const additions = []
  const cumulative = candidates.map((candidate) => {
    additions.push({ courseId: candidate.courseId, termId: candidate.termId, seats: candidate.seatsAdded })
    const after = forecastCohort({ cohort, supply: withAddedSeats(supply, additions), now, courseCredits })
    return { through: candidate.id, rank: candidate.rank, atRisk: after.summary.atRisk, onTrack: after.summary.onTrack }
  })
  const atRiskAfter = cumulative.at(-1)?.atRisk ?? forecast.summary.atRisk

  return {
    calibrationFactor: factor,
    interventions: candidates,
    cumulative,
    resolved: {
      atRiskBefore: forecast.summary.atRisk,
      atRiskAfter,
      rescued: forecast.summary.atRisk - atRiskAfter,
    },
  }
}
