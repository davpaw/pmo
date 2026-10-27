import { AI_ROUTER_EXAMPLE_REQUEST_BODY, AI_ROUTER_EXAMPLE_RESPONSE_BODY, AI_ROUTER_REQUEST_SCHEMA, AI_ROUTER_RESPONSE_SCHEMA } from './contracts/ai-router.js'
import { buildSampleStudentAIRouterPayload } from './integrations/ai-router-client.js'
import { PORTAL_ACCESS_POLICIES, policyExplanations, roleProfilesAt } from '@highered/policy-engine'

export const portalThemes = [
  { value: 'midnight', label: 'Midnight' },
  { value: 'busmap', label: 'BusMap' },
  { value: 'forest', label: 'Forest' },
  { value: 'sunset', label: 'Sunset' },
  { value: 'access', label: 'High Contrast' },
  { value: 'custom', label: 'Custom theme' },
]

// Role profiles are policy data in @highered/policy-engine; the portal reads the profiles in force.
export const roleProfiles = roleProfilesAt()

export const sampleUsers = [
  {
    id: 'guest',
    name: 'Jordan Kim',
    persona: 'Guest explorer',
    roles: ['guest'],
    status: {
      studyLoad: 'Not enrolled',
      workStudy: false,
      financialAid: 'Not started',
      activeHolds: 0,
      waitlistOffers: 0,
      openTasks: 1,
      todaySchedule: 'Explore programs',
      holdSeverity: 'none',
      waitlistExpiryHours: null,
      nextEventMinutes: null,
    },
  },
  {
    id: 'recruit',
    name: 'Nia Carter',
    persona: 'Recruit candidate',
    roles: ['recruit'],
    status: {
      studyLoad: 'Prospective',
      workStudy: false,
      financialAid: 'In review',
      activeHolds: 0,
      waitlistOffers: 0,
      openTasks: 3,
      todaySchedule: 'Admissions checklist',
      holdSeverity: 'none',
      waitlistExpiryHours: null,
      nextEventMinutes: null,
    },
  },
  {
    id: 'enrollee',
    name: 'Mateo Brooks',
    persona: 'Incoming enrollee',
    roles: ['enrollee'],
    status: {
      studyLoad: 'Pre-enrollment',
      workStudy: false,
      financialAid: 'Pending',
      activeHolds: 1,
      waitlistOffers: 0,
      openTasks: 4,
      todaySchedule: 'Orientation and onboarding',
      holdSeverity: 'medium',
      waitlistExpiryHours: null,
      nextEventMinutes: 180,
    },
    schedulePreferences: {
      earliestClassTime: '9:30 AM',
      latestClassTime: '5:30 PM',
      excludedDays: ['Friday'],
      workBlocks: [],
      preferredModalities: ['In person', 'Hybrid'],
      commutePolicy: 'single_campus_per_day',
    },
  },
  {
    id: 'student-full',
    name: 'Priya Shah',
    persona: 'Full-time student',
    studentType: 'traditional_4_year',
    roles: ['student-full'],
    status: {
      studyLoad: 'Full-time',
      workStudy: false,
      financialAid: 'Active',
      activeHolds: 1,
      waitlistOffers: 1,
      openTasks: 2,
      todaySchedule: 'BIO-220 at 11:00 AM',
      holdSeverity: 'high',
      waitlistExpiryHours: 3,
      nextEventMinutes: 45,
    },
    schedulePreferences: {
      earliestClassTime: '10:30 AM',
      latestClassTime: '6:30 PM',
      excludedDays: ['Friday'],
      workBlocks: ['Mon-Thu 8:00 AM-1:00 PM'],
      preferredModalities: ['Online', 'Hybrid'],
      commutePolicy: 'single_campus_per_day',
    },
  },
  {
    id: 'student-part-staff',
    name: 'Ariana Lee',
    persona: 'Work-study staff learner',
    studentType: 'continuing_education',
    roles: ['staff', 'student-part'],
    status: {
      studyLoad: 'Part-time',
      workStudy: true,
      financialAid: 'Active',
      activeHolds: 0,
      waitlistOffers: 2,
      openTasks: 5,
      todaySchedule: 'Work shift until 1:00 PM',
      holdSeverity: 'none',
      waitlistExpiryHours: 1,
      nextEventMinutes: 120,
    },
    schedulePreferences: {
      earliestClassTime: '1:30 PM',
      latestClassTime: '8:00 PM',
      excludedDays: ['Friday'],
      workBlocks: ['Mon-Thu 8:00 AM-1:00 PM'],
      preferredModalities: ['Hybrid', 'Online'],
      commutePolicy: 'single_campus_per_day',
    },
  },
  {
    id: 'educator',
    name: 'Dr. Elena Park',
    persona: 'Educator',
    roles: ['educator'],
    status: {
      studyLoad: 'Faculty',
      workStudy: false,
      financialAid: 'N/A',
    },
  },
  {
    id: 'institution-admin',
    name: 'Marcus Bell',
    persona: 'Institution admin',
    roles: ['institution-admin'],
    status: {
      studyLoad: 'Administration',
      workStudy: false,
      financialAid: 'N/A',
    },
  },
]

const sampleUserBase = sampleUsers[4]

const sampleUserAcademicProfile = {
  program: 'Nursing',
  year: 2,
  completedCourses: ['PSY-101'],
}

export const sampleUser = {
  ...sampleUserBase,
  academicProfile: sampleUserAcademicProfile,
}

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

export const sharedUiConcepts = [
  {
    title: 'Shared shell',
    summary: 'Identity, navigation, policy context, and theme stay consistent across every project area.',
  },
  {
    title: 'Project-specific workspaces',
    summary: 'Each module can use the UI pattern that best fits its workflow instead of forcing one generic layout.',
  },
  {
    title: 'Role and status context',
    summary: 'User scenario, role overlap, and academic or employment state shape what each workspace exposes.',
  },
  {
    title: 'Provider and outcome model',
    summary: 'Institutions provide learning services, students consume them, staff operate them, and rule-based awards mark completion.',
  },
  {
    title: 'AI-first student interaction',
    summary: 'Student experiences should be UI-forward while also supporting conversational AI across SMS, voice, and free-form language.',
  },
  {
    title: 'Progressive disclosure',
    summary: 'Less is more: show only the next necessary information by default, then let users seek deeper detail, trace context, and related actions on demand.',
  },
]

