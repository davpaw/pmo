import { html } from '@highered/shared-ui'
import { definePart, defineModule, personOf, roleOf, routeAssistant, routeLabel } from '@highered/ui-kernel'
import { requestsPart } from '@highered/ui-requests'
import {
  DEFAULT_TARGET_KINDS, addTargetKind, applyKindChange, campaignReport, checkDraft, clonePackage, composePackage, decidePackage, dispatchPackage, exportReport, removeTargetKind, revisePackage, routeApproval, sendGate,
} from '@highered/recruiting'
import { RECRUITING_ERRORS, audienceOf, campaignProposal, campaignStatus, cohortBuilder, SAMPLE_PROPOSAL_ID, sampleCampaignProposal } from './data.js'
import { renderCampaignDecisions } from './approver-view.js'
import { APPROVER_ORGS, PACKAGE_ORG, REGISTRY } from './campaign-fixtures.js'
import { renderPackageReview } from './package-view.js'
import { renderApprovalLimits } from './limits-view.js'
import { funnelIntent, leftOutIntent, reachIntent, stagesIntent, stuckIntent, widenIntent } from './pipeline-assistant.js'
import { approverAsks, campaignStatusIntent, limitDetailIntent, publishedCohortsIntent, queueIntent, recruiterAsks, settingsIntent } from './recruiting-asks.js'
import { campaignText } from './campaign-copy.js'
import { WIZARD_ACTIONS, WIZARD_PREVIEW, WIZARD_SUBMIT, campaignInput, focusAfterStep, nextFormWizard, packageInput, parseKey, submitFormWizard, targetFields, wizardEventOf, wizardIdOf } from './recruiting-wizards.js'
import { CAMPAIGN_PANES, patchFromFields, renderCampaigns, renderCohorts, renderPipeline, renderTargets } from './views.js'
import { recruitingApi, recruitingCohortRead, recruitingResources } from './api.js'

export * from './data.js'
export { patchFromFields } from './views.js'

const MAX_NAME = 80
const withoutWizard = (wizards = {}, key) => Object.fromEntries(Object.entries(wizards).filter(([id]) => id !== key))
const WIZARD_REFUSAL = Object.freeze({ package: 'PACKAGE_REJECTED', campaign: 'CAMPAIGN_INVALID', target: 'TARGET_REJECTED' })
const text = (value, limit) => String(value ?? '').trim().slice(0, limit)

/**
 * The demonstration holds one sample campaign request so the approver's queue shows what a request looks like. It is built by
 * the real campaign rules, goes to the queue through the requests service, and is seeded once. A host connected to a platform
 * never builds local state, so it never seeds this.
 */
const sampleRequest = (ctx) => {
  if (ctx.get().proposals.some((proposal) => proposal.id === SAMPLE_PROPOSAL_ID)) return {}
  const { ledger, ...patch } = ctx.services.requests.propose(sampleCampaignProposal(DEFAULT_TARGET_KINDS[0], ctx.nowIso()))
  return patch
}

/**
 * Recruiting domain: the target kinds (international, medical, staff, professor
 * and any added), the campaigns built for them, and who may change which setting.
 * Campaigns that need approval go to the requests queue; nothing sends until the
 * approver has decided.
 */
