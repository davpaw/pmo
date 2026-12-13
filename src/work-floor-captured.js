/**
 * The questions the interactive demo already captured (pointOfViewCatalog prompts and each workspace's shared questions), each with
 * where the Work Floor answers it (step 8.78.8): a read unit and which of its example asks, a change unit, the where-is resolver, or a
 * recorded gap. A test lists the demo's questions and fails when one is missing here, so the two stay in step.
 */
import { pointOfViewCatalog } from './portal-data-platform.js'
import * as core from './portal-data-core.js'

const R = (unit, index = 0) => ({ read: `highered.${unit}`, index })
const C = (unit, skeleton) => ({ change: `highered.${unit}`, ...(skeleton ? { skeleton } : {}) })
const W = { where: true }
const G = (gap, skeleton) => ({ gap, ...(skeleton ? { skeleton } : {}) })

export const CAPTURED = Object.freeze({
  'What should I do?': G('Next-move guidance is a student-module feature, not a registry unit'),
  'Where should I apply?': R('admissions.requirements'),
  'How do I apply?': C('admissions.application-submit'),
  'What happened to my application?': R('admissions.application-status'),
  'How much will it cost?': G('No cost-of-attendance estimate unit'),
  'How much can I get and how do I get it?': R('student-aid.multi-year-plan'),
  'How much will I have to pay?': R('finances.account-balance'),
  'How much will I make?': G('No work-study earnings unit (see the Work-study skeleton)'),
  'What major should I pick?': R('catalog.program-catalog'),
  'How much time do I have to decide?': R('enrollment.offer', 1),
  'Which classes do I have to take?': R('programs.curriculum-map'),
  'What order do I have to take them?': R('programs.curriculum-map'),
  'Who is the best teacher?': G('Instructor ratings are not in the registry'),
  'Who is the easiest teacher?': G('Instructor ratings are not in the registry'),
  'Which classes are hardest?': G('Course difficulty data is not in the registry'),
  'Which classes are my friends taking?': W,
  'What is my GPA?': R('records.transcript'),
  'How many required credits do I need?': R('academics.degree-progress'),
  'How many elective credits do I need?': R('academics.degree-progress'),
  'What are the best options for next term?': R('registration.course-search'),
  'What are my work-study options for next term?': G('No work-study unit (see the Work-study skeleton)'),
  'Who is my advisor?': G('No advisor lookup unit'),
  'Can I take that class pass/fail?': G('No grading-option policy unit'),
  'Where is my next class?': W,
  'What is my schedule today / this week?': R('registration.schedule'),
  'When is add/drop?': G('No academic calendar or deadline read; recorded as a gap in the Add or drop a class skeleton', 'add-drop'),
  'Can I drop class?': C('registration.registration-change', 'add-drop'),
  'What class can I add?': R('registration.course-search'),
  'What is my bill?': R('finances.account-balance'),
  'When is the next financial aid drop?': R('student-aid.disbursement-dates'),
  'Campus events, hours, parking, meal card': R('campus-life.event-search'),
  'Who are my students?': G('No advisor roster unit'),
  'Who are at risk?': G('No student risk list unit'),
  'What is my schedule?': R('registration.schedule'),
  'Add student to schedule': C('registration.registration-change'),
  'Start intervention workflow': C('support.case-route'),
  'Which students qualify for direct admissions right now?': R('admissions.queue'),
  'Which offers should get scholarship upgrades?': C('enrollment.offer-strategy'),
  'Which students are most likely to melt before deposit?': R('enrollment.yield-scenario'),
  'What changed in partner feeds today?': G('No partner feed change unit'),
  'Who needs a personal follow-up instead of another automated message?': G('No follow-up prioritisation unit'),
  'Which campaigns are under target for the next term?': R('recruiting.cohort'),
  'Which suspect cohorts should become prospects this week?': R('recruiting.cohort', 1),
  'Which recruiter or workflow owns each cohort slice?': G('No cohort ownership unit'),
  'Which local alumni teams can cover these prospects in person?': G('No alumni coverage unit'),
  'What changed when the scoring rubric rolled to the next academic period?': G('No rubric history unit'),
  'Which nearby prospects are assigned to me?': R('recruiting.cohort', 1),
  'Which appointments are in person vs virtual?': G('No interview appointment unit'),
  'What context can I see before the meeting?': R('recruiting.prospect-profile'),
  'How do I return interview notes and disposition safely?': G('No interview notes unit'),
  'Portfolio and intervention oversight': R('reports.dashboard'),
  'Who are at payment risk?': G('No payment risk list unit'),
  'Enrollment and record exceptions': R('finances.reconciliation', 1),
  'Plan event': C('operations.event-service'),
  'What should I do next?': G('Next-move guidance is a student-module feature, not a registry unit'),
  'Am I fully enrolled yet?': R('enrollment.matriculation', 1),
  'What classes should I take next?': R('registration.course-search'),
  'Can I get into this class?': R('registration.course-search'),
  'What do I still need to finish?': R('academics.degree-progress'),
  'Who do I talk to?': R('support.case-status', 1),
  'What happens next?': G('Next-step explanation depends on the case; no generic unit'),
  'Can someone help me with this?': R('support.case-status', 1),
  'Where am I living?': R('housing.assignment'),
  'What housing tasks do I still have?': R('housing.housing-request', 1),
  'Who do I talk to about my room?': R('housing.resident-assistant'),
  'What meal plan do I have?': R('dining.meal-plan-balance'),
  'How much balance do I have left?': R('dining.meal-plan-balance'),
  'Can I change my plan?': C('dining.plan-change'),
  'Does my ID work?': R('identity.credential-status'),
  'Where is my student ID?': C('identity.lost-card'),
  'How do I replace it?': C('identity.replacement'),
  'Do I have a parking permit?': R('parking.permit'),
  'Where can I park?': R('parking.availability'),
  'How do I appeal a citation?': C('parking.citation'),
  'Can I make an appointment?': C('student-health.appointment-request'),
  'What health follow-up do I have?': R('student-health.appointment'),
  'Who can help me right now?': R('support.case-status', 1),
})

/** Every question the demo captured, in the order the demo lists them. */
export const demoQuestions = () => {
  const questions = []
  for (const view of Object.values(pointOfViewCatalog)) questions.push(...(view.prompts || []))
  const walk = (value) => {
    if (!value || typeof value !== 'object') return
    if (Array.isArray(value.sharedQuestions)) questions.push(...value.sharedQuestions)
    for (const item of Object.values(value)) walk(item)
  }
  for (const value of Object.values(core)) walk(value)
  return [...new Set(questions)]
}

export const capturedTarget = (text) => {
  const lower = String(text || '').trim().toLowerCase()
  const key = Object.keys(CAPTURED).find((question) => question.toLowerCase() === lower)
  return key ? CAPTURED[key] : null
}
