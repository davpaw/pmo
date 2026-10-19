import {
  AI_ROUTER_EXAMPLE_REQUEST_BODY,
  AI_ROUTER_EXAMPLE_RESPONSE_BODY,
  AI_ROUTER_REQUEST_SCHEMA,
  AI_ROUTER_RESPONSE_SCHEMA,
} from './contracts/ai-router.js'
import { buildSampleStudentAIRouterPayload } from './integrations/ai-router-client.js'

export const portalThemes = [
  { value: 'midnight', label: 'Midnight' },
  { value: 'busmap', label: 'BusMap' },
  { value: 'forest', label: 'Forest' },
  { value: 'sunset', label: 'Sunset' },
  { value: 'access', label: 'High Contrast' },
  { value: 'custom', label: 'Custom theme' },
]

export const roleProfiles = {
  guest: {
    label: 'Guest',
    description: 'Public visitor with limited navigation',
    color: 'slate',
  },
  recruit: {
    label: 'Recruit',
    description: 'Prospective student exploring admissions',
    color: 'cyan',
  },
  enrollee: {
    label: 'Enrollee',
    description: 'Pre-enrollment applicant with onboarding access',
    color: 'indigo',
  },
  'student-full': {
    label: 'Full-time Student',
    description: 'Academic access with full scheduling rights',
    color: 'emerald',
  },
  'student-part': {
    label: 'Part-time Student',
    description: 'Flexible learning access and reduced load status',
    color: 'amber',
  },
  staff: {
    label: 'Staff',
    description: 'Institution operations and service access',
    color: 'violet',
  },
  educator: {
    label: 'Educator',
    description: 'Faculty and instructional access',
    color: 'rose',
  },
  'institution-admin': {
    label: 'Institution Admin',
    description: 'Institution-wide system administration',
    color: 'teal',
  },
}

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
    'People may hold multiple roles, but conflicts must be surfaced before unsafe actions are allowed',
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

