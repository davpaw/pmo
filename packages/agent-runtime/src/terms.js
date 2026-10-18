/**
 * A small academic calendar for planning: two terms a year. Placeholder dates
 * until the institution's calendar is a governed source; ids match the portal's
 * term ids (`2027-spring`).
 */
const SEASONS = [
  { name: 'Spring', id: 'spring', starts: [1, 12], ends: [5, 31] },
  { name: 'Fall', id: 'fall', starts: [8, 25], ends: [12, 15] },
]

const iso = (year, [month, day]) => `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`

/** The next `count` terms that start after `now`; a term already under way is not plannable. */
export const upcomingTerms = ({ now, count }) => {
  const day = String(now).slice(0, 10)
  const firstYear = Number(day.slice(0, 4))
  const terms = []
  for (let year = firstYear; terms.length < count; year += 1) {
    for (const season of SEASONS) {
      const startsOn = iso(year, season.starts)
      if (startsOn > day && terms.length < count) {
        terms.push({ id: `${year}-${season.id}`, label: `${season.name} ${year}`, startsOn, endsOn: iso(year, season.ends) })
      }
    }
  }
  return terms
}

/**
 * How many terms the remaining credits take at a given load, and whether the
 * last one ends by the deadline. This is arithmetic, not a forecast: it
 * assumes the student can take that load every term.
 */
export const projectGraduation = ({ now, remainingCredits, creditsPerTerm, deadline = null }) => {
  const load = Math.max(1, Number(creditsPerTerm) || 15)
  const termsNeeded = Math.ceil(Math.max(0, remainingCredits) / load)
  const terms = upcomingTerms({ now, count: Math.max(termsNeeded, 1) + 6 })
  const planned = terms.slice(0, termsNeeded)
  const graduationTerm = planned.at(-1) || null
  const meetsDeadline = deadline ? !graduationTerm || graduationTerm.endsOn <= String(deadline).slice(0, 10) : true
  const termsBeforeDeadline = deadline ? terms.filter((term) => term.endsOn <= String(deadline).slice(0, 10)).length : null
  return {
    creditsPerTerm: load,
    termsNeeded,
    terms: planned,
    graduationTerm,
    meetsDeadline,
    slackTerms: termsBeforeDeadline === null ? null : termsBeforeDeadline - termsNeeded,
  }
}