export const studentDomainModel = {
  journeySummary: [
    {
      label: 'Student-facing modules',
      value: '11',
      note: 'Admissions, learning, records, money, support, health, and campus-life services in one shell.',
    },
    {
      label: 'AI-capable channels',
      value: '6',
      note: 'In-app, SMS, voice, forms, search, and notifications can all participate in guided workflows.',
    },
    {
      label: 'Protected domains',
      value: '3',
      note: 'Educational, health, and personal data each need distinct controls without breaking the student journey.',
    },
    {
      label: 'Campus-life surfaces',
      value: '4',
      note: 'Housing, dining, identity, and parking should feel connected rather than siloed.',
    },
  ],
  interactionModes: ['UI-first self-service', 'Conversational AI', 'SMS and voice follow-up', 'Advisor escalation', 'Mobile-first campus access'],
  dailySignals: ['Today schedule', 'Registration tasks', 'Balance and holds', 'Support follow-up', 'Campus access status'],
  questionSummary: [
    {
      label: 'Top student questions',
      value: 'Question-first home',
      note: 'The student landing experience should begin from the most common questions students ask rather than from institutional module boundaries.',
    },
    {
      label: 'Answer surfaces',
      value: 'UI + AI + search',
      note: 'Students should reach the same answer through guided cards, search, or conversational prompts without learning three different systems.',
    },
    {
      label: 'Action follow-through',
      value: 'Question to workflow',
      note: 'Every common question should route not just to information, but to the next action, decision, or staffed handoff when needed.',
    },
    {
      label: 'Staff alignment',
      value: 'Shared question map',
      note: 'Advisor, registrar, finance, and support experiences should all understand and resolve the same student question set consistently.',
    },
  ],
  questionCategories: ['Classes and schedule', 'Progress and graduation', 'Money and aid', 'Advising and support', 'Campus life and access'],
  liveStatusSignals: ['Active holds', 'Waitlist offers', 'Open tasks', 'Today context', 'Aid state', 'Urgency rank'],
  academicCalendarWindows: [
    {
      phase: 'add_drop',
      start: '01-01',
      end: '02-20',
    },
    {
      phase: 'midterm',
      start: '02-21',
      end: '04-30',
    },
    {
      phase: 'finals',
      start: '05-01',
      end: '05-31',
    },
    {
      phase: 'break',
      start: '06-01',
      end: '08-10',
    },
    {
      phase: 'add_drop',
      start: '08-11',
      end: '09-20',
    },
    {
      phase: 'midterm',
      start: '09-21',
      end: '11-20',
    },
    {
      phase: 'finals',
      start: '11-21',
      end: '12-20',
    },
    {
      phase: 'break',
      start: '12-21',
      end: '12-31',
    },
  ],
  commonQuestionCards: [
    {
      label: 'What classes should I take next?',
      route: 'Academics + Registration',
      action: 'Build degree-fit schedule options',
      note: 'Combine program rules, progress state, restrictions, and seat supply into guided next-term choices.',
    },
    {
      label: 'What is my schedule today or this week?',
      route: 'Registration + Calendar',
      action: 'Show live weekly schedule',
      note: 'Surface current classes, rooms, remote links, changes, and synced personal or school calendar actions.',
    },
    {
      label: 'Can I get into this class?',
      route: 'Registration + Waitlist',
      action: 'Check eligibility and suggest next best path',
      note: 'Answer with prerequisites, restrictions, waitlist position, fallback plans, and override or offer workflows when relevant.',
    },
    {
      label: 'What do I still need to finish?',
      route: 'Academics + Records',
      action: 'Explain remaining requirements',
      note: 'Translate fixed-credit, competency, exam, or portfolio progress into plain-language remaining work and likely next steps.',
    },
    {
      label: 'What do I owe and how do I pay?',
      route: 'Finances',
      action: 'Review balance, aid, and payment options',
      note: 'Show current charges, aid timing, holds, due dates, and available payment rails like ACH or digital wallet methods.',
    },
    {
      label: 'Who do I talk to and what happens next?',
      route: 'Advising + Support',
      action: 'Route to the right person or self-service flow',
      note: 'Connect the student to advisor, registrar, support, health, or campus-life help while preserving context and transcript history.',
    },
  ],
  moduleQuestionMappings: {
    admissions: {
      sharedQuestions: ['What should I do?', 'Where should I apply?', 'What happened to my application?'],
      topActions: ['Check application status', 'Review scholarship intake', 'Ask admissions question'],
      note: 'Admissions should answer early-stage fit, status, and next-step questions before the student reaches enrollment or registration flows.',
    },
    enrollment: {
      sharedQuestions: ['How much time do I have to decide?', 'What should I do next?', 'Am I fully enrolled yet?'],
      topActions: ['Accept offer', 'Review deposit and intent', 'Finish matriculation checklist'],
      note: 'Enrollment should resolve commitment, deposit, and onboarding-readiness questions after admission but before class registration begins.',
    },
    registration: {
      sharedQuestions: ['What classes should I take next?', 'Can I get into this class?', 'What is my schedule today / this week?'],
      topActions: ['Build schedule options', 'Check class eligibility', 'Submit or revise registration'],
      note: 'Registration should turn schedule and seat questions into AI-guided actions, fallback paths, and waitlist workflows.',
    },
    academics: {
      sharedQuestions: ['What order do I have to take them?', 'What do I still need to finish?', 'Who is my advisor?'],
      topActions: ['Review learning plan', 'Check remaining requirements', 'Start advising conversation'],
      note: 'Academics should answer degree-path, sequencing, and advisor-guidance questions in plain language across different program models.',
    },
    records: {
      sharedQuestions: ['What is my GPA?', 'How many required credits do I need?', 'Can I take that class pass/fail?'],
      topActions: ['Open transcript view', 'Review attendance or grades', 'Start record-change request'],
      note: 'Student records should anchor official history questions while preserving FERPA-aware record controls and audit-safe change handling.',
    },
    finances: {
      sharedQuestions: ['What is my bill?', 'When is the next financial aid drop?', 'How much will I have to pay?'],
      topActions: ['Review balance', 'Check aid status', 'Make or schedule payment'],
      note: 'Finances should resolve balance, aid, and payment questions with direct actions instead of sending students into disconnected billing systems.',
    },
    support: {
      sharedQuestions: ['Who do I talk to?', 'What happens next?', 'Can someone help me with this?'],
      topActions: ['Open support request', 'Resume existing case', 'Escalate to specialist'],
      note: 'Support should catch cross-domain questions and route students to the right team without losing context from prior conversations.',
    },
    dorms: {
      sharedQuestions: ['Where am I living?', 'What housing tasks do I still have?', 'Who do I talk to about my room?'],
      topActions: ['Choose or review room', 'Check assignment status', 'Request housing help'],
      note: 'Dorm management should turn housing questions into room-selection, assignment, and resident-support actions.',
    },
    'food-plans': {
      sharedQuestions: ['What meal plan do I have?', 'How much balance do I have left?', 'Can I change my plan?'],
      topActions: ['Review meal balance', 'Change dining plan', 'Request accommodation'],
      note: 'Food-plan workflows should answer plan, balance, and accommodation questions without making dining feel separate from student identity and billing.',
    },
    'student-id': {
      sharedQuestions: ['Does my ID work?', 'Where is my student ID?', 'How do I replace it?'],
      topActions: ['Check credential status', 'View access entitlements', 'Request replacement'],
      note: 'Student ID should be the answer surface for credential, entitlement, and replacement questions across connected campus services.',
    },
    parking: {
      sharedQuestions: ['Do I have a parking permit?', 'Where can I park?', 'How do I appeal a citation?'],
      topActions: ['Select permit', 'Check lot access', 'Review citation or appeal'],
      note: 'Parking should answer permit and access questions with self-service actions while coordinating safety, events, and billing context.',
    },
    'student-health': {
      sharedQuestions: ['Can I make an appointment?', 'What health follow-up do I have?', 'Who can help me right now?'],
      topActions: ['Start health intake', 'Book appointment', 'Review care follow-up'],
      note: 'Student health should resolve appointment and care questions while preserving stronger privacy controls than the general student shell.',
    },
  },
  personaQuickActions: {
    guest: [
      {
        label: 'What should I do first?',
        action: 'Explore fit and next steps',
        route: 'Admissions',
      },
      {
        label: 'Where should I apply?',
        action: 'Compare programs and start inquiry',
        route: 'Admissions',
      },
      {
        label: 'How much will it cost?',
        action: 'Estimate price and aid path',
        route: 'Admissions + Finances',
      },
    ],
    recruit: [
      {
        label: 'What happened to my application?',
        action: 'Check application status',
        route: 'Admissions',
      },
      {
        label: 'How much can I get and how do I get it?',
        action: 'Review scholarship and aid intake',
        route: 'Admissions + Finances',
      },
      {
        label: 'What should I do next?',
        action: 'Open next-step checklist',
        route: 'Admissions',
      },
    ],
    enrollee: [
      {
        label: 'How much time do I have to decide?',
        action: 'Review deadlines and offer window',
        route: 'Enrollment',
      },
      {
        label: 'Am I fully enrolled yet?',
        action: 'Check matriculation readiness',
        route: 'Enrollment',
      },
      {
        label: 'What do I still need before classes?',
        action: 'Finish onboarding checklist',
        route: 'Enrollment + Student ID + Dorms',
      },
    ],
    'student-full': [
      {
        label: 'What classes should I take next?',
        action: 'Build degree-fit schedule options',
        route: 'Academics + Registration',
      },
      {
        label: 'What is my schedule today?',
        action: 'Open live weekly schedule',
        route: 'Registration + Calendar',
      },
      {
        label: 'What do I still need to finish?',
        action: 'Review remaining requirements',
        route: 'Academics + Records',
      },
    ],
    'student-part-staff': [
      {
        label: 'Which schedule fits my work requirements?',
        action: 'Build constrained schedule options',
        route: 'Registration + Academics',
      },
      {
        label: 'What do I owe and how do I pay?',
        action: 'Review balance and payment options',
        route: 'Finances',
      },
      {
        label: 'Who do I talk to if work and classes conflict?',
        action: 'Start advisor or support handoff',
        route: 'Academics + Support',
      },
    ],
  },
  statusTriggeredQuickActions: [
    {
      key: 'activeHolds',
      match: 'positive',
      label: 'What hold is blocking me?',
      action: 'Review holds and clear next step',
      route: 'Finances + Records + Support',
      note: 'When a student has one or more active holds, the home should prioritize hold resolution before downstream transactions fail.',
      priority: 85,
      urgencyLabel: 'High',
    },
    {
      key: 'waitlistOffers',
      match: 'positive',
      label: 'Do I have a seat offer waiting?',
      action: 'Review waitlist offer and expiry',
      route: 'Registration + Waitlist',
      note: 'Timed waitlist opportunities should outrank generic registration prompts because they can expire quickly.',
      priority: 90,
      urgencyLabel: 'Critical',
    },
    {
      key: 'openTasks',
      match: 'multiple',
      label: 'What do I need to finish today?',
      action: 'Open action queue and reminders',
      route: 'Student home + Tasks',
      note: 'When multiple unresolved tasks exist, the home should surface a prioritized action queue before deeper browsing.',
      priority: 60,
      urgencyLabel: 'Medium',
    },
    {
      key: 'financialAid',
      match: 'Pending',
      label: 'What is happening with my aid?',
      action: 'Review pending aid checklist',
      route: 'Finances',
      note: 'Pending aid states should trigger direct follow-through guidance instead of generic billing answers.',
      priority: 70,
      urgencyLabel: 'Medium',
    },
    {
      key: 'todaySchedule',
      match: 'present',
      label: 'What is happening today?',
      action: 'Open today view and next event',
      route: 'Registration + Calendar + Support',
      note: 'Today-context actions should surface the next concrete event, class, or obligation in the student’s local context.',
      priority: 55,
      urgencyLabel: 'Low',
    },
  ],
  urgencyRankingRules: [
    'Waitlist offers with the shortest expiry should outrank generic schedule or task prompts because they can disappear quickly',
    'High-severity holds should surface before lower-risk informational tasks when they block registration, records, or payments',
    'Near-term classes, appointments, or deadlines should climb as the event time approaches in the student’s local time zone',
    'Open tasks remain important, but they should rank below expiring opportunities and hard blockers when both are present',
  ],
  homeRoutingBehaviors: [
    'Quick actions, search, and AI prompts should all be generated from the same student-question catalog',
    'Answers should start in plain language, then expand into policy detail, live status, or the next transaction only as needed',
    'If a question spans multiple domains, the student should stay in one thread while the system coordinates the underlying modules',
    'Unresolved questions should become tasks, reminders, or staffed follow-up instead of dead-end content pages',
  ],
  studentPromises: [
    'Students should be able to start from search, structured UI, or free-form conversation and still reach the same workflows.',
    'The same learner identity should carry across admissions, enrollment, academics, records, finances, support, health, and campus life.',
    'Self-service should stay primary, but every critical flow should support rapid escalation to the right staff member or specialist.',
    'Protected data should stay compartmentalized without forcing students to relearn a new interface in every area.',
  ],
}

