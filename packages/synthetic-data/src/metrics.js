/** Shared academic arithmetic, used by the generator and by services so both agree. */

/** Credits attempted and earned, grade point average, and pace (earned over attempted). */
export const standingOf = (transcriptRows) => {
  const graded = transcriptRows.filter((row) => row.points !== null)
  const gradedCredits = graded.reduce((sum, row) => sum + row.credits, 0)
  const attempted = transcriptRows.reduce((sum, row) => sum + row.credits, 0)
  const earned = transcriptRows.filter((row) => row.grade !== 'F' && row.grade !== 'W').reduce((sum, row) => sum + row.credits, 0)
  const gpa = gradedCredits ? Math.round(graded.reduce((sum, row) => sum + row.points * row.credits, 0) / gradedCredits * 100) / 100 : null
  const pace = attempted ? Math.round(earned / attempted * 1000) / 10 : null
  return { attempted, earned, gpa, pace }
}

export const classStanding = (earnedCredits) => earnedCredits >= 90 ? 'Senior' : earnedCredits >= 60 ? 'Junior' : earnedCredits >= 30 ? 'Sophomore' : 'Freshman'

export const dollars = (cents) => `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`

export const percent = (part, whole) => (whole ? Math.round(part / whole * 1000) / 10 : 0)
