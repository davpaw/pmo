import { countBy, list, number, plural, result } from './helpers.js'

const SEPARATED = [['aid-officer', 'bursar'], ['registrar', 'admissions-reader'], ['compliance-officer', 'it-administrator']]

export const people = (ctx) => {
  const { roleAssignments, advisorRelationships } = ctx.t
  const pending = roleAssignments.filter((item) => item.status === 'pending-approval')
  const rolesByStaff = new Map()
  for (const item of roleAssignments) rolesByStaff.set(item.staffId, [...(rolesByStaff.get(item.staffId) || []), item.role])
  const conflicts = [...rolesByStaff].filter(([, roles]) => SEPARATED.some(([a, b]) => roles.includes(a) && roles.includes(b)))
  return result({
    answer: `${plural(pending.length, 'role change')} await an access-owner review; ${conflicts.length ? `${conflicts.length} separation-of-duties conflicts are confirmed` : 'no separation-of-duties conflict is confirmed'}.`,
    nextAction: `Verify the ${advisorRelationships.length} temporary advisor relationships expire on ${advisorRelationships[0].expiresAt}.`,
    records: [`${number(roleAssignments.length)} role assignments · ${list(countBy(roleAssignments, 'role'))}`, ...pending.map((item) => `${item.role} · pending approval · scope ${item.scope}`), `Advisor relationships · ${advisorRelationships.length} temporary, expire ${advisorRelationships[0].expiresAt}`],
    citations: ['role assignment standard', 'least privilege policy'], data: { pending: pending.map((item) => item.id), conflicts: conflicts.map(([staffId]) => staffId), temporaryAdvisors: advisorRelationships.length },
  })
}

// Incident detail is restricted. The service returns identifiers, severity, owner and timing only.
export const safety = (ctx) => {
  const open = ctx.t.incidents.filter((incident) => incident.status !== 'closed')
  const due = (incident) => Math.round((new Date(incident.followUpDueAt) - new Date(ctx.asOf)) / 60000)
  const soon = open.filter((incident) => due(incident) >= 0).sort((a, b) => due(a) - due(b))
  return result({
    answer: `${plural(open.length, 'incident')} ${open.length === 1 ? 'is' : 'are'} open and each has an accountable responder; ${plural(ctx.t.incidents.length - open.length, 'incident')} closed.`,
    nextAction: 'Confirm the response boundary before sharing any sensitive detail.',
    records: [`Open by severity · ${list(countBy(open, 'severity'))}`, ...soon.slice(0, 3).map((incident) => `${incident.id} · ${incident.status.replace(/-/g, ' ')} · follow-up due in ${due(incident)} minutes`), `${plural(open.filter((incident) => due(incident) < 0).length, 'follow-up')} overdue`],
    citations: ['incident response protocol', 'controlled disclosure policy'],
    data: { open: open.map((incident) => ({ id: incident.id, severity: incident.severity, status: incident.status, responderId: incident.responderId, disclosure: incident.disclosure })) },
  })
}

export const operations = (ctx) => {
  const exceptions = ctx.t.operationalExceptions
  const unowned = exceptions.filter((item) => !item.ownerId)
  return result({
    answer: `${plural(unowned.length, 'dependency', 'dependencies')} need owners before they affect the published service window.`,
    nextAction: 'Assign the facilities dependency and notify the affected workflow owner.',
    records: [`${plural(exceptions.length, 'exception')} · ${list(countBy(exceptions, 'type'))}`, ...unowned.slice(0, 4).map((item) => `${item.type} · ${item.ref} · owner missing`), `${plural(exceptions.filter((item) => item.status === 'awaiting-confirmation').length, 'teaching assignment')} awaiting confirmation`],
    citations: ['operational handoff standard', 'service-level policy'], data: { unowned: unowned.map((item) => item.id), byType: countBy(exceptions, 'type') },
  })
}

export const compliance = (ctx) => {
  const { obligations, attestations } = ctx.t
  const overdueAttestations = attestations.filter((item) => item.status === 'overdue')
  const current = obligations.filter((item) => item.status === 'current')
  return result({
    answer: `${plural(current.length, 'obligation')} ${current.length === 1 ? 'has' : 'have'} current evidence; ${plural(overdueAttestations.length, 'attestation')} ${overdueAttestations.length === 1 ? 'is' : 'are'} overdue.`,
    nextAction: 'Escalate the overdue attestations to the policy owner.',
    records: obligations.map((item) => `${item.name} · ${item.regulation} · ${item.status}`).concat(`Attestations · ${list(countBy(attestations, 'status'))}`),
    citations: ['compliance evidence policy', 'attestation schedule'], data: { obligations, overdueAttestations: overdueAttestations.length },
  })
}

export const campusLife = (ctx, { studentId } = {}) => {
  const { events, eventRsvps, campusMessages } = ctx.t
  const open = events.filter((event) => event.status === 'open' && new Date(event.startsAt) > new Date(ctx.asOf))
  const mine = studentId ? eventRsvps.filter((rsvp) => rsvp.studentId === studentId) : []
  const counts = countBy(eventRsvps, 'eventId')
  const pending = campusMessages.filter((message) => message.status === 'pending-approval')
  return result({
    answer: `${plural(open.length, 'event')} ${open.length === 1 ? 'is' : 'are'} open for RSVP and ${plural(pending.length, 'campus message')} ${pending.length === 1 ? 'awaits' : 'await'} moderator approval.`,
    nextAction: 'RSVP or route the message through the moderator.',
    records: [...open.slice(0, 4).map((event) => `${event.name} · ${event.startsAt.slice(0, 10)} · ${counts[event.id] || 0}/${event.capacity} RSVPs`), `Messages · ${list(countBy(campusMessages, 'status'))}`, ...(studentId ? [`${plural(mine.length, 'RSVP')} on file for this student`] : [])],
    citations: ['campus-life publishing policy', 'event participation rules'], data: { openEvents: open.map((event) => event.id), pendingMessages: pending.map((message) => message.id) },
  })
}
