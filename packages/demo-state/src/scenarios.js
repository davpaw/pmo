/**
 * Seeded scenarios.
 *
 * A demo has to start identically every time. Each scenario is a complete
 * starting state, not a diff, so loading one twice gives the same result
 * regardless of what the previous run left behind.
 *
 * The two narratives need *different* starting states for the same student:
 * Narrative A turns on the enrollee's registration hold, Narrative B needs it clear.
 * That is the whole reason scenarios exist rather than one fixed seed.
 */

import { emptyState, writeState, clearState } from './store.js'
import { createEvent } from '../../../src/contracts/event.js'
import { getEventBackbone } from './event-backbone.js'
import { publishCampusMessages } from './actions.js'
import { personaShort } from './personas.js'

const who = personaShort

export const SCENARIOS = [
  {
    id: 'narrative-a',
    label: 'One hold, five points of view',
    summary: `${who('enrollee')} hits a registration hold. Follow it across the student portal, aid, ingestion, staff, and governance.`,
    student: 'enrollee',
    beats: [
      `${who('enrollee')} sees the hold and its owner`,
      'Aid eligibility shows why it fired',
      'The registrar file that caused it, in the ingestion console',
      `${who('student-part-staff')} hits the role-overlap guard rail`,
      `${who('institution-admin')} sees it clear on governance`,
    ],
    seed: () => ({
      ...emptyState(),
      scenario: 'narrative-a',
      students: {
        enrollee: {
          status: {
            applicationStatus: 'admitted',
            // the premise: a blocking hold, aid not yet resolved
            activeHolds: 1,
            holdSeverity: 'high',
            financialAid: 'Pending',
            offerAccepted: true,
            matriculationComplete: false,
            registrationStatus: 'blocked',
            openTasks: 4,
          },
        },
      },
    }),
  },
  {
    id: 'narrative-b',
    label: 'Enroll, register, go to class',
    summary: `The ordinary path. ${who('enrollee')} moves from admitted to sitting in a class, and the registrar and educator see it happen.`,
    student: 'enrollee',
    beats: [
      'Accept the offer and matriculate',
      'Aid confirmed, hold cleared',
      'Build a schedule',
      'Submit registration',
      'Day one: next class',
      `${who('educator')} sees ${who('enrollee')} on the roster`,
      'Campus Life message reaches the feed',
    ],
    // Start at the beginning: admitted, nothing done yet. Every later beat is
    // performed live rather than seeded, so the hand-offs are real.
    seed: () => ({
      ...emptyState(),
      scenario: 'narrative-b',
      students: {
        enrollee: {
          status: {
            // an issued admissions decision is what puts the student at
            // `admitted`; without it the contract derives `prospect`
            applicationStatus: 'admitted',
            offerAccepted: false,
            matriculationComplete: false,
            registrationStatus: 'not_started',
            financialAid: 'Approved, not yet disbursed',
            activeHolds: 0,
            holdSeverity: 'none',
            holds: [],
            openTasks: 3,
            studyLoad: 'Pre-enrollment',
          },
        },
      },
    }),
  },
  {
    id: 'new-acceptance',
    label: 'Accept, choose housing, get an ID, pick a meal plan',
    summary: `${who('enrollee')} has been admitted and has an open offer. Accept it, give housing preferences, request a first student ID and choose a meal plan, with each due date in view.`,
    student: 'enrollee',
    beats: [
      'Accept the offer, with an optional text-reminder opt-in',
      'Give housing preferences as a request',
      'Request the first student ID with a photo',
      'Compare meal plans and choose one',
      'See what is still due and when',
    ],
    // Admitted, offer still open, nothing done: every beat is performed live, and resetting returns to exactly this.
    seed: () => ({
      ...emptyState(),
      scenario: 'new-acceptance',
      students: {
        enrollee: {
          status: {
            applicationStatus: 'admitted',
            offerAccepted: false,
            matriculationComplete: false,
            registrationStatus: 'not_started',
            financialAid: 'Approved, not yet disbursed',
            activeHolds: 0,
            holdSeverity: 'none',
            holds: [],
            openTasks: 4,
            studyLoad: 'Pre-enrollment',
          },
        },
      },
    }),
  },
]

export const getScenario = (id) => SCENARIOS.find((scenario) => scenario.id === id) || null

/**
 * Load a scenario's starting state, replacing whatever was there.
 *
 * @param {string} id
 * @param {{ campusMessages?: unknown[] }} [options] messages to publish alongside
 * @returns {ReturnType<typeof emptyState> | null}
 */
export const loadScenario = (id, { campusMessages = [] } = {}) => {
  const scenario = getScenario(id)
  if (!scenario) return null
  const state = writeState({
    ...scenario.seed(),
    events: [{ type: 'scenario.loaded', detail: scenario.label, at: new Date().toISOString() }],
  })
  // A new timeline: projections restart from the seeded students rather than
  // replaying whatever the previous run left in the log.
  getEventBackbone().publish(createEvent({
    type: 'scenario.loaded',
    payload: { scenario: scenario.id, label: scenario.label, students: state.students },
  }))
  if (campusMessages.length) {
    publishCampusMessages(campusMessages)
  }
  return state
}

/** Back to nothing: no scenario, no overrides, no published messages. */
export const resetScenario = () => clearState()
