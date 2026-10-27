import { PORTAL_ACCESS_POLICIES, evaluatePortalAction, policyExplanations } from '@highered/policy-engine'
import { sampleUsers } from './portal-data-core.js'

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

// Generated from the access and separation-of-duties policies the decision point evaluates.
export const securityPolicies = policyExplanations(PORTAL_ACCESS_POLICIES, {
  ids: [
    'portal.access.role-derived',
    'portal.sod.no-self-grade-edit',
    'portal.access.study-state-menu',
    'portal.access.recalculated-on-change',
    'portal.guardrail.high-trust-separation',
  ],
})

/** What the decision point says when a staff member who is also a student edits their own grade. */
const selfGradeEdit = evaluatePortalAction({
  workUnitId: 'highered.records.record-correction',
  actor: { id: 'dual-role', roles: ['staff', 'student-part'] },
  subject: { id: 'dual-role', roles: ['student-part'] },
  studyLoad: 'Part-time',
})
export const segregationCheck = selfGradeEdit.denials.some((item) => item.policyId === 'portal.sod.no-self-grade-edit')
  ? 'Self-grade override blocked'
  : 'Self-grade override not blocked'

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