export const registrationWorkspaceModel = {
  registrationSummary: [
    {
      label: 'Schedules in flight',
      value: '312',
      note: 'AI-assisted add, drop, swap, and schedule-submission workflows currently in motion.',
    },
    {
      label: 'Rules-engine holds',
      value: '46',
      note: 'Preferred schedules blocked by prerequisite, restriction, or schedule-conflict checks.',
    },
    {
      label: 'Fallback plans ready',
      value: '129',
      note: 'Students with approved B or C schedules ready if the preferred option cannot be completed.',
    },
    {
      label: 'SMS progress notices',
      value: '184',
      note: 'Automated student notifications sent for submission, fallback, waitlist, and completion milestones.',
    },
  ],
  registrationModes: ['AI schedule builder', 'Add / drop', 'Swap section', 'Fallback submission', 'Override review'],
  registrationSignals: ['Inventory pressure', 'Waitlist depth', 'Time conflict', 'Restriction flag', 'Prerequisite status'],
  searchPrompts: [
    'Build me three schedule options that fit my work schedule',
    'Show online or hybrid options for this requirement',
    'Let me edit schedule B and re-check the rules before submission',
    'Explain why schedule A failed and submit B automatically',
  ],
  requestQueues: [
    'Students whose schedule A failed and need automatic fallback submission',
    'High-demand sections where inventory pressure requires waitlist or alternate-plan routing',
    'Override or exception requests awaiting registrar review after AI guidance',
    'Students needing enrollment verification or attendance confirmation',
  ],
  rulesOutcomes: [
    'Preferred schedule passes and is submitted on the student’s behalf',
    'Schedule A fails, so schedule B is validated and submitted automatically',
    'All candidate schedules fail, return guided edits and registrar escalation paths',
    'Capacity pressure counts against room or later seat inventory even before final downstream assignment completes',
  ],
  scheduleAutomationModes: [
    'Generate schedule options A, B, and C from learner goals, constraints, and program rules',
    'Let students edit AI-proposed schedules, then re-run rule checks instantly',
    'Submit schedules in preferred order until one succeeds or all fail',
    'Notify students over SMS as validation, fallback, and final outcomes change',
  ],
  inventoryBehavior: [
    'Successful submissions consume or reserve downstream instructional inventory even before final roster assignment settles',
    'Room pressure and section demand should update as schedules are submitted, swapped, or dropped',
    'Fallback plans should avoid overcommitting capacity while still protecting the student’s best viable path',
    'Waitlist logic should respond to demand pressure created by AI-assisted submission flows',
  ],
  aiRegistrationFlow: [
    {
      label: 'Option A',
      value: 'Best-fit schedule',
      note: 'AI proposes the strongest plan based on program requirements, timing, modality, and student preferences.',
    },
    {
      label: 'Option B',
      value: 'Fallback schedule',
      note: 'Alternative sections reduce conflict, waitlist risk, or inventory contention if the first plan fails.',
    },
    {
      label: 'Option C',
      value: 'Safety schedule',
      note: 'A conservative path protects progress when high-demand sections or restrictions limit preferred choices.',
    },
    {
      label: 'SMS loop',
      value: 'Progress updates',
      note: 'Students receive milestone updates as schedules validate, submit, fail over, or need intervention.',
    },
  ],
  studentRestrictions: [
    'No classes before 10:30 AM Monday through Thursday',
    'No classes after 6:30 PM',
    'No classes on Friday',
    'Prefer online or hybrid evening options when available',
    'Keep commute to one campus on any given day',
  ],
  restrictionEditorOptions: [
    {
      label: 'No class before',
      value: '10:30 AM',
      note: 'Treat early-morning sections as blocked unless the student overrides the constraint.',
    },
    {
      label: 'No class after',
      value: '6:30 PM',
      note: 'Prevent late sections from appearing in preferred schedules unless explicitly allowed.',
    },
    {
      label: 'No Friday classes',
      value: 'On',
      note: 'Remove Friday meeting patterns from preferred schedule generation.',
    },
    {
      label: 'Work blocks',
      value: 'Mon–Thu AM',
      note: 'Protected work windows stay hard-blocked during AI schedule generation and re-checks.',
    },
  ],
  restrictionHandling: [
    'Students can declare hard constraints like work, caregiving, athletics, or no-class days',
    'AI should treat hard constraints as non-negotiable unless the student explicitly edits them',
    'Soft preferences can influence A/B/C ranking without blocking every viable schedule',
    'Every student edit should trigger an immediate rule re-check before any submission occurs',
  ],
  ruleBuilderSummary: [
    {
      label: 'Active rules',
      value: '18',
      note: 'Ordered registration rules currently evaluating schedule candidates before submission.',
    },
    {
      label: 'Fallback ladders',
      value: '3 tiers',
      note: 'Preferred schedule chains define how A, B, and C are retried when conflicts or restrictions emerge.',
    },
    {
      label: 'SMS policies',
      value: '6',
      note: 'Notification rules govern validation, fallback, waitlist, and final-submission messages.',
    },
    {
      label: 'Trace coverage',
      value: '100%',
      note: 'Every automated schedule action preserves a rule trace with reasons, alternates, and notification history.',
    },
  ],
  overrideSummary: [
    {
      label: 'Override requests',
      value: '27',
      note: 'Schedules currently awaiting advisor or registrar review after the AI exhausted standard options.',
    },
    {
      label: 'Advisor decisions',
      value: '11',
      note: 'Advisors can approve guided exceptions within delegated policy limits before registrar escalation is needed.',
    },
    {
      label: 'Registrar escalations',
      value: '8',
      note: 'Higher-risk prerequisite, time-conflict, or capacity exceptions move into registrar-owned decision queues.',
    },
    {
      label: 'Calendar-impact notices',
      value: '15',
      note: 'Approved changes that alter published meetings should trigger downstream calendar update or cancellation steps.',
    },
  ],
  ruleTypes: ['Eligibility', 'Conflict', 'Fallback', 'Inventory', 'Notification', 'Approval'],
  ruleBuilderFields: ['Program status', 'Prerequisites', 'Meeting pattern', 'Work schedule', 'Campus', 'Section demand', 'SMS preference'],
  ruleBuilderOperators: ['Equals', 'Greater than', 'Less than', 'In set', 'Conflicts with', 'Missing'],
  overrideSignals: ['Advisor review', 'Registrar approval', 'Capacity exception', 'Prerequisite waiver', 'Calendar impact'],
  overrideQueues: [
    'Advisor queue for guided exceptions that preserve progress but need human confirmation',
    'Registrar queue for seat-cap, prerequisite, time-overlap, or policy-sensitive overrides',
    'Department queue when faculty consent or program-owner signoff is required before approval',
    'Student follow-up queue when documentation, acknowledgement, or schedule edits are still needed',
  ],
  overrideWorkflows: [
    'If all AI-generated schedules fail, route the student into the lightest appropriate human-review path instead of ending in a dead stop',
    'Advisors should see the failed A/B/C options, the decision trace, and recommended exception paths before approving anything',
    'Registrar approvals should record policy basis, expiration window, and who accepted calendar or attendance impact risk',
    'Approved overrides should resubmit the selected schedule and trigger calendar updates, SMS notices, and audit-safe history automatically',
  ],
  overrideScenarios: [
    {
      label: 'Prerequisite waiver',
      owner: 'Advisor → Registrar',
      status: 'Pending approval',
      note: 'Student needs a core section this term, equivalent transfer credit is under review, and the AI could not clear the rule automatically.',
      calendarImpact: 'No calendar change until the exception is approved and the winning schedule is resubmitted.',
    },
    {
      label: 'Work-conflict exception',
      owner: 'Advisor',
      status: 'Needs student confirmation',
      note: 'The student accepts a one-day early lab conflict for the first week only after reviewing AI guidance and alternatives.',
      calendarImpact: 'Publish the chosen section plus the approved one-off exception note in the delivery trace.',
    },
    {
      label: 'Capacity overage review',
      owner: 'Registrar',
      status: 'Escalated',
      note: 'A required section is full, but degree progress and graduation timing justify an exception if room and safety floors hold.',
      calendarImpact: 'Only create events after the over-cap approval is granted and the downstream roster accepts the student.',
    },
  ],
  workflowSummary: [
    {
      label: 'Active flow tasks',
      value: '94',
      note: 'Registration orchestration should run as explicit tasks with lifecycle, ownership, and execution windows rather than hidden background side effects.',
    },
    {
      label: 'Flow steps',
      value: '6 per request',
      note: 'A typical registration request chains AI generation, rules checks, student confirmation, approval routing, submission, and notification.',
    },
    {
      label: 'Branch logic',
      value: 'Rules + outcomes',
      note: 'Step connections should branch on validation results, waitlist pressure, approval decisions, and calendar sync state.',
    },
    {
      label: 'Execution history',
      value: 'Per step',
      note: 'Every flow step should capture status, trigger source, timestamps, and output so staff can reconstruct exactly what happened.',
    },
  ],
  workflowTaskFields: ['Owner', 'Execution window', 'Trigger source', 'Security level', 'Current status', 'Last run', 'Student channel preference'],
  workflowExecutionTypes: ['Conversational intake', 'Rules evaluation', 'Decision branch', 'Advisor approval', 'Registrar approval', 'SMS notice', 'Calendar sync', 'External API handoff'],
  workflowAuthoringSummary: [
    {
      label: 'Authoring style',
      value: 'Plain English',
      note: 'Staff should be able to describe the intended workflow naturally and let AI translate it into a structured flow draft.',
    },
    {
      label: 'AI output',
      value: 'Draft graph',
      note: 'The system should infer likely steps, branches, deadlines, channels, and exception paths for review in the flow designer.',
    },
    {
      label: 'Human role',
      value: 'Review + refine',
      note: 'People should confirm the generated flow, adjust edges or approvals, and test it before activation.',
    },
    {
      label: 'Fallback',
      value: 'Manual edit',
      note: 'If the prompt is ambiguous, the designer should still open with editable draft steps instead of blocking workflow construction.',
    },
  ],
  workflowAuthoringPrompts: [
    'When a student asks for a biology-heavy schedule with no Friday classes, build A, B, and C, submit the first valid option, then text the student the result.',
    'If every option fails because of prerequisites or seat pressure, route the case to an advisor first, then to the registrar if an override is needed.',
    'If the student accepts a waitlist recommendation, hold the alternate plan until 5 PM and send reminder texts two hours before expiry.',
    'After a final schedule is submitted, sync it to the student’s school calendar and fall back to ICS export if Google or Microsoft sync fails.',
  ],
  workflowAiInferences: [
    'Infer reusable step types such as intake, rules check, approval, notification, and calendar sync from natural-language descriptions',
    'Suggest branch conditions, due windows, retry behavior, and escalation paths when the author describes outcomes rather than explicit graph edges',
    'Resolve channel intent like SMS, voice, or portal notifications into concrete flow steps while preserving editable settings',
    'Highlight ambiguities and ask for only the missing details that materially affect policy or execution safety',
  ],
  workflowDesignerOutputs: [
    {
      label: 'Generated steps',
      value: '6 nodes',
      note: 'AI drafts the core path, names each step, and attaches likely execution types and handoff context.',
    },
    {
      label: 'Generated branches',
      value: '4 edges',
      note: 'Edges connect pass, fallback, waitlist, and approval paths with editable conditions.',
    },
    {
      label: 'Open questions',
      value: '2 prompts',
      note: 'Only unresolved policy details such as timeout windows or approver scope should come back as follow-up questions.',
    },
  ],
  workflowRefinementModes: [
    'Accept the draft flow as-is and save it as a reusable template',
    'Edit nodes, edges, conditions, and timing in the visual designer after AI creates the first pass',
    'Ask AI to revise only one part of the flow, such as approvals, notifications, or waitlist behavior',
    'Run a manual test execution before activation and compare the trace against the original plain-English intent',
  ],
  workflowPrinciples: [
    'A single conversational engine should power web, SMS, and voice registration assistance so prompts, memory, and branching stay aligned',
    'Registration flows should be composed from reusable step templates instead of hard-coded one-off sequences for every scenario',
    'Availability windows should control when a flow can execute, such as add/drop periods, overnight waitlist deadlines, or advisor office hours',
    'Undo, retry, and manual test runs should be first-class capabilities so staff can safely refine or replay complex workflows',
  ],
  workflowFlowSteps: [
    {
      label: 'Step 1 · Intake',
      type: 'Conversational intake',
      note: 'Capture student intent, restrictions, program goal, and preferred channels from UI, SMS, or voice.',
    },
    {
      label: 'Step 2 · Build options',
      type: 'Rules evaluation',
      note: 'Generate schedule A, B, and C, score them, and preserve structured reasons for fit and failure.',
    },
    {
      label: 'Step 3 · Student decision',
      type: 'Decision branch',
      note: 'Accept edits, ask for confirmation, or branch into waitlist and override paths when no compliant schedule is ready.',
    },
    {
      label: 'Step 4 · Human approval',
      type: 'Advisor / Registrar approval',
      note: 'Route exception cases through delegated approvers with due windows, rationale capture, and traceable outcomes.',
    },
    {
      label: 'Step 5 · Submit and publish',
      type: 'External API handoff',
      note: 'Commit the winning schedule to downstream registration systems and create any approved calendar events.',
    },
    {
      label: 'Step 6 · Notify and monitor',
      type: 'SMS notice',
      note: 'Send progress updates, watch for sync failures or expired approvals, and reopen the task if remediation is needed.',
    },
  ],
  workflowBranches: [
    'If schedule A passes, submit immediately and close the task with a published-history record',
    'If A fails but B passes, branch through automatic fallback and preserve both the rejection and final success trace',
    'If all options fail but an override path exists, branch into advisor or registrar review with response deadlines',
    'If calendar sync fails after successful registration, open a remediation branch without rolling back the academic transaction',
  ],
  workflowExecutionHistory: [
    {
      step: 'Build options',
      status: 'Success',
      trigger: 'Student self-service',
      detail: 'Generated three schedules and marked A as blocked by work-rule conflict.',
    },
    {
      step: 'Human approval',
      status: 'Pending',
      trigger: 'Automatic escalation',
      detail: 'Capacity exception routed to registrar with 24-hour response window.',
    },
    {
      step: 'Notify and monitor',
      status: 'Queued',
      trigger: 'Approval pending',
      detail: 'SMS prepared to notify the student when approval resolves or expires.',
    },
  ],
  waitlistSummary: [
    {
      label: 'Waitlist offers',
      value: '63 active',
      note: 'High-demand sections should manage timed offers instead of passive queue positions only.',
    },
    {
      label: 'Expiry windows',
      value: '2–24 hours',
      note: 'Offer deadlines should vary by add/drop period, course urgency, and time remaining before the class starts.',
    },
    {
      label: 'Fallback holds',
      value: 'Alternate protected',
      note: 'AI should protect viable backup schedules while a student decides on a waitlist opening.',
    },
    {
      label: 'Response channels',
      value: 'SMS + portal + voice',
      note: 'Students should be able to accept, decline, or ask questions through the same conversational channels used elsewhere.',
    },
  ],
  waitlistSignals: ['Offer pending', 'Expiry risk', 'Backup held', 'Seat released', 'Student responded'],
  waitlistAuthoringPrompts: [
    'When a seat opens in a required section, text the next eligible student, give them four hours to accept, and hold their best backup schedule until the window closes.',
    'If the student declines or times out, release the hold, offer the seat to the next student, and keep the advisor informed.',
    'If the student accepts by SMS, re-check rules immediately, submit the section swap, and update the final calendar only if the registration succeeds.',
    'During the last week of add/drop, shorten response windows and escalate unresolved offers faster.',
  ],
  waitlistAiInferences: [
    'Infer eligibility checks, queue order, timeout windows, reminder timing, and alternate-plan protection from plain-language descriptions',
    'Draft offer, reminder, acceptance, decline, timeout, and escalation steps without requiring the author to hand-build every edge',
    'Recognize when acceptance should trigger a section swap, a new rules check, advisor outreach, or calendar updates',
    'Ask only for missing policy details like window length, response keywords, or who gets notified on expiry',
  ],
  waitlistFlowSteps: [
    {
      label: 'Step 1 · Detect opening',
      type: 'Inventory event',
      note: 'A dropped seat, over-cap approval, or reserved-seat release creates a new offer opportunity.',
    },
    {
      label: 'Step 2 · Rank candidates',
      type: 'Rules evaluation',
      note: 'Re-score the waitlist using eligibility, priority policy, student restrictions, and schedule fit.',
    },
    {
      label: 'Step 3 · Send offer',
      type: 'SMS notice',
      note: 'Deliver the opening with a deadline, clear response choices, and any protected alternate-plan context.',
    },
    {
      label: 'Step 4 · Capture response',
      type: 'Decision branch',
      note: 'Accept, decline, timeout, or question handling should all branch from the same conversational response path.',
    },
    {
      label: 'Step 5 · Commit change',
      type: 'External API handoff',
      note: 'If accepted, re-check the rules, submit the section add or swap, and release any backup hold as appropriate.',
    },
    {
      label: 'Step 6 · Notify and continue',
      type: 'Calendar sync',
      note: 'Update downstream calendars, advisors, and the next waitlist candidate when the outcome resolves.',
    },
  ],
  waitlistBranches: [
    'If the student accepts before expiry and the section still passes rules, complete the add or swap and publish the change',
    'If the student accepts but the rules no longer pass, preserve the audit trace, explain the failure, and route to the next best path',
    'If the student declines or times out, release the offer, keep or restore the backup plan, and advance to the next eligible candidate',
    'If no candidate can take the seat, escalate to advisor or registrar review instead of leaving the opening unmanaged',
  ],
  waitlistTimers: [
    'Send a reminder halfway through the acceptance window when the student has not responded',
    'Shorten windows automatically as term start approaches or when institutional policy requires same-day seat turnover',
    'Freeze overnight expirations when the institution prefers business-hour handling for sensitive schedule changes',
    'Record all deadline calculations with time-zone awareness so students see the right local response cutoff',
  ],
  waitlistScenarios: [
    {
      label: 'Accepted by SMS',
      status: 'Ready to submit',
      note: 'The student replies YES within two hours, the system re-checks conflicts, and the section swap proceeds automatically.',
    },
    {
      label: 'Timeout with backup held',
      status: 'Offer expired',
      note: 'No response arrives before the deadline, so the current backup schedule remains active and the next candidate receives the seat.',
    },
    {
      label: 'Advisor-assisted decision',
      status: 'Escalated',
      note: 'The student asks whether accepting the seat will delay graduation elsewhere, so the advisor joins before the offer window closes.',
    },
  ],
  waitlistExecutionHistory: [
    {
      step: 'Send offer',
      status: 'Success',
      trigger: 'Seat opened',
      detail: 'Sent SMS offer with 4-hour response deadline and protected backup schedule.',
    },
    {
      step: 'Capture response',
      status: 'Pending',
      trigger: 'Awaiting student',
      detail: 'Monitoring SMS, portal, and voice channels for accept or decline response keywords.',
    },
    {
      step: 'Notify and continue',
      status: 'Queued',
      trigger: 'Expiry branch prepared',
      detail: 'Prepared next-candidate message and advisor notice if the current offer times out.',
    },
  ],
  approvalGuardrails: [
    'Delegated approvals should respect role-based limits so advisors cannot grant registrar-only or safety-sensitive exceptions',
    'Every override should capture rationale, approver identity, student acknowledgement when required, and any expiration or term scope',
    'Calendar publication should wait for the actual approved schedule action, not the mere existence of an open override request',
    'If an override is revoked later, the system should unwind the schedule, notify the student, and cancel or patch calendar events consistently',
  ],
  authoredRules: [
    {
      priority: 10,
      name: 'Primary schedule validation',
      type: 'Eligibility',
      condition: 'All sections satisfy prerequisites, restrictions, and student status checks',
      outcome: 'Submit schedule A immediately',
      active: true,
    },
    {
      priority: 20,
      name: 'Work-schedule conflict fallback',
      type: 'Conflict',
      condition: 'Any section in schedule A overlaps a protected work block',
      outcome: 'Reject A, validate schedule B, and explain the conflict',
      active: true,
    },
    {
      priority: 30,
      name: 'Inventory pressure reroute',
      type: 'Inventory',
      condition: 'Projected room or downstream seat pressure exceeds threshold',
      outcome: 'Preserve demand count, skip the blocked section, and submit the next viable schedule',
      active: true,
    },
    {
      priority: 40,
      name: 'Fallback SMS notification',
      type: 'Notification',
      condition: 'Schedule A fails and schedule B is submitted',
      outcome: 'Send SMS progress update with revised schedule summary and next steps',
      active: true,
    },
    {
      priority: 50,
      name: 'Human approval routing',
      type: 'Approval',
      condition: 'All candidate schedules fail but an allowed exception path exists',
      outcome: 'Route to advisor or registrar queue with trace, recommended action, and calendar-impact warning',
      active: true,
    },
  ],
  sampleDecisionTrace: {
    applicant: 'Jordan Patel · Spring 2027 registration',
    matchedRules: [
      'Primary schedule validation',
      'Work-schedule conflict fallback',
      'Fallback SMS notification',
    ],
    finalOutcome: 'Schedule B submitted + SMS sent',
    explanation: [
      'Schedule A failed because one lab overlapped the student’s locked work availability',
      'Schedule B satisfied the same academic requirements without violating timing constraints',
      'An SMS progress message confirmed the fallback submission and highlighted the updated section lineup',
    ],
  },
  sampleOverrideTrace: {
    student: 'Jordan Patel · BIO-220 registration exception',
    requestedBy: 'Student with advisor guidance',
    approvers: ['Advisor review complete', 'Registrar approval pending'],
    finalOutcome: 'Awaiting registrar decision before schedule publish',
    explanation: [
      'Schedule A, B, and C all failed because the remaining required section exceeded capacity and conflicted with a protected work block',
      'The advisor confirmed the student’s graduation timeline and attached a recommended exception path with documented alternatives reviewed',
      'The registrar must approve the capacity exception before registration submits and before any calendar event is created or updated',
    ],
  },
  scheduleComparison: [
    {
      label: 'Schedule A',
      fit: 'Best fit',
      risk: 'High conflict risk',
      status: 'Failed validation',
      classes: ['BIO-220 Tue/Thu 9:00', 'CHEM-201 Mon/Wed 13:00', 'STAT-210 Tue 18:00'],
      notes: ['Strong major alignment', 'One lab starts before the allowed time window', 'Highest preference instructors'],
      fallbackOrder: '1st preference',
      restrictionOutcome: 'Violates no-class-before restriction',
    },
    {
      label: 'Schedule B',
      fit: 'Balanced fit',
      risk: 'Low rule risk',
      status: 'Submitted',
      classes: ['BIO-220 Tue/Thu 11:00', 'CHEM-201 Mon/Wed 13:00', 'STAT-210 Online async'],
      notes: ['Same progress outcome as A', 'Stays within before/after limits', 'Lower waitlist pressure'],
      fallbackOrder: '2nd preference',
      restrictionOutcome: 'Satisfies no-class-before, no-class-after, and no-Friday restrictions',
    },
    {
      label: 'Schedule C',
      fit: 'Safety fit',
      risk: 'Lowest inventory risk',
      status: 'Standby',
      classes: ['BIO-220 Tue/Thu 14:00', 'SCI-205 Mon/Wed 15:00', 'STAT-210 Online async'],
      notes: ['Protects full-time load', 'Uses more open sections', 'Less ideal sequencing but viable'],
      fallbackOrder: '3rd preference',
      restrictionOutcome: 'Satisfies all hard restrictions with weaker preference fit',
    },
  ],
  comparisonSignals: ['Requirement coverage', 'Time conflict risk', 'Inventory pressure', 'Waitlist exposure', 'Student restriction fit'],
  calendarSyncSummary: [
    {
      label: 'Final schedule exports',
      value: 'ICS + deep links',
      note: 'Students can download a confirmed schedule or open it directly in a supported personal or school calendar account.',
    },
    {
      label: 'Supported accounts',
      value: 'Google + Microsoft',
      note: 'Primary delivery targets include personal Gmail calendars and institution-managed Office 365 accounts.',
    },
    {
      label: 'Sync trigger',
      value: 'On confirmation',
      note: 'Only the final submitted schedule should be exportable so drafts A, B, and C do not create noisy calendar clutter.',
    },
    {
      label: 'Change notices',
      value: 'SMS + calendar update',
      note: 'Adds, drops, and section swaps should notify the student and refresh subscribed calendar entries when supported.',
    },
  ],
  calendarDestinations: ['Personal Google Calendar', 'School Google Workspace account', 'Personal Outlook', 'School Office 365 account', 'Download ICS file'],
  calendarDeliveryModes: [
    'Download the final confirmed schedule as an ICS file for any personal calendar tool',
    'Open a prefilled Google Calendar flow for personal Gmail or institution-managed Google Workspace accounts',
    'Open a Microsoft calendar handoff for Outlook or school Office 365 accounts',
    'Subscribe to schedule updates so adds, drops, and approved swaps can refresh future meetings',
  ],
  calendarDeliveryFlow: [
    'Keep A, B, and C internal until one option is fully validated and submitted',
    'Publish only the winning schedule with class meetings, rooms, modality, and instructor context',
    'Let the student choose personal or school account delivery at confirmation time',
    'Preserve an export trace so staff can see when the student downloaded or synced the final schedule',
  ],
  calendarProviderStates: [
    {
      provider: 'Google Calendar',
      accountType: 'Personal Gmail',
      status: 'Connected',
      action: 'Push final schedule now',
      note: 'The student can send the confirmed schedule into a personal Google Calendar and keep update sync enabled for adds, drops, and swaps.',
    },
    {
      provider: 'Google Workspace',
      accountType: 'School account',
      status: 'Needs consent',
      action: 'Authenticate with campus identity',
      note: 'Institution-managed Google tenants may require the student to choose the school account explicitly and grant calendar-write access.',
    },
    {
      provider: 'Microsoft Outlook',
      accountType: 'Personal Microsoft account',
      status: 'Available',
      action: 'Open Microsoft handoff',
      note: 'A deep link or Microsoft calendar handoff can place the final schedule into a personal Outlook calendar without exposing draft options.',
    },
    {
      provider: 'Office 365',
      accountType: 'School account',
      status: 'Admin policy check',
      action: 'Respect tenant policy',
      note: 'School-managed Office 365 sync should honor institutional tenant controls, advisor visibility rules, and approved calendar scopes.',
    },
    {
      provider: 'ICS export',
      accountType: 'Any calendar app',
      status: 'Always available',
      action: 'Download file',
      note: 'An ICS export remains the lowest-friction fallback when live sync is unavailable or the student prefers manual import.',
    },
  ],
  calendarSyncStates: [
    'Connected accounts should show last sync time, next refresh expectation, and last successful calendar update',
    'Expired tokens or revoked consent should pause updates and offer reconnect guidance without losing the final schedule record',
    'Students should be able to disable live sync while still keeping a one-time exported copy of the final schedule',
    'Institution staff should see delivery status and failure reason without directly accessing the student’s personal calendar contents',
  ],
  calendarAuthSignals: ['Connected', 'Needs consent', 'Expired token', 'Policy blocked', 'Manual export fallback'],
  calendarPayloadSummary: [
    {
      label: 'Meeting model',
      value: 'Recurring + exceptions',
      note: 'Calendar payloads should represent normal repeating meetings as well as one-off changes such as room swaps, holiday skips, and special exams.',
    },
    {
      label: 'Source of truth',
      value: 'Section meeting pattern',
      note: 'Published calendar events should derive from the confirmed section schedule, not from student draft planning artifacts.',
    },
    {
      label: 'Update actions',
      value: 'Create, modify, cancel',
      note: 'Every add, drop, section swap, or instructor-approved change should map cleanly to an event lifecycle action.',
    },
    {
      label: 'Student notice',
      value: 'SMS + sync trace',
      note: 'Material changes should notify the student and preserve an audit-safe trail of what changed in downstream calendars.',
    },
  ],
  calendarPayloadFields: ['Course and section code', 'Meeting days and times', 'Time zone', 'Building and room', 'Instructor display name', 'Delivery mode', 'Term boundaries', 'Event status'],
  calendarRecurringPatterns: [
    'Weekly lecture, lab, or seminar meetings should publish as recurring events bounded by the term or section date range',
    'Compressed, weekend, evening, or modular classes should support nonstandard recurrence patterns without forcing fake weekly meetings',
    'Asynchronous sections should avoid misleading meeting events and publish only meaningful milestones when the institution enables them',
    'Cross-listed or linked components should preserve student clarity while still reflecting the correct instructional pattern',
  ],
  calendarExceptionScenarios: [
    {
      label: 'Room change',
      trigger: 'A Tuesday lecture moves from Science 220 to Library 104',
      calendarAction: 'Patch the affected occurrence with the new location and keep the recurring series intact',
    },
    {
      label: 'Holiday skip',
      trigger: 'A Monday class is canceled for a campus closure',
      calendarAction: 'Suppress that single occurrence and preserve the remaining series without rewriting the whole term',
    },
    {
      label: 'Make-up session',
      trigger: 'Faculty adds a replacement meeting on Saturday afternoon',
      calendarAction: 'Append a one-off event linked to the section so students see the extra meeting clearly',
    },
    {
      label: 'Final exam',
      trigger: 'The exam occurs outside the normal lecture pattern',
      calendarAction: 'Create a distinct exam event with its own time, room, and delivery instructions',
    },
  ],
  calendarResyncRules: [
    'A section swap should cancel events tied to the dropped section and create events for the replacement section in one traceable workflow',
    'A course drop should mark future meetings canceled or remove them according to the target provider capability and student preference',
    'A room or time change should patch only the impacted occurrences whenever the provider supports occurrence-level updates',
    'If provider sync fails, preserve the pending delta and retry or fall back to a fresh ICS export without losing registration truth',
  ],
  sampleCalendarPayloads: [
    {
      label: 'BIO-220 lecture series',
      pattern: 'Recurring Tue/Thu 11:00 AM–12:15 PM · Jan 13 to May 1',
      status: 'Synced',
      details: ['America/New_York', 'Science Hall 210', 'In person', 'Instructor: Dr. Rivera'],
    },
    {
      label: 'BIO-220 lab room exception',
      pattern: 'Single occurrence · Feb 17 · 11:00 AM–12:15 PM',
      status: 'Pending update',
      details: ['Room changed to Library 104', 'Original recurring series preserved', 'SMS notice queued'],
    },
    {
      label: 'CHEM-201 final exam',
      pattern: 'Standalone event · May 6 · 1:00 PM–3:00 PM',
      status: 'Ready to publish',
      details: ['Exam block', 'Testing Center B', 'Separate from lecture recurrence'],
    },
  ],
}

