import { pad } from '../prng.js'
import { CURRENT_TERM, iso, plusDays, plusMinutes } from '../time.js'
import { standingOf } from '../metrics.js'

const BUILDINGS = [
  ['Litchfield Towers', 'first-year', 50], ['Sutherland Hall', 'first-year', 40], ['Forbes Hall', 'first-year', 30],
  ['Lothrop Hall', 'upper', 25], ['Holland Hall', 'upper', 25], ['Bouquet Gardens', 'upper', 20], ['Panther Hall', 'upper', 15],
  ['Brackenridge Hall', 'upper', 15],
]
const ROOM_TYPES = { single: { beds: 1, priceCents: 620000 }, double: { beds: 2, priceCents: 520000 }, triple: { beds: 3, priceCents: 450000 }, suite: { beds: 4, priceCents: 700000 } }
const DINING_PLANS = [
  { id: 'block-120', name: 'Block 120', swipes: 120, flexCents: 15000, priceCents: 240000 },
  { id: 'block-160', name: 'Block 160', swipes: 160, flexCents: 20000, priceCents: 300000 },
  { id: 'unlimited', name: 'Unlimited', swipes: 400, flexCents: 20000, priceCents: 330000 },
  { id: 'commuter-50', name: 'Commuter 50', swipes: 50, flexCents: 10000, priceCents: 60000 },
]
const SUPPORT_CATEGORIES = ['Academic coaching', 'Tutoring referral', 'Basic needs support', 'Career planning', 'Wellness check-in', 'Accessibility planning']
const ACCESS_SYSTEMS = ['library', 'housing', 'dining', 'recreation']
const PARKING_LOTS = [
  { id: 'north-garage', name: 'North Garage', capacity: 800, permitType: 'commuter', occupancyPct: 96 },
  { id: 'south-lot', name: 'South Lot', capacity: 420, permitType: 'commuter', occupancyPct: 71 },
  { id: 'resident-lot-a', name: 'Resident Lot A', capacity: 260, permitType: 'resident', occupancyPct: 83 },
  { id: 'resident-lot-b', name: 'Resident Lot B', capacity: 180, permitType: 'resident', occupancyPct: 64 },
  { id: 'accessible-core', name: 'Accessible Core Spaces', capacity: 60, permitType: 'accessible', occupancyPct: 58 },
  { id: 'visitor-garage', name: 'Visitor Garage', capacity: 300, permitType: 'visitor', occupancyPct: 49 },
]
const TUITION = { 'in-state': { flat: 960000, perCredit: 80000 }, 'out-of-state': { flat: 1590000, perCredit: 132000 }, international: { flat: 1590000, perCredit: 132000 } }
const TERM_PROGRESS = 0.5

const currentCredits = (tables) => {
  const credits = new Map()
  for (const row of tables.enrollments) if (row.status === 'enrolled') credits.set(row.studentId, (credits.get(row.studentId) || 0) + row.credits)
  return credits
}

