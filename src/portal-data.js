export const portalThemes = [
  { value: 'midnight', label: 'Midnight' },
  { value: 'forest', label: 'Forest' },
  { value: 'sunset', label: 'Sunset' },
  { value: 'access', label: 'High Contrast' },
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
    },
  },
  {
    id: 'student-full',
    name: 'Priya Shah',
    persona: 'Full-time student',
    roles: ['student-full'],
    status: {
      studyLoad: 'Full-time',
      workStudy: false,
      financialAid: 'Active',
    },
  },
  {
    id: 'student-part-staff',
    name: 'Ariana Lee',
    persona: 'Work-study staff learner',
    roles: ['staff', 'student-part'],
    status: {
      studyLoad: 'Part-time',
      workStudy: true,
      financialAid: 'Active',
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

export const sampleUser = sampleUsers[4]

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
]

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
}

export const academicsWorkspaceModel = {
  progressSummary: [
    {
      label: 'Completed credits',
      value: '54',
      note: 'Credits already satisfied toward the current program path.',
    },
    {
      label: 'Required remaining',
      value: '42',
      note: 'Core and program requirements still needed for completion.',
    },
    {
      label: 'Elective remaining',
      value: '9',
      note: 'Flexible credits available for concentration or exploration.',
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
    'Degree progress',
    'Prerequisite readiness',
    'Schedule fit',
    'Instructor preference signal',
    'Work-study compatibility',
  ],
  educatorTools: [
    'Lesson planning support',
    'Pedagogy guidance',
    'Grading assistance',
    'Student communication drafting',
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
      'Course Registration',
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
    'Treat integration as a first-class product capability, not an afterthought',
    'Support bespoke applications alongside core platform modules',
    'Preserve shared identity, permissions, and context across module boundaries',
    'Exchange events, statuses, documents, and references through stable contracts',
    'Allow institutions to replace or add applications without rewriting the whole system',
  ],
  integrationTypes: [
    'Identity and SSO',
    'Data synchronization',
    'Workflow and event triggers',
    'Document and transcript exchange',
    'Embedded experiences and deep links',
    'Analytics and reporting feeds',
  ],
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
    'Instructor availability',
    'Institutional calendar',
    'Meeting pattern rules',
    'Program sequencing and prerequisites',
    'Enrollment demand and capacity caps',
  ],
  locationTypes: ['Main campus', 'Satellite campus', 'Virtual room', 'Lab facility', 'Partner site'],
  calendarDimensions: ['Term dates', 'Holiday closures', 'Add/drop windows', 'Exam periods', 'Census deadlines'],
}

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
        pointOfViews: ['applicant'],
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
        pointOfViews: ['new-student', 'returning-student', 'registrar'],
        experience: {
          surface: 'Transaction workspace',
          interactionModel: 'Registration grid, policy checks, and confirmation flows',
          intent: 'Coordinate learner enrollment actions with institutional constraints and eligibility rules.',
        },
        schedulingContext: {
          emphasis: 'Student enrollment must align with the scheduled supply of sections, seats, time slots, and locations.',
        },
        children: ['Course registration', 'Waitlist actions', 'Enrollment verification'],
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
        children: ['Success coaching', 'Disability access', 'Emergency support'],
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
        children: ['Scheduling', 'Facilities', 'Budget operations'],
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
    summary: 'Learner-facing dashboard, course access, records, and financial services.',
    status: 'Planned',
  },
  {
    title: 'Institution Portal',
    summary: 'Governance layer for staff, faculty, program administration, and reporting.',
    status: 'Planned',
  },
  {
    title: 'Nested Subprojects',
    summary: 'Future child modules can be attached under Student or Institution without breaking the shell.',
    status: 'Scaffolded',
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
