import { dollars, percent, standingOf } from '../metrics.js'
import { CURRENT_TERM, TERMS } from '../time.js'
import { countBy, list, number, plural, result } from './helpers.js'

const balanceOf = (rows) => rows.reduce((sum, row) => sum + (row.kind === 'charge' ? row.amountCents : -row.amountCents), 0)

export const finances = (ctx, { studentId } = {}) => {
  const ledger = studentId ? ctx.t.accountLedger.filter((row) => row.studentId === studentId) : ctx.t.accountLedger
  const plan = studentId ? ctx.t.paymentPlans.find((item) => item.studentId === studentId) : null
  const verification = ctx.t.aidVerifications.filter((item) => (studentId ? item.studentId === studentId : true) && item.status === 'pending')
  if (studentId) {
    const balance = balanceOf(ledger)
    return result({
      answer: `The synthetic account has a ${dollars(Math.max(balance, 0))} balance after aid${plan ? ' and a payment arrangement' : ''}${verification.length ? '; an aid verification is open' : ''}.`,
      nextAction: balance > 0 ? 'Explain the due-date effect before any payment commitment.' : 'No payment is due.',
      records: [`${dollars(balance)} balance · ${CURRENT_TERM}`, plan ? `Payment plan · ${plan.paid} of ${plan.installments} paid · next due ${plan.nextDueAt.slice(0, 10)}` : 'No payment plan', ...verification.map((item) => `Verification pending · ${item.documents.join(', ')}`)],
      citations: ['student accounts policy', 'aid verification process'], data: { balanceCents: balance, paymentPlan: plan || null },
    })
  }
  const balances = new Map()
  for (const row of ledger) balances.set(row.studentId, (balances.get(row.studentId) || 0) + (row.kind === 'charge' ? row.amountCents : -row.amountCents))
  const owing = [...balances.values()].filter((amount) => amount > 0)
  const total = owing.reduce((sum, amount) => sum + amount, 0)
  return result({
    answer: `${plural(owing.length, 'account')} carry a balance totalling ${dollars(total)}; ${plural(ctx.t.paymentPlans.length, 'payment plan')} are active.`,
    nextAction: 'Explain the due-date effect before any payment commitment.',
    records: [`${dollars(total)} outstanding across ${plural(owing.length, 'account')}`, `${plural(verification.length, 'aid verification')} pending`, `Ledger · ${list(countBy(ledger, 'kind'))}`],
    citations: ['student accounts policy', 'aid verification process'], data: { outstandingCents: total, accountsOwing: owing.length, paymentPlans: ctx.t.paymentPlans.length },
  })
}

export const studentAid = (ctx, { studentId } = {}) => {
  const awards = studentId ? ctx.t.aidAwards.filter((award) => award.studentId === studentId) : ctx.t.aidAwards
  const byStatus = countBy(awards, 'status')
  const offered = awards.filter((award) => award.status === 'offered')
  const total = awards.filter((award) => ['accepted', 'disbursed'].includes(award.status)).reduce((sum, award) => sum + award.amountCents, 0)
  return result({
    answer: `${plural(awards.length, 'award')} on file: ${plural((byStatus.accepted || 0) + (byStatus.disbursed || 0), 'award')} accepted or disbursed and ${plural(offered.length, 'offer')} awaiting student review.`,
    nextAction: 'Review the award terms before proposing a loan decision.',
    records: studentId ? awards.map((award) => `${award.type} · ${award.name} · ${dollars(award.amountCents)} · ${award.status}`) : [`Awards · ${list(byStatus)}`, `Types · ${list(countBy(awards, 'type'))}`, `${dollars(total)} accepted or disbursed, ${awards[0]?.aidYear || '2026-27'}`],
    citations: ['aid packaging policy', 'student aid communication standard'], data: { byStatus, acceptedCents: total },
  })
}