export const lifecycleWorkflowModel = {
  workflowStates: ['Draft', 'Simulating', 'Ready to activate', 'Active'],
  statusStates: [
    'Prospect',
    'Applicant',
    'In review',
    'More info needed',
    'Waitlisted',
    'Offered',
    'Denied',
    'Offer accepted',
    'Offer declined',
    'Enrolling',
    'Enrolled',
    'Registering',
    'Registered',
    'Active student',
  ],
  branchRules: [
    'If more information is needed, the student stays in the admissions workflow until the missing items are received and re-reviewed.',
    'If the student is waitlisted, the application remains active and can move forward later without starting over.',
    'If the institution denies the application or the student rejects the offer, the current journey closes while preserving history for future recruiting.',
    'Registration begins only after the student has accepted the offer and is fully enrolled for the term.',
  ],
  orchestrationRules: [
    'Each lifecycle step is its own child workflow with owners, rules, messages, and downstream handoffs.',
    'A parent journey should promote a child workflow to active only after every expected branch and failure path has been simulated.',
    'Simulation should cover automated paths, student-driven changes, manual-review escalations, and no-response or timeout outcomes.',
    'Publishing a new workflow version should preserve prior versions so in-flight students continue on the rules that were active when they entered.',
  ],
  simulationChecklist: [
    'Confirm the happy path, retry path, fallback path, and stop path for each child workflow.',
    'Verify owner transitions, queued notices, and rule-engine outcomes before activation.',
    'Test draft changes against term, program, seat, and policy variations without mutating live records.',
    'Require explicit promotion from draft to active after simulation coverage reaches the institution target.',
  ],
  stages: [
    {
      id: 'apply',
      label: 'Apply',
      owner: 'Student',
      outcome: 'Application started',
      note: 'The student responds to recruiting outreach or self-serves into an application path for a term or program.',
      module: 'Admissions',
      workflow: {
        label: 'Application intake workflow',
        state: 'Ready to activate',
        coverage: '12 of 12 paths pass in simulation',
        scenarios: [
          {
            label: 'Guided application start',
            path: 'Prospect responds to outreach and completes intake',
            result: 'Pass',
            note: 'Student profile, term, and program intent are captured and routed forward.',
          },
          {
            label: 'Abandoned start',
            path: 'Student stops before completion',
            result: 'Prompt again',
            note: 'Reminder workflow reopens the draft without duplicating the record.',
          },
        ],
      },
    },
    {
      id: 'recruit',
      label: 'Recruit',
      owner: 'Recruiting team',
      outcome: 'Fit and interest shaped',
      note: 'Recruiting campaigns, counselors, and AI guidance build intent before and during application submission.',
      module: 'Admissions',
      workflow: {
        label: 'Recruiting engagement workflow',
        state: 'Active',
        coverage: '9 of 9 paths pass in simulation',
        scenarios: [
          {
            label: 'Qualified prospect nurture',
            path: 'High-fit student receives tailored outreach',
            result: 'Pass',
            note: 'Campaign, counselor, and AI touchpoints stay synchronized.',
          },
          {
            label: 'No-response branch',
            path: 'Student does not engage after multiple touches',
            result: 'Recycle cohort',
            note: 'Prospect remains eligible for later campaigns without losing score history.',
          },
        ],
      },
    },
    {
      id: 'admissions_workflow',
      label: 'Admissions workflow',
      owner: 'Admissions',
      outcome: 'Application reviewed',
      note: 'Rules, readers, missing-item checks, and program gates determine whether the file can move to decision.',
      module: 'Admissions',
      workflow: {
        label: 'Admissions review workflow',
        state: 'Simulating',
        coverage: '14 of 16 paths pass in simulation',
        scenarios: [
          {
            label: 'Complete file review',
            path: 'Rules and readers clear the application for decisioning',
            result: 'Pass',
            note: 'Reader assignments, rubric scoring, and timing targets hold.',
          },
          {
            label: 'Missing transcript branch',
            path: 'File is incomplete and loops for more information',
            result: 'Pass',
            note: 'Student notice, counselor queue, and re-review loop all fire correctly.',
          },
          {
            label: 'Program gate conflict',
            path: 'Applicant misses a prerequisite or timing requirement',
            result: 'Needs review',
            note: 'Manual exception handling still needs sign-off before activation.',
          },
        ],
      },
    },
    {
      id: 'institution_decision',
      label: 'Institution decision',
      owner: 'Admissions',
      outcome: 'Offer, deny, waitlist, or more information needed',
      note: 'Decisioning returns the institutional outcome, which may continue the workflow or close it.',
      module: 'Admissions',
      workflow: {
        label: 'Decision release workflow',
        state: 'Draft',
        coverage: '6 of 10 paths modeled',
        scenarios: [
          {
            label: 'Offer release',
            path: 'Admit plus scholarship package goes out',
            result: 'Pass',
            note: 'Offer packet, acceptance window, and follow-up prompts are ready.',
          },
          {
            label: 'Waitlist release',
            path: 'Student receives hold status with next-step expectations',
            result: 'Pass',
            note: 'Re-entry path to later offer has been proven in simulation.',
          },
          {
            label: 'Denial and appeal path',
            path: 'Closed decision with preserved history',
            result: 'Build next',
            note: 'Appeal and counselor follow-up branches still need simulation.',
          },
        ],
      },
    },
    {
      id: 'student_decision',
      label: 'Student decision',
      owner: 'Student',
      outcome: 'Accept or reject offer',
      note: 'The student reviews the offer, scholarship, timing, and obligations before choosing whether to move forward.',
      module: 'Enrollment',
      workflow: {
        label: 'Offer response workflow',
        state: 'Ready to activate',
        coverage: '8 of 8 paths pass in simulation',
        scenarios: [
          {
            label: 'Offer accepted',
            path: 'Student commits within the response window',
            result: 'Pass',
            note: 'Deposit, identity, and welcome tasks are queued immediately.',
          },
          {
            label: 'Offer declined',
            path: 'Student rejects the offer',
            result: 'Pass',
            note: 'The record closes cleanly and future recruiting eligibility remains intact.',
          },
        ],
      },
    },
    {
      id: 'acknowledge',
      label: 'Acknowledge',
      owner: 'Institution',
      outcome: 'Congratulate or confirm outcome',
      note: 'The institution acknowledges the student’s choice, celebrates an acceptance, or confirms that the record is closed.',
      module: 'Enrollment',
      workflow: {
        label: 'Acknowledgement workflow',
        state: 'Active',
        coverage: '5 of 5 paths pass in simulation',
        scenarios: [
          {
            label: 'Congratulations branch',
            path: 'Accepted student receives next-step guidance',
            result: 'Pass',
            note: 'Tone, timing, and channel preferences are all validated.',
          },
          {
            label: 'Closed outcome branch',
            path: 'Declined student receives a respectful closure',
            result: 'Pass',
            note: 'No downstream enrollment tasks are created.',
          },
        ],
      },
    },
    {
      id: 'enroll',
      label: 'Enroll',
      owner: 'Registrar and student',
      outcome: 'Matriculation begins',
      note: 'Offer acceptance becomes term-specific matriculation with deposits, identity, readiness, and onboarding tasks.',
      module: 'Enrollment',
      workflow: {
        label: 'Matriculation workflow',
        state: 'Simulating',
        coverage: '11 of 13 paths pass in simulation',
        scenarios: [
          {
            label: 'Standard matriculation',
            path: 'Identity, deposit, and onboarding finish on time',
            result: 'Pass',
            note: 'Student moves to enrollment readiness without manual intervention.',
          },
          {
            label: 'Deposit waiver path',
            path: 'Waiver or sponsorship replaces payment',
            result: 'Pass',
            note: 'Finance and registrar records stay aligned.',
          },
          {
            label: 'Identity verification issue',
            path: 'Student cannot complete identity setup',
            result: 'Needs review',
            note: 'Exception queue and recovery timeline need one more simulation pass.',
          },
        ],
      },
    },
    {
      id: 'enrollment_workflow',
      label: 'Enrollment workflow',
      owner: 'Enrollment operations',
      outcome: 'Ready for class registration',
      note: 'Readiness checks determine whether the student is fully enrolled and permitted to move into registration.',
      module: 'Enrollment',
      workflow: {
        label: 'Enrollment readiness workflow',
        state: 'Ready to activate',
        coverage: '10 of 10 paths pass in simulation',
        scenarios: [
          {
            label: 'All-clear release',
            path: 'Student clears every required readiness item',
            result: 'Pass',
            note: 'Registration permission posts immediately.',
          },
          {
            label: 'Hold remains',
            path: 'Health, finance, or policy hold blocks release',
            result: 'Pass',
            note: 'Student sees the hold reason and guided next action.',
          },
        ],
      },
    },
    {
      id: 'register',
      label: 'Register',
      owner: 'Student',
      outcome: 'Schedule requested',
      note: 'The student selects classes directly or works with AI to generate and adjust schedule options.',
      module: 'Registration',
      workflow: {
        label: 'Schedule request workflow',
        state: 'Active',
        coverage: '10 of 10 paths pass in simulation',
        scenarios: [
          {
            label: 'AI schedule draft accepted',
            path: 'Student chooses option A, B, or C',
            result: 'Pass',
            note: 'Selections feed directly into rules validation.',
          },
          {
            label: 'Student edits restrictions',
            path: 'No Friday or no early classes updates the request',
            result: 'Pass',
            note: 'Restrictions persist and the new draft re-enters validation.',
          },
        ],
      },
    },
    {
      id: 'registration_workflow',
      label: 'Registration workflow',
      owner: 'Registration rules engine',
      outcome: 'Seat checks and submission',
      note: 'Rules, schedule fit, seats, waitlists, restrictions, and approvals determine whether the schedule can be finalized.',
      module: 'Registration',
      workflow: {
        label: 'Rules and submission workflow',
        state: 'Simulating',
        coverage: '15 of 17 paths pass in simulation',
        scenarios: [
          {
            label: 'Primary schedule succeeds',
            path: 'Option A passes rules and seat checks',
            result: 'Pass',
            note: 'Submission, notices, and schedule confirmation are ready.',
          },
          {
            label: 'Fallback schedule succeeds',
            path: 'Option A fails and option B is submitted instead',
            result: 'Pass',
            note: 'Student receives SMS progress and the fallback trace is preserved.',
          },
          {
            label: 'No valid schedule remains',
            path: 'A, B, and C all fail or waitlist',
            result: 'Needs review',
            note: 'Advisor escalation and multi-waitlist balancing still need final simulation.',
          },
        ],
      },
    },
    {
      id: 'student_status',
      label: 'Student status',
      owner: 'Student system',
      outcome: 'Registered and active status shown',
      note: 'The platform publishes the resulting state so the student and staff can see whether the learner is enrolled, registered, waitlisted, or blocked.',
      module: 'Registration',
      workflow: {
        label: 'Status publication workflow',
        state: 'Ready to activate',
        coverage: '7 of 7 paths pass in simulation',
        scenarios: [
          {
            label: 'Registered student update',
            path: 'Confirmed schedule posts to portals and calendars',
            result: 'Pass',
            note: 'Student, advisor, and staff views stay synchronized.',
          },
          {
            label: 'Blocked status update',
            path: 'Hold or waitlist prevents final registration',
            result: 'Pass',
            note: 'The status page shows the next best action instead of a dead end.',
          },
        ],
      },
    },
  ],
}

