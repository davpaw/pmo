import { AgentRuntimeError } from '../errors.js'
import { defineAgent, readTool, stepTool } from '../runtime.js'
import { dollars, recordCitation } from './evidence.js'

const CREDENTIAL = 'highered.identity.credential-status'
const LOST_CARD = 'highered.identity.lost-card'
const PERMIT = 'highered.parking.permit'
const PERMIT_REQUEST = 'highered.parking.permit-request'
const MEAL_BALANCE = 'highered.dining.meal-plan-balance'
const PLAN_CHANGE = 'highered.dining.plan-change'

const needsStudent = (payload) => (payload.studentId ? [] : ['studentId is required'])

/** Campus services: what a student's card, parking and dining stand at, and the requests that follow from it. */
export const campusServicesAgent = defineAgent({
  id: 'campus-services-agent',
  tools: [
    readTool(CREDENTIAL, ({ studentId }, ctx) => ({
      data: { studentId, ...ctx.services.campus.credential(studentId) },
      citations: [recordCitation(`credential:${studentId}`, 'Student ID credential status')],
    })),
    readTool(PERMIT, ({ studentId }, ctx) => ({
      data: { studentId, ...ctx.services.campus.permit(studentId) },
      citations: [recordCitation(`permit:${studentId}`, 'Parking permit on file')],
    })),
    readTool(MEAL_BALANCE, ({ studentId }, ctx) => ({
      data: { studentId, ...ctx.services.campus.mealPlan(studentId) },
      citations: [recordCitation(`meal-plan:${studentId}`, 'Meal plan balance')],
    })),
    stepTool(LOST_CARD, needsStudent),
    stepTool(PERMIT_REQUEST, needsStudent),
    stepTool(PLAN_CHANGE, (payload) => [...needsStudent(payload), ...(payload.planId ? [] : ['planId is required'])]),
  ],

  capabilities: {
    /** Card, parking and dining in one read. Proposes nothing. */
    'campus-access-summary': async (ctx, { studentId }) => {
      const credential = await ctx.read(CREDENTIAL, { studentId })
      const permit = await ctx.read(PERMIT, { studentId })
      const meals = await ctx.read(MEAL_BALANCE, { studentId })
      return {
        findings: { credentialStatus: credential.status, hasPermit: permit.active, mealBalanceCents: meals.balanceCents },
        rationale: `ID is ${credential.status}; ${permit.active ? 'a parking permit is on file' : 'no parking permit is on file'}; ${dollars(meals.balanceCents)} remains on the meal plan.`,
      }
    },

    /** A lost card: propose switching the credential off and issuing a new one, and say what stays with the student. */
    'lost-card': async (ctx, { studentId }) => {
      const credential = await ctx.read(CREDENTIAL, { studentId })
      if (credential.status === 'none') throw new AgentRuntimeError('NO_CREDENTIAL', `No ID credential is on file for ${studentId}.`)
      if (credential.status === 'deactivated') {
        return { findings: { credentialStatus: credential.status, proposed: false }, rationale: 'The card is already switched off, so there is nothing to propose.' }
      }
      const meals = await ctx.read(MEAL_BALANCE, { studentId })
      ctx.step(LOST_CARD, { studentId, credentialId: credential.credentialId, mealBalanceCents: meals.balanceCents }, { summary: `Switch off the lost card for ${studentId} and issue a replacement` })
      return {
        findings: { credentialStatus: credential.status, proposed: true, mealBalanceCents: meals.balanceCents },
        rationale: `The card is ${credential.status}. Switching it off and issuing a replacement is proposed; the ${dollars(meals.balanceCents)} meal balance stays with the student, not the card.`,
      }
    },
  },
})
