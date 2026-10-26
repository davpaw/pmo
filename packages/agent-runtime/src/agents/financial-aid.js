import { calculateSatisfactoryAcademicProgress, createSapPolicy } from '@highered/aid-eligibility'
import { AgentRuntimeError } from '../errors.js'
import { defineAgent, readTool, stepTool } from '../runtime.js'
import { dollars, policyCitation, recordCitation, twinCitation } from './evidence.js'

const ELIGIBILITY = 'highered.aid-eligibility.eligibility'
const RENEWAL = 'highered.aid-eligibility.renewal'
const EXCEPTION_REVIEW = 'highered.aid-eligibility.exception-review'
const AID_SUMMARY = 'highered.student-aid.aid-summary'
const DISBURSEMENT = 'highered.student-aid.disbursement'
const AID_APPEAL = 'highered.student-aid.aid-appeal'

/** Stand-in for the institution's SAP policy; the policy owner publishes the real one. */
export const DEMO_SAP_POLICY = createSapPolicy({
  id: 'demo-sap',
  title: 'Demo Satisfactory Academic Progress',
  effectiveFrom: '2026-08-01',
  requirements: [
    { id: 'pace', label: 'Pace of completion', source: { kind: 'progress', metric: 'paceCompletionPercent' }, operator: 'gte', value: 67 },
    { id: 'timeframe', label: 'Maximum timeframe', source: { kind: 'progress', metric: 'timeframeUsedPercent' }, operator: 'lte', value: 150 },
  ],
})

/** Financial aid: how exposed a student's aid is, and whether a change needs a person to review it. */
export const financialAidAgent = defineAgent({
  id: 'financial-aid-agent',
  tools: [
    readTool(ELIGIBILITY, ({ studentId }, ctx) => {
      const student = ctx.services.twin.getEntity({ type: 'student', id: studentId })
      if (!student) throw new AgentRuntimeError('STUDENT_UNKNOWN', `No student ${studentId}.`)
      const risk = student.derived.aidRisk || { level: 'none', score: 0, reasons: [], aidStatus: 'N/A', blockingHold: false }
      return { data: risk, citations: [twinCitation(`aid-risk:${studentId}`, 'Aid risk derived from status and holds (institution twin)')] }
    }),

    readTool(RENEWAL, ({ earnedCredits, remainingCredits, programCredits }) => {
      const attempted = earnedCredits
      const result = calculateSatisfactoryAcademicProgress({
        policy: DEMO_SAP_POLICY,
        academicProgress: {
          tiers: {},
          counters: {},
          progress: {
            // the demo record holds completed coursework only, so pace is whole
            paceCompletionPercent: 100,
            // credits attempted plus credits still to take, against the program's length
            timeframeUsedPercent: Math.round(((attempted + remainingCredits) / programCredits) * 100),
          },
        },
      })
      return { data: result, citations: [policyCitation(DEMO_SAP_POLICY.id, `${DEMO_SAP_POLICY.title} (demo stand-in)`)] }
    }),

    stepTool(EXCEPTION_REVIEW, (payload) => (payload.studentId ? [] : ['studentId is required'])),

    readTool(AID_SUMMARY, ({ studentId }, ctx) => ({
      data: { studentId, ...ctx.services.aid.summary(studentId) },
      citations: [recordCitation(`aid:${studentId}`, 'Aid received, disbursed and awaiting a decision')],
    })),
    readTool(DISBURSEMENT, ({ studentId }, ctx) => ({
      data: { studentId, status: ctx.services.aid.summary(studentId).pendingCount > 0 ? 'waiting' : 'paid', ...ctx.services.aid.summary(studentId) },
      citations: [recordCitation(`disbursement:${studentId}`, 'Aid disbursement (student aid)')],
    })),

    stepTool(AID_APPEAL, (payload) => [
      ...(payload.studentId ? [] : ['studentId is required']),
      ...(String(payload.reason ?? '').trim() ? [] : ['reason is required']),
    ]),
  ],

  capabilities: {
    /** What a student's aid looks like now, and an appeal for a person to decide when they ask for one. */
    'aid-position': async (ctx, { studentId, appealReason = '' }) => {
      const summary = await ctx.read(AID_SUMMARY, { studentId })
      const undisbursedCents = Math.max(0, summary.receivedCents - summary.disbursedCents)
      if (String(appealReason).trim()) {
        ctx.step(AID_APPEAL, { studentId, reason: String(appealReason).trim(), receivedCents: summary.receivedCents, pendingCount: summary.pendingCount }, {
          summary: `Aid appeal for ${studentId}: ${String(appealReason).trim()}`,
        })
      }
      return {
        findings: { ...summary, undisbursedCents, appealPrepared: Boolean(String(appealReason).trim()) },
        rationale: `${dollars(summary.receivedCents)} of aid received, ${dollars(summary.disbursedCents)} paid out and ${undisbursedCents ? `${dollars(undisbursedCents)} still to pay out` : 'nothing waiting to pay out'}; ${summary.pendingCount} award decision${summary.pendingCount === 1 ? '' : 's'} pending.${String(appealReason).trim() ? ' An appeal is prepared for a person to decide.' : ''}`,
      }
    },

    /** What a program change does to aid. Needs the degree-fit result, and asks student accounts what it costs. */
    'aid-impact': {
      handoffs: [{ agentId: 'student-accounts-agent', capability: 'tuition-delta' }],
      run: async (ctx, { studentId, toProgramId }) => {
        const fit = ctx.upstream.fit?.findings
        if (!fit) throw new AgentRuntimeError('UPSTREAM_REQUIRED', 'aid-impact needs the degree-fit result.')

        const risk = await ctx.read(ELIGIBILITY, { studentId })
        const hasAid = risk.level !== 'none'
        const sap = hasAid
          ? await ctx.read(RENEWAL, { earnedCredits: fit.earnedCredits, remainingCredits: fit.remainingCredits, programCredits: fit.programCredits })
          : null
        const tuition = await ctx.handoff('student-accounts-agent', 'tuition-delta', {
          studentId, fromProgramId: fit.fromProgramId, toProgramId, remainingCredits: fit.remainingCredits, terms: fit.projection.termsNeeded,
        })

        const needsReview = hasAid && (['medium', 'high'].includes(risk.level) || sap?.status === 'needs_review')
        if (needsReview) {
          ctx.step(EXCEPTION_REVIEW, { studentId, toProgramId, aidRisk: risk.level, reasons: risk.reasons, sapStatus: sap?.status ?? null }, {
            summary: `Financial-aid review of the program change for ${studentId}`,
          })
        }
        return {
          findings: { hasAid, aidRisk: risk, sapStatus: sap?.status ?? null, needsReview, tuitionDeltaMinor: tuition.findings.deltaMinor },
          rationale: !hasAid
            ? 'The student has no aid on file, so there is no aid review.'
            : `Aid risk is ${risk.level}${risk.reasons.length ? ` (${risk.reasons.join('; ')})` : ''} and SAP ${sap?.status === 'meets_policy' ? 'is met' : 'needs review'} under the demo policy.${needsReview ? ' Financial-aid review is recommended before the change.' : ''}`,
        }
      },
    },
  },
})
