import { AgentRuntimeError } from '../errors.js'
import { defineAgent, readTool, stepTool } from '../runtime.js'
import { dollars, recordCitation } from './evidence.js'

const ACCOUNT_BALANCE = 'highered.finances.account-balance'
const PAYMENT_PLAN = 'highered.finances.payment-plan'

/** Student accounts: what a change costs, and whether the student's balance needs a plan. */
export const studentAccountsAgent = defineAgent({
  id: 'student-accounts-agent',
  tools: [
    readTool(ACCOUNT_BALANCE, ({ studentId }, ctx) => ({
      data: { studentId, balanceMinor: ctx.services.accounts.balanceMinor(studentId) },
      citations: [recordCitation(`account:${studentId}`, 'Student account balance')],
    })),
    stepTool(PAYMENT_PLAN, (payload) => (payload.studentId ? [] : ['studentId is required'])),
  ],

  capabilities: {
    /** The change in cost between two programs over the credits and terms still to go. */
    'tuition-delta': async (ctx, { studentId, fromProgramId, toProgramId, remainingCredits, terms }) => {
      const from = ctx.services.tuition.schedule(fromProgramId)
      const to = ctx.services.tuition.schedule(toProgramId)
      if (!from || !to) throw new AgentRuntimeError('TUITION_SCHEDULE_MISSING', `No tuition schedule for ${!from ? fromProgramId : toProgramId}.`)
      const deltaMinor = remainingCredits * (to.perCreditMinor - from.perCreditMinor) + terms * (to.termFeeMinor - from.termFeeMinor)
      const { balanceMinor } = await ctx.read(ACCOUNT_BALANCE, { studentId })
      if (deltaMinor > 0 && balanceMinor > 0) {
        ctx.step(PAYMENT_PLAN, { studentId, reason: 'program change raises remaining cost while a balance is open', deltaMinor, balanceMinor }, {
          summary: `Offer a payment plan: balance ${dollars(balanceMinor)}, cost up ${dollars(deltaMinor)}`,
        })
      }
      return {
        findings: { fromProgramId, toProgramId, deltaMinor, balanceMinor, currency: to.currency },
        rationale: `Remaining tuition and fees ${deltaMinor >= 0 ? 'rise' : 'fall'} by ${dollars(deltaMinor)} on the ${toProgramId} schedule${balanceMinor > 0 ? `, with ${dollars(balanceMinor)} still open on the account` : ''}.`,
        citations: [recordCitation(`tuition:${fromProgramId},${toProgramId}`, 'Tuition and fee schedules')],
      }
    },
  },
})