// Illustrative SAP rule (2.0 GPA, 67% pace). The institution's own policy governs real decisions.
export const SAP_RULE = Object.freeze({ minGpa: 2.0, minPace: 67 })

export const aidEligibility = (ctx, { studentId } = {}) => {
  if (studentId) {
    const standing = standingOf(ctx.transcriptsBy.get(studentId) || [])
    const meets = (standing.gpa === null || standing.gpa >= SAP_RULE.minGpa) && (standing.pace === null || standing.pace >= SAP_RULE.minPace)
    const review = ctx.t.sapReviews.find((item) => item.studentId === studentId)
    return result({
      answer: `Eligibility is ${meets ? 'current' : 'at risk'}: GPA ${standing.gpa ?? 'n/a'} against ${SAP_RULE.minGpa.toFixed(1)}, pace ${standing.pace === null ? 'n/a' : `${standing.pace}%`} against ${SAP_RULE.minPace}%.`,
      nextAction: meets ? 'Review the evidence before requesting any exception; none is needed now.' : 'Review the evidence before requesting an exception.',
      records: [`Eligibility · ${meets ? 'current' : 'at risk'}`, `Attempted ${standing.attempted} · earned ${standing.earned}`, review ? `SAP review · ${review.status}` : 'No SAP review on file'],
      citations: ['aid eligibility rules', 'SAP review policy (illustrative thresholds)'], data: { standing, rule: SAP_RULE, review: review || null },
    })
  }
  const byStatus = countBy(ctx.t.sapReviews, 'status')
  return result({
    answer: `${plural(ctx.t.sapReviews.length, 'SAP review')} are open under the illustrative ${SAP_RULE.minGpa.toFixed(1)} GPA and ${SAP_RULE.minPace}% pace rule.`,
    nextAction: 'Review the evidence before requesting an exception.',
    records: [`SAP reviews · ${list(byStatus)}`, `Rule · GPA ${SAP_RULE.minGpa.toFixed(1)}, pace ${SAP_RULE.minPace}%`],
    citations: ['aid eligibility rules', 'SAP review policy (illustrative thresholds)'], data: { byStatus, rule: SAP_RULE },
  })
}

export const support = (ctx, { studentId } = {}) => {
  const cases = studentId ? ctx.t.supportCases.filter((item) => item.studentId === studentId) : ctx.t.supportCases
  const open = cases.filter((item) => item.status !== 'closed')
  const slots = ctx.t.supportSlots.filter((slot) => !slot.studentId).sort((a, b) => a.startsAt.localeCompare(b.startsAt))
  const unshared = open.filter((item) => !item.consentToShare)
  return result({
    answer: `${plural(open.length, 'support case')} ${open.length === 1 ? 'is' : 'are'} active; ${plural(slots.length, 'coaching slot')} can respond without exposing private intake detail.`,
    nextAction: unshared.length ? 'Offer a coaching appointment or an authorized warm handoff; consent is required for the rest.' : 'Offer a coaching appointment or an authorized warm handoff.',
    records: [`Cases · ${list(countBy(cases, 'status')) || 'none'}`, slots[0] ? `Coaching · next open slot ${slots[0].startsAt.slice(0, 16).replace('T', ' ')} UTC` : 'Coaching · no open slot', `${plural(unshared.length, 'case')} need a consent check before sharing`],
    citations: ['support intake policy', 'minimum necessary disclosure'], data: { byCategory: countBy(open, 'category'), openSlots: slots.length, consentRequired: unshared.length },
  })
}

