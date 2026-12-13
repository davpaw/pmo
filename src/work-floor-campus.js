/**
 * Where-is answers for the Work Floor (step 8.78.8): my next class, a class by code, a building or office, and a friend.
 * Built from what the interactive demo already holds: the campus visualizer's buildings and coordinates (campus-map-model.js),
 * the student's schedule and meeting patterns, and the friend sharing rules (friendCourseSharingModel: opt-in, one-to-one, one-time
 * SMS confirmation, revocable). Fixture data only. The registry has no wayfinding unit, so these are Proposed, not registered.
 */
import { friendCourseSharingModel } from './portal-data-platform.js'

/** The fixed demo clock: Tuesday, 12:20 PM. Answers never read the real time. */
export const FLOOR_NOW = Object.freeze({ day: 'Tue', minutes: 12 * 60 + 20, label: 'Tuesday 12:20 PM' })
/** Where the demo student stands for directions. */
export const YOU_ARE_HERE = Object.freeze({ name: 'Cathedral of Learning', x: 50, y: 44 })

/** x and y are percentages on the 100 by 100 map. The first eight match the campus visualizer's people and incidents. */
export const BUILDINGS = Object.freeze([
  { name: 'Hillman Library', x: 68, y: 30, zone: 'Oakland Core', address: '3960 Forbes Avenue', hours: 'Open 8:00 AM to 10:00 PM today' },
  { name: 'Admissions Center', x: 38, y: 28, zone: 'Oakland West', address: '4227 Fifth Avenue', hours: 'Open 9:00 AM to 5:00 PM' },
  { name: 'Student Union', x: 52, y: 62, zone: 'South Oakland', address: '4200 Fifth Avenue', hours: 'Open 7:00 AM to 11:00 PM' },
  { name: 'Sennott Square', x: 75, y: 64, zone: 'Academic District', address: '210 South Bouquet Street', hours: 'Open 7:00 AM to 10:00 PM' },
  { name: 'Posvar Hall', x: 82, y: 48, zone: 'Oakland East', address: '230 South Bouquet Street', hours: 'Open 7:00 AM to 10:00 PM' },
  { name: 'Cathedral of Learning', x: 50, y: 44, zone: 'Oakland Core', address: '4200 Fifth Avenue', hours: 'Open 7:00 AM to 10:00 PM' },
  { name: 'Biomedical Science Tower', x: 88, y: 24, zone: 'Oakland East', address: '200 Lothrop Street', hours: 'Open 7:00 AM to 9:00 PM' },
  { name: 'Petersen Event Center', x: 58, y: 82, zone: 'South Oakland', address: '3719 Terrace Street', hours: 'Open for events' },
  { name: 'Schenley Hall', x: 30, y: 56, zone: 'Oakland West', address: '4100 Forbes Avenue', hours: 'Open 8:00 AM to 8:00 PM' },
  { name: 'Victoria Hall', x: 24, y: 40, zone: 'Oakland West', address: '3500 Victoria Street', hours: 'Open 7:00 AM to 9:00 PM' },
  { name: 'Langley Lab', x: 62, y: 18, zone: 'Oakland Core', address: '4249 Fifth Avenue', hours: 'Open 7:00 AM to 9:00 PM' },
  { name: 'Residence Hall', x: 14, y: 70, zone: 'West Oakland', address: '3401 Forbes Avenue', hours: 'Open 24 hours to residents' },
])

/** Offices people ask for, with the building and room. */
export const OFFICES = Object.freeze([
  { id: 'registrar', name: 'Registrar’s Office', terms: ['registrar'], building: 'Schenley Hall', room: 'Room 230', hours: 'Open 9:00 AM to 4:30 PM' },
  { id: 'dean', name: 'Dean of Students Office', terms: ['dean of students'], building: 'Schenley Hall', room: 'Room 340', hours: 'Open 9:00 AM to 5:00 PM' },
  { id: 'health', name: 'Student Health Service', terms: ['student health', 'health service'], building: 'Student Union', room: 'Lower level', hours: 'Open 8:30 AM to 4:30 PM' },
  { id: 'aid', name: 'Financial Aid Office', terms: ['financial aid', 'aid office'], building: 'Schenley Hall', room: 'Room 120', hours: 'Open 9:00 AM to 4:30 PM' },
])