export const institutionDomainModel = {
  operationsSummary: [
    {
      label: 'Institution modules',
      value: '6',
      note: 'Identity, programs, operations, safety, compliance, and reporting form the operator side of the platform.',
    },
    {
      label: 'Governance layers',
      value: '4',
      note: 'Policy, ownership, escalation, and audit concerns need shared structure across units and campuses.',
    },
    {
      label: 'Integration priorities',
      value: '5+',
      note: 'External systems, APIs, workflows, analytics, and embedded tools all remain first-class concerns.',
    },
    {
      label: 'Protected domains',
      value: '3',
      note: 'Operations routinely touch educational, health, and personal data with different disclosure obligations.',
    },
  ],
  operatingModes: ['Administrative control', 'Portfolio governance', 'Workflow orchestration', 'Incident response', 'Analytics and review'],
  leadershipSignals: ['Seat utilization', 'Program health', 'Service bottlenecks', 'Compliance risk', 'Operational capacity'],
  operatorPromises: [
    'Institution staff should see shared identity, context, and escalation pathways even when modules diverge visually.',
    'Administrative workflows should optimize seat fill, instructional quality, policy compliance, and service continuity together.',
    'Cross-functional work should move through integrations and event-driven workflows rather than brittle manual stitching.',
    'Governance, audit, and privacy controls should stay visible to operators without overwhelming everyday task execution.',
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

export const rulesEngineModel = {
  summary: 'A shared institutional rules engine can evaluate ordered active rules against a contextual record, return a decision with explanation, and learn from downstream outcomes over time.',
  corePatterns: [
    'Ordered rules with active flags and explicit priority',
    'Field/operator/value matching against a computed decision context',
    'Guardrail rules that act like floors, ceilings, or hard stops',
    'Outcome traces that explain which rules fired and why',
    'Feedback loops that use real transaction history to tune future decisions',
  ],
  operators: ['Equals', 'Not equals', 'Greater than', 'Less than', 'In set', 'Effective-date window'],
  authoringControls: [
    'Rule name, type, module scope, and active state',
    'Condition field, operator, value, and optional grouped criteria',
    'Priority order so deterministic rules execute predictably',
    'Outcome action, reason text, and escalation path',
    'Effective dates, versioning, and audit-safe retirement of old rules',
  ],
  feedbackLoop: [
    'Capture downstream outcomes such as admit yield, registration overrides, and completion success',
    'Measure win rates, exception rates, fairness signals, and manual-review load by rule segment',
    'Recommend threshold or weighting adjustments when history shows a rule is too strict or too loose',
    'Preserve decision traces so staff can explain, appeal, or refine the policy model safely',
  ],
  domainOutcomes: {
    admissions: [
      'Auto-admit, review, or deny based on profile-fit rules',
      'Assign scholarship tier, counselor queue, and next-best outreach action',
      'Calculate yield confidence and late-cycle melt risk for follow-up',
    ],
    recruiting: [
      'Move suspects into the right campaign and promote qualified profiles into prospect cohorts',
      'Score prospects against the active academic-period rubric and assign the next best recruiter or workflow',
      'Route geographic cohorts into alumni interview, travel planning, or virtual outreach motions with traceable ownership',
    ],
    registration: [
      'Validate preferred schedule options, then submit the best viable choice in sequence',
      'Return plain-language reasons when prerequisites, restrictions, or conflicts fail',
      'Hold or count inventory demand, fall back to alternate schedules, and notify the student as progress changes',
    ],
    academics: [
      'Mark requirements satisfied by course, competency, exam, or portfolio evidence',
      'Determine next eligible steps in a configured learning path',
      'Flag advisor intervention when progress, sequence, or evidence review stalls',
    ],
    programs: [
      'Resolve template rules into reusable completion frameworks and equivalencies',
      'Apply substitution, exception, and version-selection logic across unlike programs',
      'Keep advising, records, and registration aligned to the same published rule set',
    ],
  },
}

export const institutionalStrategyModel = {
  revenueGoals: [
    'Place the best-fit students into as many viable seats as possible',
    'Balance offers against expected acceptance rates to maximize enrolled yield',
    'Distribute aid and grant dollars toward need, access, and enrollment outcomes',
  ],
  instructionalGoals: [
    'Provide quality instruction across delivery modes',
    'Measure student progress through multiple signals, not only final grades',
    'Help educators improve pedagogy, grading, and communication',
  ],
  operationsDomains: [
    'Accounts receivable / accounts payable',
    'Physical plant',
    'Asset management',
    'Advancement and giving',
    'Cashiering',
  ],
}

export const advisingModel = {
  modes: ['Virtual advising', 'In-person advising'],
  channels: ['SMS', 'In-app chat', 'Voice', 'Email', 'Calendar scheduling'],
  capabilities: [
    'Transcript every advising session',
    'Support advisor preparation and next-best actions',
    'Offer self-service guidance when the student prefers it',
    'Escalate from self-service to advisor-led help seamlessly',
    'Retain advising history for continuity and follow-up',
  ],
}

export const educatorSupportModel = {
  capabilities: [
    'Lesson plan assistance',
    'Pedagogy support',
    'Grading support',
    'Student communications support',
  ],
}

export const admissionsWorkspaceModel = {
  pipelineStages: [
    {
      label: 'Prospects',
      count: 1240,
      note: 'Inquiry pool across web, counselor, and event channels.',
    },
    {
      label: 'Applicants',
      count: 486,
      note: 'Students with active applications and outstanding checklist items.',
    },
    {
      label: 'Admits',
      count: 214,
      note: 'Admitted students eligible for yield and aid packaging strategies.',
    },
    {
      label: 'Deposits',
      count: 132,
      note: 'Committed students likely to convert into enrolled seats.',
    },
  ],
  yieldSignals: [
    'Best-fit score',
    'Expected acceptance probability',
    'Aid sensitivity',
    'Program demand',
    'Geography and modality preference',
  ],
  actionQueues: [
    'Students awaiting offer decision',
    'High-potential admits with no advisor follow-up',
    'Aid packages needing optimization review',
    'Students at risk of melt before enrollment',
  ],
  offerLevers: [
    'Scholarship amount',
    'Grant packaging',
    'Program placement',
    'Follow-up cadence',
    'Virtual or in-person advising touchpoint',
  ],
  directAdmissionsSummary: [
    {
      label: 'Eligible seniors',
      value: '318',
      note: 'Student profiles currently matching institution-defined direct-admit rules.',
    },
    {
      label: 'Instant admits',
      value: '146',
      note: 'Students who can receive an admission decision without a traditional application review path.',
    },
    {
      label: 'Scholarship bands',
      value: '4',
      note: 'Automated merit tiers that attach to qualified direct-admissions offers.',
    },
    {
      label: 'Lead sync SLA',
      value: '< 2 min',
      note: 'Expected latency for inquiry, status, and counselor-note propagation into connected systems.',
    },
  ],
  directAdmissionsCriteria: [
    'Program-level GPA, rigor, and completion thresholds',
    'Residency, modality, and campus-fit filters',
    'Major readiness signals, prerequisite completion, and restricted-program checks',
    'Profile completeness, consent, and outreach eligibility',
  ],
  directAdmissionsActions: [
    'Issue application-light or application-free admission offers when profile rules pass',
    'Attach scholarship tier, award letter, and renewal conditions automatically',
    'Route exceptions to counselor review when criteria nearly pass or policy checks fail',
    'Create advisor and student follow-up tasks immediately after offer generation',
  ],
  decisionRules: [
    {
      label: 'Auto-admit rule pack',
      value: '12 active',
      note: 'Institution and program-specific rules currently evaluating incoming prospect profiles.',
    },
    {
      label: 'Review exceptions',
      value: '29',
      note: 'Profiles routed to counselor review because they are missing context or landed near a threshold.',
    },
    {
      label: 'Rule confidence',
      value: '94%',
      note: 'Share of automated decisions that required no manual intervention after verification.',
    },
    {
      label: 'Avg decision time',
      value: '43 sec',
      note: 'Time from profile receipt to decision package generation for direct-admit-eligible students.',
    },
  ],
  ruleBuilderSummary: [
    {
      label: 'Active rules',
      value: '12',
      note: 'Ordered admissions rules currently enabled for profile evaluation and offer automation.',
    },
    {
      label: 'Guardrails',
      value: '5',
      note: 'Hard-stop, manual-review, or scholarship-cap rules that protect policy and fairness.',
    },
    {
      label: 'Avg rules fired',
      value: '4.3',
      note: 'Typical number of matching rules used to reach an automated admissions outcome.',
    },
    {
      label: 'Trace coverage',
      value: '100%',
      note: 'Every automated decision returns a stored explanation showing matched rules and resulting actions.',
    },
  ],
  ruleTypes: ['Eligibility', 'Scholarship', 'Guardrail', 'Escalation', 'Yield scoring'],
  ruleBuilderFields: ['GPA', 'Curriculum rigor', 'Residency', 'Program interest', 'Profile completeness', 'Consent status', 'Need band'],
  ruleBuilderOperators: ['Equals', 'Greater than', 'Less than', 'In set', 'Missing', 'Effective term'],
  authoredRules: [
    {
      priority: 10,
      name: 'Direct admit by GPA and rigor',
      type: 'Eligibility',
      condition: 'GPA > 3.6 and rigor in Honors, AP, IB',
      outcome: 'Auto-admit to general admission pool',
      active: true,
    },
    {
      priority: 20,
      name: 'Engineering readiness gate',
      type: 'Guardrail',
      condition: 'Program interest = Engineering and math readiness missing',
      outcome: 'Route to counselor review instead of instant offer',
      active: true,
    },
    {
      priority: 30,
      name: 'Merit band A scholarship',
      type: 'Scholarship',
      condition: 'GPA > 3.85 and need band in A,B',
      outcome: 'Assign Presidential scholarship tier',
      active: true,
    },
    {
      priority: 40,
      name: 'Incomplete profile hold',
      type: 'Escalation',
      condition: 'Consent missing or transcript not received',
      outcome: 'Pause automation and open applicant follow-up task',
      active: true,
    },
  ],
  sampleDecisionTrace: {
    applicant: 'Avery Chen · Fall 2027 · Nursing interest',
    matchedRules: [
      'Direct admit by GPA and rigor',
      'Merit band A scholarship',
      'Late-cycle text outreach cadence',
    ],
    finalOutcome: 'Admit + scholarship + AI follow-up',
    explanation: [
      'Profile met the GPA and rigor threshold for automated admission',
      'Need-aware merit packaging attached a scholarship tier automatically',
      'Because deposit intent is not yet confirmed, AI outreach cadence remains active',
    ],
  },
  rulesConsoleChecks: [
    'Academic minimums by GPA, rigor, and completion trajectory',
    'Program and campus restrictions by term, residency, and capacity target',
    'Scholarship assignment by merit band, need overlay, and strategic recruitment priority',
    'Consent, missing-data, and duplicate-profile checks before any offer is released',
  ],
  counselorWorkbenches: [
    'Near-miss review for students just below direct-admit thresholds',
    'Scholarship override review with net-revenue and fairness guardrails',
    'Partner-feed reconciliation for changed profiles, test scores, or counselor notes',
    'Escalation queue for high-intent students who need personal outreach before deadlines',
  ],
  scholarshipRules: [
    'Merit matrix by GPA, rigor, geography, and program demand',
    'Need-aware overlays coordinated with grants and aid packaging',
    'Seat-filling incentives for strategic programs, campuses, or start terms',
    'Guardrails to prevent over-awarding and preserve net revenue targets',
  ],
  crmIntegrationFlows: [
    'Sync inquiries, profile changes, and counselor interactions into external CRM and enrollment systems in real time',
    'Push admit, scholarship, and deposit-state changes back to partner channels without batch lag',
    'Preserve source attribution, campaign context, and recruitment-owner assignment across systems',
    'Use gateway connectors for SIS, CRM, marketing automation, and bespoke partner APIs',
  ],
  partnerIntegrations: [
    {
      name: 'Niche-style direct admissions',
      role: 'Prospect and admit exchange',
      summary: 'Accept profile-qualified leads, return automated admits and scholarship results, and keep partner-visible statuses current.',
      features: ['Profile import', 'Instant admit response', 'Scholarship notification', 'Yield messaging'],
    },
    {
      name: 'Blackbaud / enrollment CRM',
      role: 'Recruitment system sync',
      summary: 'Mirror inquiries, counselor activity, and decision milestones into institution-owned recruitment workflows.',
      features: ['Lead sync', 'Activity timeline', 'Decision updates', 'Recruiter ownership'],
    },
    {
      name: 'Finalsite-style enrollment tools',
      role: 'Inquiry and family engagement',
      summary: 'Connect family-originated inquiries, milestones, and messaging history to the admissions operating model.',
      features: ['Inquiry capture', 'Checklist sync', 'Conversation context', 'Application progression'],
    },
  ],
  meltPreventionSignals: [
    'Incomplete aid or verification steps near commitment deadlines',
    'Admitted students with low engagement after scholarship notification',
    'Housing, orientation, or placement tasks trending late',
    'High-intent students who stop responding during late-cycle conversion windows',
  ],
  meltPreventionActions: [
    'AI-guided SMS and voice nudges tied to deadlines, missing steps, and fit concerns',
    'Conversation memory that carries prior questions, objections, and promised follow-up',
    'Escalation to advisor-led outreach with transcript-backed context when automation stalls',
    'Daily next-best-action queues for counselors focused on melt risk and yield upside',
  ],
  instantOfferJourney: [
    {
      label: 'Match found',
      value: 'Profile qualified',
      note: 'Student sees that academic and fit criteria align with a direct-admissions path.',
    },
    {
      label: 'Offer issued',
      value: 'Admit + scholarship',
      note: 'Admission and merit package are delivered immediately with program and term context.',
    },
    {
      label: 'Decision support',
      value: 'AI + advisor help',
      note: 'Student can ask questions by UI, SMS, or voice and escalate to a counselor when needed.',
    },
    {
      label: 'Commitment',
      value: 'Deposit / next steps',
      note: 'Housing, aid, orientation, and enrollment actions are coordinated to reduce melt.',
    },
  ],
  studentNextSteps: [
    'Review the offer, scholarship terms, and renewal conditions',
    'Compare programs, campuses, modalities, and expected outcomes',
    'Complete missing aid, transcript, or verification items',
    'Ask questions in chat, by SMS, or by voice without restarting context',
  ],
}

export const financeWorkspaceModel = {
  balanceSummary: [
    {
      label: 'Outstanding balance',
      value: '$4,280',
      note: 'Current student responsibility after posted aid and grants.',
    },
    {
      label: 'Pending aid',
      value: '$7,450',
      note: 'Aid and grant amounts awaiting final verification or disbursement.',
    },
    {
      label: 'Payment plan',
      value: '$535/mo',
      note: 'Estimated monthly installment based on the current statement.',
    },
    {
      label: 'Refund risk',
      value: '12 cases',
      note: 'Students with timing or over-award situations needing review.',
    },
  ],
  workQueues: [
    'Students with unpaid balances approaching registration holds',
    'Aid packages missing verification documents',
    'Loan applications awaiting school certification',
    'Cashiering exceptions across ACH and peer-to-peer payment rails',
  ],
  financeSignals: [
    'Payment risk score',
    'Aid completion status',
    'Loan readiness',
    'Grant eligibility fit',
    'Refund timing',
  ],
  staffFunctions: [
    'AR / AP coordination',
    'Cashiering workflow',
    'Aid packaging review',
    'Disbursement controls',
    'Student account reconciliation',
  ],
  paymentPostingContract: {
    summary: 'A payment is finalized only when both the student account is credited and a finance journal entry is written.',
    requiredOutcomes: [
      'Credit the student account ledger with the posted payment amount and reference transaction id',
      'Create a balanced finance journal entry with debit/credit lines and posting date',
    ],
    journalEntryFields: [
      'journalEntryId',
      'studentAccountId',
      'transactionId',
      'postingDate',
      'debitAccount',
      'creditAccount',
      'amount',
      'currency',
      'sourceChannel',
    ],
  },
  journalProcessingAgent: {
    summary: 'A journal processing agent can be dispatched by scheduler or finance staff. It posts what it can, and returns lines that could not be processed so teams can mediate.',
    dispatchModes: [
      'Scheduler dispatch after posting-readiness passes',
      'Finance staff dispatch for rerun, correction, or exception retry',
    ],
    processingStages: [
      'Normalize transaction payload into journal-line candidates',
      'Validate account mapping, balancing, period lock, and currency constraints',
      'Post accepted lines and attach posting evidence',
      'Return rejected lines with mediation context and retry token',
    ],
    mediationOutputs: [
      'Unprocessed lines with blocking reason and affected fields',
      'Recommended mediation action for finance analyst',
      'Retry token for scheduler or staff-triggered reprocessing',
      'Escalation owner when compliance guardrails block posting',
    ],
    unresolvedReasonCodes: [
      'ACCOUNT_MAPPING_MISSING',
      'PERIOD_LOCKED',
      'UNBALANCED_ENTRY',
      'CURRENCY_MISMATCH',
      'COMPLIANCE_HOLD',
    ],
  },
  aidEligibilityScaffold: {
    summary: 'Aid eligibility uses the same ordered active-rule pattern as BidMatch pricing: evaluate context, apply matching rules, and return a traceable decision.',
    decisionStates: ['Eligible', 'Conditionally eligible', 'Manual review', 'Ineligible'],
    contextFields: [
      'programType',
      'studyLoad',
      'sapStatus',
      'residency',
      'enrollmentCredits',
      'verificationStatus',
      'federalFlags',
      'balanceState',
    ],
    operators: ['equals', 'not_equals', 'greater_than', 'less_than', 'in_set', 'effective_date_window'],
    ruleExamples: [
      'If sapStatus equals warning and enrollmentCredits >= 6, set conditionally eligible and require advisor acknowledgment',
      'If verificationStatus not_equals complete, set manual review and open aid checklist queue task',
      'If federalFlags in_set over_award, default, unresolved_disclosure, mark ineligible until exception clearance',
      'If residency equals in_state and programType in_set degree, certificate, apply in-state grant precheck',
    ],
    requiredOutputs: [
      'eligibilityDecision with rule trace ids',
      'aidChecklist actions for unresolved requirements',
      'postingReadiness flag before disbursement or payment-plan recalculation',
      'manualReviewQueue assignment when decision confidence or policy match is weak',
    ],
    schedulerWorkflow: {
      taskModel: 'AidEligibilityTask with available_from/available_until execution window and full execution history',
      steps: [
        'Context intake: collect SAP, enrollment load, residency, verification state, and federal flags',
        'Rule evaluation: run ordered active eligibility rules with deterministic priority and guardrails',
        'Decision write: emit eligibility state plus rule trace ids and confidence signal',
        'Posting readiness: set disbursement gating and account-posting readiness state',
        'Queue routing: assign manual-review or advisor queue when required',
      ],
      transitions: [
        'If verification is incomplete, transition to manual-review with checklist task',
        'If federal flags contain hard-stop conditions, transition to ineligible and compliance queue',
        'If eligible and posting readiness is true, transition to disbursement-ready',
      ],
      executionRecordFields: ['status', 'triggerSource', 'startedAt', 'finishedAt', 'output', 'error'],
    },
  },
  billingLaunchPad: [
    {
      label: 'Billing core',
      summary: 'Statement generation, charge posting, due-date controls, and hold-safe balance snapshots with guaranteed account credit + journal posting.',
      route: 'billing',
      packageName: '@highered/student-portal',
      status: 'Scaffolded',
    },
    {
      label: 'Aid coordination',
      summary: 'Verification, disbursement timing, and exception handling tied to student-visible account changes.',
      route: 'aid_eligibility',
      packageName: '@highered/aid-eligibility',
      status: 'Scaffolded',
    },
    {
      label: 'Authorization and risk',
      summary: 'Sensitive payment approvals and shared escalation flows for cashiering, fraud, and compliance paths.',
      route: 'work_study_compliance',
      packageName: '@highered/finance-operations',
      status: 'Scaffolded',
    },
  ],
}

export const academicsWorkspaceModel = {
  progressSummary: [
    {
      label: 'Active plan type',
      value: 'Competency mix',
      note: 'The student plan can be credit-based, competency-based, exam-driven, portfolio-based, or blended by program design.',
    },
    {
      label: 'Remaining requirements',
      value: '18 items',
      note: 'Outstanding completion items may be courses, competencies, exams, portfolio reviews, or milestone gates.',
    },
    {
      label: 'Evidence in review',
      value: '4 items',
      note: 'Assessments or submitted evidence still awaiting scoring, faculty review, or external validation.',
    },
    {
      label: 'Advising risk flags',
      value: '3',
      note: 'Signals requiring outreach, intervention, or plan correction.',
    },
  ],
  decisionQuestions: [
    'What major should I pick?',
    'Which classes do I have to take next?',
    'What order do I have to take them?',
    'Which schedule best fits my work and life constraints?',
  ],
  advisingQueues: [
    'Students needing major declaration support',
    'Students off sequence for program completion',
    'Students with scheduling conflicts across required courses',
    'Students needing advisor follow-up after intervention workflow',
  ],
  planningSignals: [
    'Configured completion progress',
    'Prerequisite readiness',
    'Schedule fit',
    'Instructor preference signal',
    'Work-study compatibility',
  ],
  completionModels: [
    {
      label: 'Fixed credit path',
      description: 'Completion is driven by required and elective credit totals, sequencing rules, and graded course outcomes.',
    },
    {
      label: 'Competency-based path',
      description: 'Progress is measured by demonstrated mastery percentages, assessment completion, and evaluator sign-off.',
    },
    {
      label: 'Credit by exam',
      description: 'Required outcomes may be satisfied by challenge exams, external score ingestion, or institutional testing workflows.',
    },
    {
      label: 'Portfolio assessment',
      description: 'Learners submit prior work or experiential evidence for faculty review, rubric scoring, and equivalency decisions.',
    },
  ],
  learnerProgressViews: [
    'Requirement groups resolve by configurable rule sets rather than only raw credits',
    'The same student roadmap can blend courses, competencies, exams, and portfolio evidence',
    'Advisor and student views translate complex program logic into next-best actions and plain-language status',
    'Progress bars, remaining items, and eligibility checks adapt to the active program measurement model',
  ],
  planningPolicies: [
    'Each program declares its own completion framework, weighting, and satisfaction logic',
    'Effective-dated rule versions preserve historical audits while allowing future catalog changes',
    'Equivalent evidence sources can satisfy the same outcome without breaking downstream records',
    'Registration and advising recommendations depend on the configured path, not a one-size-fits-all degree map',
  ],
  educatorTools: [
    'Lesson planning support',
    'Pedagogy guidance',
    'Grading assistance',
    'Student communication drafting',
  ],
  catalogSignals: [
    'Search-first discovery across subject, modality, instructor, and availability',
    'Expandable entities with safe version history for courses, sections, schedules, and rooms',
    'Independent student and teacher schedule views derived from the same dynamic supply model',
    'Registration requests evaluated by rules before any seat is assigned',
  ],
  advisingWorkflowSummary: [
    {
      label: 'Open advising tasks',
      value: '52',
      note: 'Appointment booking, session prep, follow-up, and referral workflows should run as explicit advising tasks with clear ownership.',
    },
    {
      label: 'Sessions today',
      value: '31',
      note: 'Virtual and in-person advising sessions should coordinate reminders, agenda context, and transcript capture.',
    },
    {
      label: 'Follow-ups due',
      value: '18',
      note: 'Action items such as forms, referrals, schedule changes, and outreach should reopen automatically when deadlines approach.',
    },
    {
      label: 'Self-service deflections',
      value: '41%',
      note: 'AI should answer routine planning questions directly while preserving a smooth handoff into human advising when needed.',
    },
  ],
  advisingWorkflowSignals: ['Appointment pending', 'Advisor prep ready', 'Student no-show risk', 'Follow-up overdue', 'Referral required'],
  advisingAuthoringPrompts: [
    'When a student asks for help choosing next-term classes, offer a self-service planning conversation first, then book the advisor if risk flags remain.',
    'Send an SMS reminder one day before the advising appointment, include a join link for virtual sessions, and reopen outreach if the student misses the meeting.',
    'After the session, summarize the transcript, generate next steps for both the student and advisor, and follow up in three days if forms are still missing.',
    'If the advisor identifies financial-aid or wellness concerns, create a cross-team referral and keep the advising thread visible without exposing restricted details.',
  ],
  advisingAiInferences: [
    'Infer appointment steps, reminder cadence, session transcript capture, note summarization, and follow-up timing from plain-English workflow descriptions',
    'Separate self-service guidance, advisor meeting, and downstream referral branches without requiring the author to draw every transition manually',
    'Detect when a workflow needs virtual meeting links, SMS prompts, knowledge-base answers, or staff escalation tasks',
    'Ask for only critical missing policy inputs such as no-show thresholds, reminder timing, or which teams can receive referrals',
  ],
  advisingFlowSteps: [
    {
      label: 'Step 1 · Intake and triage',
      type: 'Conversational intake',
      note: 'Capture the student question, risk signals, timing urgency, and whether self-service can resolve the issue safely.',
    },
    {
      label: 'Step 2 · Offer path',
      type: 'Decision branch',
      note: 'Choose self-service guidance, direct booking, or advisor escalation based on program risk, holds, and student preference.',
    },
    {
      label: 'Step 3 · Book and remind',
      type: 'SMS notice',
      note: 'Create the appointment, publish reminders, and deliver virtual or in-person session details through the preferred channel.',
    },
    {
      label: 'Step 4 · Run session',
      type: 'Advisor session',
      note: 'Preserve transcript, suggested agenda, prior context, and any live knowledge lookups while the advisor meets with the student.',
    },
    {
      label: 'Step 5 · Summarize and assign',
      type: 'Rules evaluation',
      note: 'Summarize the encounter, draft next steps, create due dates, and route any referrals or exceptions to the right teams.',
    },
    {
      label: 'Step 6 · Follow up',
      type: 'External API handoff',
      note: 'Monitor task completion, send follow-up reminders, and reopen advisor outreach if the student stalls or new concerns surface.',
    },
  ],
  advisingBranches: [
    'If self-service resolves the issue with high confidence, close the task but preserve the path for advisor review later',
    'If the student books an appointment, branch into reminders, attendance tracking, and transcript-backed session support',
    'If the student misses the session, reopen outreach automatically and offer rescheduling before the case goes stale',
    'If the advising conversation reveals financial, wellness, or registrar issues, create referrals and follow-up tasks without losing the advising timeline',
  ],
  advisingSessionArtifacts: [
    'Session transcript with controllable visibility and retention',
    'Advisor prep brief with program status, holds, prior notes, and likely next-best actions',
    'Student-facing recap with tasks, deadlines, and links to self-service actions',
    'Referral packet for cross-team follow-up when advising surfaces broader student support needs',
  ],
  advisingFollowupTimers: [
    'Remind the student before the appointment using the preferred communication channel and local time zone',
    'Trigger a no-show workflow when attendance is not confirmed within the institution-defined grace period',
    'Re-contact students when assigned tasks or forms remain incomplete past the follow-up window',
    'Escalate unresolved cases when multiple outreach attempts fail or new risk indicators appear',
  ],
  advisingWorkflowScenarios: [
    {
      label: 'Self-service then booked',
      status: 'Appointment scheduled',
      note: 'The AI answered degree-path questions first, then booked a live advisor session because schedule conflict risk remained high.',
    },
    {
      label: 'Virtual session recap',
      status: 'Follow-up sent',
      note: 'The advisor met virtually, the session transcript produced a recap, and the student received next steps by SMS and portal.',
    },
    {
      label: 'Cross-team referral',
      status: 'Escalated',
      note: 'The advising session surfaced aid and wellness concerns, so separate tasks were opened with controlled context sharing.',
    },
  ],
  advisingExecutionHistory: [
    {
      step: 'Book and remind',
      status: 'Success',
      trigger: 'Student requested meeting',
      detail: 'Created a virtual advising session, sent SMS confirmation, and queued a 24-hour reminder.',
    },
    {
      step: 'Run session',
      status: 'Success',
      trigger: 'Advisor joined',
      detail: 'Captured transcript, surfaced hold context, and suggested two next-best planning actions during the conversation.',
    },
    {
      step: 'Follow up',
      status: 'Pending',
      trigger: 'Action item due soon',
      detail: 'Waiting to see whether the student submits transfer-credit paperwork before the reminder deadline.',
    },
  ],
}

export const programsWorkspaceModel = {
  portfolioSummary: [
    {
      label: 'Active programs',
      value: '126',
      note: 'Programs currently offered across campuses, modalities, and academic levels.',
    },
    {
      label: 'Curriculum changes pending',
      value: '21',
      note: 'Program, course, or sequencing updates awaiting review, approval, or publication.',
    },
    {
      label: 'Accreditation actions',
      value: '9',
      note: 'Measures, attestations, and evidence packages currently in motion.',
    },
    {
      label: 'Programs at risk',
      value: '7',
      note: 'Portfolios showing demand, quality, staffing, or outcome signals needing intervention.',
    },
  ],
  governanceModes: ['Curriculum design', 'Program review', 'Accreditation tracking', 'Outcome governance', 'Portfolio planning'],
  portfolioSignals: ['Program demand', 'Seat utilization', 'Sequencing friction', 'Outcome quality', 'Faculty capacity'],
  completionFrameworks: [
    'Fixed credits and required-course structures',
    'Competency frameworks with percentage-complete progression',
    'Exam-based completion and challenge-credit pathways',
    'Portfolio and prior-learning assessment models',
    'Hybrid programs that combine several completion methods',
  ],
  governanceQueues: [
    'Curriculum revisions awaiting committee or provost review',
    'Programs with sequencing conflicts across required offerings',
    'Accreditation evidence packages missing supporting artifacts',
    'Programs needing intervention due to weak demand, quality, or completion outcomes',
  ],
  completionGovernance: [
    'Program templates define how requirements, milestones, and alternative evidence satisfy completion',
    'Faculty and registrar workflows review exceptions, substitutions, and equivalency decisions by framework',
    'Published outcomes remain stable while the underlying measurement rules evolve by version',
    'Analytics and student-facing progress views consume a normalized completion model across unlike programs',
  ],
  accreditationControls: [
    'Outcome and standards evidence linked to program versions',
    'Approvals preserve audit-safe history across curriculum changes',
    'Published catalog structures stay stable while underlying versions evolve',
    'Program governance ties together instructional quality, scheduling fit, and compliance expectations',
  ],
  templateSummary: [
    {
      label: 'Template families',
      value: '5',
      note: 'Reusable frameworks for credit, competency, exam, portfolio, and hybrid program design.',
    },
    {
      label: 'Requirement groups',
      value: '18',
      note: 'Named buckets such as core, concentration, mastery domains, experiential evidence, and capstones.',
    },
    {
      label: 'Evidence policies',
      value: '11',
      note: 'Rules defining what counts, who can approve it, and how substitutions are evaluated.',
    },
    {
      label: 'Version sets',
      value: '9 active',
      note: 'Effective-dated template revisions supporting historical integrity and future program changes.',
    },
  ],
  templateBuildingBlocks: [
    {
      label: 'Requirement groups',
      description: 'Define the buckets a student must satisfy, such as credits, competency domains, milestones, externships, or portfolio artifacts.',
    },
    {
      label: 'Evidence types',
      description: 'Allow courses, exams, transfer work, faculty assessments, rubrics, and experiential submissions to satisfy outcomes.',
    },
    {
      label: 'Weighting and thresholds',
      description: 'Configure percentages, minimum scores, repeat limits, residency rules, and renewal conditions per template.',
    },
    {
      label: 'Version and exceptions',
      description: 'Track effective dates, substitution paths, approval requirements, and student-safe migrations across template changes.',
    },
  ],
  templateRuleSets: [
    'A requirement can resolve by credits earned, competencies mastered, exam score achieved, or portfolio approval received',
    'Programs may blend several completion methods and still produce one normalized progress state',
    'Policies can require advisor, registrar, faculty, or committee approval before alternative evidence is accepted',
    'Templates expose machine-readable rules so advising, registration, and records stay aligned',
  ],
  requirementGroupExamples: [
    'Foundational core courses with minimum grade and residency rules',
    'Competency domains that unlock once mastery thresholds are met',
    'Challenge-exam pathways that waive or replace instructional requirements',
    'Portfolio review groups tied to rubric evidence and faculty sign-off',
  ],
}

export const operationsWorkspaceModel = {
  operationsSummary: [
    {
      label: 'Open operations issues',
      value: '93',
      note: 'Cross-functional facility, service, and logistics exceptions currently in motion.',
    },
    {
      label: 'Space conflicts',
      value: '14',
      note: 'Room, calendar, or event overlaps requiring coordinated resolution.',
    },
    {
      label: 'Service constraints',
      value: '27',
      note: 'Staffing, asset, or physical-plant issues affecting instructional or campus delivery.',
    },
    {
      label: 'Budget actions pending',
      value: '19',
      note: 'Operational spend, allocation, or approval items awaiting completion.',
    },
  ],
  operatingModes: ['Scheduling coordination', 'Facilities triage', 'Asset and plant support', 'Budget follow-up', 'Cross-team escalation'],
  constraintSignals: ['Room utilization', 'Service outage', 'Staffing gap', 'Calendar collision', 'Budget variance'],
  workQueues: [
    'Scheduling conflicts impacting classes, events, or support services',
    'Facilities requests affecting classrooms, dorms, or common spaces',
    'Asset or maintenance issues requiring cross-team coordination',
    'Budget or operating exceptions blocking service delivery',
  ],
  serviceControls: [
    'Operational changes should preserve room, calendar, and dependency traceability',
    'Facilities and service workflows should escalate across teams without losing ownership context',
    'Budget decisions should stay tied to service impact and downstream operational commitments',
    'Space and schedule changes should propagate through integrations rather than manual re-entry',
  ],
}

export const peopleWorkspaceModel = {
  peopleSummary: [
    {
      label: 'Active role assignments',
      value: '8,416',
      note: 'Person-to-role links currently active across student, staff, educator, and administrative contexts.',
    },
    {
      label: 'Access reviews pending',
      value: '34',
      note: 'Assignments or entitlements waiting on manager, registrar, or admin review.',
    },
    {
      label: 'Org changes in flight',
      value: '12',
      note: 'Unit, department, or reporting-line updates with downstream access implications.',
    },
    {
      label: 'Role conflicts flagged',
      value: '6',
      note: 'Potential segregation-of-duties or overlap issues needing controlled resolution.',
    },
  ],
  adminModes: ['Org chart management', 'Role assignment', 'Access review', 'Relationship governance', 'Conflict resolution'],
  assignmentSignals: ['Primary affiliation', 'Role overlap', 'Manager approval', 'Access exception', 'Inherited governance'],
  workQueues: [
    'People awaiting initial role assignment or affiliation updates',
    'Cross-role conflicts requiring separation-of-duties review',
    'Org-chart changes that impact permissions, reporting, or ownership',
    'Access reviews awaiting administrative approval or attestation',
  ],
  controlPoints: [
    'Role assignments should inherit from organization topology where possible instead of hard-coding exceptions',
    ...policyExplanations(PORTAL_ACCESS_POLICIES, { ids: ['portal.sod.role-conflict'] }),
    'Identity, access, and reporting relationships should stay traceable through organizational change',
    'Administrative access changes should propagate safely to downstream systems through integrations',
  ],
}

export const supportWorkspaceModel = {
  intakeSummary: [
    {
      label: 'Open support cases',
      value: '218',
      note: 'Student-facing requests currently in intake, active handling, or follow-up.',
    },
    {
      label: 'Escalations pending',
      value: '27',
      note: 'Cases waiting on specialist, advisor, nurse, or residence-life intervention.',
    },
    {
      label: 'Transcript-backed sessions',
      value: '146',
      note: 'Recent advising and support interactions preserved for continuity and handoff quality.',
    },
    {
      label: 'AI-routed intents',
      value: '63%',
      note: 'Requests confidently classified before staff engagement or workflow escalation.',
    },
  ],
  intakeModes: ['Self-service intake', 'Live advisor handoff', 'Specialist escalation', 'Case follow-up', 'Crisis routing'],
  routingSignals: ['Intent classification', 'Urgency', 'Student risk signal', 'Care-team context', 'Prior case memory'],
  supportQueues: [
    'Students needing success coaching or intervention follow-up',
    'Disability and accommodation requests awaiting coordinated review',
    'Emergency support cases needing immediate triage and warm handoff',
    'Students with unresolved cross-functional issues spanning academics, health, or housing',
  ],
  continuityControls: [
    'Session transcripts preserved across channels',
    'Advisor notes and next-best actions shared across approved teams',
    'Escalation history retained for continuity and auditability',
    'Student self-service can resume where a staffed interaction stopped',
  ],
}

export const recruitingWorkspaceModel = {
  campaignSummary: [
    {
      label: 'Active campaigns',
      value: '12',
      note: 'Campaigns can span the current class, next semester, next academic year, or any named academic-calendar period.',
    },
    {
      label: 'Suspects in flow',
      value: '4,860',
      note: 'Raw sourced people remain distinct from pre-screened prospects so targeting and outreach can diverge cleanly.',
    },
    {
      label: 'Prospects scored',
      value: '1,240',
      note: 'Pre-screened students are scored against the current academic-period admission rubric before deeper pursuit.',
    },
    {
      label: 'Regional handoffs',
      value: '86',
      note: 'Cohort slices routed to alumni interview teams, travel plans, or advisor calendars this cycle.',
    },
  ],
  campaignPeriods: [
    'Current class',
    'Next semester',
    'Next academic year',
    'Academic-calendar custom period',
  ],
  actionQueues: [
    'Suspect lists waiting for source normalization and campaign assignment',
    'Prospect cohorts needing rubric rescoring for the next academic period',
    'Regional cohorts ready for recruiter, alumni, or travel-plan handoff',
    'High-fit prospects with no meeting scheduled and no recent response',
  ],
  operatingPrinciples: [
    'The provost and registrar should jointly control campaign periods, scoring rubrics, and release discipline for recruiter workflows',
    'Suspects and prospects need different workflow paths because sourced leads are not equivalent to pre-screened students',
    'Campaigns should support one-to-many targeting across cohorts, workflows, recruiters, and channel plans',
    'Every academic period can revise the scoring rubric without breaking prior cohort history or decision traceability',
  ],
  sampleCampaigns: [
    {
      label: 'STEM transfer push',
      period: 'Next semester',
      target: '95 deposits',
      owner: 'Provost + registrar',
      team: ['2 recruiters', '1 admissions counselor', '4 alumni interviewers'],
      suspects: 'Community-college lists, inbound inquiries, counselor referrals',
      prospects: 'Early-decision applicants and high-fit inquiry responders',
      note: 'Uses transfer-credit fit, geography, and response speed to split travel and virtual pursuit lanes.',
    },
    {
      label: 'Honors yield cohort',
      period: 'Current class',
      target: '42 confirmations',
      owner: 'Registrar-sponsored yield team',
      team: ['1 recruiter', '2 faculty ambassadors', '6 nearby alumni'],
      suspects: 'Legacy lists and counselor-nominated seniors',
      prospects: 'Direct-admit and scholarship-ready applicants',
      note: 'Subdivides by distance to campus so close prospects get in-person outreach while remote students stay virtual-first.',
    },
    {
      label: 'Health sciences next year',
      period: 'Academic calendar: Oct-Jan',
      target: '180 qualified prospects',
      owner: 'Provost office',
      team: ['3 recruiters', '2 regional alumni captains'],
      suspects: 'Purchased source data, event scans, and inbound health-program interest',
      prospects: 'Students meeting baseline science readiness and aid-eligibility signals',
      note: 'Weights academic readiness, need, and market distance while feeding travel planning for winter school visits.',
    },
  ],
  suspectSources: [
    'Purchased or partner lead feeds',
    'Event scans and counselor lists',
    'Query-driven institutional lookalike segments',
    'Geographic or school-based sourcing windows',
  ],
  prospectSources: [
    'Early-decision applicants',
    'Inbound inquiry responders',
    'Legacy and alumni-linked students',
    'Direct-admit eligible students',
    'Referral or counselor-prioritized candidates',
  ],
  suspectWorkflow: [
    'Normalize source data and assign the person into one or more period-bound campaigns',
    'Apply light-fit filters such as geography, intended program, and minimum academic indicators',
    'Promote only qualified people into prospect review instead of sending every suspect into high-touch outreach',
    'Hand low-confidence suspects to broad nurture campaigns instead of recruiter-owned follow-up',
  ],
  prospectWorkflow: [
    'Score the prospect against the current admission rubric for the active academic period',
    'Subdivide the cohort by geography, academic fit, channel preference, and meeting readiness',
    'Assign the slice to a recruiter, a workflow, or a geographically close alumni team',
    'Create travel plans, appointment holds, and virtual-meeting paths without losing cohort traceability',
  ],
  cohortSummary: [
    {
      label: 'Scored cohorts',
      value: '28',
      note: 'Saved cohort definitions preserve factor weights, period context, and recruiter ownership.',
    },
    {
      label: 'Subdivision rules',
      value: '14',
      note: 'Cohorts can split by region, program, fit score, aid profile, or meeting preference before assignment.',
    },
    {
      label: 'Workflow templates',
      value: '9',
      note: 'Suspect nurture, prospect outreach, alumni interview, and travel scheduling flows can be reused across campaigns.',
    },
    {
      label: 'Travel routes',
      value: '17',
      note: 'Recruiter trips and meeting clusters should be derived from cohort geography and calendar windows.',
    },
  ],
  cohortBuilderSummary: [
    {
      label: 'Source families',
      value: '6',
      note: 'Paid, inbound, campus-event, legacy, sibling, and prior-interaction sources can all contribute to one cohort.',
    },
    {
      label: 'Deduping stage',
      value: 'Person + household',
      note: 'Potential duplicates should collapse into one governed person record before scoring and assignment.',
    },
    {
      label: 'Address quality',
      value: 'Normalize first',
      note: 'Map slices should use normalized city, state, postal, and country data instead of raw lead text.',
    },
    {
      label: 'Map mode',
      value: 'Interactive slice',
      note: 'Operators should ask map questions in plain language and refine from there.',
    },
  ],
  cohortSourceCards: [
    {
      label: 'Paid source data',
      summary: 'Purchased lists, partner feeds, and paid audience segments.',
      examples: ['Search partners', 'Testing-list buys', 'Third-party lead exchanges'],
    },
    {
      label: 'Inbound interest',
      summary: 'Inquiry forms, call-center captures, QR scans, and self-service starts.',
      examples: ['Request-info forms', 'Web chat captures', 'Program microsites'],
    },
    {
      label: 'Prior interactions',
      summary: 'Campus visits, sports camps, open houses, fairs, and counselor meetings.',
      examples: ['Campus visit logs', 'Sports camp rosters', 'Event attendance scans'],
    },
    {
      label: 'Relationship intelligence',
      summary: 'Legacy, sibling, alumni, donor, and household ties that can influence fit or routing.',
      examples: ['Legacy flag', 'Sibling currently enrolled', 'Nearby alumni interviewer'],
    },
  ],
  cohortHygieneRules: [
    'Deduplicate at person and household levels before assigning scores, recruiters, or campaigns.',
    'Normalize addresses so in-state, out-of-state, and international slices do not depend on messy source text.',
    'Preserve source lineage so staff can still see whether a prospect came from paid media, inbound inquiry, or a past interaction.',
    'Keep raw values and normalized values together so operators can audit how a cohort member was included.',
  ],
  cohortIntelligenceFactors: [
    'Previous siblings attended or are currently enrolled',
    'Legacy student or alumni-linked household',
    'Local, in-state, out-of-state, or foreign status',
    'Campus visit, open house, sports camp, or counselor interaction history',
    'Program affinity, GPA band, and academic readiness',
    'Need sensitivity, scholarship fit, or aid-likelihood signals',
  ],
  cohortMapPrompts: [
    'Show me on the map where all my male prospects are who have greater than a 3.5 GPA.',
    'Highlight international prospects interested in nursing who attended a campus visit.',
    'Find in-state legacy students near upcoming travel stops and split them by recruiter.',
    'Show sports-camp attendees with no follow-up meeting and group them by metro area.',
  ],
  cohortSubdivisionModes: [
    'By campus or program interest',
    'By geography and travel radius',
    'By prospect score band',
    'By aid sensitivity or legacy signal',
    'By channel preference: virtual or in-person',
  ],
  weightedFactors: [
    { label: 'Academic fit', weight: '0.34', note: 'Program readiness, rigor, and current rubric thresholds.' },
    { label: 'Yield likelihood', weight: '0.21', note: 'Response behavior, engagement recency, and offer sensitivity.' },
    { label: 'Need + aid fit', weight: '0.16', note: 'Financial need, likely packaging range, and institutional priorities.' },
    { label: 'Geography', weight: '0.11', note: 'Distance, travel efficiency, and alumni-coverage strength.' },
    { label: 'Legacy / affinity', weight: '0.09', note: 'Family ties, alumni linkage, and warm-network proximity.' },
    { label: 'Channel readiness', weight: '0.09', note: 'Likelihood of converting through SMS, virtual, or in-person outreach.' },
  ],
  trendCloudPrompts: [
    'Show the weighted factors driving this nursing prospect cohort',
    'Compare why this prospect slice ranks higher than last semester’s yield cohort',
    'Explain which features moved a suspect into prospect review this period',
    'Show a trend cloud for legacy, geography, and response behavior in the Midwest cohort',
  ],
  cohortMapPrinciples: [
    'Map views should inherit the exact same cohort definition used for scoring, routing, and campaign assignment.',
    'Recruiters should be able to slice the same cohort visually by gender, GPA, residency, legacy, and source family.',
    'Travel planning, nearby alumni routing, and regional yield analysis should all start from the same map slice.',
    'A LogMap integration boundary should own map rendering and geospatial interaction while HigherEd owns filters, permissions, and cohort truth.',
  ],
  assignmentModes: [
    'Assign full cohort to recruiter',
    'Assign cohort slice to workflow',
    'Hand local slice to alumni interview team',
    'Generate recruiter travel plan and meetings',
    'Mix virtual and in-person appointments inside one campaign',
  ],
  interviewRoutingRules: [
    'Use geographic proximity to prefer alumni interviewers for local high-fit prospects',
    'Prefer virtual meetings when travel efficiency is weak or the student’s availability is narrow',
    'Allow recruiters to escalate exceptional prospects back to provost or registrar-controlled review',
    'Preserve recruiter, alumni, and workflow ownership even when a cohort is subdivided multiple times',
  ],
  travelPlanningSummary: [
    {
      label: 'Open trips',
      value: '6',
      note: 'Regional travel plans cluster school visits, alumni meetings, and prospect appointments into one operating plan.',
    },
    {
      label: 'Virtual holds',
      value: '44',
      note: 'Prospects not routed into field travel can still receive scheduled virtual meetings and coordinated follow-up.',
    },
    {
      label: 'Nearby alumni pools',
      value: '23',
      note: 'Alumni interview teams can accept or decline assigned prospect slices based on geography and availability.',
    },
    {
      label: 'Appointment windows',
      value: '182',
      note: 'Meetings should honor academic-calendar timing, recruiter travel windows, and student preference for in-person or virtual sessions.',
    },
  ],
  travelPlanningFlow: [
    'Split a cohort into geographic tiles before assigning recruiters or alumni teams',
    'Offer each prospect an appointment mode of in-person or virtual based on local coverage, score, and calendar fit',
    'Generate travel plans and appointment blocks from the same cohort definition so field work stays synchronized',
    'Preserve a transcript of outreach and meeting outcomes back on the cohort and person record',
  ],
  rubricSummary: [
    {
      label: 'Active rubric version',
      value: '2027 Spring intake',
      note: 'Prospect scoring should always reference the rubric version active for the target academic period.',
    },
    {
      label: 'Period variants',
      value: '4',
      note: 'Different periods can shift weights for academic fit, aid, geography, and institutional strategy.',
    },
    {
      label: 'Manual review band',
      value: '0.58-0.67',
      note: 'Borderline prospects should move into staffed review rather than silently disappearing from recruiting focus.',
    },
    {
      label: 'Rescore triggers',
      value: 'Calendar + rule change',
      note: 'Prospects should be re-evaluated when the target period changes or the rubric is revised.',
    },
  ],
  rubricVersionRules: [
    'A scoring rubric belongs to an academic period, not to one timeless admissions policy',
    'Re-scoring a cohort should preserve the prior rubric result so teams can compare drift over time',
    'Campaigns targeting a future term can use a different rubric from the current cycle without corrupting historical cohorts',
    'Rule changes should explain which factor or threshold shifted before recruiters act on a new score band',
  ],
  periodRubrics: [
    {
      period: 'Current class',
      emphasis: 'Late-cycle yield and melt prevention',
      note: 'Weights response behavior and commitment likelihood more heavily than long-range market development.',
    },
    {
      period: 'Next semester',
      emphasis: 'Seat fill in constrained programs',
      note: 'Pushes program readiness, transfer fit, and pace-to-start signals up the rubric.',
    },
    {
      period: 'Next academic year',
      emphasis: 'Portfolio shaping and scholarship strategy',
      note: 'Allows broader sourcing but scores for mission fit, need, and geographic expansion.' ,
    },
  ],
}

export const enrollmentWorkspaceModel = {
  matriculationSummary: [
    {
      label: 'Accepted offers',
      value: '184',
      note: 'Students who have actively accepted admission and are moving into matriculation steps.',
    },
    {
      label: 'Deposits pending',
      value: '63',
      note: 'Admitted students still missing a financial commitment or approved waiver decision.',
    },
    {
      label: 'Readiness holds',
      value: '41',
      note: 'Students blocked by missing documents, identity setup, or onboarding requirements.',
    },
    {
      label: 'Matriculated today',
      value: '27',
      note: 'Students fully converted from admit to enrolled student status for the target term.',
    },
  ],
  matriculationModes: ['Accept offer', 'Pay deposit', 'Confirm intent', 'Complete onboarding', 'Enrollment verification'],
  readinessSignals: ['Deposit status', 'Aid readiness', 'Transcript receipt', 'Identity activation', 'Orientation completion'],
  studentPrompts: [
    'How do I accept my offer?',
    'Do I need to pay a deposit right now?',
    'What is still missing before I can start?',
    'When do I become an enrolled student?',
  ],
  requestQueues: [
    'Students who accepted but have not confirmed or paid deposit',
    'Missing transcript, residency, or identity-proofing follow-up',
    'Deferment, gap-term, or term-change requests awaiting review',
    'Students needing enrollment verification before downstream access is enabled',
  ],
  readinessOutcomes: [
    'Offer accepted and student advances to matriculation checklist',
    'Deposit waived, financed, or still required before confirmation',
    'Missing documents or approvals keep the student in readiness hold',
    'Student is cleared for downstream registration and term activation',
  ],
  handoffMilestones: [
    'Identity, portal, and communication channels activated',
    'Aid, billing, and verification tasks coordinated before start date',
    'Orientation, housing, and support referrals launched where relevant',
    'Course registration begins as a separate downstream process after matriculation readiness',
  ],
}