const generateHousing = (ctx) => {
  const { random, tables } = ctx
  const rooms = []
  const buildings = BUILDINGS.map(([name, kind, beds], index) => ({ id: `B${index + 1}`, name, kind, beds }))
  for (const building of buildings) {
    let placed = 0
    for (let n = 1; placed < building.beds; n += 1) {
      const type = building.kind === 'first-year' ? random.weighted([['double', 60], ['triple', 30], ['single', 10]]) : random.weighted([['single', 40], ['double', 35], ['suite', 25]])
      const beds = ROOM_TYPES[type].beds
      rooms.push({ id: `${building.id}-${pad(n, 3)}`, buildingId: building.id, floor: Math.ceil(n / 12), type, beds, occupied: 0, accessible: random.chance(0.06) })
      placed += beds
    }
  }
  const assignments = []
  const share = { 2026: 0.92, 2025: 0.5, 2024: 0.2, 2023: 0.06, 2022: 0.03 }
  for (const student of random.shuffle(tables.students)) {
    if (!random.chance(share[student.cohortYear] ?? 0.05) || student.status !== 'active') continue
    const kind = student.cohortYear === 2026 ? 'first-year' : 'upper'
    const needsAccessible = random.chance(0.03)
    const room = rooms.find((item) => buildings.find((b) => b.id === item.buildingId).kind === kind && item.occupied < item.beds && (!needsAccessible || item.accessible))
    if (!room) continue
    room.occupied += 1
    assignments.push({
      studentId: student.id, roomId: room.id, bed: room.occupied, status: room.beds > 1 && room.occupied < room.beds ? 'awaiting-roommate' : 'assigned',
      moveInAt: iso(plusMinutes('2026-08-20T13:00:00Z', random.int(0, 8) * 60)), moveInException: random.chance(0.04) ? random.pick(['Accessible unloading route', 'Late arrival', 'Early arrival']) : null,
      needsAccessibleRoom: needsAccessible,
    })
  }
  const roomById = new Map(rooms.map((room) => [room.id, room]))
  for (const assignment of assignments) {
    const room = roomById.get(assignment.roomId)
    assignment.status = room.occupied < room.beds ? 'awaiting-roommate' : 'assigned'
  }
  tables.housingBuildings = buildings
  tables.housingRooms = rooms
  tables.housingAssignments = assignments
}

const generateDining = (ctx) => {
  const { random, tables } = ctx
  const housed = new Set(tables.housingAssignments.map((row) => row.studentId))
  tables.diningPlans = DINING_PLANS
  tables.diningAccounts = tables.students.filter((student) => student.status === 'active' && (housed.has(student.id) || random.chance(0.25))).map((student) => {
    const firstYear = student.cohortYear === 2026
    const plan = housed.has(student.id)
      ? (firstYear ? random.weighted([[DINING_PLANS[0], 50], [DINING_PLANS[1], 30], [DINING_PLANS[2], 20]]) : random.weighted([[DINING_PLANS[0], 40], [DINING_PLANS[1], 30], [DINING_PLANS[2], 10], [DINING_PLANS[3], 20]]))
      : DINING_PLANS[3]
    const usedShare = Math.min(1, Math.max(0.1, TERM_PROGRESS * random.bell(0.6, 1.4)))
    return {
      studentId: student.id, planId: plan.id, swipesRemaining: Math.max(0, Math.round(plan.swipes * (1 - usedShare))),
      flexRemainingCents: Math.max(0, Math.round(plan.flexCents * (1 - random.bell(0.2, 0.9)))),
    }
  })
}

const generateAid = (ctx) => {
  const { random, tables } = ctx
  const awards = []
  const add = (student, type, name, amountCents, status) => awards.push({ id: `AW-${pad(awards.length + 1, 5)}`, studentId: student.id, aidYear: '2026-27', type, name, amountCents, status })
  const standing = new Map()
  for (const student of tables.students) standing.set(student.id, standingOf(tables.transcripts.filter((row) => row.studentId === student.id)))
  const loanByYear = [350000, 450000, 550000, 700000]
  for (const student of tables.students) {
    const { gpa } = standing.get(student.id)
    const year = Math.min(3, 2026 - student.cohortYear)
    if (random.chance(0.25)) add(student, 'Grant', 'Federal Pell Grant', random.int(2, 7) * 100000, 'disbursed')
    if (student.residency === 'in-state' && random.chance(0.3)) add(student, 'Grant', 'State Grant', random.int(15, 40) * 10000, 'disbursed')
    if ((gpa ?? 3) >= 3.4 && random.chance(0.55)) add(student, 'Scholarship', 'Institutional Merit Scholarship', random.int(5, 15) * 100000, 'disbursed')
    if (student.residency !== 'international' && random.chance(0.45)) add(student, 'Loan', 'Direct Subsidized Loan', loanByYear[year], random.weighted([['offered', 25], ['accepted', 30], ['declined', 5], ['disbursed', 40]]))
    if (random.chance(0.1)) add(student, 'Work-Study', 'Federal Work-Study', 250000, random.weighted([['accepted', 60], ['offered', 40]]))
  }
  tables.aidAwards = awards
  tables.aidVerifications = tables.students.filter(() => random.chance(0.07)).map((student) => ({
    studentId: student.id, aidYear: '2026-27', documents: [random.pick(['Tax transcript', 'Household size statement', 'Identity statement'])], status: 'pending', requestedAt: iso(plusDays(ctx.asOf, -random.int(5, 30))),
  }))
  tables.sapReviews = tables.students.map((student) => ({ student, ...standing.get(student.id) }))
    .filter(({ gpa, pace }) => (gpa !== null && gpa < 2) || (pace !== null && pace < 67))
    .map(({ student, gpa, pace }, index) => ({
      id: `SAP-${pad(index + 1, 4)}`, studentId: student.id, term: '2026-spring', gpa, pace,
      status: random.weighted([['warning', 50], ['plan-in-progress', 25], ['appeal-pending', 15], ['suspended', 10]]),
    }))
}