// Status only. This service never carries clinical detail.
export const studentHealth = (ctx, { studentId } = {}) => {
  const intakes = studentId ? ctx.t.healthIntakes.filter((item) => item.studentId === studentId) : ctx.t.healthIntakes
  const byStatus = countBy(intakes, 'intakeStatus')
  const uncleared = intakes.filter((item) => !item.immunizationCleared).length
  return result({
    answer: `${plural(intakes.length, 'protected intake')} ${intakes.length === 1 ? 'is' : 'are'} tracked as status only; an authorized care team reviews any detail.`,
    nextAction: 'Route the request to the approved care channel.',
    records: [`Intake status · ${list(byStatus)}`, `${plural(uncleared, 'record')} with an immunization requirement open`, 'Appointment options · private'],
    citations: ['protected information policy', 'care authorization protocol'], data: { byStatus, immunizationOpen: uncleared },
  })
}

export const dorms = (ctx, { studentId } = {}) => {
  const rooms = ctx.t.housingRooms
  const beds = rooms.reduce((sum, room) => sum + room.beds, 0)
  const occupied = rooms.reduce((sum, room) => sum + room.occupied, 0)
  const roomById = new Map(rooms.map((room) => [room.id, room]))
  const building = new Map(ctx.t.housingBuildings.map((item) => [item.id, item]))
  if (studentId) {
    const assignment = ctx.t.housingAssignments.find((item) => item.studentId === studentId)
    if (!assignment) return result({ answer: 'This student has no housing assignment.', nextAction: 'Offer the compatible room options.', records: [`${number(beds - occupied)} open beds across ${rooms.length} rooms`], citations: ['housing assignment rules', 'arrival services policy'] })
    const room = roomById.get(assignment.roomId)
    return result({
      answer: `Assigned to ${building.get(room.buildingId).name} ${room.id}, a ${room.type}; status ${assignment.status.replace('-', ' ')}.`,
      nextAction: assignment.moveInException ? `Confirm the ${assignment.moveInException.toLowerCase()} with housing review.` : 'No move-in exception is open.',
      records: [`${building.get(room.buildingId).name} · ${room.type} · floor ${room.floor}`, assignment.moveInException ? `Move-in exception · ${assignment.moveInException}` : 'Move-in · standard'],
      citations: ['housing assignment rules', 'arrival services policy'], data: { assignment, room },
    })
  }
  const exceptions = ctx.t.housingAssignments.filter((item) => item.moveInException)
  const unmetAccessible = ctx.t.housingAssignments.filter((item) => item.needsAccessibleRoom && !roomById.get(item.roomId).accessible).length
  return result({
    answer: `${number(occupied)} of ${number(beds)} beds are occupied; ${plural(exceptions.length, 'move-in exception')} and ${unmetAccessible} accessibility mismatches need housing review.`,
    nextAction: 'Confirm the accessible unloading route before sending arrival directions.',
    records: [`Occupancy · ${percent(occupied, beds)}% across ${ctx.t.housingBuildings.length} buildings`, `Assignments · ${list(countBy(ctx.t.housingAssignments, 'status'))}`, `Move-in exceptions · ${list(countBy(exceptions, 'moveInException'))}`],
    citations: ['housing assignment rules', 'arrival services policy'], data: { beds, occupied, exceptions: exceptions.length, unmetAccessible },
  })
}