export const recordsWorkspaceModel = {
  recordSummary: [
    {
      label: 'Transcript requests',
      value: '74',
      note: 'Official and unofficial transcript actions currently in progress or awaiting release.',
    },
    {
      label: 'Grade review cases',
      value: '18',
      note: 'Learner or faculty record questions requiring registrar or academic follow-up.',
    },
    {
      label: 'Attendance exceptions',
      value: '42',
      note: 'Protected attendance or participation records needing correction or verification.',
    },
    {
      label: 'Disclosure checks',
      value: '11',
      note: 'Requests currently waiting on FERPA-aware review before release or sharing.',
    },
  ],
  recordViews: ['Transcript history', 'Attendance timeline', 'Grade review workflow', 'Document release', 'Audit trace'],
  disclosureSignals: ['FERPA restriction', 'Consent status', 'Hold or sanction', 'Manual review flag', 'Access trace required'],
  recordQueues: [
    'Students requesting transcript delivery or credential verification',
    'Grade disputes or correction requests awaiting review',
    'Attendance exceptions needing faculty or registrar confirmation',
    'Protected-record disclosures requiring policy validation before release',
  ],
  auditControls: [
    'Every protected-record view and change is audit logged',
    'Disclosure decisions preserve consent and purpose context',
    'Historical versions remain traceable without exposing unauthorized edits',
    'Release workflows separate self-service visibility from controlled institutional disclosure',
  ],
}

export const studentHealthWorkspaceModel = {
  careSummary: [
    {
      label: 'Open triage cases',
      value: '18',
      note: 'Students awaiting intake review, follow-up, or escalation.',
    },
    {
      label: 'Today appointments',
      value: '42',
      note: 'Virtual and in-person visits scheduled across clinical staff.',
    },
    {
      label: 'Care-plan follow-ups',
      value: '27',
      note: 'Students needing outreach, refill review, or care continuity check-ins.',
    },
    {
      label: 'Privacy flags',
      value: '6',
      note: 'Records or disclosures requiring additional HIPAA/FERPA handling.',
    },
  ],
  visitModes: ['In-person visit', 'Virtual visit', 'Secure message', 'SMS reminder', 'Care escalation'],
  careQueues: [
    'Students with unresolved health intake forms',
    'Students needing nurse follow-up after class absence or intervention',
    'Students with medication or accommodation coordination tasks',
    'Students requiring protected-record review before sharing information',
  ],
  careSignals: [
    'Urgency level',
    'Continuity-of-care status',
    'Appointment adherence',
    'Accommodation coordination',
    'Disclosure sensitivity',
  ],
  privacyControls: [
    'Protected health record segregation',
    'Purpose-based disclosure checks',
    'Session transcript controls',
    'Audited access history',
  ],
}

export const safetyWorkspaceModel = {
  responseSummary: [
    {
      label: 'Open incidents',
      value: '14',
      note: 'Active safety, conduct, or welfare incidents requiring monitoring or response.',
    },
    {
      label: 'Dispatches today',
      value: '27',
      note: 'Calls, escorts, wellness checks, and event-related field responses.',
    },
    {
      label: 'Access alerts',
      value: '9',
      note: 'Badge, door, or building-access anomalies needing review.',
    },
    {
      label: 'Escalations',
      value: '5',
      note: 'Cases requiring leadership, health, residence, or external coordination.',
    },
  ],
  incidentQueues: [
    'Open student conduct or welfare incidents',
    'Pending follow-up after patrol or dispatch response',
    'Facilities or access-control issues impacting safety coverage',
    'Cross-functional cases needing residence, health, or academic coordination',
  ],
  responseModes: ['Dispatch', 'Patrol', 'Escort', 'Wellness check', 'Mass notification', 'Case follow-up'],
  safetySignals: [
    'Severity level',
    'Location risk',
    'Repeat incident pattern',
    'After-hours coverage',
    'Cross-team dependency',
  ],
  privacyControls: [
    'Need-to-know access control',
    'Protected incident note segregation',
    'Audited disclosure history',
    'Role-scoped cross-team coordination',
  ],
}

export const dormWorkspaceModel = {
  housingSummary: [
    {
      label: 'Occupied beds',
      value: '1,842',
      note: 'Students currently assigned across residence halls and themed housing.',
    },
    {
      label: 'Open assignments',
      value: '73',
      note: 'Students awaiting placement, reassignment, or roommate resolution.',
    },
    {
      label: 'Maintenance issues',
      value: '29',
      note: 'Housing-related facilities issues affecting student experience or capacity.',
    },
    {
      label: 'Conduct / care cases',
      value: '11',
      note: 'Resident support or escalation items involving residence life staff.',
    },
  ],
  housingQueues: [
    'Students needing assignment before move-in deadline',
    'Room change requests and roommate conflict follow-up',
    'Maintenance or safety issues affecting occupancy',
    'Resident care cases needing housing, health, or conduct coordination',
  ],
  housingSignals: [
    'Occupancy rate',
    'Roommate fit',
    'Meal-plan attachment',
    'Move-in readiness',
    'Resident support risk',
  ],
  housingModes: ['Self-service room selection', 'Housing assignment', 'Resident support', 'RA intervention', 'Move-in coordination'],
  connectedServices: ['Meal plans', 'Student ID access', 'Campus Safety', 'Facilities', 'Student Health'],
  housingQuestionCards: [
    {
      label: 'Maintenance',
      audience: 'Resident / housing operations',
      prompts: [
        'What maintenance issues are open for this room, floor, or building and what is the ETA?',
      ],
    },
    {
      label: 'Roommate pairing',
      audience: 'Resident / housing operations',
      prompts: [
        'How strong is this roommate match based on habits, schedules, and preferences?',
      ],
    },
    {
      label: 'Floor and neighbor issues',
      audience: 'Resident / residence life',
      prompts: [
        'What active floor or neighbor concerns need mediation, follow-up, or reassignment?',
      ],
    },
    {
      label: 'Security',
      audience: 'Resident / campus safety',
      prompts: [
        'What security signals or incidents should influence this housing decision?',
      ],
    },
    {
      label: 'Lock outs',
      audience: 'Resident / residence life',
      prompts: [
        'How often are lock outs happening and what actions are available right now?',
      ],
    },
    {
      label: 'Room selection',
      audience: 'Incoming or returning resident',
      prompts: [
        'Which rooms are available that satisfy the student profile and housing rules?',
      ],
    },
    {
      label: 'Cost',
      audience: 'Resident / finance-aware',
      prompts: [
        'What is the true housing cost by option after aid, meal plans, and fees?',
      ],
    },
    {
      label: 'Building amenities',
      audience: 'Resident / family decision support',
      prompts: [
        'Which amenities are included in this building and what is currently unavailable?',
      ],
    },
    {
      label: 'Location on campus',
      audience: 'Resident / navigation aware',
      prompts: [
        'How does this building location compare for class access, dining, and daily travel?',
      ],
    },
    {
      label: 'Class mix',
      audience: 'Resident / academic fit',
      prompts: [
        'What class-year or student mix is typical in this building, floor, or wing?',
      ],
    },
    {
      label: 'School, athletics, or other affiliation',
      audience: 'Resident / program fit',
      prompts: [
        'Which affiliations (school, athletics, learning community, special program) are represented here?',
      ],
    },
    {
      label: 'Building age',
      audience: 'Resident / facilities aware',
      prompts: [
        'How old is the building and what renovation history should be considered?',
      ],
    },
    {
      label: 'Reviews',
      audience: 'Resident / decision support',
      prompts: [
        'What do resident reviews and satisfaction trends say about this location?',
      ],
    },
    {
      label: 'Transportation access',
      audience: 'Resident / commuter-aware',
      prompts: [
        'How easy is access to buses, shuttles, parking, and off-campus transit from here?',
      ],
    },
    {
      label: 'Room size',
      audience: 'Resident / assignment support',
      prompts: [
        'How does room size compare across available options and occupancy types?',
      ],
    },
    {
      label: 'Room layout',
      audience: 'Resident / assignment support',
      prompts: [
        'What layout options are available and how do they affect fit for the resident profile?',
      ],
    },
  ],
}

export const platformModuleCatalog = [
  {
    group: 'Student Lifecycle',
    modules: [
      'Recruitment CRM',
      'Admissions',
      'Enrollment',
      'Financial Aid',
      'Student Accounts',
      'Academic Advising',
      'Degree Audit',
      'Student Success',
    ],
  },
  {
    group: 'Academic Delivery',
    modules: [
      'Academic Catalog',
      'Curriculum Management',
      'Scheduling',
      'Registration',
      'Student Records',
      'Faculty Workload',
      'Learning Support',
      'Assessment and Outcomes',
    ],
  },
  {
    group: 'Campus Life',
    modules: [
      'Dorm Management',
      'Cafeteria and Food Plans',
      'Parking',
      'Student Health',
      'Counseling and Wellness',
      'Library',
      'Student ID',
      'Campus Events',
    ],
  },
  {
    group: 'Institutional Operations',
    modules: [
      'Campus Safety and Security',
      'Facilities and Physical Plant',
      'Asset Management',
      'Cashiering',
      'Accounts Receivable / Payable',
      'Advancement and Giving',
      'HR and Payroll',
      'Compliance and Audit',
    ],
  },
]

export const integrationModel = {
  summary: 'A complete institutional platform depends on integrating many bespoke and third-party applications without forcing every workflow into a single monolith.',
  principles: [
    'Less is more by default: each workspace should surface only the next required decision and keep deeper details one step away',
    'Treat integration as a first-class product capability, not an afterthought',
    'Support bespoke applications alongside core platform modules',
    'Preserve shared identity, permissions, and context across module boundaries',
    'Exchange events, statuses, documents, and references through stable contracts',
    'Allow institutions to replace or add applications without rewriting the whole system',
    'Assume agents can participate everywhere: each workflow should support agent dispatch, explainable outcomes, and human mediation controls',
  ],
  integrationTypes: [
    'Identity and SSO',
    'Data synchronization',
    'Workflow and event triggers',
    'Document and transcript exchange',
    'Embedded experiences and deep links',
    'Analytics and reporting feeds',
  ],
  supportProjects: [
    {
      name: 'logmap-channels',
      role: 'Student communication channels',
      summary: 'Supports SMS and voice delivery for conversational student workflows, reminders, and advisor outreach.',
      moduleIds: ['admissions', 'recruiting', 'registration', 'support', 'academics', 'finances', 'student-health'],
      modules: ['Admissions', 'Support', 'Academics', 'Finances'],
    },
    {
      name: 'LogMap',
      role: 'Recruiting cohort maps',
      summary: 'Provides geospatial map interactions for cohort slicing, territory review, travel planning, and nearby alumni routing.',
      moduleIds: ['recruiting'],
      modules: ['Recruiting', 'Territory planning', 'Travel coordination'],
    },
    {
      name: 'AIRouter',
      role: 'AI model routing',
      summary: 'Provides model selection, routing, and runtime support for AI-assisted student and staff experiences.',
      moduleIds: ['admissions', 'recruiting', 'enrollment', 'registration', 'academics', 'programs', 'records', 'finances', 'support', 'student-health', 'dorms', 'food-plans', 'student-id', 'parking'],
      modules: ['Student portal', 'Advising', 'Educator support', 'Institutional copilots'],
    },
    {
      name: 'query',
      role: 'Institutional knowledge access',
      summary: 'Exposes institutional knowledge bases for policy answers, search, self-service help, and staff guidance.',
      moduleIds: ['admissions', 'recruiting', 'registration', 'academics', 'programs', 'records', 'support'],
      modules: ['Support', 'Academics', 'Student Records', 'Help'],
    },
    {
      name: 'GW MCP',
      role: 'External system integration gateway',
      summary: 'Connects the platform to external APIs and line-of-business systems through an MCP-based integration layer.',
      moduleIds: ['admissions', 'recruiting', 'enrollment', 'registration', 'academics', 'people', 'programs', 'records', 'finances', 'support', 'student-health', 'dorms', 'food-plans', 'student-id', 'parking', 'safety', 'operations', 'compliance', 'reports'],
      modules: ['ERP', 'SIS', 'HR', 'Finance', 'Library', 'Identity'],
    },
    {
      name: 'BusMap',
      role: 'Transit and parking operations',
      summary: 'Supports transport visibility, access, and parking-related operational surfaces across campus mobility workflows.',
      moduleIds: ['parking'],
      modules: ['Parking', 'Campus transit', 'Events'],
    },
    {
      name: 'BusMap-mobile',
      role: 'Mobile transport access',
      summary: 'Extends transport and parking access patterns into mobile-first student and staff workflows.',
      moduleIds: ['parking'],
      modules: ['Parking', 'Student mobile', 'Campus transit'],
    },
    {
      name: 'scheduler',
      role: 'Workflow and orchestration',
      summary: 'Handles scheduled jobs, workflow timing, reminders, escalations, and operational automation.',
      moduleIds: ['admissions', 'recruiting', 'enrollment', 'registration', 'academics', 'people', 'programs', 'finances', 'support', 'student-health', 'operations', 'compliance'],
      modules: ['Advising', 'Registration', 'Aid', 'Operations'],
    },
    {
      name: 'journal-processing-agent',
      role: 'Journal posting automation with mediation',
      summary: 'Validates and posts journal lines, then returns unprocessed lines with reason codes for mediation by finance staff or scheduler retry.',
      moduleIds: ['finances', 'operations', 'compliance'],
      modules: ['Payment posting', 'Finance exception handling', 'Compliance review'],
    },
    {
      name: 'rubberband-annotate',
      role: 'In-product help and guidance',
      summary: 'Provides guided system help, onboarding overlays, and contextual user assistance.',
      moduleIds: ['*'],
      modules: ['All workspaces'],
    },
    {
      name: 'SMSAuth',
      role: 'SMS authorization flows',
      summary: 'Supports payment confirmations and other high-trust SMS transaction authorization flows.',
      moduleIds: ['finances'],
      modules: ['Finances', 'Student account changes', 'Sensitive approvals'],
    },
    {
      name: 'spatialMap',
      role: 'Spatial campus modeling',
      summary: 'Supports dorm, classroom, and campus-space interactions where map or spatial context matters.',
      moduleIds: ['academics', 'programs', 'dorms', 'operations'],
      modules: ['Dorm Management', 'Academics', 'Facilities', 'Accessibility'],
    },
  ],
}

export const architectureContractModel = {
  coreRequirements: [
    'Survivable customization: local branding, workflow tuning, and policy overlays should survive upgrades by default',
    'Ongoing enhancement: institutions can adopt new agent/module versions incrementally without platform rewrites',
    'Interchangeability: modules and agent implementations should be swappable behind stable API contracts',
  ],
  layerStack: [
    {
      label: 'Server',
      summary: 'Owns source-of-truth state, policy enforcement, audit trails, and transaction boundaries.',
    },
    {
      label: 'API layer',
      summary: 'Stable contract boundary between server capabilities and runtime consumers (agents, modules, automations).',
    },
    {
      label: 'Agents (consumers)',
      summary: 'Pluggable execution clients that call APIs, return outcomes, and route unresolved items for mediation.',
    },
  ],
  swappabilityRules: [
    'Agents must implement contract-compatible request/response schemas and return explainable outcome traces',
    'Modules/projects must remain replaceable at package boundaries with dependency manifests and compatibility checks',
    'Every swapped component must preserve identity scope, authorization rules, and auditability',
  ],
}