const generateFinance = (ctx) => {
  const { random, tables } = ctx
  const credits = currentCredits(tables)
  const housing = new Map(tables.housingAssignments.map((row) => [row.studentId, tables.housingRooms.find((room) => room.id === row.roomId)]))
  const dining = new Map(tables.diningAccounts.map((row) => [row.studentId, DINING_PLANS.find((plan) => plan.id === row.planId)]))
  const ledger = []
  const post = (studentId, kind, category, amountCents, description, daysAgo) => ledger.push({
    id: `L-${pad(ledger.length + 1, 6)}`, studentId, term: CURRENT_TERM, kind, category, amountCents, description, postedAt: iso(plusDays(ctx.asOf, -daysAgo)),
  })
  const plans = []
  for (const student of tables.students) {
    if (student.status !== 'active') continue
    const hours = credits.get(student.id) || 0
    const rate = TUITION[student.residency]
    const tuition = hours >= 12 ? rate.flat : hours * rate.perCredit
    post(student.id, 'charge', 'tuition', tuition, `Tuition, ${hours} credits`, 62)
    if (hours >= 12) post(student.id, 'charge', 'fees', 48000, 'Student activity and technology fees', 62)
    const room = housing.get(student.id)
    if (room) post(student.id, 'charge', 'housing', ROOM_TYPES[room.type].priceCents, `Housing, ${room.type} room`, 62)
    const plan = dining.get(student.id)
    if (plan) post(student.id, 'charge', 'dining', plan.priceCents, `Dining plan, ${plan.name}`, 62)

    const charges = ledger.filter((row) => row.studentId === student.id && row.kind === 'charge').reduce((sum, row) => sum + row.amountCents, 0)
    const aid = tables.aidAwards.filter((award) => award.studentId === student.id && award.status === 'disbursed').reduce((sum, award) => sum + Math.round(award.amountCents / 2), 0)
    if (aid) post(student.id, 'aid', 'aid-disbursement', Math.min(aid, charges), 'Aid disbursed for the term', 55)
    const remaining = charges - Math.min(aid, charges)
    const behavior = random.weighted([['full', 62], ['partial', 20], ['plan', 10], ['none', 8]])
    if (behavior === 'full') post(student.id, 'payment', 'payment', remaining, 'Payment received', random.int(20, 50))
    if (behavior === 'partial') post(student.id, 'payment', 'payment', Math.round(remaining * random.bell(0.4, 0.9) / 100) * 100, 'Payment received', random.int(10, 40))
    if (behavior === 'plan') {
      const installments = 4
      const paid = random.int(1, 2)
      post(student.id, 'payment', 'payment-plan', Math.round(remaining / installments) * paid, `Payment plan installments (${paid} of ${installments})`, 20)
      plans.push({ studentId: student.id, installments, paid, installmentCents: Math.round(remaining / installments), nextDueAt: iso(plusDays(ctx.asOf, random.int(3, 25))) })
    }
  }
  tables.accountLedger = ledger
  tables.paymentPlans = plans
}