export const recruitingPart = definePart({
  id: 'recruiting',
  requires: [requestsPart],
  errors: RECRUITING_ERRORS,

  state: (ctx) => ({
    now: ctx.nowIso(),
    targetKinds: DEFAULT_TARGET_KINDS,
    activeKindId: DEFAULT_TARGET_KINDS[0].id,
    campaigns: [],
    packages: [],
    submittedPackages: [],
    packageDecisions: [],
    deliveries: [],
    campaignPane: 'build',
    libraryFilter: {},
    reportFilter: {},
    reportReplay: null,
    reportExport: null,
    cloneDiffs: {},
    cloneProblems: [],
    packageProblems: [],
    reviewProblem: null,
    dispatchProblems: [],
    draftProblems: [],
    targetErrors: [],
    limitHistory: [],
    campaignDraft: null,
    targetPreview: null,
    wizards: {},
    cohortProblem: null,
    limitPending: null,
    limitPreview: null,
    cohortPreview: null,
    publishedCohorts: cohortBuilder().cohorts(),
  }),
  onRoleChange: (ctx) => ({ now: ctx.nowIso(), reportExport: null, cloneProblems: [], draftProblems: [], packageProblems: [], reviewProblem: null, targetErrors: [], limitPending: null, limitPreview: null, campaignDraft: null, targetPreview: null, wizards: {}, cohortProblem: null, ...sampleRequest(ctx) }),

  actions: (ctx) => {
    const canReport = () => ctx.can('campaign.create') || ctx.can('package.review')
    const kindOf = (id) => ctx.get().targetKinds.find((kind) => kind.id === id)

    const wholeNumber = (value) => (String(value ?? '').trim() === '' ? NaN : Number(value))
    const configure = (id, patch = {}, { raised = false } = {}) => {
      const state = ctx.get()
      const kind = kindOf(id)
      if (!kind) return { ok: false, code: 'NOT_FOUND' }
      const limitChange = 'autoSendBelow' in patch
      if (limitChange && (!ctx.can('target.limits') || kind.approverRole !== state.role)) return ctx.denied()
      if (Object.keys(patch).some((key) => key !== 'autoSendBelow') && !ctx.can('target.configure')) return ctx.denied()
      if (ctx.degraded()) return ctx.paused()
      const result = applyKindChange(state.targetKinds, id, patch)
      if (!result.ok) return ctx.fail('TARGET_REJECTED', { targetErrors: result.errors, ...ctx.flash(result.errors[0].message, 'warn') })
      const changed = Object.keys(patch).filter((key) => JSON.stringify(patch[key]) !== JSON.stringify(kind[key]))
      if (changed.length === 0) {
        ctx.set({ targetErrors: [], ...ctx.flash('Nothing changed') })
        return { ok: true, changed }
      }
      const limitMoved = changed.includes('autoSendBelow')
      const detail = limitMoved ? ` (approval limit ${kind.autoSendBelow} to ${patch.autoSendBelow}${raised ? ', raise confirmed' : ''})` : ''
      ctx.set({
        targetKinds: result.kinds, targetErrors: [], targetPreview: null,
        ...(limitMoved ? { limitHistory: [{ kindId: id, kindLabel: kind.label, from: kind.autoSendBelow, to: patch.autoSendBelow, at: ctx.nowIso(), by: personOf(state.role), raised }, ...state.limitHistory] } : {}),
        ...ctx.record(raised ? 'policy.limit_raised' : 'policy.target_configured', id, `${kind.label}: changed ${changed.join(', ')}${detail}`),
        ...ctx.flash(limitMoved ? campaignText(state, raised ? 'flash.raised' : 'flash.saved', { kind: kind.label }) : `${kind.label} settings saved`),
      })
      return { ok: true, changed }
    }

    return {
      /** Which part of the Campaigns screen is shown: Build, Library or Report. Display only. */
      campaignPane(pane) {
        if (!CAMPAIGN_PANES.includes(pane)) return { ok: false, code: 'NOT_FOUND' }
        ctx.set({ campaignPane: pane })
        return { ok: true }
      },

      selectTarget(id) {
        if (!kindOf(id)) return { ok: false, code: 'NOT_FOUND' }
        ctx.set({ activeKindId: id, draftProblems: [], targetErrors: [], campaignDraft: null, targetPreview: null })
        return { ok: true }
      },

      /** From the pipeline: open the campaign form for this kind and channel. Nothing is created; the recruiter still writes and submits it. */
      startCampaign(kindId, channel) {
        if (!ctx.can('campaign.create')) return ctx.denied()
        const kind = kindOf(kindId)
        if (!kind) return { ok: false, code: 'NOT_FOUND' }
        if (!kind.channels.includes(channel)) return ctx.refuse('CHANNEL_NOT_ALLOWED')
        ctx.set({ activeKindId: kindId, campaignDraft: { kindId, channel }, wizards: withoutWizard(ctx.get().wizards, `campaign:${kindId}`), draftProblems: [], targetErrors: [], route: 'campaigns', campaignPane: 'build', hostView: null, drawer: null })
        return { ok: true }
      },

      /**
       * The package, target and campaign wizards (step 8.2.29). A button changes only the wizard's own view state, kept in the host
       * state until it is submitted or cancelled; nothing is created, saved or sent from here.
       */
      formWizard(key, event = {}) {
        const state = ctx.get(), next = parseKey(key) && nextFormWizard(state, key, event)
        if (!next) return { ok: false, code: 'NOT_FOUND' }
        ctx.set({ wizards: next.discard ? withoutWizard(state.wizards, key) : { ...state.wizards, [key]: next.snapshot } })
        return { ok: true }
      },

      /**
       * Reads a wizard's answers for Submit or Check the audience: the input the old form handed to its action, or the Review step with
       * what is missing. The caller runs the old action with it, so permission, policy, consent and approval are still that action's.
       */
      readFormWizard(key, field) {
        const state = ctx.get(), parsed = parseKey(key), read = parsed && submitFormWizard(state, key, field)
        if (!read) return { ok: false, code: 'NOT_FOUND' }
        ctx.set({ wizards: { ...state.wizards, [key]: read.snapshot } })
        if (!read.ok) return { ok: false, code: WIZARD_REFUSAL[parsed.form] }
        if (parsed.form === 'package') return { ok: true, form: 'package', input: packageInput(read.answers) }
        const kind = kindOf(parsed.kindId)
        if (!kind) return { ok: false, code: 'NOT_FOUND' }
        return parsed.form === 'campaign'
          ? { ok: true, form: 'campaign', kindId: kind.id, input: campaignInput(read.answers) }
          : { ok: true, form: 'target', kindId: kind.id, patch: patchFromFields(kind, targetFields(kind, read.answers), 'settings') }
      },

      /** After the old action ran: a created package, campaign or saved setting clears its wizard; a refusal leaves the answers on Review. */
      finishFormWizard(key, ok) {
        if (ok) ctx.set({ wizards: withoutWizard(ctx.get().wizards, key) })
        return { ok: true }
      },

      /** Recruiters change filters, channels and notices. Only the approver of a kind changes its approval limit. */
      configureTarget(id, patch = {}) { return configure(id, patch) },

      /** Read-only: what a limit would do to today's audiences. Nothing changes and nothing is recorded. */
      previewLimit(id, value) {
        const kind = kindOf(id)
        if (!kind) return { ok: false, code: 'NOT_FOUND' }
        if (!ctx.can('target.limits') || kind.approverRole !== ctx.get().role) return ctx.denied()
        const checked = applyKindChange(ctx.get().targetKinds, id, { autoSendBelow: wholeNumber(value) })
        if (!checked.ok) return ctx.fail('TARGET_REJECTED', { targetErrors: checked.errors, limitPreview: null })
        ctx.set({ targetErrors: [], limitPending: null, limitPreview: { kindId: id, value: wholeNumber(value) } })
        return { ok: true }
      },

      /** The approver's limit form. Lowering saves at once; raising waits for confirmLimit, because it lets larger campaigns go unreviewed. */
      requestLimit(id, value) {
        const kind = kindOf(id)
        if (!kind) return { ok: false, code: 'NOT_FOUND' }
        if (!ctx.can('target.limits') || kind.approverRole !== ctx.get().role) return ctx.denied()
        const next = wholeNumber(value)
        const checked = applyKindChange(ctx.get().targetKinds, id, { autoSendBelow: next })
        if (!checked.ok) return ctx.fail('TARGET_REJECTED', { targetErrors: checked.errors, limitPending: null, limitPreview: null })
        if (next <= kind.autoSendBelow) { ctx.set({ limitPending: null, limitPreview: null }); return configure(id, { autoSendBelow: next }) }
        if (ctx.degraded()) return ctx.paused()
        ctx.set({ limitPending: { kindId: id, value: next }, limitPreview: null, targetErrors: [] })
        return { ok: true, needsConfirmation: true }
      },

      confirmLimit() {
        const pending = ctx.get().limitPending
        if (!pending) return { ok: false, code: 'NOT_FOUND' }
        ctx.set({ limitPending: null })
        return configure(pending.kindId, { autoSendBelow: pending.value }, { raised: true })
      },

      cancelLimit() {
        ctx.set({ limitPending: null, limitPreview: null })
        return { ok: true }
      },

      /**
       * Read-only: who the settings in the form would reach, counted by the recruiting service, before anything is saved. The
       * same rules as saving apply, so a change the domain would refuse shows its reason here. Nothing is recorded or changed.
       */
      previewTarget(id, patch = {}) {
        if (!ctx.can('target.configure')) return ctx.denied()
        const state = ctx.get(), kind = kindOf(id)
        if (!kind) return { ok: false, code: 'NOT_FOUND' }
        const result = applyKindChange(state.targetKinds, id, patch)
        if (!result.ok) return ctx.fail('TARGET_REJECTED', { targetErrors: result.errors, targetPreview: { kindId: id, patch, rows: [] } })
        const next = result.kinds.find((item) => item.id === id)
        const rows = next.channels.map((channel) => {
          const audience = audienceOf(next, channel)
          return { channel, matched: audience.matched, excludedDuplicates: audience.excludedDuplicates, excludedNoConsent: audience.excludedNoConsent, size: audience.size, approvalRequired: audience.approval.required, before: kind.channels.includes(channel) ? audienceOf(kind, channel).size : null }
        })
        ctx.set({ targetErrors: [], targetPreview: { kindId: id, patch, rows } })
        return { ok: true, rows }
      },

      addTarget(input = {}) {
        if (!ctx.can('target.configure')) return ctx.denied()
        if (ctx.degraded()) return ctx.paused()
        const result = addTargetKind(ctx.get().targetKinds, input)
        if (!result.ok) return ctx.fail('TARGET_REJECTED', { targetErrors: result.errors, ...ctx.flash(result.errors[0].message, 'warn') })
        const added = result.kinds.at(-1)
        ctx.set({
          targetKinds: result.kinds, activeKindId: added.id, targetErrors: [], targetPreview: null,
          ...ctx.record('policy.target_added', added.id, `${added.label}: new target kind, approval required for every campaign`),
          ...ctx.flash(`${added.label} added`),
        })
        return { ok: true, id: added.id }
      },

      removeTarget(id) {
        if (!ctx.can('target.configure')) return ctx.denied()
        if (ctx.degraded()) return ctx.paused()
        const kind = kindOf(id)
        const result = removeTargetKind(ctx.get().targetKinds, id)
        if (!result.ok) return ctx.fail('TARGET_REJECTED', { targetErrors: result.errors, ...ctx.flash(result.errors[0].message, 'warn') })
        ctx.set({
          targetKinds: result.kinds, activeKindId: ctx.get().activeKindId === id ? result.kinds[0].id : ctx.get().activeKindId, targetErrors: [], targetPreview: null,
          ...ctx.record('policy.target_removed', id, `${kind.label}: target kind removed`),
          ...ctx.flash(`${kind.label} removed`, 'warn'),
        })
        return { ok: true }
      },

      createCampaign(kindId, input = {}) {
        if (!ctx.can('campaign.create')) return ctx.denied()
        if (ctx.degraded()) return ctx.paused()
        const kind = kindOf(kindId)
        if (!kind) return { ok: false, code: 'NOT_FOUND' }
        const name = text(input.name, MAX_NAME)
        if (!name) return ctx.refuse('CAMPAIGN_INVALID')
        const channel = text(input.channel, 10) || kind.channels[0]
        const draft = { subject: text(input.subject, 200), body: text(input.body, 2100) }
        const checked = checkDraft(kind, draft)
        if (!checked.ok) return ctx.fail('DRAFT_REJECTED', { draftProblems: checked.problems, ...ctx.flash('The message was not accepted', 'warn') })
        const audience = audienceOf(kind, channel)
        if (!audience.ok) return ctx.refuse('CHANNEL_NOT_ALLOWED')
        if (audience.size === 0) return ctx.refuse('EMPTY_AUDIENCE')

        const campaign = {
          id: ctx.newId('cmp'), kindId: kind.id, kindLabel: kind.label, name, channel, subject: draft.subject, body: draft.body,
          audienceSize: audience.size, proposalId: null, createdAt: ctx.nowIso(), sentAt: null,
        }
        if (audience.approval.required) {
          const proposal = campaignProposal({ id: ctx.newId('prop'), kind, campaign, audience, now: ctx.nowIso() })
          campaign.proposalId = proposal.id
          ctx.set({ draftProblems: [], campaignDraft: null, campaigns: [campaign, ...ctx.get().campaigns], ...ctx.services.requests.propose(proposal), ...ctx.flash('Sent for approval') })
          return { ok: true, campaignId: campaign.id, proposalId: proposal.id, approval: audience.approval }
        }
        ctx.set({
          draftProblems: [], campaignDraft: null, campaigns: [campaign, ...ctx.get().campaigns],
          ...ctx.record('campaign.created', campaign.id, `${name}: ${audience.size} ${kind.label.toLowerCase()} contacts, below the approval limit`),
          ...ctx.flash('Campaign ready to send'),
        })
        return { ok: true, campaignId: campaign.id, proposalId: null, approval: audience.approval }
      },

      /**
       * Compose a governed package: approved sections and media for a published cohort, checked per channel and frozen.
       * Nothing is sent and nothing is approved here; approval routing is step 8.52.4 and dispatch is 8.52.5.
       */
      composePackage(input = {}) {
        if (!ctx.can('campaign.create')) return ctx.denied()
        if (ctx.degraded()) return ctx.paused()
        const state = ctx.get()
        const cohort = state.publishedCohorts.find((item) => item.id === input.cohortId)
        const channels = Array.isArray(input.channels) ? input.channels : []
        const result = composePackage({
          id: ctx.newId('pkg'), orgId: PACKAGE_ORG, author: personOf(state.role), cohort, channels,
          sectionIds: Array.isArray(input.sectionIds) ? input.sectionIds : [], mediaByChannel: input.mediaByChannel ?? {},
          requiredSectionIds: ['unsubscribe-notice'],
        }, REGISTRY, Date.parse(ctx.nowIso()))
        if (!result.ok) return ctx.fail('PACKAGE_REJECTED', { packageProblems: result.problems, ...ctx.flash('The package was not created', 'warn') })
        const pkg = result.package
        ctx.set({
          now: ctx.nowIso(),
          packageProblems: [], packages: [pkg, ...state.packages],
          ...ctx.record('campaign.package.frozen', pkg.id, `${pkg.channels.join(', ')} package frozen for ${pkg.cohort.snapshotId}, content ${pkg.contentHash.slice(0, 12)}`),
          ...ctx.flash('Package frozen. It needs approval before anything can be sent.'),
        })
        return { ok: true, packageId: pkg.id, gate: sendGate(pkg, [], Date.parse(ctx.nowIso())) }
      },

      /** Submit a frozen package for review. The reviewers are computed from ownership, channel risk and people types first. */
      submitPackage(id) {
        if (!ctx.can('campaign.create')) return ctx.denied()
        if (ctx.degraded()) return ctx.paused()
        const state = ctx.get()
        const pkg = state.packages.find((item) => item.id === id)
        if (!pkg) return { ok: false, code: 'NOT_FOUND' }
        if (state.submittedPackages.includes(id)) return ctx.refuse('ALREADY_SUBMITTED')
        const route = routeApproval(pkg)
        ctx.set({
          now: ctx.nowIso(),
          submittedPackages: [id, ...state.submittedPackages],
          ...ctx.record('campaign.package.submitted', id, `Sent for review to ${route.orgs.join(', ')}${route.independentReview ? ', independent review required' : ''}`),
          ...ctx.flash('Sent for review'),
        })
        return { ok: true, route }
      },

      /** An approver decides for one organization, with a reason. The package's own author cannot decide when independent review is required. */
      decidePackage(id, input = {}) {
        if (!ctx.can('package.review')) return ctx.denied()
        if (ctx.degraded()) return ctx.paused()
        const state = ctx.get()
        const pkg = state.packages.find((item) => item.id === id)
        if (!pkg || !state.submittedPackages.includes(id)) return { ok: false, code: 'NOT_FOUND' }
        if (!(APPROVER_ORGS[state.role] ?? []).includes(input.orgId)) return ctx.denied()
        const result = decidePackage(pkg, state.packageDecisions, { reviewer: personOf(state.role), orgId: input.orgId, decision: input.decision, rationale: input.rationale }, Date.parse(ctx.nowIso()))
        if (!result.ok) return ctx.fail('PACKAGE_DECISION_REFUSED', { reviewProblem: { id, code: result.code }, ...ctx.flash('The decision was not recorded', 'warn') })
        ctx.set({
          now: ctx.nowIso(),
          reviewProblem: null, packageDecisions: result.decisions,
          ...ctx.record(`campaign.package.${result.record.decision}d`, id, `${result.record.reviewer} for ${result.record.orgId}: ${result.record.rationale}`),
          ...ctx.flash(result.record.decision === 'approve' ? 'Approved' : 'Declined'),
        })
        return { ok: true, record: result.record }
      },

      /** Change a package. It becomes the next version and earlier approvals stop counting. */
      revisePackage(id, changes = {}) {
        if (!ctx.can('campaign.create')) return ctx.denied()
        if (ctx.degraded()) return ctx.paused()
        const state = ctx.get()
        const pkg = state.packages.find((item) => item.id === id)
        if (!pkg) return { ok: false, code: 'NOT_FOUND' }
        const result = revisePackage(pkg, state.packageDecisions, changes, REGISTRY, Date.parse(ctx.nowIso()))
        if (!result.ok) return ctx.fail('PACKAGE_REJECTED', { packageProblems: result.problems, ...ctx.flash('The change was not accepted', 'warn') })
        ctx.set({
          now: ctx.nowIso(),
          packageProblems: [], packages: [result.package, ...state.packages.filter((item) => item.id !== id)],
          submittedPackages: state.submittedPackages.filter((item) => item !== id),
          ...ctx.record('campaign.package.revised', id, `Version ${result.package.version}: ${result.changed.join(', ')} changed, ${result.invalidatedApprovals} approvals no longer count`),
          ...ctx.flash('New version created. It needs review again.'),
        })
        return { ok: true, changed: result.changed, invalidatedApprovals: result.invalidatedApprovals }
      },

      /**
       * Send an approved package through the channel adapters. The email and SMS adapters here are simulated and Instagram is
       * dry-run: nothing leaves the system, and every outcome says so. The result is kept as delivery records.
       */
      dispatchPackage(id) {
        if (!ctx.can('campaign.send')) return ctx.denied()
        if (ctx.degraded()) return ctx.paused()
        const state = ctx.get()
        const pkg = state.packages.find((item) => item.id === id)
        if (!pkg) return { ok: false, code: 'NOT_FOUND' }
        if (state.deliveries.some((item) => item.packageId === id && item.contentHash === pkg.contentHash)) return ctx.refuse('ALREADY_DISPATCHED')
        const result = dispatchPackage(pkg, state.packageDecisions, REGISTRY, { now: Date.parse(ctx.nowIso()) })
        if (!result.ok) return ctx.fail('PACKAGE_DISPATCH_BLOCKED', { dispatchProblems: result.problems, now: ctx.nowIso(), ...ctx.flash('The package cannot be sent yet', 'warn') })
        ctx.set({
          now: ctx.nowIso(), dispatchProblems: [], deliveries: [...result.deliveries, ...state.deliveries],
          ...ctx.record('campaign.package.dispatched', id, result.deliveries.map((item) => `${item.channel}: ${item.status}`).join(', ')),
          ...ctx.flash('Run through the channels. Nothing was really sent.'),
        })
        return { ok: true, deliveries: result.deliveries }
      },

      /** Which packages the governance report shows. Read-only: nothing here changes a package. */
      filterReport(filter = {}) {
        if (!canReport()) return ctx.denied()
        const pick = (key) => String(filter[key] ?? '').slice(0, 40)
        ctx.set({ now: ctx.nowIso(), campaignPane: 'report', reportFilter: { channel: pick('channel'), ownerOrg: pick('ownerOrg'), peopleType: pick('peopleType'), approval: pick('approval'), execution: pick('execution') }, reportExport: null })
        return { ok: true }
      },

      /** Open the replay of one package version, or close it with no id. */
      replaySend(id) {
        if (!canReport()) return ctx.denied()
        if (id && !ctx.get().packages.some((item) => item.id === id)) return { ok: false, code: 'NOT_FOUND' }
        ctx.set({ now: ctx.nowIso(), campaignPane: 'report', reportReplay: id || null })
        return { ok: true }
      },

      /** Make the export of what the report shows now, as CSV or JSON. The audit trail records that it was made. */
      exportGovernance(format = 'csv') {
        if (!canReport()) return ctx.denied()
        if (!['csv', 'json'].includes(format)) return { ok: false, code: 'NOT_FOUND' }
        const state = ctx.get()
        const report = campaignReport({ packages: state.packages, decisions: state.packageDecisions, deliveries: state.deliveries, now: Date.parse(ctx.nowIso()) }, Object.fromEntries(Object.entries(state.reportFilter ?? {}).filter(([, value]) => value)))
        const text = exportReport(report, format)
        ctx.set({ now: ctx.nowIso(), campaignPane: 'report', reportExport: { format, text, rows: report.rows.length }, ...ctx.record('campaign.report.exported', 'report', `Exported ${report.rows.length} package versions as ${format.toUpperCase()}`) })
        return { ok: true, format, rows: report.rows.length, text }
      },

      /** Which prior packages the library shows. Only what the filter allows; nothing here changes a package. */
      filterLibrary(filter = {}) {
        const pick = (key) => String(filter[key] ?? '').slice(0, 40)
        ctx.set({ now: ctx.nowIso(), campaignPane: 'library', libraryFilter: { channel: pick('channel'), ownerOrg: pick('ownerOrg'), peopleType: pick('peopleType'), state: pick('state'), query: pick('query') } })
        return { ok: true }
      },

      /**
       * Clone an approved or sent package into a new draft. The clone keeps a link to its source and a field-level diff, is
       * checked again from scratch, and needs its own review before it can go anywhere.
       */
      clonePackage(sourceId, input = {}) {
        if (!ctx.can('campaign.create')) return ctx.denied()
        if (ctx.degraded()) return ctx.paused()
        const state = ctx.get()
        const source = state.packages.find((item) => item.id === sourceId)
        if (!source) return { ok: false, code: 'NOT_FOUND' }
        const cohort = input.cohortId ? state.publishedCohorts.find((item) => item.id === input.cohortId) : undefined
        if (input.cohortId && !cohort) return ctx.fail('PACKAGE_REJECTED', { cloneProblems: [{ code: 'COHORT_NOT_PUBLISHED' }], now: ctx.nowIso(), ...ctx.flash('The clone was not created', 'warn') })
        const edits = {}
        if (Array.isArray(input.channels)) edits.channels = input.channels
        if (Array.isArray(input.sectionIds)) edits.sectionIds = input.sectionIds
        if (cohort && !(cohort.id === source.cohort.cohortId && cohort.version === source.cohort.version)) edits.cohort = cohort
        for (const key of Object.keys(input.extra ?? {})) edits[key] = input.extra[key]
        const result = clonePackage(source, { decisions: state.packageDecisions, deliveries: state.deliveries }, edits, REGISTRY, { id: ctx.newId('pkg'), author: personOf(state.role), now: Date.parse(ctx.nowIso()) })
        if (!result.ok) return ctx.fail('PACKAGE_REJECTED', { cloneProblems: result.problems, now: ctx.nowIso(), ...ctx.flash('The clone was not created', 'warn') })
        const pkg = result.package
        ctx.set({
          now: ctx.nowIso(), cloneProblems: [], packages: [pkg, ...state.packages], cloneDiffs: { ...state.cloneDiffs, [pkg.id]: result.diff },
          ...ctx.record('campaign.package.cloned', pkg.id, `Cloned from ${source.id} v${source.version}; changed: ${result.diff.governed.join(', ') || 'nothing'}`),
          ...ctx.flash('Clone created. It needs review before anything can be sent.'),
        })
        return { ok: true, packageId: pkg.id, diff: result.diff, requiresReapproval: result.requiresReapproval }
      },

      sendCampaign(id) {
        if (!ctx.can('campaign.send')) return ctx.denied()
        const state = ctx.get()
        const campaign = state.campaigns.find((item) => item.id === id)
        if (!campaign) return { ok: false, code: 'NOT_FOUND' }
        if (ctx.degraded()) return ctx.paused()
        if (campaignStatus(state, campaign) !== 'ready') return ctx.refuse('NOT_READY')
        // Re-check against the kind as configured now: the audience must be what was reviewed.
        const kind = kindOf(campaign.kindId)
        const audience = kind ? audienceOf(kind, campaign.channel) : null
        if (!audience?.ok || audience.size !== campaign.audienceSize || (audience.approval.required && !campaign.proposalId)) return ctx.refuse('AUDIENCE_CHANGED')
        ctx.set({
          campaigns: state.campaigns.map((item) => (item.id === id ? { ...item, sentAt: ctx.nowIso() } : item)),
          ...ctx.record('campaign.sent', id, `${campaign.name}: sent to ${campaign.audienceSize} contacts by ${campaign.channel}`),
          ...ctx.flash(`Sent to ${campaign.audienceSize} contacts`),
        })
        return { ok: true }
      },

      previewCohort(input = {}) {
        if (ctx.degraded()) return ctx.paused()
        const fields = (Array.isArray(input.fields) ? input.fields : text(input.fields, 200).split(',')).map((field) => String(field).trim()).filter(Boolean)
        const result = cohortBuilder().cohortPreview({
          domain: text(input.domain, 40) || 'recruiting',
          prompt: text(input.prompt, 600),
          selectedFields: fields,
        })
        if (!result.ok) return ctx.fail('COHORT_REJECTED', { cohortProblem: result.code ?? 'OTHER', ...ctx.flash(campaignText(ctx.get(), ['PROMPT_REQUIRED', 'POLICY_REFUSAL'].includes(result.code) ? `cohorts.error.${result.code}` : 'cohorts.error.OTHER'), 'warn') })
        ctx.set({ cohortPreview: result, cohortProblem: null, ...ctx.flash(`Preview ready: ${result.count} rows`) })
        return { ok: true, count: result.count }
      },

      publishCohort(input = {}) {
        if (!ctx.can('cohort.publish')) return ctx.denied()
        if (ctx.degraded()) return ctx.paused()
        const state = ctx.get()
        if (!state.cohortPreview?.ok) return ctx.refuse('COHORT_PREVIEW_REQUIRED')
        // The form always sends whether the recruiter ticked the review box; callers that send nothing use the governed path as before.
        if (input.confirmed === false) return ctx.fail('COHORT_CONFIRM_REQUIRED', { cohortProblem: 'COHORT_CONFIRM_REQUIRED', ...ctx.flash(campaignText(state, 'publish.confirmRequired'), 'warn') })
        const published = cohortBuilder().publishCohort({ name: text(input.name, 80), previewResult: state.cohortPreview })
        if (!published.ok) return ctx.refuse(published.code === 'NAME_REQUIRED' ? 'COHORT_NAME_REQUIRED' : 'COHORT_PREVIEW_REQUIRED')
        ctx.set({
          publishedCohorts: cohortBuilder().cohorts(), cohortProblem: null,
          ...ctx.record('cohort.published', published.cohort.id, `${published.cohort.name}: ${published.cohort.count} rows from ${published.cohort.domain}, version ${published.cohort.version}`),
          ...ctx.flash(`Published ${published.cohort.name} (${published.cohort.id} v${published.cohort.version})`),
        })
        return { ok: true, cohort: published.cohort }
      },
    }
  },

  bindings: {
    click: {
      ...Object.fromEntries(WIZARD_ACTIONS.map((action) => [action, (store, el, ui) => { const { key, event } = wizardEventOf(el); focusAfterStep(ui, wizardIdOf(key), event); return store.formWizard(key, event) }])),
      [WIZARD_SUBMIT]: (store, el, ui) => runWizard(store, el, ui, false),
      [WIZARD_PREVIEW]: (store, el, ui) => runWizard(store, el, ui, true),
      'campaign-pane': (store, el) => store.campaignPane(el.dataset.pane),
      'select-target': (store, el) => store.selectTarget(el.dataset.id),
      'start-campaign': (store, el) => store.startCampaign(el.dataset.id, el.dataset.channel),
      'send-campaign': (store, el) => store.sendCampaign(el.dataset.id),
      'package-submit': (store, el) => store.submitPackage(el.dataset.id),
      'package-dispatch': (store, el) => store.dispatchPackage(el.dataset.id),
      'report-replay': (store, el) => store.replaySend(el.dataset.id),
      'report-export': (store, el) => store.exportGovernance(el.dataset.format),
      'remove-target': (store, el) => store.removeTarget(el.dataset.id),
      'confirm-limit': (store) => store.confirmLimit(),
      'cancel-limit': (store) => store.cancelLimit(),
    },
    submit: {
      'report-filter': (store, form) => store.filterReport(Object.fromEntries(new FormData(form))),
      'library-filter': (store, form) => store.filterLibrary(Object.fromEntries(new FormData(form))),
      'package-clone': (store, form) => {
        const data = new FormData(form)
        return store.clonePackage(form.dataset.id, { cohortId: data.get('cohort'), channels: data.getAll('channel'), sectionIds: data.getAll('section') })
      },
      'package-decide': (store, form, event) => {
        const data = new FormData(form)
        const decision = event?.submitter?.value ?? data.get('decision')
        return store.decidePackage(form.dataset.id, { orgId: form.dataset.org, decision, rationale: data.get('rationale') })
      },
      // The approver's limit form. The recruiter's settings are a wizard now (step 8.2.29), run by the wizard's submit and preview buttons.
      'target-configure': (store, form, event) => {
        if (form.dataset.scope !== 'limit') return { ok: false, code: 'NOT_FOUND' }
        const { autoSendBelow } = Object.fromEntries(new FormData(form))
        return event?.submitter?.value === 'preview' ? store.previewLimit(form.dataset.id, autoSendBelow) : store.requestLimit(form.dataset.id, autoSendBelow)
      },
      'target-add': (store, form) => store.addTarget(Object.fromEntries(new FormData(form))),
      'cohort-preview': (store, form) => { const data = new FormData(form); return store.previewCohort({ ...Object.fromEntries(data), fields: data.getAll('field') }) },
      'cohort-publish': (store, form) => { const data = new FormData(form); return store.publishCohort({ name: data.get('name'), confirmed: data.get('confirm') === 'on' }) },
    },
  },
})

