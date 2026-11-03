import { AgentRuntimeError } from '../errors.js'
import { defineAgent, readTool, stepTool } from '../runtime.js'
import { recordCitation } from './evidence.js'

const OFFER = 'highered.enrollment.offer'
const MATRICULATION = 'highered.enrollment.matriculation'
const YIELD_SCENARIO = 'highered.enrollment.yield-scenario'
const OFFER_STRATEGY = 'highered.enrollment.offer-strategy'
const STRATEGIES = ['add-aid', 'extend-deadline']

/** Enrollment: where offers stand and what a strategy would change. Yield figures are modeled, never observed. */
export const enrollmentAgent = defineAgent({
  id: 'enrollment-agent',
  tools: [
    readTool(OFFER, ({ studentId = null } = {}, ctx) => {
      const service = ctx.services.frontDoor.enrollment
      const app = studentId ? service.tables?.applications?.find((item) => item.prospectId === studentId || item.id === studentId) : null
      const offer = app ? service.tables?.offers?.find((item) => item.applicationId === app.id) : null
      return {
        data: offer ? { status: offer.status, depositCents: offer.depositCents, aidOfferCents: offer.aidOfferCents, deadline: offer.deadline } : { found: false },
        citations: [recordCitation(`offer:${studentId ?? 'unknown'}`, 'Enrollment offer (enrollment records)')],
      }
    }),
    readTool(MATRICULATION, ({ studentId = null } = {}, ctx) => {
      const service = ctx.services.frontDoor.enrollment
      const app = studentId ? service.tables?.applications?.find((item) => item.prospectId === studentId || item.id === studentId) : null
      const offer = app ? service.tables?.offers?.find((item) => item.applicationId === app.id) : null
      return {
        data: offer ? { offerStatus: offer.status, nextStep: offer.status === 'open' ? `Accept your offer by ${offer.deadline}.` : offer.status === 'accepted' ? 'Your offer is accepted; complete your onboarding tasks.' : 'This offer was declined.' } : { found: false },
        citations: [recordCitation(`matriculation:${studentId ?? 'unknown'}`, 'Matriculation readiness (enrollment records)')],
      }
    }),
    readTool(YIELD_SCENARIO, (_input, ctx) => ({
      data: ctx.services.frontDoor.enrollment.scenarios(),
      citations: [recordCitation('enrollment:yield-scenario', 'Modeled yield scenarios and their assumptions')],
    })),
    stepTool(OFFER_STRATEGY, (payload) => [
      ...(STRATEGIES.includes(payload.strategy) ? [] : [`strategy must be one of ${STRATEGIES.join(', ')}`]),
    ]),
  ],

  capabilities: {
    /** Seats accepted and open, and the modeled yield with and without targeted aid. */
    'yield-outlook': async (ctx) => {
      const scenario = await ctx.read(YIELD_SCENARIO)
      return {
        findings: { ...scenario, modeled: true },
        rationale: `${scenario.accepted} offers are accepted and ${scenario.open} are open. Modeled yield is ${scenario.scenarioA.toFixed(1)} with no change and ${scenario.scenarioB.toFixed(1)} with targeted aid. These are estimates.`,
      }
    },

    /** Prepare an offer strategy for review. It never changes an offer. */
    'offer-strategy': async (ctx, { strategy }) => {
      if (!STRATEGIES.includes(strategy)) throw new AgentRuntimeError('STRATEGY_UNKNOWN', `Choose one of ${STRATEGIES.join(', ')}.`)
      const scenario = await ctx.read(YIELD_SCENARIO)
      ctx.step(OFFER_STRATEGY, { strategy, openOffers: scenario.open, addedAidCents: strategy === 'add-aid' ? scenario.addedAidCents : 0 }, { summary: `Propose ${strategy} for ${scenario.open} open offers` })
      return {
        findings: { strategy, openOffers: scenario.open, modeledGain: Math.round((scenario.scenarioB - scenario.scenarioA) * 100) / 100 },
        rationale: `${strategy === 'add-aid' ? 'Targeted aid' : 'A later deadline'} would reach ${scenario.open} open offers. The modeled yield change is an estimate for a person to weigh.`,
      }
    },
  },
})
