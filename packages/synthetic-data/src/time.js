export const MINUTE = 60_000
export const DAY = 24 * 60 * MINUTE

export const iso = (date) => new Date(date).toISOString()
export const plusMinutes = (date, minutes) => new Date(new Date(date).getTime() + minutes * MINUTE)
export const plusDays = (date, days) => new Date(new Date(date).getTime() + days * DAY)

export const clock = (minutes) => {
  const hour = Math.floor(minutes / 60)
  const minute = minutes % 60
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'AM' : 'PM'}`
}

/** Two meeting patterns collide when they share a day and their minutes overlap. */
export const meetingsOverlap = (a, b) => a.days.some((day) => b.days.includes(day)) && a.start < b.end && b.start < a.end

export const MEETING_SLOTS = [
  ...[480, 540, 600, 660, 720, 780, 840, 900].map((start) => ({ days: ['M', 'W', 'F'], start, end: start + 50 })),
  ...[510, 600, 690, 780, 870, 960].map((start) => ({ days: ['Tu', 'Th'], start, end: start + 75 })),
]

export const describeMeeting = (meeting) => `${meeting.days.join('')} ${clock(meeting.start)}–${clock(meeting.end)}`

export const TERMS = Object.freeze([
  { id: '2022-fall', start: '2022-08-29', end: '2022-12-16', status: 'past' },
  { id: '2023-spring', start: '2023-01-09', end: '2023-04-28', status: 'past' },
  { id: '2023-fall', start: '2023-08-28', end: '2023-12-15', status: 'past' },
  { id: '2024-spring', start: '2024-01-08', end: '2024-04-26', status: 'past' },
  { id: '2024-fall', start: '2024-08-26', end: '2024-12-13', status: 'past' },
  { id: '2025-spring', start: '2025-01-06', end: '2025-04-25', status: 'past' },
  { id: '2025-fall', start: '2025-08-25', end: '2025-12-12', status: 'past' },
  { id: '2026-spring', start: '2026-01-05', end: '2026-04-24', status: 'past' },
  { id: '2026-fall', start: '2026-08-24', end: '2026-12-11', status: 'current' },
  { id: '2027-spring', start: '2027-01-11', end: '2027-04-30', status: 'upcoming' },
])

export const CURRENT_TERM = '2026-fall'
export const NEXT_TERM = '2027-spring'
