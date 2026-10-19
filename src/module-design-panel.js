/** The design card for a module, shown on its 4170 workspace page, with live numbers for modules that have a service. */
import { getModuleDesign, approverRolesFor, DESIGN_POLICIES } from './contracts/module-designs.js'

const roleLabel = (role) => String(role).replace(/[-_]/g, ' ')
const list = (items, escapeHtml, render) => `<ul>${items.map((item) => `<li>${render(item)}</li>`).join('')}</ul>`
const policyTitle = (id) => DESIGN_POLICIES.find((policy) => policy.id === id)?.title || id

const renderAsks = (card, escapeHtml) => list(card.asks, escapeHtml, (ask) => `<strong>${escapeHtml(roleLabel(ask.as))}:</strong> “${escapeHtml(ask.say)}”`)

const renderInbox = (card, escapeHtml) => list(card.inbox, escapeHtml, (item) => `<strong>${escapeHtml(item.title)}</strong> <small>${escapeHtml(item.kind)} · ${escapeHtml(item.actsAs.map(roleLabel).join(' and '))} · within ${escapeHtml(item.slaHours)} h</small><br /><span>${escapeHtml(item.trigger)}</span>`)

const renderProposals = (card, escapeHtml) => list(card.proposals, escapeHtml, (proposal) => {
  const approvers = approverRolesFor(proposal.workUnitId)
  const who = proposal.selfService ? 'The person it is about submits it; no approval.' : `Needs ${approvers.map(roleLabel).join(' and ')}.`
  const why = proposal.evidence.map((item) => `${item.kind}: ${item.source}`).join('; ')
  const policy = (proposal.policyIds || []).map(policyTitle).join('; ')
  const impact = proposal.simulation ? ` Simulated impact (${proposal.simulation.basis}): ${proposal.simulation.measures.join('; ')}.` : ''
  return `<strong>${escapeHtml(proposal.plan)}</strong><br /><span>${escapeHtml(who)}</span><br /><small>Why: ${escapeHtml(why)}.${policy ? ` Policy: ${escapeHtml(policy)}.` : ''}${escapeHtml(impact)}</small>`
})

const renderFull = (card, escapeHtml) => `
  <div class="module-design-live" data-design-live="${escapeHtml(card.moduleId)}" aria-live="polite"><span>Loading live numbers from the synthetic dataset…</span></div>
  <div class="module-design-grid">
    <section><h5>Ask</h5>${renderAsks(card, escapeHtml)}</section>
    <section><h5>Inbox</h5>${renderInbox(card, escapeHtml)}</section>
    <section class="module-design-wide"><h5>Proposals</h5>${renderProposals(card, escapeHtml)}</section>
    <section><h5>Privacy · ${escapeHtml(card.privacy.tier)}</h5>${list(card.privacy.rules, escapeHtml, escapeHtml)}</section>
    <section><h5>Done when</h5>${list(card.acceptance, escapeHtml, (task) => `${escapeHtml(roleLabel(task.persona))} can ${escapeHtml(task.task.charAt(0).toLowerCase() + task.task.slice(1))} <small>(${escapeHtml(task.via)})</small>`)}</section>
    <section><h5>Service and events</h5><p><code>${escapeHtml(card.service.packageName)}</code>: ${escapeHtml(card.service.methods.join(', '))}</p><p><small>Emits ${escapeHtml(card.events.emits.join(', '))}</small></p></section>
    <section><h5>Still open</h5>${list(card.gaps, escapeHtml, escapeHtml)}</section>
  </div>`

const renderOutline = (card, escapeHtml) => `
  <p><small>Outlined for wave ${escapeHtml(card.wave)}. Privacy tier: ${escapeHtml(card.privacy.tier)}.</small></p>
  <section><h5>Still open</h5>${list(card.gaps, escapeHtml, escapeHtml)}</section>`

export const renderModuleDesign = ({ item, escapeHtml }) => {
  const card = getModuleDesign(item?.id)
  if (!card) return ''
  const also = card.persona.also.length ? ` Also used by ${card.persona.also.map(roleLabel).join(', ')}.` : ''
  return `<section class="panel module-design" data-module-design="${escapeHtml(card.moduleId)}">
    <div class="section-heading"><div><p class="eyebrow">Module design · ${escapeHtml(card.depth)}</p><h3>${escapeHtml(card.headline)}</h3><p>Built for the ${escapeHtml(roleLabel(card.persona.primary))}.${escapeHtml(also)}</p></div></div>
    ${card.depth === 'designed' ? renderFull(card, escapeHtml) : renderOutline(card, escapeHtml)}
  </section>`
}