export const foodPlans = (ctx, { studentId } = {}) => {
  const term = TERMS.find((item) => item.id === CURRENT_TERM)
  const progress = Math.min(1, Math.max(0, (new Date(ctx.asOf) - new Date(term.start)) / (new Date(term.end) - new Date(term.start))))
  const plans = new Map(ctx.t.diningPlans.map((plan) => [plan.id, plan]))
  const paceOf = (account) => {
    const plan = plans.get(account.planId)
    const remaining = plan.flexCents ? account.flexRemainingCents / plan.flexCents : 1
    return remaining >= 1 - progress - 0.1 ? 'on pace' : 'spending ahead of pace'
  }
  if (studentId) {
    const account = ctx.t.diningAccounts.find((item) => item.studentId === studentId)
    if (!account) return result({ answer: 'This student has no dining plan.', nextAction: 'Offer the available plans.', records: ctx.t.diningPlans.map((plan) => `${plan.name} · ${dollars(plan.priceCents)}`), citations: ['dining plan policy', 'accommodation privacy boundary'] })
    const plan = plans.get(account.planId)
    return result({
      answer: `${plan.name} is active; the flex balance is ${paceOf(account)} for a term ${Math.round(progress * 100)}% complete.`,
      nextAction: 'Offer a private support route only if an accommodation is requested.',
      records: [`${plan.name} · ${account.swipesRemaining} swipes left`, `${dollars(account.flexRemainingCents)} flex balance · ${paceOf(account)}`],
      citations: ['dining plan policy', 'accommodation privacy boundary'], data: { account, plan, termProgress: progress },
    })
  }
  const ahead = ctx.t.diningAccounts.filter((account) => paceOf(account) !== 'on pace').length
  return result({
    answer: `${plural(ctx.t.diningAccounts.length, 'dining account')} are active; ${ahead} are spending ahead of the ${Math.round(progress * 100)}% term pace.`,
    nextAction: 'Offer a private support route only if an accommodation is requested.',
    records: [`Plans · ${list(countBy(ctx.t.diningAccounts, (account) => plans.get(account.planId).name))}`, `${plural(ahead, 'account')} ahead of pace`],
    citations: ['dining plan policy', 'accommodation privacy boundary'], data: { termProgress: progress, aheadOfPace: ahead },
  })
}

export const studentCredential = (ctx, { studentId: id } = {}) => {
  const rows = id ? ctx.t.credentials.filter((item) => item.studentId === id) : ctx.t.credentials
  const failing = rows.flatMap((item) => item.accessSystems.filter((system) => system.sync !== 'ok').map((system) => ({ studentId: item.studentId, system: system.system, sync: system.sync })))
  const bySystem = countBy(failing, 'system')
  return result({
    answer: `${plural(rows.length, 'credential')} reviewed; ${plural(failing.length, 'access sync exception')} ${failing.length === 1 ? 'needs' : 'need'} resolution across ${plural(new Set(failing.map((item) => item.studentId)).size, 'credential')}.`,
    nextAction: failing.length ? `Resolve the downstream ${failing[0].system}-access sync exception.` : 'Credentials are ready for issue.',
    records: [`Photo status · ${list(countBy(rows, 'photoStatus'))}`, `Credential status · ${list(countBy(rows, 'status'))}`, failing.length ? `Sync exceptions · ${list(bySystem)}` : 'Sync exceptions · none'],
    citations: ['credential issuance standard', 'identity proofing policy'], data: { syncExceptions: failing.length, bySystem },
  })
}

export const parking = (ctx, { studentId } = {}) => {
  const permits = studentId ? ctx.t.parkingPermits.filter((permit) => permit.studentId === studentId) : ctx.t.parkingPermits
  const crowded = ctx.t.parkingLots.filter((lot) => lot.occupancyPct >= 90)
  const upcoming = ctx.t.parkingRestrictions.filter((item) => new Date(item.endsAt) > new Date(ctx.asOf))
  return result({
    answer: `${plural(crowded.length, 'lot')} ${crowded.length === 1 ? 'is' : 'are'} at 90% or more; ${plural(upcoming.length, 'event restriction')} ${upcoming.length === 1 ? 'is' : 'are'} upcoming.`,
    nextAction: 'Present the time-bounded zone alternative before approval.',
    records: [...ctx.t.parkingLots.map((lot) => `${lot.name} · ${lot.occupancyPct}% full${lot.occupancyPct >= 90 ? ' · capacity alert' : ''}`), `Permits · ${list(countBy(permits, 'status')) || 'none'}`, ...upcoming.map((item) => `${item.name} · ${item.startsAt.slice(0, 10)}`)],
    citations: ['parking permit rules', 'event restriction policy'], data: { crowdedLots: crowded.map((lot) => lot.id), restrictions: upcoming },
  })
}
