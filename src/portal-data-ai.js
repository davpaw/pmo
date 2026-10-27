import {
  AI_ROUTER_EXAMPLE_REQUEST_BODY,
  AI_ROUTER_EXAMPLE_RESPONSE_BODY,
  AI_ROUTER_REQUEST_SCHEMA,
  AI_ROUTER_RESPONSE_SCHEMA,
} from './contracts/ai-router.js'
import { buildSampleStudentAIRouterPayload } from './integrations/ai-router-client.js'

import { sampleUser } from './portal-data-core.js'

const sampleStudentAIRouterRequest = buildSampleStudentAIRouterPayload(sampleUser)

const sampleStudentAIRouterSummary = {
  question: sampleStudentAIRouterRequest.history[0]?.content || AI_ROUTER_EXAMPLE_REQUEST_BODY.history[0]?.content,
  task: sampleStudentAIRouterRequest.task,
  clientProfile: sampleStudentAIRouterRequest.clientProfile,
  preferredModel: sampleStudentAIRouterRequest.preferredModel,
  context: [
    `${sampleStudentAIRouterRequest.context.persona} persona`,
    `${sampleStudentAIRouterRequest.context.liveStatus.activeHolds || 0} active hold${sampleStudentAIRouterRequest.context.liveStatus.activeHolds === 1 ? '' : 's'}`,
    `${sampleStudentAIRouterRequest.context.liveStatus.waitlistOffers || 0} waitlist offer${sampleStudentAIRouterRequest.context.liveStatus.waitlistOffers === 1 ? '' : 's'}`,
    `${sampleStudentAIRouterRequest.context.visibleModules.length} visible student modules`,
    `Restrictions: no class before ${sampleStudentAIRouterRequest.context.schedulePreferences.earliestClassTime}, no class after ${sampleStudentAIRouterRequest.context.schedulePreferences.latestClassTime}`,
    `Allowed next actions: ${sampleStudentAIRouterRequest.context.allowedActions.join(', ')}`,
  ],
}

export const aiInteractionModel = {
  studentExperience: {
    label: 'Student system interaction',
    summary: 'A UI-forward experience augmented by conversational AI that helps students discover, decide, and act with minimal friction.',
  },
  channels: ['In-app chat', 'SMS', 'Voice', 'Web forms', 'Search', 'Notifications'],
  capabilities: [
    'Free-form NLP intake',
    'Conversational guidance',
    'Memory across sessions',
    'Prompting and nudges',
    'Personalized learning over time',
    'Context-aware follow-up',
  ],
  patterns: [
    'Ask a question in natural language and route to the right workflow',
    'Resume prior conversations with remembered goals and unresolved tasks',
    'Blend structured UI actions with conversational clarification',
    'Use channel-aware prompts for time-sensitive steps like aid, add/drop, and payment reminders',
  ],
  aiRouterHandoffSummary: [
    {
      label: 'Conversation service',
      value: 'Guided answer engine',
      note: 'HigherEd should hand conversational turns to the answer service for model choice while retaining product context and policy boundaries locally.',
    },
    {
      label: 'HigherEd controls',
      value: 'Context + policy',
      note: 'Identity, role scope, visible modules, live student status, and allowed next actions should be assembled before the conversational handoff occurs.',
    },
    {
      label: 'Assistant chooses',
      value: 'Answer path',
      note: 'The answer service should choose the best provider and model for the turn based on task fit, cost pressure, and preferred modality hints.',
    },
    {
      label: 'Safe results',
      value: 'Answer + intent',
      note: 'The AI should answer, clarify, and recommend or trigger approved workflows, but not directly mutate high-trust institutional records.',
    },
  ],
  aiRouterRequestFields: ['systemPrompt', 'history', 'task', 'preferredModel', 'clientProfile', 'budgetRemaining', 'dailySpend', 'dailyBudget'],
  aiRouterContextFields: [
    'Active persona and roles',
    'Visible modules and allowed actions',
    'Ranked quick actions and live urgency signals',
    'Holds, waitlist offers, aid state, and today context',
    'Declared schedule restrictions, work blocks, and modality preferences for registration turns',
    'Draft schedule edits that must be re-checked before any registration submission',
    'Relevant workflow or rules-engine hints for the current question',
  ],
  aiRouterIntentOutcomes: [
    'Return a plain-language answer when the student only needs guidance or explanation',
    'Return a recommended next action when the student is ready to act but has not yet authorized a workflow',
    'Return a workflow intent when the question should hand off into registration, advising, support, finance, or calendar processes',
    'Return clarifying questions when the prompt is ambiguous or when policy-safe action requires one missing fact',
  ],
  aiRouterBoundaryRules: [
    'Conversational AI should not directly commit registration, records, financial, or health changes without going through rules and workflow execution layers',
    'The handoff payload should contain only the context needed for the turn, with protected fields minimized by role and purpose',
    'AIRouter responses should come back as answer text plus structured routing intent, never as an ungoverned direct database mutation',
    'HigherEd should remain the orchestrator for Query lookups, scheduler tasks, external APIs, and audit-safe action traces',
  ],
  aiRouterRequestSchema: AI_ROUTER_REQUEST_SCHEMA,
  aiRouterResponseSchema: AI_ROUTER_RESPONSE_SCHEMA,
  aiRouterExamplePayload: sampleStudentAIRouterSummary,
  aiRouterExampleRequestBody: sampleStudentAIRouterRequest,
  aiRouterExampleResponseBody: AI_ROUTER_EXAMPLE_RESPONSE_BODY,
}