export const foodPlanWorkspaceModel = {
  mealSummary: [
    {
      label: 'Active meal plans',
      value: '2,316',
      note: 'Students currently assigned to residential, commuter, or flexible dining plans.',
    },
    {
      label: 'Plan changes pending',
      value: '84',
      note: 'Students requesting upgrades, downgrades, or eligibility review.',
    },
    {
      label: 'Low-balance alerts',
      value: '143',
      note: 'Students nearing meal-dollar or flex-balance thresholds.',
    },
    {
      label: 'Dining exceptions',
      value: '19',
      note: 'Accommodation, billing, or service issues needing staff follow-up.',
    },
  ],
  planTypes: ['Residential unlimited', 'Block plan', 'Commuter plan', 'Flex dollars', 'Guest meal bundle'],
  serviceSignals: [
    'Balance remaining',
    'Usage pattern',
    'Housing linkage',
    'Billing status',
    'Dietary accommodation flag',
  ],
  serviceQueues: [
    'Students needing initial meal-plan selection',
    'Students with low-balance or exhausted-plan warnings',
    'Dietary accommodation requests requiring review',
    'Billing exceptions linked to housing or account status',
  ],
  connectedServices: ['Dorm Management', 'Student ID', 'Student Accounts', 'Student Health', 'Campus Events'],
}

export const globalPlatformModel = {
  summary: 'The platform must work worldwide across languages, locales, calendars, currencies, and distributed institutional operations.',
  capabilities: [
    'Multi-language user experiences',
    'Localization of labels, content, and prompts',
    'Time-zone-aware scheduling and notifications',
    'Locale-sensitive dates, numbers, and addresses',
    'Regional policy and compliance variants',
    'Translation-ready conversational AI experiences',
  ],
  localizationDimensions: [
    'Language preference',
    'Locale formatting',
    'Time zone',
    'Currency and payment norms',
    'Regional academic calendars',
    'Country-specific regulatory rules',
  ],
  operatingScenarios: [
    'Students studying from different countries and time zones',
    'Institutions operating across multiple campuses or regions',
    'Virtual advising and support across asynchronous schedules',
    'Communications delivered in the learner’s preferred language and local time',
  ],
}

export const studentIdWorkspaceModel = {
  identitySummary: [
    {
      label: 'Active credentials',
      value: '8,942',
      note: 'Students and staff with valid physical or mobile campus credentials.',
    },
    {
      label: 'Pending issues',
      value: '61',
      note: 'Broken cards, unverified identities, or replacement requests awaiting action.',
    },
    {
      label: 'Access exceptions',
      value: '24',
      note: 'Door, meal-plan, or service-entitlement mismatches requiring review.',
    },
    {
      label: 'Provisioning queue',
      value: '37',
      note: 'New enrollments or role changes waiting for badge and entitlement setup.',
    },
  ],
  credentialTypes: ['Physical ID card', 'Mobile credential', 'Temporary pass', 'Visitor badge', 'Replacement credential'],
  entitlementSignals: [
    'Identity verification status',
    'Dorm access rights',
    'Meal-plan linkage',
    'Library entitlement',
    'Safety access exception',
  ],
  supportQueues: [
    'Students needing initial ID issuance before arrival',
    'Lost, stolen, or damaged credential replacements',
    'Access-right mismatches across dorms, dining, or campus facilities',
    'Holds on credential activation due to billing, conduct, or identity review',
  ],
  connectedServices: ['Dorm Management', 'Cafeteria / Food Plans', 'Campus Safety & Security', 'Library', 'Parking'],
}

export const privacyComplianceModel = {
  summary: 'Student systems must handle protected educational, health, and personal data with role-aware access, retention controls, consent handling, and auditability.',
  frameworks: [
    {
      label: 'FERPA',
      focus: 'Educational records privacy, access control, disclosure rules, and student rights.',
    },
    {
      label: 'HIPAA',
      focus: 'Protected health information handling for student health and related care workflows.',
    },
    {
      label: 'DPR / GDPR-style privacy',
      focus: 'Personal data processing, consent, minimization, retention, and jurisdiction-aware privacy operations.',
    },
  ],
  capabilities: [
    'Role-based and purpose-based access controls',
    'Consent and disclosure management',
    'Protected-record segregation',
    'Audit logs and access traceability',
    'Retention and deletion policy support',
    'Regional privacy and data-handling variants',
  ],
  highRiskAreas: [
    'Student records',
    'Student health',
    'Advising transcripts',
    'Financial aid and payment data',
    'Cross-system integrations and exports',
  ],
}

export const parkingWorkspaceModel = {
  parkingSummary: [
    {
      label: 'Active permits',
      value: '5,428',
      note: 'Students, staff, and special users with valid parking entitlements.',
    },
    {
      label: 'Permit requests',
      value: '96',
      note: 'New, changed, or waitlisted parking requests awaiting action.',
    },
    {
      label: 'Citation reviews',
      value: '41',
      note: 'Parking violations and appeals in active review.',
    },
    {
      label: 'Lot alerts',
      value: '12',
      note: 'Capacity, gate, access, or event-related exceptions affecting availability.',
    },
  ],
  permitTypes: ['Resident permit', 'Commuter permit', 'Staff permit', 'Accessible permit', 'Event permit'],
  parkingSignals: [
    'Lot capacity',
    'Permit eligibility',
    'Citation risk',
    'Event conflict',
    'Access-control status',
  ],
  parkingQueues: [
    'Students needing initial permit assignment before term start',
    'Waitlisted requests for high-demand lots',
    'Citation appeals requiring review or payment follow-up',
    'Gate or access mismatches linked to ID, safety, or event controls',
  ],
  connectedServices: ['Student ID', 'Campus Safety & Security', 'Dorm Management', 'Student Accounts', 'Campus Events'],
}

export const serviceModel = {
  institution: {
    label: 'Institution',
    role: 'Vendor / provider',
    responsibility: 'Design, deliver, govern, and certify academic and support offerings.',
  },
  student: {
    label: 'Student',
    role: 'Customer / consumer',
    responsibility: 'Consume courses, services, advising, and assessments in pursuit of a valid outcome.',
  },
  staff: {
    label: 'Staff',
    role: 'Employee / operator',
    responsibility: 'Run institutional workflows, enforce policy, and support customer success and compliance.',
  },
}

export const awardTypes = [
  'Degree',
  'Certification',
  'Grade',
  'Badge',
  'Credential',
  'Rule-based completion outcome',
]

export const financeModel = {
  fundingSources: [
    {
      label: 'Cash payment',
      description: 'Direct out-of-pocket payments from the student or household.',
    },
    {
      label: 'Student loans',
      description: 'Borrowed funds with eligibility, origination, and repayment considerations.',
    },
    {
      label: 'Financial aid',
      description: 'Institutional or public aid packages applied against balances and attendance rules.',
    },
    {
      label: 'Grants',
      description: 'Rule-based grant awards tied to need, merit, program, or enrollment criteria.',
    },
  ],
  paymentMethods: [
    'ACH',
    'Venmo',
    'Cash App',
    'Bank card',
    'Digital wallet',
  ],
  financeCapabilities: [
    'Balance management',
    'Aid eligibility review',
    'Loan tracking',
    'Grant application status',
    'Payment plan support',
    'Disbursement and refund handling',
  ],
}

export const schedulingModel = {
  classTypes: [
    {
      label: 'Lecture',
      description: 'Instructor-led classroom or auditorium sessions scheduled against room capacity and course demand.',
    },
    {
      label: 'Lab',
      description: 'Space-constrained instructional sessions requiring specialized facilities and tighter roster controls.',
    },
    {
      label: 'Seminar',
      description: 'Smaller discussion-oriented offerings with higher instructor interaction and lower seat counts.',
    },
    {
      label: 'Online / Hybrid',
      description: 'Calendar-based offerings that mix asynchronous and scheduled meeting patterns across physical or virtual locations.',
    },
  ],
  schedulingConstraints: [
    'Available instructional space',
    'Room capacity, room type, and building type',
    'Room availability and no double booking',
    'Instructor availability',
    'Institutional calendar',
    'Meeting pattern rules',
    'Cohort conflicts and class-size lower/upper bounds',
    'Program sequencing and prerequisites',
    'Enrollment demand and capacity caps',
    'Minimum-margin policy where configured',
  ],
  locationTypes: ['Main campus', 'Satellite campus', 'Virtual room', 'Lab facility', 'Partner site'],
  calendarDimensions: ['Term dates', 'Holiday closures', 'Add/drop windows', 'Exam periods', 'Census deadlines'],
}

export const friendCourseSharingModel = {
  studentQuestions: [
    'Which classes are my friends taking?',
    'Who in my group is in the same lab or lecture?',
    'Can I compare schedules with my study circle before I register?',
    'Who is taking the same writing-heavy course and can we coordinate?',
  ],
  trustModel: [
    'Friend visibility is opt-in and one-to-one, not a public feed of all classmates.',
    'A friend must confirm a one-time SMS code before their course list appears in another student’s view.',
    'Shared data is filtered to overlap and schedule fit, not a full calendar dump.',
    'Students can revoke sharing at any time without disrupting course enrollment.',
  ],
  friendGroups: [
    {
      id: 'nursing-crew',
      name: 'Nursing 2026 Crew',
      status: '3 shared / 5 members',
      overlap: ['NUR-301', 'BIO-220', 'STAT-200'],
      members: [
        { name: 'Ava Chen', program: 'Nursing', consent: 'SMS confirmed', classes: ['NUR-301', 'BIO-220'], overlap: true },
        { name: 'Marcus Lee', program: 'Pre-Nursing', consent: 'Awaiting SMS', classes: ['BIO-220', 'STAT-200'], overlap: true },
        { name: 'Riya Patel', program: 'Nursing', consent: 'SMS confirmed', classes: ['NUR-301', 'ENG-215'], overlap: true },
        { name: 'Jonah Brooks', program: 'Biology', consent: 'Blocked', classes: ['BIO-220'], overlap: false },
      ],
    },
    {
      id: 'study-squad',
      name: 'Science Core Study Squad',
      status: '2 shared / 4 members',
      overlap: ['BIO-220', 'STAT-200'],
      members: [
        { name: 'Elena Cruz', program: 'Nursing', consent: 'SMS confirmed', classes: ['BIO-220', 'STAT-200'], overlap: true },
        { name: 'Noah Kim', program: 'Public health', consent: 'SMS confirmed', classes: ['STAT-200', 'ENG-215'], overlap: true },
        { name: 'Cora Smith', program: 'Biology', consent: 'Pending request', classes: ['BIO-220'], overlap: true },
        { name: 'David Ross', program: 'Psychology', consent: 'Hidden', classes: ['PSY-101'], overlap: false },
      ],
    },
  ],
  mySchedule: [
    { code: 'NUR-301', label: 'Foundations of Nursing' },
    { code: 'BIO-220', label: 'Human Physiology Lab' },
    { code: 'ENG-215', label: 'Clinical Writing Studio' },
  ],
  courseMeetingPatterns: {
    'NUR-301': {
      days: ['Mon', 'Wed'],
      slot: '10:00 AM',
      location: 'Victoria Hall 214',
    },
    'BIO-220': {
      days: ['Tue', 'Thu'],
      slot: '1:00 PM',
      location: 'Langley Lab 110',
    },
    'STAT-200': {
      days: ['Mon', 'Wed'],
      slot: '2:00 PM',
      location: 'Posvar Hall 3500',
    },
    'ENG-215': {
      days: ['Tue', 'Thu'],
      slot: '11:00 AM',
      location: 'Cathedral 532',
    },
    'PSY-101': {
      days: ['Fri'],
      slot: '9:00 AM',
      location: 'Sennott 202',
    },
  },
}

export const friendCourseSharingChannelModel = {
  channel: 'SMS',
  channelSystem: 'logmap-channels',
  eventType: 'course_overlap_consent',
  statusFlow: ['queued', 'sent', 'verified', 'revoked'],
  messages: {
    request: 'Confirm that you want to share your course overlap with {friendName}. Reply with {code} to approve access.',
    success: 'Course-overlap visibility is now enabled for {friendName}.',
    revoked: 'Course-overlap visibility has been revoked for {friendName}.',
  },
  examplePayload: {
    channel: 'SMS',
    system: 'logmap-channels',
    eventType: 'course_overlap_consent',
    direction: 'outbound',
    status: 'sent',
    recipient: '+1 (412) 555-0142',
    purpose: 'One-time consent for peer course visibility',
    code: '483921',
    target: 'Ava Chen',
    expiresAt: '2026-08-26T18:00:00Z',
  },
}