/**
 * Submit on a wizard's Review step, or Check the audience: read the answers, then run the same store action the old form ran with the
 * same input. A created package, campaign or saved setting clears the wizard; a refusal leaves the answers on Review for the person to edit.
 */
const runWizard = (store, el, ui, preview) => {
  const { key, event } = wizardEventOf(el)
  const read = store.readFormWizard(key, event.field)
  if (!read.ok) { ui?.focusAfter?.(`#${wizardIdOf(key)}-title`); return read }
  if (read.form === 'target') {
    const result = preview ? store.previewTarget(read.kindId, read.patch) : store.configureTarget(read.kindId, read.patch)
    if (!preview) store.finishFormWizard(key, result.ok)
    return result
  }
  if (preview) return { ok: false, code: 'NOT_FOUND' }
  const result = read.form === 'package' ? store.composePackage(read.input) : store.createCampaign(read.kindId, read.input)
  store.finishFormWizard(key, result.ok)
  if (!result.ok) ui?.focusAfter?.(`#${wizardIdOf(key)}-title`)
  return result
}

const ROUTES = Object.freeze({
  pipeline: Object.freeze({ id: 'pipeline', label: routeLabel('recruiting.route.pipeline', { 'en-US': 'Pipeline', 'es-US': 'Embudo' }), icon: '▤' }),
  campaigns: Object.freeze({ id: 'campaigns', label: routeLabel('recruiting.route.campaigns', { 'en-US': 'Campaigns', 'es-US': 'Campañas' }), icon: '✉' }),
  targets: Object.freeze({ id: 'targets', label: routeLabel('recruiting.route.targets', { 'en-US': 'Targets', 'es-US': 'Destinatarios' }), icon: '◎' }),
  cohorts: Object.freeze({ id: 'cohorts', label: routeLabel('recruiting.route.cohorts', { 'en-US': 'Cohorts', 'es-US': 'Cohortes' }), icon: '◉' }),
})