const generateSupport = (ctx) => {
  const { random, tables } = ctx
  const coaches = tables.staff.filter((member) => member.role === 'support-coach')
  tables.supportCases = tables.students.filter(() => random.chance(0.12)).map((student, index) => ({
    id: `CASE-${pad(index + 1, 4)}`, studentId: student.id, category: random.pick(SUPPORT_CATEGORIES),
    status: random.weighted([['open', 50], ['scheduled', 30], ['closed', 20]]), ownerId: random.pick(coaches).id,
    openedAt: iso(plusDays(ctx.asOf, -random.int(1, 40))), consentToShare: random.chance(0.45),
  }))
  const day = '2026-10-19T00:00:00Z'
  tables.supportSlots = coaches.flatMap((coach) => [9, 10, 11, 13, 14, 15].map((hour) => ({
    id: `SLOT-${coach.id}-${hour}`, coachId: coach.id, startsAt: iso(plusMinutes(day, (hour + 4) * 60)), studentId: random.chance(0.45) ? random.pick(tables.students).id : null,
  })))
  tables.healthIntakes = tables.students.filter((student) => student.status === 'active').map((student) => {
    const held = tables.holds.some((hold) => hold.studentId === student.id && hold.type === 'immunization')
    const intakeStatus = held ? 'overdue' : random.weighted([['complete', 82], ['pending', 18]])
    return { studentId: student.id, intakeStatus, immunizationCleared: intakeStatus === 'complete', routedTo: 'Student Health Services' }
  })
}

const generateIdentityAndParking = (ctx) => {
  const { random, tables } = ctx
  tables.credentials = tables.students.map((student, index) => ({
    studentId: student.id, cardNumber: `C${pad(30000000 + index * 7, 8)}`,
    status: random.weighted([['active', 82], ['ready-for-issue', 7], ['photo-pending', 6], ['replacement-pending', 3], ['suspended', 2]]),
    photoStatus: random.weighted([['accepted', 88], ['pending', 9], ['rejected', 3]]),
    accessSystems: ACCESS_SYSTEMS.map((system) => ({ system, sync: random.weighted([['ok', 194], ['pending', 5], ['failed', 1]]) })),
  }))
  const housed = new Set(tables.housingAssignments.map((row) => row.studentId))
  tables.parkingLots = PARKING_LOTS
  tables.parkingPermits = tables.students.filter((student) => student.status === 'active' && random.chance(housed.has(student.id) ? 0.06 : 0.3)).map((student, index) => {
    const resident = housed.has(student.id)
    return { id: `PERMIT-${pad(index + 1, 4)}`, studentId: student.id, lotId: resident ? random.pick(['resident-lot-a', 'resident-lot-b']) : random.pick(['north-garage', 'south-lot']), status: random.weighted([['active', 78], ['pending', 14], ['waitlist', 8]]) }
  })
  tables.parkingRestrictions = [
    { id: 'PR-1', name: 'Homecoming weekend', startsAt: '2026-10-23T12:00:00Z', endsAt: '2026-10-25T04:00:00Z', lotIds: ['north-garage', 'visitor-garage'] },
    { id: 'PR-2', name: 'Fall commencement rehearsal', startsAt: '2026-12-12T12:00:00Z', endsAt: '2026-12-13T04:00:00Z', lotIds: ['south-lot'] },
  ]
}

export const generateStudentLife = (ctx) => {
  generateHousing(ctx)
  generateDining(ctx)
  generateAid(ctx)
  generateFinance(ctx)
  generateSupport(ctx)
  generateIdentityAndParking(ctx)
}