export const courseCatalogModel = {
  searchFacets: ['Subject', 'Program', 'Level', 'Difficulty', 'Duration', 'Delivery type', 'Instructor', 'Open seats', 'Waitlist status'],
  versioningPrinciples: [
    'Course, section, room, and schedule entities remain stable while versions evolve underneath them.',
    'Published academic references should resolve through canonical IDs so downstream applications do not break on catalog edits.',
    'Changes to titles, prerequisites, meeting patterns, and restrictions should be audit-safe and effective-dated.',
  ],
  dynamicEntities: [
    'Courses',
    'Sections',
    'Meeting patterns',
    'Rooms',
    'Instructor assignments',
    'Student schedules',
    'Teacher schedules',
  ],
  sectionAttributes: [
    'Variable duration',
    'Difficulty rating',
    'Academic level',
    'Prerequisites',
    'Class type',
    'Seat capacity',
    'Waitlist rules',
    'Registration restrictions',
  ],
  rulesEngineChecks: [
    'Program eligibility and student status',
    'Prerequisite and co-requisite satisfaction',
    'Restriction checks by campus, cohort, or major',
    'Seat availability, reserve logic, and waitlist placement',
    'Time-conflict detection across the student schedule',
    'Instructor, room, and calendar compliance before confirmation',
  ],
  scheduleViews: [
    'Student weekly schedule',
    'Student degree-path schedule',
    'Instructor teaching load',
    'Room utilization timeline',
  ],
  academicPeriods: [
    { id: '2026-fall', label: 'Fall 2026', status: 'Registration open', timestamp: '2026-08-26T09:15:00Z', note: 'Default registration window for continuing students.' },
    { id: '2027-spring', label: 'Spring 2027', status: 'Planning window', timestamp: '2026-08-26T09:15:00Z', note: 'Catalog version frozen for graduation tracking.' },
    { id: '2027-summer', label: 'Summer 2027', status: 'Draft', timestamp: '2026-08-26T09:15:00Z', note: 'Schedule under review by departments.' },
  ],
  catalogVersions: [
    { id: 'v2026.08.26', label: 'Catalog v2026.08.26', timestamp: '2026-08-26T09:15:00Z', updatedBy: 'Registrar office', summary: 'Updated nursing sequence, lab scheduling, and general education cross-listings.' },
    { id: 'v2026.08.12', label: 'Catalog v2026.08.12', timestamp: '2026-08-12T12:40:00Z', updatedBy: 'Curriculum committee', summary: 'Adjusted prerequisites and section capacity for BIO and NUR offerings.' },
  ],
  coverageViews: [
    { subject: 'Nursing', enrollment: '92%', coverage: 'Priority path', note: 'High enrollment demand near upper-division sequence.' },
    { subject: 'Biology', enrollment: '74%', coverage: 'Healthy capacity', note: 'Strong general-ed and lab availability.' },
    { subject: 'Psychology', enrollment: '68%', coverage: 'Healthy capacity', note: 'Recommended for student support minors and elective flexibility.' },
    { subject: 'Writing', enrollment: '81%', coverage: 'Tight but open', note: 'Required composition sections remain competitive.' },
  ],
  catalogCourses: [
    {
      id: 'NUR-301',
      code: 'NUR-301',
      title: 'Foundations of Nursing Practice',
      subject: 'Nursing',
      credits: 3,
      format: 'In person',
      schedule: 'Mon/Wed 9:00 AM-10:15 AM',
      instructor: 'Dr. Rivera',
      seats: 18,
      waitlist: 4,
      status: 'Open',
      level: 'Junior',
      academicPeriod: '2026-fall',
      version: 'v2026.08.26',
      programEligibility: ['Nursing', 'Pre-Nursing'],
      notes: 'Required for BSN progression. Includes clinical readiness lab orientation.',
      replaceActions: ['Replace with same course', 'Same-time section', 'Different instructor'],
      requiredFor: ['Nursing major'],
      tags: ['required', 'lab', 'first-year-major'],
    },
    {
      id: 'NUR-330',
      code: 'NUR-330',
      title: 'Health Assessment and Diagnostics',
      subject: 'Nursing',
      credits: 4,
      format: 'Hybrid',
      schedule: 'Tue/Thu 11:00 AM-12:30 PM',
      instructor: 'Dr. Nguyen',
      seats: 12,
      waitlist: 2,
      status: 'Limited seats',
      level: 'Junior',
      academicPeriod: '2026-fall',
      version: 'v2026.08.26',
      programEligibility: ['Nursing'],
      notes: 'Includes simulation lab and competency check. Preferred for second-year BSN students.',
      replaceActions: ['Same class, different time', 'Drop/add with lab', 'Different instructor'],
      requiredFor: ['Nursing major'],
      tags: ['required', 'lab', 'simulation'],
    },
    {
      id: 'BIO-220',
      code: 'BIO-220',
      title: 'Human Physiology',
      subject: 'Biology',
      credits: 4,
      format: 'In person',
      schedule: 'Mon/Wed/Fri 10:00 AM-10:50 AM',
      instructor: 'Prof. Sinclair',
      seats: 24,
      waitlist: 6,
      status: 'Open',
      level: 'Sophomore',
      academicPeriod: '2026-fall',
      version: 'v2026.08.26',
      programEligibility: ['Nursing', 'Pre-Nursing', 'Biology'],
      notes: 'Required prerequisite for upper-division clinical sequence and recommended for health science tracks.',
      replaceActions: ['Replace with same class', 'Different lab section', 'Drop/add alternate lab'],
      requiredFor: ['Nursing major', 'Biology major'],
      tags: ['prerequisite', 'science'],
    },
    {
      id: 'STAT-200',
      code: 'STAT-200',
      title: 'Statistics for Health Sciences',
      subject: 'Statistics',
      credits: 3,
      format: 'Online + recitation',
      schedule: 'Tue/Thu 1:30 PM-2:45 PM',
      instructor: 'Dr. Patel',
      seats: 30,
      waitlist: 9,
      status: 'Open',
      level: 'Sophomore',
      academicPeriod: '2026-fall',
      version: 'v2026.08.26',
      programEligibility: ['Nursing', 'Pre-Nursing', 'Public health', 'All students'],
      notes: 'Counts as quantitative reasoning and supports nursing evidence-based practice requirements.',
      replaceActions: ['Same class, different time', 'Different instructor', 'Online section'],
      requiredFor: ['Nursing major', 'General education'],
      tags: ['gen-ed', 'quantitative'],
    },
    {
      id: 'PSY-101',
      code: 'PSY-101',
      title: 'Introduction to Psychology',
      subject: 'Psychology',
      credits: 3,
      format: 'In person',
      schedule: 'Tue/Thu 3:00 PM-4:15 PM',
      instructor: 'Prof. Evans',
      seats: 26,
      waitlist: 3,
      status: 'Open',
      level: 'Freshman',
      academicPeriod: '2026-fall',
      version: 'v2026.08.26',
      programEligibility: ['All students', 'Nursing'],
      notes: 'Widely accepted as humanities and social science elective and supports behavioral health foundations.',
      replaceActions: ['Same class, different time', 'Different instructor', 'Different modality'],
      requiredFor: ['General education'],
      tags: ['gen-ed', 'elective'],
    },
    {
      id: 'ENG-215',
      code: 'ENG-215',
      title: 'Writing for Health Professions',
      subject: 'Writing',
      credits: 3,
      format: 'Hybrid',
      schedule: 'Wed 12:00 PM-2:30 PM',
      instructor: 'Dr. Ali',
      seats: 20,
      waitlist: 7,
      status: 'Open',
      level: 'Junior',
      academicPeriod: '2026-fall',
      version: 'v2026.08.26',
      programEligibility: ['Nursing', 'All students'],
      notes: 'Recommended for professional communication and patient education documentation.',
      replaceActions: ['Same class, different section', 'Different instructor', 'Drop/add alternate writing course'],
      requiredFor: ['General education', 'Nursing major'],
      tags: ['writing', 'gen-ed'],
    },
    {
      id: 'ENGR-210',
      code: 'ENGR-210',
      title: 'Systems Modeling for Engineers',
      subject: 'Engineering',
      credits: 3,
      format: 'In person',
      schedule: 'Mon/Wed 1:00 PM-2:15 PM',
      instructor: 'Prof. Okafor',
      seats: 16,
      waitlist: 11,
      status: 'Open',
      level: 'Sophomore',
      academicPeriod: '2026-fall',
      version: 'v2026.08.26',
      programEligibility: ['Engineering'],
      prerequisites: ['MATH-120'],
      notes: 'Core systems-thinking course for engineering pathways and the proposed sustainable systems concentration.',
      replaceActions: ['Different lab section', 'Online modeling workshop'],
      requiredFor: ['Engineering major'],
      tags: ['required', 'engineering', 'systems'],
    },
    {
      id: 'ENGR-340',
      code: 'ENGR-340',
      title: 'Thermodynamics and Energy Systems',
      subject: 'Engineering',
      credits: 4,
      format: 'In person + lab',
      schedule: 'Tue/Thu 9:30 AM-10:45 AM',
      instructor: 'To be assigned',
      seats: 0,
      waitlist: 0,
      status: 'No instructor assigned',
      level: 'Junior',
      academicPeriod: '2026-fall',
      version: 'v2026.08.26',
      programEligibility: ['Engineering'],
      prerequisites: ['ENGR-210'],
      notes: 'A required energy-systems sequence course. Learner demand is visible to planners while faculty assignment remains unresolved.',
      replaceActions: ['Plan next term', 'Request demand notification'],
      requiredFor: ['Engineering major'],
      tags: ['required', 'engineering', 'staffing-gap'],
    },
    {
      id: 'NUR-410',
      code: 'NUR-410',
      title: 'Advanced Clinical Practice',
      subject: 'Nursing',
      credits: 4,
      format: 'Clinical placement',
      schedule: 'Fri 7:00 AM-3:00 PM',
      instructor: 'Dr. Rivera',
      seats: 0,
      waitlist: 18,
      status: 'Full',
      level: 'Senior',
      academicPeriod: '2026-fall',
      version: 'v2026.08.26',
      programEligibility: ['Nursing'],
      prerequisites: ['NUR-301', 'NUR-330'],
      notes: 'Clinical placement capacity is constrained by approved sites and instructor ratios; demand does not override safety limits.',
      replaceActions: ['Waitlist', 'Plan next term', 'Review clinical alternative'],
      requiredFor: ['Nursing major'],
      tags: ['required', 'clinical', 'capacity-limited'],
    },
  ],
  getCatalogCoursesForUser(user = {}) {
    const program = user.academicProfile?.program || 'Nursing'
    const year = user.academicProfile?.year || 2
    const completedCourses = new Set(user.academicProfile?.completedCourses || ['BIO-114', 'PSY-101'])

    return courseCatalogModel.catalogCourses.filter((course) => {
      const isEligibleProgram =
        course.programEligibility.includes('All students') ||
        course.programEligibility.includes(program) ||
        course.programEligibility.includes('Pre-Nursing') && program === 'Nursing'

      const matchesLevel = !course.level || course.level === 'Freshman' ||
        (course.level === 'Sophomore' && year >= 2) ||
        (course.level === 'Junior' && year >= 3) ||
        (course.level === 'Senior' && year >= 4)

      const isRequired = course.requiredFor.includes(`${program} major`) || course.requiredFor.includes('General education')
      const alreadyCompleted = completedCourses.has(course.code)

      return isEligibleProgram && matchesLevel && !alreadyCompleted && (isRequired || course.tags.includes('gen-ed') || program === 'Nursing')
    })
  },
}

const defaultSampleUser = sampleUsers[4]

export const pointOfViewCatalog = {
  applicant: {
    label: 'Applicant',
    audience: 'Student / customer',
    prompts: [
      'What should I do?',
      'Where should I apply?',
      'How do I apply?',
      'What happened to my application?',
      'How much will it cost?',
      'How much can I get and how do I get it?',
      'How much will I have to pay?',
      'How much will I make?',
    ],
  },
  'new-student': {
    label: 'New Student',
    audience: 'Student / customer',
    prompts: [
      'What major should I pick?',
      'How much time do I have to decide?',
      'Which classes do I have to take?',
      'What order do I have to take them?',
      'Who is the best teacher?',
      'Who is the easiest teacher?',
      'Which classes are hardest?',
      'Which classes are my friends taking?',
    ],
  },
  'returning-student': {
    label: 'Returning Student',
    audience: 'Student / customer',
    prompts: [
      'What is my GPA?',
      'How many required credits do I need?',
      'How many elective credits do I need?',
      'What are the best options for next term?',
      'What are my work-study options for next term?',
      'Who is my advisor?',
      'Can I take that class pass/fail?',
      'Where is my next class?',
      'What is my schedule today / this week?',
      'When is add/drop?',
      'Can I drop class?',
      'What class can I add?',
      'What is my bill?',
      'When is the next financial aid drop?',
      'Campus events, hours, parking, meal card',
    ],
  },
  'academic-advisor': {
    label: 'Academic Advisor',
    audience: 'Employee / operator',
    prompts: [
      'Who are my students?',
      'Who are at risk?',
      'What is my schedule?',
      'Add student to schedule',
      'Start intervention workflow',
    ],
  },
  'admissions-counselor': {
    label: 'Admissions Counselor',
    audience: 'Employee / operator',
    prompts: [
      'Which students qualify for direct admissions right now?',
      'Which offers should get scholarship upgrades?',
      'Which students are most likely to melt before deposit?',
      'What changed in partner feeds today?',
      'Who needs a personal follow-up instead of another automated message?',
    ],
  },
  'recruiting-lead': {
    label: 'Recruiting Lead',
    audience: 'Employee / operator',
    prompts: [
      'Which campaigns are under target for the next term?',
      'Which suspect cohorts should become prospects this week?',
      'Which recruiter or workflow owns each cohort slice?',
      'Which local alumni teams can cover these prospects in person?',
      'What changed when the scoring rubric rolled to the next academic period?',
    ],
  },
  'alumni-interviewer': {
    label: 'Alumni Interviewer',
    audience: 'Volunteer / extended team',
    prompts: [
      'Which nearby prospects are assigned to me?',
      'Which appointments are in person vs virtual?',
      'What context can I see before the meeting?',
      'How do I return interview notes and disposition safely?',
    ],
  },
  provost: {
    label: 'Provost',
    audience: 'Employee / operator',
    prompts: ['Who are my students?', 'Who are at risk?', 'What is my schedule?', 'Portfolio and intervention oversight'],
  },
  'school-nurse': {
    label: 'School Nurse',
    audience: 'Employee / operator',
    prompts: [
      'Who are my students?',
      'Who are at risk?',
      'What is my schedule?',
      'Add student to schedule',
      'Start intervention workflow',
    ],
  },
  registrar: {
    label: 'Registrar',
    audience: 'Employee / operator',
    prompts: ['Who are my students?', 'Who are at payment risk?', 'Enrollment and record exceptions'],
  },
  'resident-advisor': {
    label: 'Resident Advisor',
    audience: 'Employee / operator',
    prompts: [
      'Who are my students?',
      'Who are at risk?',
      'What is my schedule?',
      'Add student to schedule',
      'Start intervention workflow',
      'Plan event',
    ],
  },
}

export const coreObjectModels = {
  person: {
    label: 'Person',
    summary: 'An individual actor whose identity, role set, lifecycle stage, and relationships drive access and workflow behavior.',
    hierarchy: ['Prospect', 'Applicant', 'Enrollee', 'Student', 'Staff member', 'Educator'],
    subtypes: ['Learner', 'Employee', 'Advisor', 'Guardian', 'Alumni'],
  },
  organization: {
    label: 'Organization',
    summary: 'An institutional structure with nested units, governance boundaries, operational ownership, and selective sharing relationships.',
    hierarchy: ['System office', 'Campus', 'Institution', 'School', 'Department', 'Program'],
    subtypes: ['University', 'Consortium member', 'Academic unit', 'Partner organization', 'Virtual school'],
  },
}