const targetsIntent = { id: 'targets', match: /target|setting|configure|limit|kind|filter|channel|threshold/, route: 'targets' }

/** Recruiter module: see each target kind's pipeline, build campaigns, and change the settings the rules allow. */
export const recruitingModule = defineModule({
  headerLayout: 'rail',
  id: 'recruiter',
  // Cohorts draws its own view from the same cohort read the pipeline uses (8.22.11): the platform holds no cohort definitions to list.
  platform: { roles: ['recruiter'], routes: recruitingResources.recruiter, domain: recruitingApi, screens: { cohorts: { reads: [recruitingCohortRead] } } },
  requires: [recruitingPart],
  role: roleOf('recruiter', 'pipeline'),
  routes: [ROUTES.pipeline, ROUTES.campaigns, ROUTES.targets, ROUTES.cohorts],
  views: { pipeline: renderPipeline, campaigns: renderCampaigns, targets: renderTargets, cohorts: renderCohorts },
  grants: ['campaign.create', 'campaign.send', 'target.configure', 'cohort.publish'],
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “Show the pipeline for professors”',
    hint: 'For example: show the pipeline, build a campaign, or change a target setting.',
    intents: [
      stagesIntent,
      leftOutIntent,
      reachIntent,
      stuckIntent,
      widenIntent,
      funnelIntent,
      campaignStatusIntent,
      { id: 'campaigns', match: /campaign|campa[nñ]a|send|message|outreach|approval|approve/, route: 'campaigns' },
      publishedCohortsIntent,
      { id: 'cohorts', match: /cohort|target\s+subset|segment|publish\s+cohort|map\s+targets/, route: 'cohorts' },
      settingsIntent,
      targetsIntent,
    ],
  }),
  asks: recruiterAsks,
  tour: [
    'Pick a target kind. International, medical, staff and professor each have their own audience, channels and rules.',
    'Build a campaign. People who have not agreed to the channel, and duplicates, are left out and counted.',
    'Campaigns at or above the kind’s limit wait for the approver. Staff and professor campaigns always do.',
  ],
})