/** The demo student's classes: the demo's own schedule and meeting patterns, plus a few classes people ask about by code. */
const { mySchedule, courseMeetingPatterns, friendGroups } = friendCourseSharingModel
export const EXTRA_CLASSES = Object.freeze({
  'BS-101': { label: 'Biological Systems I', days: ['Mon', 'Wed', 'Fri'], slot: '9:00 AM', location: 'Langley Lab 105' },
  'MATH-0220': { label: 'Calculus 1', days: ['Tue', 'Thu'], slot: '1:00 PM', location: 'Sennott Square 5129' },
})
const allClasses = () => ({
  ...Object.fromEntries(Object.entries(courseMeetingPatterns).map(([code, pattern]) => [code, { label: mySchedule.find((item) => item.code === code)?.label || code, ...pattern }])),
  ...EXTRA_CLASSES,
})

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']
const toMinutes = (slot) => {
  const [, hour, minute, half] = /(\d+):(\d+)\s*(AM|PM)/.exec(slot) || []
  return (Number(hour) % 12 + (half === 'PM' ? 12 : 0)) * 60 + Number(minute)
}
const codeKey = (text) => String(text).toUpperCase().replace(/\s+/g, '').replace(/^([A-Z]+)(\d)/, '$1-$2')

const roomOf = (location) => { const number = /(\d+)\s*$/.exec(location); return number ? `room ${number[1]}` : '' }
const buildingOfLocation = (location) => BUILDINGS.find((building) => location.toLowerCase().startsWith(building.name.toLowerCase().split(' ')[0].toLowerCase()))
export const buildingByName = (text) => {
  const lower = String(text).toLowerCase()
  return BUILDINGS.find((building) => lower.includes(building.name.toLowerCase())) || BUILDINGS.find((building) => building.name.toLowerCase().split(' ').some((word) => word.length > 5 && lower.includes(word)))
}

/** The next meeting of the student's classes after the demo clock, this week. */
export const nextClass = (now = FLOOR_NOW) => {
  const meetings = mySchedule.flatMap((item) => {
    const pattern = courseMeetingPatterns[item.code]
    return pattern ? pattern.days.map((day) => ({ code: item.code, label: item.label, day, slot: pattern.slot, location: pattern.location, at: DAYS.indexOf(day) * 1440 + toMinutes(pattern.slot) })) : []
  })
  const nowAt = DAYS.indexOf(now.day) * 1440 + now.minutes
  const sorted = meetings.sort((a, b) => a.at - b.at)
  return sorted.find((meeting) => meeting.at >= nowAt) || sorted[0]
}