export const organizationTopology = {
  summary: 'Organizations can be restructured without hard-coding every downstream rule; governance, sharing, and local autonomy follow the entity graph.',
  hierarchy: [
    {
      name: 'System Office',
      type: 'System office',
      attribute: 'Inherited governance',
      children: [
        {
          name: 'Campus A',
          type: 'Campus',
          children: [
            {
              name: 'Institution A',
              type: 'Institution',
              children: [
                { name: 'School A1', type: 'School' },
                { name: 'School A2', type: 'School' },
                { name: 'Department A2-A', type: 'Department' },
                { name: 'Course Offerings', type: 'Program surface' },
              ],
            },
          ],
        },
        {
          name: 'Campus B',
          type: 'Campus',
          children: [
            {
              name: 'Institution B',
              type: 'Institution',
              children: [
                { name: 'School B1', type: 'School' },
                { name: 'Professional School B2', type: 'School' },
              ],
            },
          ],
        },
        {
          name: 'Campus C',
          type: 'Campus',
          children: [
            {
              name: 'Institution C',
              type: 'Institution',
              children: [
                { name: 'School C1', type: 'School' },
                { name: 'School C2', type: 'School' },
                { name: 'Department C1-A', type: 'Department' },
                { name: 'Program', type: 'Program surface' },
                { name: 'Course Offerings', type: 'Program surface' },
              ],
            },
          ],
        },
        {
          name: 'Campus D',
          type: 'Campus',
          children: [
            {
              name: 'Virtual School C3',
              type: 'Virtual school',
            },
          ],
        },
        {
          name: 'Campus E',
          type: 'Campus',
          attribute: 'Independent high-level entity',
          children: [{ name: 'Institution E', type: 'Institution' }],
        },
      ],
    },
  ],
  relationshipModes: [
    {
      label: 'Inherited governance and sharing',
      color: 'governance',
      details: 'Shared persons, common academic calendar, common oversight, and aggregate reporting flow from higher-level entities.',
    },
    {
      label: 'Peer-to-peer entity sharing',
      color: 'sharing',
      details: 'Programs, course structures, persons, and cross-enrollment can be shared between peers without heavy programmatic rewiring.',
    },
    {
      label: 'Independent low-level entities',
      color: 'local',
      details: 'Departments or schools can preserve unique calendars, admissions, or oversight where needed.',
    },
    {
      label: 'Independent high-level entities',
      color: 'independent',
      details: 'An institution can remain autonomous for governance, reporting, and ledger concerns while still fitting the topology.',
    },
  ],
}

export const projectTree = [
  {
    id: 'student',
    label: 'Student',
    access: ['guest', 'recruit', 'enrollee', 'student-full', 'student-part', 'staff', 'educator'],
    summary: 'Learner-focused services, scheduling, support, and academic records.',
    items: [
      {
        id: 'admissions',
        label: 'Admissions',
        access: ['guest', 'recruit', 'enrollee'],
        objects: ['person', 'organization'],
        pointOfViews: ['applicant', 'admissions-counselor'],
        experience: {
          surface: 'Journey workspace',
          interactionModel: 'Pipeline, checklist, and milestone tracking',
          intent: 'Guide prospects and applicants through a staged recruitment and intake process.',
        },
        strategyContext: {
          emphasis: 'Recruit strong-fit students, model acceptance likelihood, and optimize scholarship and grant offers against enrollment targets.',
        },
        workspaceVariant: 'admissions',
        children: ['Recruitment funnel', 'Application status', 'Scholarship intake'],
      },
      {
        id: 'enrollment',
        label: 'Enrollment',
        access: ['enrollee', 'student-full', 'student-part', 'staff'],
        objects: ['person', 'organization'],
        pointOfViews: ['new-student', 'registrar'],
        experience: {
          surface: 'Transaction workspace',
          interactionModel: 'Offer acceptance, deposit, and matriculation readiness flows',
          intent: 'Convert admitted students into enrolled students through offer acceptance, commitment, and onboarding steps.',
        },
        matriculationContext: {
          emphasis: 'Enrollment here means accepting an institutional offer and completing the steps required to matriculate; class registration happens afterward as a separate process.',
        },
        workspaceVariant: 'enrollment',
        children: ['Offer acceptance', 'Deposit and intent', 'Matriculation readiness'],
      },
      {
        id: 'registration',
        label: 'Registration',
        access: ['student-full', 'student-part', 'staff'],
        objects: ['person', 'organization'],
        pointOfViews: ['new-student', 'returning-student', 'registrar'],
        experience: {
          surface: 'Search and transaction workspace',
          interactionModel: 'AI schedule building, rules checks, fallback submission, and waitlist flows',
          intent: 'Help enrolled students generate, edit, validate, and submit best-fit schedules while the institution protects constraints and fairness.',
        },
        schedulingContext: {
          emphasis: 'Registration should build and validate full schedule options, count against room and downstream seat inventory, and automate fallback submission when the preferred schedule cannot be completed.',
        },
        workspaceVariant: 'registration',
        children: ['Course search', 'Seat requests', 'Waitlist actions'],
      },
      {
        id: 'academics',
        label: 'Academics',
        access: ['student-full', 'student-part', 'educator', 'staff'],
        objects: ['person', 'organization'],
        pointOfViews: ['new-student', 'returning-student', 'academic-advisor'],
        experience: {
          surface: 'Planning workspace',
          interactionModel: 'Roadmaps, curriculum maps, and decision support',
          intent: 'Help learners and academic staff plan progress against program requirements.',
        },
        advisingContext: {
          emphasis: 'Advising should work virtually or in person, support SMS, preserve transcripts, and offer self-service when appropriate.',
        },
        educatorContext: {
          emphasis: 'Educators need help with lesson plans, pedagogy, grading, and student communications.',
        },
        schedulingContext: {
          emphasis: 'Academic planning depends on what class types are offered, when they run, and whether they fit program sequencing.',
        },
        workspaceVariant: 'academics',
        children: ['Course catalog', 'Advising', 'Learning plan'],
      },
      {
        id: 'records',
        label: 'Student Records',
        access: ['student-full', 'student-part', 'staff', 'educator'],
        objects: ['person'],
        pointOfViews: ['returning-student', 'registrar'],
        experience: {
          surface: 'Record workspace',
          interactionModel: 'History views, approvals, and audit-safe change handling',
          intent: 'Present protected student history and record actions with strong guardrails.',
        },
        workspaceVariant: 'records',
        children: ['Transcript access', 'Attendance records', 'Grade review'],
      },
      {
        id: 'finances',
        label: 'Finances',
        access: ['student-full', 'student-part', 'staff'],
        objects: ['person', 'organization'],
        pointOfViews: ['applicant', 'returning-student', 'registrar'],
        experience: {
          surface: 'Case workspace',
          interactionModel: 'Balances, eligibility states, and exception queues',
          intent: 'Connect learner financial standing with institutional billing and aid policies.',
        },
        operationsContext: {
          emphasis: 'Finance teams need strong support for AR/AP, cashiering, and balancing student funding sources against institutional receivables.',
        },
        financeContext: {
          fundingModel: 'Students can mix direct payments, loans, aid, and grants to satisfy balances.',
          paymentModel: 'Digital payment rails should coexist with traditional settlement methods.',
        },
        workspaceVariant: 'finances',
        children: ['Billing', 'Aid eligibility', 'Work-study compliance'],
      },
      {
        id: 'support',
        label: 'Support',
        access: ['guest', 'recruit', 'enrollee', 'student-full', 'student-part', 'staff', 'educator'],
        objects: ['person', 'organization'],
        pointOfViews: ['returning-student', 'school-nurse', 'resident-advisor'],
        experience: {
          surface: 'Service workspace',
          interactionModel: 'Intake, triage, handoff, and follow-up tracking',
          intent: 'Route people to the right support channel while preserving care-team visibility.',
        },
        advisingContext: {
          emphasis: 'Support and advising encounters should be available virtually or in person, with SMS outreach and preserved session transcripts.',
        },
        workspaceVariant: 'support',
        children: ['Success coaching', 'Disability access', 'Emergency support'],
      },
      {
        id: 'dorms',
        label: 'Dorm Management',
        access: ['enrollee', 'student-full', 'student-part', 'staff'],
        objects: ['person', 'organization'],
        pointOfViews: ['new-student', 'returning-student', 'resident-advisor'],
        experience: {
          surface: 'Housing workspace',
          interactionModel: 'Assignments, room selection, resident support, and cross-service coordination',
          intent: 'Support housing operations and self-service room workflows while coordinating care, safety, facilities, and student-life services.',
        },
        operationsContext: {
          emphasis: 'Housing teams need visibility into occupancy, assignments, move-in workflows, and operational dependencies across safety, facilities, and meal plans.',
        },
        advisingContext: {
          emphasis: 'Residence life support should blend self-service actions with guided follow-up, including SMS and intervention workflows when needed.',
        },
        workspaceVariant: 'dorms',
        children: ['Room selection', 'Housing assignment', 'Resident support'],
      },
      {
        id: 'food-plans',
        label: 'Cafeteria / Food Plans',
        access: ['enrollee', 'student-full', 'student-part', 'staff'],
        objects: ['person', 'organization'],
        pointOfViews: ['new-student', 'returning-student', 'resident-advisor'],
        experience: {
          surface: 'Service and balance workspace',
          interactionModel: 'Meal-plan selection, usage tracking, accommodation handling, and billing coordination',
          intent: 'Support dining-plan operations and self-service with strong links to housing, billing, student identity, and wellness needs.',
        },
        operationsContext: {
          emphasis: 'Dining teams need visibility into plan eligibility, balance usage, accommodations, and operational dependencies across housing, billing, and student life.',
        },
        advisingContext: {
          emphasis: 'Students should be able to choose or change plans through self-service, with guided outreach via SMS or staff follow-up when balances or accommodations need attention.',
        },
        workspaceVariant: 'food-plans',
        children: ['Plan selection', 'Balance tracking', 'Dining accommodations'],
      },
      {
        id: 'student-id',
        label: 'Student ID',
        access: ['enrollee', 'student-full', 'student-part', 'staff'],
        objects: ['person', 'organization'],
        pointOfViews: ['new-student', 'returning-student', 'resident-advisor'],
        experience: {
          surface: 'Identity and entitlement workspace',
          interactionModel: 'Credential issuance, access control, service entitlement, and replacement support',
          intent: 'Support campus identity provisioning and service access across housing, dining, safety, and other connected campus systems.',
        },
        operationsContext: {
          emphasis: 'Identity teams need reliable provisioning, replacement handling, and entitlement coordination across many downstream campus services.',
        },
        advisingContext: {
          emphasis: 'Students should be able to self-serve ID status, access issues, and replacement requests, with guided support when entitlements or access break.',
        },
        workspaceVariant: 'student-id',
        children: ['Credential issuance', 'Access entitlements', 'Replacement requests'],
      },
      {
        id: 'parking',
        label: 'Parking',
        access: ['enrollee', 'student-full', 'student-part', 'staff'],
        objects: ['person', 'organization'],
        pointOfViews: ['new-student', 'returning-student', 'resident-advisor'],
        experience: {
          surface: 'Permit and access workspace',
          interactionModel: 'Permit selection, capacity management, citation review, and lot-access coordination',
          intent: 'Support parking operations and self-service permit workflows across identity, safety, events, facilities, and student billing.',
        },
        operationsContext: {
          emphasis: 'Parking teams need permit, lot, and event visibility while coordinating access control, enforcement, payments, and student support.',
        },
        advisingContext: {
          emphasis: 'Students should be able to self-serve permit selection, status checks, and citation questions, with guided outreach when access or billing issues arise.',
        },
        workspaceVariant: 'parking',
        children: ['Permit selection', 'Lot access', 'Citation appeals'],
      },
      {
        id: 'student-health',
        label: 'Student Health',
        access: ['student-full', 'student-part', 'staff'],
        objects: ['person', 'organization'],
        pointOfViews: ['returning-student', 'school-nurse'],
        experience: {
          surface: 'Care workspace',
          interactionModel: 'Triage, appointments, protected records, and follow-up coordination',
          intent: 'Support student health services with strong privacy controls, guided care workflows, and multi-channel outreach.',
        },
        advisingContext: {
          emphasis: 'Health support should work virtually or in person, support SMS reminders, and preserve appropriate session history.',
        },
        operationsContext: {
          emphasis: 'Health workflows must coordinate appointments, care queues, and institutional follow-up without overexposing protected information.',
        },
        workspaceVariant: 'student-health',
        children: ['Health intake', 'Appointments', 'Care follow-up'],
      },
    ],
  },
  {
    id: 'institution',
    label: 'Institution',
    access: ['staff', 'educator', 'institution-admin'],
    summary: 'Operational management for people, programs, policies, and reporting.',
    items: [
      {
        id: 'recruiting',
        label: 'Recruiting',
        access: ['staff', 'institution-admin'],
        objects: ['person', 'organization'],
        pointOfViews: ['provost', 'registrar', 'admissions-counselor', 'recruiting-lead', 'alumni-interviewer'],
        experience: {
          surface: 'Campaign and cohort workspace',
          interactionModel: 'Period-based campaigns, cohort scoring, recruiter assignment, and outreach orchestration',
          intent: 'Run suspect and prospect recruitment operations across academic periods without collapsing sourcing, scoring, and outreach into one generic pipeline.',
        },
        strategyContext: {
          emphasis: 'The provost and registrar should shape campaign periods, scoring rubrics, and recruiting coverage so the institution targets the right students for the right seats at the right time.',
        },
        workspaceVariant: 'recruiting',
        children: ['Campaign periods', 'Prospect cohorts', 'Recruiter routing'],
      },
      {
        id: 'people',
        label: 'People & Roles',
        access: ['staff', 'institution-admin'],
        objects: ['person', 'organization'],
        pointOfViews: ['academic-advisor', 'registrar', 'provost'],
        experience: {
          surface: 'Administration workspace',
          interactionModel: 'Hierarchy explorer, role matrix, and permission reviews',
          intent: 'Manage person-to-organization relationships, role assignment, and governance boundaries.',
        },
        workspaceVariant: 'people',
        children: ['Org chart', 'Role assignments', 'Access review'],
      },
      {
        id: 'programs',
        label: 'Programs',
        access: ['staff', 'educator', 'institution-admin'],
        objects: ['organization'],
        pointOfViews: ['provost', 'academic-advisor'],
        experience: {
          surface: 'Program management workspace',
          interactionModel: 'Portfolio views, lifecycle stages, and curriculum operations',
          intent: 'Coordinate program structures, ownership, and academic quality measures.',
        },
        educatorContext: {
          emphasis: 'Program owners and faculty need tools to shape instruction quality, pedagogy, and learning outcomes across offerings.',
        },
        schedulingContext: {
          emphasis: 'Program owners shape the mix of class types, sequencing, and calendar fit that downstream schedules must honor.',
        },
        workspaceVariant: 'programs',
        children: ['Curriculum design', 'Accreditation', 'Program health'],
      },
      {
        id: 'operations',
        label: 'Operations',
        access: ['staff', 'institution-admin'],
        objects: ['organization'],
        pointOfViews: ['registrar', 'resident-advisor'],
        experience: {
          surface: 'Operational workspace',
          interactionModel: 'Scheduling boards, logistics queues, and exception handling',
          intent: 'Run cross-functional institutional operations with clear ownership and escalation paths.',
        },
        operationsContext: {
          emphasis: 'Operations must support physical plant, assets, and service delivery constraints that affect classrooms, staffing, and student experience.',
        },
        workspaceVariant: 'operations',
        children: ['Scheduling', 'Facilities', 'Budget operations'],
      },
      {
        id: 'safety',
        label: 'Campus Safety & Security',
        access: ['staff', 'institution-admin'],
        objects: ['person', 'organization'],
        pointOfViews: ['school-nurse', 'resident-advisor', 'registrar'],
        experience: {
          surface: 'Incident workspace',
          interactionModel: 'Dispatch, incident response, access control, and cross-functional escalation',
          intent: 'Support campus safety operations with timely response, coordinated follow-up, and tightly controlled information sharing.',
        },
        operationsContext: {
          emphasis: 'Safety teams need rapid coordination across incidents, facilities, student support, and access systems without losing chain-of-custody or privacy discipline.',
        },
        workspaceVariant: 'safety',
        children: ['Incident queue', 'Dispatch board', 'Access control'],
      },
      {
        id: 'compliance',
        label: 'Compliance',
        access: ['staff', 'educator', 'institution-admin'],
        objects: ['person', 'organization'],
        pointOfViews: ['provost', 'registrar', 'school-nurse'],
        experience: {
          surface: 'Governance workspace',
          interactionModel: 'Risk registers, attestations, and review trails',
          intent: 'Track policy obligations across individuals and institutional units.',
        },
        children: ['Policy tracking', 'Risk reviews', 'Audit logs'],
      },
      {
        id: 'reports',
        label: 'Reports & Analytics',
        access: ['staff', 'educator', 'institution-admin'],
        objects: ['person', 'organization'],
        pointOfViews: ['provost', 'registrar', 'academic-advisor'],
        experience: {
          surface: 'Analytical workspace',
          interactionModel: 'Dashboards, drill-downs, and comparative scorecards',
          intent: 'Explore outcomes and trends at both person and organization levels.',
        },
        strategyContext: {
          emphasis: 'Leadership needs yield, seat utilization, progress, payment risk, and aid-effectiveness views to guide decisions.',
        },
        children: ['Enrollment analytics', 'Retention scorecards', 'Faculty workload'],
      },
    ],
  },
]

