import { AgentRuntimeError } from '../errors.js'
import { defineAgent, readTool, stepTool } from '../runtime.js'
import { recordCitation } from './evidence.js'

const QUEUE = 'highered.admissions.queue'
const DECISION = 'highered.admissions.decision'
const OUTCOMES = ['admit', 'waitlist', 'deny']

/** Admissions: how the review queue stands, and a recommended decision for one complete file. Readers decide; the agent only recommends. */
export const admissionsAgent = defineAgent({
  id: 'admissions-agent',
  tools: [
    readTool(QUEUE, (_input, ctx) => {
      const service = ctx.services.frontDoor.admissions
      const rows = service.queue()
      const count = (stage) => rows.filter((row) => row.stage === stage).length
      return {
        data: { decisionReady: count('decision-ready'), inReview: count('in-review'), missingDocuments: service.missingDocuments().length, readerLoad: service.readerLoad() },
        citations: [recordCitation('admissions:queue', 'Review queue (admissions records)')],
      }
    }),
    stepTool(DECISION, (payload) => [
      ...(payload.applicationId ? [] : ['applicationId is required']),
      ...(OUTCOMES.includes(payload.outcome) ? [] : [`outcome must be one of ${OUTCOMES.join(', ')}`]),
    ]),
  ],

  capabilities: {
    /** The size of the review queue and how it is spread across readers. */
    'queue-health': async (ctx) => {
      const queue = await ctx.read(QUEUE)
      const loads = Object.entries(queue.readerLoad).sort((a, b) => b[1] - a[1])
      return {
        findings: { ...queue, busiestReader: loads[0] ? { readerId: loads[0][0], open: loads[0][1] } : null },
        rationale: `${queue.decisionReady} files are ready for a decision, ${queue.inReview} are in review and ${queue.missingDocuments} wait on a missing document.`,
      }
    },

    /** Recommend a decision for a complete file. Admit also asks enrollment what it does to yield. */
    'decision-recommendation': {
      handoffs: [{ agentId: 'enrollment-agent', capability: 'yield-outlook' }],
      run: async (ctx, { applicationId, outcome }) => {
        const file = ctx.services.frontDoor.admissions.application(applicationId)
        if (!file) throw new AgentRuntimeError('APPLICATION_UNKNOWN', `No application ${applicationId}.`)
        if (file.missing.length) throw new AgentRuntimeError('FILE_INCOMPLETE', `${applicationId} is missing ${file.missing.join(' and ')}.`)
        if (file.decision) throw new AgentRuntimeError('ALREADY_DECIDED', `${applicationId} already has a recorded decision.`)
        const yieldOutlook = outcome === 'admit' ? await ctx.handoff('enrollment-agent', 'yield-outlook', {}) : null
        ctx.step(DECISION, { applicationId, outcome, stage: file.stage }, { summary: `Recommend ${outcome} for ${applicationId}` })
        return {
          findings: { applicationId, outcome, stage: file.stage, openOffers: yieldOutlook?.findings.open ?? null },
          rationale: `${applicationId} is complete, so a ${outcome} recommendation is ready for the reader to confirm.`,
          citations: [recordCitation(`application:${applicationId}`, 'Application file (admissions records)')],
        }
      },
    },
  },
})