const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west']
/** Plain-language directions from where the student stands: a compass heading, a walking time and the entrance. */
export const directionsTo = (building, detail = '') => {
  const dx = building.x - YOU_ARE_HERE.x, dy = building.y - YOU_ARE_HERE.y
  const distance = Math.hypot(dx, dy)
  const heading = COMPASS[Math.round(((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360 / 45) % 8]
  const minutes = Math.max(1, Math.round(distance / 7))
  if (building.name === YOU_ARE_HERE.name) return [`You are already in ${building.name}.${detail ? ` Go to ${detail}.` : ''}`]
  return [
    `Start at ${YOU_ARE_HERE.name}.`,
    `Head ${heading} toward ${building.zone}.`,
    `Walk about ${minutes} minute${minutes === 1 ? '' : 's'} to ${building.name} (${building.address}).`,
    detail ? `Go inside to ${detail}.` : 'Go in through the main entrance.',
  ]
}

const placeAnswer = (title, building, detail, extra = []) => ({
  kind: 'places', title, place: building, you: YOU_ARE_HERE, detail,
  steps: directionsTo(building, detail), lines: [building.hours, ...extra],
})
const lines = (title, ...rest) => ({ kind: 'lines', title, lines: rest })

const friendAnswer = (name) => {
  const person = friendGroups.flatMap((group) => group.members.map((member) => ({ ...member, group: group.name }))).find((member) => name && member.name.toLowerCase() === name.toLowerCase())
  if (!person) return lines(`I do not see ${name || 'that person'} in your friend groups`, 'Friends appear only after they accept your one-to-one share request.', 'Ask them to share, and they confirm with a one-time SMS code.')
  if (person.consent !== 'SMS confirmed') {
    return lines(`${person.name} has not shared with you`, person.consent === 'Awaiting SMS' ? 'A share request is waiting for their SMS confirmation. Nothing is shown until they confirm.' : 'Nothing is shown. Sharing is opt-in and they can change it at any time.', 'You can send a share request; they decide.')
  }
  const patterns = person.classes.map((code) => ({ code, ...courseMeetingPatterns[code] })).filter((item) => item.slot)
  const nowAt = DAYS.indexOf(FLOOR_NOW.day) * 1440 + FLOOR_NOW.minutes
  const upcoming = patterns.flatMap((item) => item.days.map((day) => ({ ...item, day, at: DAYS.indexOf(day) * 1440 + toMinutes(item.slot) }))).sort((a, b) => a.at - b.at)
  const next = upcoming.find((item) => item.at >= nowAt) || upcoming[0]
  const building = next ? buildingOfLocation(next.location) : null
  const answer = building
    ? placeAnswer(`${person.name}: ${next.code} at ${next.slot} in ${building.name}`, building, roomOf(next.location), [`${person.name} has shared her class schedule with you, not a live location. This is where her schedule puts her next (${next.day} ${next.slot}).`])
    : lines(`${person.name} has shared her schedule with you`, 'No meeting time is on file.')
  return answer
}

/** "Where is …?" questions. Returns an answer, or null when the ask is not a where-is question. */
export const answerWhere = (utterance) => {
  const text = String(utterance || '').trim()
  const lower = text.toLowerCase()
  if (/friends/.test(lower) && /(taking|classes)/.test(lower)) {
    const shared = friendGroups.flatMap((group) => group.members.filter((member) => member.consent === 'SMS confirmed').map((member) => [member.name, member.classes.join(', ')]))
    return { kind: 'table', title: 'Classes your friends are taking', columns: ['Friend', 'Classes'], rows: shared, note: 'Only friends who confirmed by SMS appear; others are not shown. Sharing is one-to-one and they can stop it at any time.' }
  }
  if (!/\b(where|which building|what building|find the)\b/.test(lower)) return null
  if (/next class/.test(lower)) {
    const next = nextClass()
    const building = buildingOfLocation(next.location)
    return placeAnswer(`Your next class: ${next.code} ${next.label}, ${next.day} ${next.slot}`, building, roomOf(next.location), [`It is ${FLOOR_NOW.label} in this demo.`])
  }
  const friend = /(?:my friend|is)\s+([A-Z][a-z]+(?:\s+[A-Z][a-z]+)?)\s*(?:right now|now|today)?\??$/.exec(text)
  if (/friend/.test(lower) || /right now/.test(lower)) {
    const named = /(?:friend\s+)?([A-Z][a-z]+\s+[A-Z][a-z]+)/.exec(text.replace(/^(where|which)\b.*?\b(?=[A-Z])/, ''))
    return friendAnswer((named || friend)?.[1] || '')
  }
  const code = /\b([A-Za-z]{2,5})[\s-]?(\d{3,4})\b/.exec(text)
  if (code) {
    const key = codeKey(`${code[1]}${code[2]}`)
    const found = allClasses()[key] || allClasses()[Object.keys(allClasses()).find((candidate) => candidate.replace('-', '').toUpperCase() === key.replace('-', ''))]
    if (found) {
      const building = buildingOfLocation(found.location)
      return placeAnswer(`${key.replace('-', '')} ${found.label}: ${found.location}`, building, roomOf(found.location), [`Meets ${found.days.join(' and ')} at ${found.slot}.`])
    }
    return lines(`I do not have a class ${code[1].toUpperCase()}${code[2]}`, `Classes on file: ${Object.keys(allClasses()).join(', ')}.`)
  }
  const office = OFFICES.find((item) => item.terms.some((term) => lower.includes(term)))
  if (office) return placeAnswer(`${office.name}: ${office.building}, ${office.room}`, BUILDINGS.find((building) => building.name === office.building), office.room, [office.hours])
  const building = buildingByName(text)
  if (building) return placeAnswer(`${building.name} is in ${building.zone}`, building, '', [])
  return lines('I could not place that', `Try a building (${BUILDINGS.slice(0, 4).map((item) => item.name).join(', ')}), a class code like BS101, "my next class", or a friend by name.`)
}

export const officeAnswer = (id) => {
  const office = OFFICES.find((item) => item.id === id)
  return placeAnswer(`${office.name}: ${office.building}, ${office.room}`, BUILDINGS.find((building) => building.name === office.building), office.room, [office.hours])
}
export const buildingAnswer = (name, detail = '', title = name) => placeAnswer(title, BUILDINGS.find((building) => building.name === name), detail, [])