const DECISIONS_ROUTE = Object.freeze({ id: 'inbox', label: routeLabel('recruiting.route.inbox', { 'en-US': 'Decisions', 'es-US': 'Decisiones' }), icon: '✓' })
const LIMITS_ROUTE = Object.freeze({ ...ROUTES.targets })

const approverModule = (id, role, route, who) => defineModule({
  headerLayout: 'rail',
  id,
  platform: { roles: [role], routes: recruitingResources[role], domain: recruitingApi },
  requires: [recruitingPart],
  role: roleOf(role, route),
  routes: [DECISIONS_ROUTE, LIMITS_ROUTE],
  views: { inbox: (state) => html`${renderCampaignDecisions(state)}${renderPackageReview(state)}`, targets: renderTargets },
  grants: ['target.limits', 'package.review'],
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “What needs my decision?”',
    hint: 'For example: what needs my decision, or change an approval limit.',
    intents: [queueIntent, limitDetailIntent, targetsIntent],
  }),
  asks: approverAsks,
  tour: [`Approve or decline ${who}’s campaigns with a reason. The recruiter sees it, and nothing sends before you decide.`, 'Set the approval limit for the kinds you approve. Zero means every campaign needs you.'],
})

/** Approves campaigns for the student kinds, and sets their approval limit. */
export const enrollmentManagerModule = approverModule('enrollment-manager', 'enrollment-manager', 'inbox', 'student and international')

/** Approves campaigns for staff and professor searches. Their limit is fixed at zero. */
export const talentLeadModule = approverModule('talent-lead', 'talent-lead', 'inbox', 'staff and professor')
