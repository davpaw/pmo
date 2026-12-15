import { DEMAND_RANGE, TERM, baselineView, scheduleData } from './data.js'

/**
 * The numbers behind the Scenario screen: the current schedule and the what-if side by side with the difference, the sections the
 * what-if affects, a proposed room for each section that loses its own, and the sentence reader that fills a draft. Nothing here
 * changes a record; the proposals are text for the scheduler to act on in the scheduling system.
 */
export const METRICS = Object.freeze(['sections', 'unassigned', 'hard', 'seatsShort', 'seatUse'])

/** One row per measure: the current value, the what-if value and the difference (percent rows differ in percentage points). */
export const compare = (baseline, what) => [
  { id: 'sections', base: baseline.sections, what: what.sections, diff: what.sections - baseline.sections },
  { id: 'unassigned', base: baseline.unassigned, what: what.unassigned, diff: what.unassigned - baseline.unassigned, basePct: baseline.unassignedPct, whatPct: what.unassignedPct, diffPct: Math.round((what.unassignedPct - baseline.unassignedPct) * 10) / 10 },
  { id: 'hard', base: baseline.hardViolations, what: what.hardViolations, diff: what.hardViolations - baseline.hardViolations },
  { id: 'seatsShort', base: baseline.seatsShort, what: what.seatsShort, diff: what.seatsShort - baseline.seatsShort },
  { id: 'seatUse', base: baseline.seatUtilisationPct, what: what.seatUtilisationPct, diff: Math.round((what.seatUtilisationPct - baseline.seatUtilisationPct) * 10) / 10, percent: true },
]

/** Sections that lose their room because of the what-if, as the schedule returns them (counts are exact, the list is capped). */
export const newlyUnassigned = (baseline, what) => {
  const before = new Set((baseline.unassignedSections ?? []).map((item) => item.id))
  return (what.unassignedSections ?? []).filter((item) => !before.has(item.id))
}

const liveSections = () => scheduleData().tables.sections.filter((item) => item.term === TERM && item.status !== 'cancelled')

/** Sections whose enrolment, at the what-if demand, no longer fits their capacity and did fit before. Demonstration data only. */
export const newlyShort = (demandPct) => {
  const need = (item, pct) => Math.ceil(item.enrolled * (pct / 100))
  const found = liveSections().filter((item) => need(item, demandPct) > item.capacity && need(item, 100) <= item.capacity)
    .map((item) => ({ id: item.id, courseId: item.courseId, short: need(item, demandPct) - item.capacity }))
    .sort((a, b) => b.short - a.short || a.id.localeCompare(b.id))
  return { total: found.length, shown: found.slice(0, 8) }
}

const meets = (a, b) => a.meeting && b.meeting && a.meeting.days.some((day) => b.meeting.days.includes(day)) && a.meeting.start < b.meeting.end && b.meeting.start < a.meeting.end

/** A room the section could move to: enough seats, not out of service, and free when it meets. The smallest room that fits. */
export const moveProposal = (sectionId, outRooms) => {
  const all = liveSections(), section = all.find((item) => item.id === sectionId)
  if (!section) return null
  const out = new Set(outRooms), need = Math.max(section.capacity, section.enrolled)
  const free = scheduleData().rooms().filter((room) => !out.has(room.id) && room.capacity >= need && !all.some((other) => other.id !== section.id && other.roomId === room.id && meets(section, other)))
  const best = free.sort((a, b) => a.capacity - b.capacity || a.id.localeCompare(b.id))[0]
  return best ? { sectionId: section.id, courseId: section.courseId, room: best.id, building: best.building, capacity: best.capacity } : { sectionId: section.id, courseId: section.courseId, room: null }
}

const NUMBER_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, un: 1, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10 }
const UP = /\b(higher|more|greater|above|up|increases?|rises?|rise|mayor(?:es)?|m[aá]s|alta|aumenta\w*|sube\w*|suba)\b/i
const DOWN = /\b(lower|less|fewer|below|down|decreases?|drops?|menor(?:es)?|menos|baja\w*|reduc\w*|disminuy\w*)\b/i
const escapeRe = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/**
 * Reads one sentence in English or Spanish for the two assumptions the screen has: demand ("demand is 5% higher") and rooms out of
 * service (room codes, or a building and how many of its rooms). It fills a draft and says what it understood; it applies nothing.
 */
export const readSentence = (text, rooms) => {
  const result = { rooms: [], understood: [], demandRejected: false }
  const percent = /(\d+(?:[.,]\d+)?)\s*%/.exec(text)
  if (percent) {
    const amount = Number(percent[1].replace(',', '.')), after = text.slice(percent.index + percent[0].length, percent.index + percent[0].length + 24), before = text.slice(Math.max(0, percent.index - 24), percent.index)
    const direction = (DOWN.test(after) && 'down') || (UP.test(after) && 'up') || (DOWN.test(before) && 'down') || (UP.test(before) && 'up') || null
    const demandPct = Math.round(direction === 'down' ? 100 - amount : direction === 'up' ? 100 + amount : amount)
    if (demandPct >= DEMAND_RANGE.min && demandPct <= DEMAND_RANGE.max) { result.demandPct = demandPct; result.understood.push('demand') } else result.demandRejected = true
  }
  const picked = []
  for (const room of rooms) if (new RegExp(`(^|[^A-Za-z0-9-])${escapeRe(room.id)}($|[^A-Za-z0-9-])`, 'i').test(text)) picked.push(room.id)
  const count = /(\d+|\b(?:one|two|three|four|five|six|seven|eight|nine|ten|un|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)\b)\s+(?:rooms?|aulas?|salones|sal[oó]n|salas?)/i.exec(text)
  const wanted = count ? (Number(count[1]) || NUMBER_WORDS[count[1].toLowerCase()] || null) : null
  for (const building of [...new Set(rooms.map((room) => room.building))]) {
    const first = building.split(' ')[0]
    const named = text.toLowerCase().includes(building.toLowerCase()) || (first.length >= 4 && new RegExp(`\\b${escapeRe(first)}\\b`, 'i').test(text))
    if (!named) continue
    const inBuilding = rooms.filter((room) => room.building === building).map((room) => room.id).sort().filter((id) => !picked.includes(id))
    picked.push(...(wanted ? inBuilding.slice(0, wanted) : inBuilding))
  }
  result.rooms = [...new Set(picked)]
  if (result.rooms.length) result.understood.push('rooms')
  return result
}

export { baselineView }