const money = (cents) => `$${(cents / 100).toLocaleString('en-US')}`

/** Each loader imports its service lazily, so the numbers cost nothing until a design card is opened. */
const LIVE = {
  admissions: async () => {
    const { createAdmissionsReadHandlers } = await import('@highered/admissions')
    const queue = createAdmissionsReadHandlers()['highered.admissions.queue'].run({ query: {} })
    const total = Object.values(queue.stages).reduce((sum, count) => sum + count, 0)
    return [['Applications on file', total], ['Ready for a decision', queue.stages['decision-ready'] || 0], ['With a document missing', queue.missingDocuments]]
  },
  recruiting: async () => {
    const { createRecruitingReadHandlers } = await import('@highered/recruiting')
    const cohort = createRecruitingReadHandlers()['highered.recruiting.cohort']
    const all = cohort.run({ query: {} })
    const campaign = cohort.run({ query: { campaignId: 'CMP-2' } })
    return [['Prospects', all.size], ['Spring campaign audience', campaign.size], ['Left out: duplicates or no consent', campaign.excludedDuplicates + campaign.excludedNoConsent]]
  },
  programs: async () => {
    const { createProgramsReadHandlers } = await import('@highered/programs')
    const queue = createProgramsReadHandlers()['highered.programs.curriculum-map']({ query: {} }).revisions
    return [['Revisions open', queue.length], ['Reviewed by the committee', queue.filter((row) => row.reviewer === 'curriculum-committee').length], ['Large enough for the dean', queue.filter((row) => row.reviewer === 'dean').length]]
  },
  registration: async () => {
    const { createRegistrationService } = await import('@highered/student-registration')
    const service = createRegistrationService()
    const seats = service.seatPressure('2026-fall')
    return [['Sections this term', seats.sections], ['Sections full', seats.full], ['Seats still open', seats.seatsOpen], ['Override requests waiting', service.overrideQueue().length]]
  },
  academics: async () => {
    const { createAcademicsService } = await import('@highered/student-academics')
    return [['Students off track for graduation', createAcademicsService().offTrackCount()]]
  },
  catalog: async () => {
    const { createCatalogService } = await import('@highered/catalog')
    const service = createCatalogService()
    const published = service.releases().find((item) => item.status === 'published')
    return [['Published release', published?.id || 'none'], ['Source conflicts to review', service.conflicts({ status: 'review-required' }).length]]
  },
  'schedule-optimizer': async () => {
    const { createScheduleService } = await import('@highered/schedule-optimizer')
    const scenario = createScheduleService().scenario('2026-fall')
    return [['Sections', scenario.sections], ['Unassigned', `${scenario.unassigned} (${scenario.unassignedPct}%)`], ['Hard violations', scenario.hardViolations]]
  },
  records: async () => {
    const { createRecordsService } = await import('@highered/student-records')
    const service = createRecordsService()
    const backlog = service.requestBacklog()
    return [['Requests waiting too long', backlog.stale], ['Active releases', service.releaseSummary().active]]
  },
  finances: async () => {
    const { createFinanceService } = await import('@highered/finance-operations')
    const receivables = createFinanceService().receivables()
    return [['Accounts owing', receivables.accountsOwing], ['Outstanding', money(receivables.outstandingCents)], ['On a payment plan', receivables.activePlans]]
  },
  'student-aid': async () => {
    const { createStudentAidService } = await import('@highered/student-aid')
    const backlog = createStudentAidService().backlog()
    return [['Verifications pending', backlog.verificationsPending], ['Oldest waiting, in days', backlog.oldestVerificationDays], ['Awards disbursed', backlog.awardsByStatus.disbursed || 0]]
  },
  'aid-eligibility': async () => {
    const { createEligibilityService } = await import('@highered/aid-eligibility')
    const summary = createEligibilityService().reviewSummary()
    return [['Students under SAP review', summary.total], ['On warning', summary.byStatus.warning || 0], ['Suspended', summary.byStatus.suspended || 0]]
  },
  support: async () => {
    const { createSupportService } = await import('@highered/student-support')
    const load = createSupportService().caseload()
    return [['Open cases', load.open], [`Waiting more than ${load.staleAfterDays} days`, load.waitingTooLong], ['Need a consent check', load.consentNeeded]]
  },
  'student-health': async () => {
    const { createStudentHealthService } = await import('@highered/student-health')
    const summary = createStudentHealthService().summary()
    return [['Immunizations complete', summary.byStatus.complete || 0], ['Pending', summary.byStatus.pending || 0], ['Overdue', summary.byStatus.overdue || 0]]
  },
  'student-id': async () => {
    const { createStudentIdService, issueReadiness } = await import('@highered/student-id')
    const readiness = issueReadiness(createStudentIdService())
    return [['Ready to issue', readiness.readyToIssue], ['Held by an access sync', readiness.heldBySync], ['Photo rejected', readiness.photoRejected]]
  },
  people: async () => {
    const { createPeopleDirectory } = await import('@highered/people')
    const summary = createPeopleDirectory().reviewSummary()
    return [['Role assignments', summary.assignments], ['Waiting for approval', summary.pendingApproval], ['Staff holding a separated pair', summary.separationConflicts]]
  },
  dorms: async () => {
    const { createHousingService } = await import('@highered/dorms')
    const beds = createHousingService().availability()
    return [['Open beds', beds.open], ['Open accessible beds', beds.openAccessible], ['Accessible reserve short by', beds.reserveShort]]
  },
  'food-plans': async () => {
    const { createDiningService } = await import('@highered/food-plans')
    const pace = createDiningService().pace()
    return [['Plans on pace', pace.onPace], ['Running low', pace.runningLow], ['Term elapsed, percent', pace.termProgressPct]]
  },
  parking: async () => {
    const { createParkingPermitView } = await import('@highered/parking')
    const permits = createParkingPermitView().permitSummary()
    return [['Active permits', permits.byStatus.active || 0], ['Pending', permits.byStatus.pending || 0], ['On the waitlist', permits.byStatus.waitlist || 0]]
  },
  safety: async () => {
    const { createSafetyBrief } = await import('@highered/safety')
    const brief = createSafetyBrief().brief()
    return [['Open incidents', brief.open], ['Overdue follow-ups', brief.overdueFollowUps], ['Responders', brief.responders]]
  },
  'campus-life': async () => {
    const { createCampusLifeService } = await import('@highered/campus-life')
    const events = createCampusLifeService().eventSummary()
    return [['Open events', events.open], ['Full', events.full], ['Drafts', events.draft]]
  },
  reports: async () => {
    const { createReportsService } = await import('@highered/reports')
    const service = createReportsService()
    const catalog = service.catalog()
    return [['Governed metrics', catalog.metrics.length], ['Splits', catalog.dimensions.length], ['Data as of', service.freshness().asOf.slice(0, 10)]]
  },
  enrollment: async () => {
    const { createEnrollmentReadHandlers } = await import('@highered/enrollment')
    const scenario = createEnrollmentReadHandlers()['highered.enrollment.yield-scenario'].run()
    return [['Offers accepted', scenario.accepted], ['Offers still open', scenario.open], ['Expected enrollments, no change', scenario.scenarioA.toFixed(1)], ['Expected enrollments, targeted aid', scenario.scenarioB.toFixed(1)], ['Added aid', money(scenario.addedAidCents)]]
  },
}

/** Fill the live-number strips; values are set as text, never as markup. */
export const bindModuleDesign = () => {
  document.querySelectorAll('[data-design-live]').forEach(async (strip) => {
    const load = LIVE[strip.dataset.designLive]
    if (!load) { strip.remove(); return }
    try {
      const facts = await load()
      strip.replaceChildren(...facts.map(([label, value]) => {
        const cell = document.createElement('div')
        const number = document.createElement('strong')
        number.textContent = String(value)
        const caption = document.createElement('span')
        caption.textContent = label
        cell.append(number, caption)
        return cell
      }))
    } catch {
      strip.textContent = 'Live numbers are not available.'
    }
  })
}