export const securityPolicies = [
  'User access is derived from active role set and current academic status.',
  'A staff member with a concurrent student role cannot self-approve or edit their own grade record.',
  'Part-time and full-time study state alters course, advising, and support menu visibility.',
  'Role changes and status transitions automatically recalculate the menu structure at login.',
  'High-trust institutional tools are separated from student-facing actions by domain guard rails.',
]

export const projectRoadmap = [
  {
    title: 'Student Portal',
    summary: 'Learner-facing dashboard with five contrast-validated themes, adaptive next-action surfacing, and a per-student widget registry. Runs as @highered/student-portal.',
    status: 'Built',
  },
  {
    title: 'Institution Portal',
    summary: 'Governance surfaces for staff, faculty, program administration, and reporting, reachable from the institution domain of this shell.',
    status: 'Built',
  },
  {
    title: 'Campus Life',
    summary: 'Message authoring with AI pre-screening, Portal Admin approval, and automatic expiry. Runs as @highered/campus-life.',
    status: 'Built',
  },
  {
    title: 'File Ingestion',
    summary: 'Staged file intake with template validation, automatic header resolution, duplicate handling, and archive governance. Runs as @highered/file-ingestion-manager.',
    status: 'Built',
  },
  {
    title: 'Cross-surface state',
    summary: 'A shared, seeded, resettable store so an action on one surface is visible on the others. Every browser-storage key is registered as a preference, a hand-off or a system key, so a demo reset and a preference reset each clear only their own. When a platform server is configured, a person\'s preferences and hand-offs sync across devices: preferences keep the newest write, hand-offs keep the server record in a conflict and are audited by digest, and a different person signing in never inherits the last one\'s state. Sync is opt-in and polling-based.',
    status: 'Built',
  },
  {
    title: 'Nested Subprojects',
    summary: 'Child modules attach under Student or Institution without breaking the shell. Each registered package is contract-checked and attaches in dependency order; a child that fails to start is isolated, and the modules that need it wait.',
    status: 'Built',
  },
]

export const modulePackageRegistry = [
  {
    packageName: '@highered/shared-personalization',
    scope: 'shared',
    title: 'Shared theme and personalization',
    summary: 'Owns shared color tokens, density, accessibility defaults, and identity-aware preferences.',
    replaceable: false,
    branding: 'Neutral shared shell',
    dependsOn: [],
    adminConfig: {
      level: 'shared',
      canAutoBrand: true,
      canCaptureReferenceSite: true,
      canOverrideTheme: true,
      canOverrideTypography: true,
      canOverrideLogos: false,
      canOverrideColorPalette: true,
      canOverrideMotto: true,
    },
  },
  {
    packageName: '@highered/student-portal',
    scope: 'student',
    title: 'Student portal',
    summary: 'Composition layer that assembles the learner shell, student modules, and shared personalization into one entry point.',
    replaceable: true,
    branding: 'Student portal branding',
    dependsOn: [
      '@highered/shared-personalization',
      '@highered/student-shell',
      '@highered/student-academics',
      '@highered/student-registration',
      '@highered/student-records',
      '@highered/student-support',
    ],
    adminConfig: {
      level: 'project',
      canAutoBrand: true,
      canCaptureReferenceSite: true,
      canOverrideTheme: true,
      canOverrideTypography: true,
      canOverrideLogos: true,
      canOverrideColorPalette: true,
      canOverrideMotto: true,
    },
  },
  {
    packageName: '@highered/student-shell',
    scope: 'student',
    title: 'Student shell',
    summary: 'Controls the learner-facing experience and can swap in different academic module implementations.',
    replaceable: true,
    branding: 'Student-branded shell',
    dependsOn: ['@highered/shared-personalization'],
    adminConfig: {
      level: 'project',
      canAutoBrand: true,
      canCaptureReferenceSite: true,
      canOverrideTheme: true,
      canOverrideTypography: true,
      canOverrideLogos: true,
      canOverrideColorPalette: true,
      canOverrideMotto: true,
    },
  },
  {
    packageName: '@highered/student-aid',
    scope: 'student',
    title: 'Student aid',
    summary: 'Aid status, document requirements, and financial-support guidance for learners.',
    replaceable: true,
    branding: 'Aid support branding',
    dependsOn: ['@highered/shared-personalization'],
    adminConfig: {
      level: 'module',
      canAutoBrand: true,
      canCaptureReferenceSite: true,
      canOverrideTheme: true,
      canOverrideTypography: true,
      canOverrideLogos: true,
      canOverrideColorPalette: true,
      canOverrideMotto: true,
    },
  },
  {
    packageName: '@highered/student-academics',
    scope: 'student',
    title: 'Student academics',
    summary: 'Degree planning, progression, advising, and curriculum surfaces for learners.',
    replaceable: true,
    branding: 'Academic success identity',
    dependsOn: ['@highered/shared-personalization'],
    adminConfig: {
      level: 'module',
      canAutoBrand: true,
      canCaptureReferenceSite: true,
      canOverrideTheme: true,
      canOverrideTypography: true,
      canOverrideLogos: true,
      canOverrideColorPalette: true,
      canOverrideMotto: true,
    },
  },
  {
    packageName: '@highered/student-registration',
    scope: 'student',
    title: 'Student registration',
    summary: 'Schedule building, waitlist, and add/drop workflows that can be replaced independently.',
    replaceable: true,
    branding: 'Registration-specific branding',
    dependsOn: ['@highered/shared-personalization', '@highered/student-academics'],
    adminConfig: {
      level: 'module',
      canAutoBrand: true,
      canCaptureReferenceSite: true,
      canOverrideTheme: true,
      canOverrideTypography: true,
      canOverrideLogos: true,
      canOverrideColorPalette: true,
      canOverrideMotto: true,
    },
  },
  {
    packageName: '@highered/student-records',
    scope: 'student',
    title: 'Student records',
    summary: 'Transcript, attendance, and record-history surfaces that stay isolated from business finance.',
    replaceable: true,
    branding: 'Records-safe branding',
    dependsOn: ['@highered/shared-personalization'],
    adminConfig: {
      level: 'module',
      canAutoBrand: true,
      canCaptureReferenceSite: true,
      canOverrideTheme: true,
      canOverrideTypography: true,
      canOverrideLogos: true,
      canOverrideColorPalette: true,
      canOverrideMotto: true,
    },
  },
  {
    packageName: '@highered/student-support',
    scope: 'student',
    title: 'Student support',
    summary: 'Advising, care, health, and service workflows for the learner side of the institution.',
    replaceable: true,
    branding: 'Support-centered branding',
    dependsOn: ['@highered/shared-personalization'],
    adminConfig: {
      level: 'module',
      canAutoBrand: true,
      canCaptureReferenceSite: true,
      canOverrideTheme: true,
      canOverrideTypography: true,
      canOverrideLogos: true,
      canOverrideColorPalette: true,
      canOverrideMotto: true,
    },
  },
  {
    packageName: '@highered/finance-operations',
    scope: 'institution',
    title: 'Finance operations',
    summary: 'Institutional billing, aid, AP/AR, and revenue workflows that stay separate from the student shell.',
    replaceable: true,
    branding: 'Finance and compliance branding',
    dependsOn: ['@highered/shared-personalization'],
    adminConfig: {
      level: 'campus',
      canAutoBrand: true,
      canCaptureReferenceSite: true,
      canOverrideTheme: true,
      canOverrideTypography: true,
      canOverrideLogos: true,
      canOverrideColorPalette: true,
      canOverrideMotto: true,
    },
  },
  {
    packageName: '@highered/aid-eligibility',
    scope: 'institution',
    title: 'Aid eligibility engine',
    summary: 'Rules-engine scaffold for aid eligibility decisions, posting readiness, and manual review fallbacks.',
    replaceable: true,
    branding: 'Aid and compliance branding',
    dependsOn: ['@highered/shared-personalization', '@highered/finance-operations'],
    adminConfig: {
      level: 'module',
      canAutoBrand: true,
      canCaptureReferenceSite: true,
      canOverrideTheme: true,
      canOverrideTypography: true,
      canOverrideLogos: true,
      canOverrideColorPalette: true,
      canOverrideMotto: true,
    },
  },
  {
    packageName: '@highered/business-operations',
    scope: 'institution',
    title: 'Business operations',
    summary: 'Institutional administration, reporting, and service delivery modules managed as separate projects.',
    replaceable: true,
    branding: 'Institution business branding',
    dependsOn: ['@highered/shared-personalization'],
    adminConfig: {
      level: 'institution',
      canAutoBrand: true,
      canCaptureReferenceSite: true,
      canOverrideTheme: true,
      canOverrideTypography: true,
      canOverrideLogos: true,
      canOverrideColorPalette: true,
      canOverrideMotto: true,
    },
  },
  {
    packageName: '@highered/schedule-optimizer',
    scope: 'institution',
    title: 'Schedule optimizer',
    summary: 'Creates demand-aware, constraint-safe academic schedule scenarios and sends only approved drafts to Scheduler for Registrar review.',
    replaceable: true,
    branding: 'Academic planning and Registrar branding',
    dependsOn: ['@highered/shared-personalization'],
    adminConfig: {
      level: 'institution',
      canAutoBrand: true,
      canCaptureReferenceSite: true,
      canOverrideTheme: true,
      canOverrideTypography: true,
      canOverrideLogos: true,
      canOverrideColorPalette: true,
      canOverrideMotto: true,
    },
  },
  {
    packageName: '@highered/setup-orchestrator',
    scope: 'institution',
    title: 'Setup orchestrator',
    summary: 'Resumable institution setup runs that install and configure selected modules through minimal, approval-aware prompts.',
    replaceable: true,
    branding: 'Operator console, no student branding',
    dependsOn: [],
    adminConfig: {
      level: 'institution',
      canAutoBrand: false,
      canCaptureReferenceSite: false,
      canOverrideTheme: false,
      canOverrideTypography: false,
      canOverrideLogos: false,
      canOverrideColorPalette: false,
      canOverrideMotto: false,
    },
  },
  {
    packageName: '@highered/file-ingestion-manager',
    scope: 'institution',
    title: 'File ingestion manager',
    summary: 'Staged file intake, validation, duplicate handling, archive governance, and retry-safe processing for institution data.',
    replaceable: true,
    branding: 'Operator console, no student branding',
    dependsOn: ['@highered/shared-personalization'],
    adminConfig: {
      level: 'institution',
      canAutoBrand: false,
      canCaptureReferenceSite: false,
      canOverrideTheme: false,
      canOverrideTypography: false,
      canOverrideLogos: false,
      canOverrideColorPalette: false,
      canOverrideMotto: false,
    },
  },
  {
    packageName: '@highered/catalog',
    scope: 'institution',
    title: 'Academic catalog',
    summary: 'Versioned academic definitions, course-cost relations, and explainable estimates for student planning and registration.',
    replaceable: true,
    branding: 'Academic catalog branding',
    dependsOn: ['@highered/schedule-optimizer', '@highered/setup-orchestrator'],
    adminConfig: {
      level: 'institution',
      canAutoBrand: false,
      canCaptureReferenceSite: false,
      canOverrideTheme: false,
      canOverrideTypography: false,
      canOverrideLogos: false,
      canOverrideColorPalette: false,
      canOverrideMotto: false,
    },
  },
  {
    packageName: '@highered/dorms',
    scope: 'institution',
    title: 'Dorms and housing',
    summary: 'Published residence inventory, guided housing choices, and reviewable assignment handoffs.',
    replaceable: true,
    branding: 'Housing and residence life branding',
    dependsOn: [],
    adminConfig: {
      level: 'institution',
      canAutoBrand: false,
      canCaptureReferenceSite: false,
      canOverrideTheme: false,
      canOverrideTypography: false,
      canOverrideLogos: false,
      canOverrideColorPalette: false,
      canOverrideMotto: false,
    },
  },
  {
    packageName: '@highered/campus-life',
    scope: 'institution',
    title: 'Campus life',
    summary: 'Authoring, AI pre-screening, and Portal Admin approval for student-facing campus messages shown in the student portal message widget.',
    replaceable: true,
    branding: 'Campus communications branding',
    dependsOn: ['@highered/shared-personalization'],
    adminConfig: {
      level: 'institution',
      canAutoBrand: false,
      canCaptureReferenceSite: false,
      canOverrideTheme: false,
      canOverrideTypography: false,
      canOverrideLogos: false,
      canOverrideColorPalette: false,
      canOverrideMotto: false,
    },
  },
]

export function getVisibleProjectTree(user) {
  const roles = new Set(user.roles)

  return projectTree
    .filter((section) => section.access.some((role) => roles.has(role)))
    .map((section) => ({
      ...section,
      items: section.items.filter((item) => item.access.some((role) => roles.has(role))),
    }))
}
