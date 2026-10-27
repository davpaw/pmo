
import { MARKETCIRCLE_CAMPAIGN_DEFAULTS } from './integrations/marketcircle-client.js'

export const NUMBER_FORMAT = new Intl.NumberFormat('en-US')
export const SIMULATION_RUN_FORMATTER = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})
export const RECRUITING_DEFAULT_WORKBENCH = {
  campaignPeriod: 'next_semester',
  populationType: 'prospects',
  subdivisionMode: 'geography',
  meetingMode: 'mixed',
  sourceMix: 'blended',
  genderFilter: 'all',
  minGpa: 3.5,
  residencyFilter: 'all',
  legacyFilter: 'include',
  siblingFilter: 'include',
  mapAggregation: 'metro_area',
  selectedMapRegion: 'new-york-city',
  academicFit: 34,
  yieldLikelihood: 21,
  needAidFit: 16,
  geography: 11,
  legacyAffinity: 9,
  channelReadiness: 9,
  ...MARKETCIRCLE_CAMPAIGN_DEFAULTS,
  mapQuery: 'Show me on the map where all my male prospects are who have greater than a 3.5 GPA.',
  workflowPrompt: 'For next semester, score inbound inquiry prospects for nursing, split them by geography, assign high-fit students to recruiters, hand nearby legacies to alumni interviewers, offer virtual meetings first when travel is weak, and create SMS follow-up for anyone without an appointment.',
}
export const RECRUITING_PERIOD_CONFIG = {
  current_class: { label: 'Current class', suspectBase: 1680, prospectBase: 540, travelBias: 0.38 },
  next_semester: { label: 'Next semester', suspectBase: 3240, prospectBase: 980, travelBias: 0.54 },
  next_year: { label: 'Next academic year', suspectBase: 5480, prospectBase: 1240, travelBias: 0.66 },
  custom_period: { label: 'Academic-calendar custom period', suspectBase: 2120, prospectBase: 760, travelBias: 0.49 },
}
export const RECRUITING_SUBDIVISION_CONFIG = {
  program: { label: 'Campus or program interest', slices: 4, recruiterBias: 0.58, alumniBias: 0.18 },
  geography: { label: 'Geography and travel radius', slices: 6, recruiterBias: 0.46, alumniBias: 0.34 },
  score_band: { label: 'Prospect score band', slices: 5, recruiterBias: 0.52, alumniBias: 0.12 },
  affinity: { label: 'Aid sensitivity or legacy signal', slices: 4, recruiterBias: 0.41, alumniBias: 0.29 },
  modality: { label: 'Channel preference: virtual or in-person', slices: 3, recruiterBias: 0.28, alumniBias: 0.16 },
}
export const RECRUITING_MEETING_MODE_CONFIG = {
  virtual: { label: 'Virtual-first', travelShare: 0.18, virtualShare: 0.82 },
  mixed: { label: 'Mixed', travelShare: 0.44, virtualShare: 0.56 },
  in_person: { label: 'In-person-first', travelShare: 0.74, virtualShare: 0.26 },
}
export const RECRUITING_SOURCE_CONFIG = {
  blended: { label: 'Blended sources', volumeBias: 1, qualityBias: 1, complexityBias: 1 },
  paid: { label: 'Paid source data', volumeBias: 1.18, qualityBias: 0.88, complexityBias: 1.24 },
  inbound: { label: 'Inbound interest', volumeBias: 0.82, qualityBias: 1.12, complexityBias: 0.84 },
  interaction: { label: 'Past interactions', volumeBias: 0.68, qualityBias: 1.08, complexityBias: 0.92 },
  relationship: { label: 'Relationship intelligence', volumeBias: 0.44, qualityBias: 1.18, complexityBias: 0.72 },
}
export const CAMPUS_VISUALIZER_BASE = {
  schoolName: 'University of Pittsburgh',
  mainCampusName: 'Oakland',
  branchLabel: 'Pennsylvania branch campuses',
  defaultQuery: 'Show me where Joe Smith is on campus',
  views: [
    { value: 'country', label: 'Country' },
    { value: 'state', label: 'State' },
    { value: 'radius', label: 'Campus radius' },
    { value: 'campus', label: 'On campus' },
  ],
  queryModes: [
    { value: 'text', label: 'Text' },
    { value: 'voice', label: 'Voice' },
    { value: 'direct', label: 'Direct UI' },
  ],
  cohorts: [
    { value: 'all', label: 'All active cohorts' },
    { value: 'prospects', label: 'Prospects with offers' },
    { value: 'students', label: 'Current students' },
    { value: 'international', label: 'International students' },
  ],
  zones: {
    campus: [
      { label: 'Oakland Core', style: 'north', buildings: ['Hillman Library', 'Cathedral of Learning'] },
      { label: 'Academic District', style: 'science', buildings: ['Sennott Square', 'Posvar Hall'] },
      { label: 'South Oakland', style: 'student', buildings: ['Student Union', 'Petersen Event Center'] },
      { label: 'Oakland East', style: 'research', buildings: ['Biomedical Science Tower', 'Pitt Research Center'] },
      { label: 'West Oakland', style: 'living', buildings: ['Residence Hall', 'Oakland Commons'] },
    ],
    radius: [
      { label: '0-5mi', style: 'near' },
      { label: '5-10mi', style: 'mid' },
      { label: '10-25mi', style: 'out' },
      { label: '25+mi', style: 'far' },
    ],
    state: [
      { label: 'Oakland, PA', style: 'cali' },
      { label: 'Johnstown', style: 'texas' },
      { label: 'Greensburg', style: 'florida' },
      { label: 'Bradford', style: 'ny' },
      { label: 'Erie', style: 'us' },
      { label: 'Harrisburg', style: 'uk' },
    ],
    country: [
      { label: 'United States', style: 'us' },
      { label: 'Pennsylvania', style: 'ca' },
      { label: 'Ohio', style: 'uk' },
      { label: 'Maryland', style: 'in' },
    ],
  },
}

export const CAMPUS_SCHOOL_PRESETS = {
  pitt: {
    label: 'University of Pittsburgh',
    schoolName: 'University of Pittsburgh',
    mainCampusName: 'Oakland',
    branchLabel: 'Pennsylvania branch campuses',
    defaultQuery: 'Show me where Joe Smith is on campus',
    presets: [
      'Show me where Joe Smith is on the University of Pittsburgh Oakland campus',
      'Show me all Pitt prospects who have offers that haven\'t accepted',
      'Where are the international students within 10 miles of the Oakland campus?',
      'Show me all admitted students in Pennsylvania branch campuses',
    ],
      people: [
      { name: 'Joe Smith', location: 'Hillman Library', zone: 'Oakland Core', status: 'On campus', x: 68, y: 30 },
      { name: 'Ava Patel', location: 'Admissions Center', zone: 'Oakland West', status: 'Offer pending', x: 38, y: 28 },
      { name: 'Malik Rivers', location: 'Student Union', zone: 'South Oakland', status: 'Offer pending', x: 52, y: 62 },
      { name: 'Elena Gomez', location: 'Sennott Square', zone: 'Academic District', status: 'Registered student', x: 75, y: 64 },
      { name: 'Shreya Chen', location: 'Posvar Hall', zone: 'Oakland East', status: 'International student', x: 82, y: 48 },
    ],
    incidents: [
      {
        id: 'incident-1',
        title: 'Access control alert',
        type: 'Security',
        location: 'Hillman Library',
        x: 66,
        y: 32,
        severity: 'medium',
        summary: 'A door sensor reported an unauthorized access attempt near Hillman Library after hours.',
        status: 'Active investigation',
        jira: {
          issueKey: 'PITT-1042',
          project: 'Campus Safety',
          summary: 'Access control alert at Hillman Library',
          status: 'In Progress',
          assignee: 'Renee Price',
          reporter: 'Alex Morgan',
          priority: 'High',
          lastUpdated: '9:28 PM',
          syncStatus: 'Synced to Jira',
          linkedTickets: ['PITT-1041', 'SEC-921'],
        },
        dispatch: {
          status: 'Unit deployed',
          owner: 'Campus police unit 4',
          eta: '6 min',
        },
        comms: ['Security desk notified', 'Library staff SMS sent', 'Patrol dispatched to east entrance'],
        people: ['Jordan Lee • Campus police', 'Alex Morgan • Library supervisor', 'Joe Smith • Person of interest'],
        actions: [
          { label: 'Dispatch', owner: 'Campus police', status: 'Completed' },
          { label: 'Notify', owner: 'Library staff', status: 'Completed' },
          { label: 'Document', owner: 'Security lead', status: 'In progress' },
        ],
        timeline: [
          { phase: 'Alert triggered', time: '9:14 PM', status: 'Completed' },
          { phase: 'Verified entry anomaly', time: '9:17 PM', status: 'Completed' },
          { phase: 'Patrol response', time: '9:21 PM', status: 'In progress' },
          { phase: 'Case review', time: 'Pending', status: 'Queued' },
        ],
      },
      {
        id: 'incident-2',
        title: 'Suspicious package',
        type: 'Safety',
        location: 'Student Union',
        x: 50,
        y: 60,
        severity: 'high',
        summary: 'A suspicious unattended package was identified near the Student Union entry and isolated by campus safety.',
        status: 'Containment in progress',
        jira: {
          issueKey: 'PITT-1184',
          project: 'Campus Safety',
          summary: 'Suspicious package at Student Union',
          status: 'Awaiting screening',
          assignee: 'Renee Price',
          reporter: 'Dana Ortiz',
          priority: 'Critical',
          lastUpdated: '10:13 AM',
          syncStatus: 'Synced to Jira',
          linkedTickets: ['PITT-1183', 'OPS-778'],
        },
        dispatch: {
          status: 'Containment team active',
          owner: 'Campus safety unit',
          eta: '3 min',
        },
        comms: ['Campus safety alert issued', 'Evacuation recommendation for adjacent lobby', 'Building manager notified'],
        people: ['Malik Rivers • Student at entry', 'Dana Ortiz • Student union manager', 'Renee Price • Security lead'],
        actions: [
          { label: 'Contain', owner: 'Safety team', status: 'Completed' },
          { label: 'Notify', owner: 'Student union staff', status: 'Completed' },
          { label: 'Escalate', owner: 'Security lead', status: 'In progress' },
        ],
        timeline: [
          { phase: 'Package identified', time: '10:02 AM', status: 'Completed' },
          { phase: 'Area secured', time: '10:05 AM', status: 'Completed' },
          { phase: 'Explosive screening check', time: '10:10 AM', status: 'In progress' },
          { phase: 'Resolution review', time: 'Pending', status: 'Queued' },
        ],
      },
      {
        id: 'incident-3',
        title: 'Medical response',
        type: 'Health',
        location: 'Posvar Hall',
        x: 82,
        y: 48,
        severity: 'low',
        summary: 'A student reported dizziness in the lobby and was triaged by campus health services.',
        status: 'Resolved and monitored',
        jira: {
          issueKey: 'PITT-981',
          project: 'Student Health',
          summary: 'Medical response at Posvar Hall',
          status: 'Resolved',
          assignee: 'Dr. Wilson',
          reporter: 'Tariq Shah',
          priority: 'Low',
          lastUpdated: '9:02 AM',
          syncStatus: 'Synced to Jira',
          linkedTickets: ['PITT-980'],
        },
        dispatch: {
          status: 'EMS cleared',
          owner: 'Campus health responder',
          eta: 'Completed',
        },
        comms: ['EMS notified', 'Student support SMS sent', 'Residence coordinator updated'],
        people: ['Shreya Chen • Student', 'Dr. Wilson • Campus health', 'Tariq Shah • Building monitor'],
        actions: [
          { label: 'Assess', owner: 'Health services', status: 'Completed' },
          { label: 'Notify', owner: 'Residence coordinator', status: 'Completed' },
          { label: 'Document', owner: 'Case manager', status: 'Completed' },
        ],
        timeline: [
          { phase: 'Symptom reported', time: '8:40 AM', status: 'Completed' },
          { phase: 'Assessment and treatment', time: '8:44 AM', status: 'Completed' },
          { phase: 'Parent notified', time: '8:48 AM', status: 'Completed' },
          { phase: 'Follow-up check', time: '2:00 PM', status: 'Queued' },
        ],
      },
      {
        id: 'incident-4',
        title: 'Vehicle checkpoint',
        type: 'Traffic',
        location: 'Oakland East',
        x: 74,
        y: 68,
        severity: 'medium',
        summary: 'Traffic enforcement flagged an unregistered vehicle entering a restricted service lane near Oakland East.',
        status: 'Checkpoint active',
        jira: {
          issueKey: 'PITT-1107',
          project: 'Parking & Access',
          summary: 'Restricted lane vehicle checkpoint',
          status: 'Monitoring',
          assignee: 'Omar Flores',
          reporter: 'Alicia Green',
          priority: 'Medium',
          lastUpdated: '7:27 AM',
          syncStatus: 'Synced to Jira',
          linkedTickets: ['PITT-1106', 'PRK-664'],
        },
        dispatch: {
          status: 'Traffic unit assigned',
          owner: 'Parking enforcement',
          eta: '12 min',
        },
        comms: ['Parking office informed', 'Security patrol rerouted', 'Vehicle owner contacted'],
        people: ['Alicia Green • Parking services', 'Omar Flores • Security officer', 'Marcus Hill • Driver'],
        actions: [
          { label: 'Stop', owner: 'Traffic unit', status: 'Completed' },
          { label: 'Notify', owner: 'Parking services', status: 'Completed' },
          { label: 'Clear', owner: 'Security officer', status: 'In progress' },
        ],
        timeline: [
          { phase: 'Vehicle flagged', time: '7:15 AM', status: 'Completed' },
          { phase: 'Checkpoint established', time: '7:18 AM', status: 'Completed' },
          { phase: 'Driver contact', time: '7:22 AM', status: 'In progress' },
          { phase: 'Closure review', time: 'Pending', status: 'Queued' },
        ],
      },
    ],
    groupResults: [
      { name: 'Ava Patel', cohort: 'Offer pending', location: 'Admissions Center' },
      { name: 'Malik Rivers', cohort: 'Offer pending', location: 'Student Union' },
      { name: 'Sofia Nguyen', cohort: 'Offer pending', location: 'Pittsburgh campus hub' },
      { name: 'Darius Cole', cohort: 'Offer pending', location: 'Academic District' },
      { name: 'Leah Moore', cohort: 'Offer pending', location: 'Oakland East' },
    ],
    zones: {
      campus: [
        { label: 'Oakland Core', style: 'north', buildings: ['Hillman Library', 'Cathedral of Learning'] },
        { label: 'Academic District', style: 'science', buildings: ['Sennott Square', 'Posvar Hall'] },
        { label: 'South Oakland', style: 'student', buildings: ['Student Union', 'Petersen Event Center'] },
        { label: 'Oakland East', style: 'research', buildings: ['Biomedical Science Tower', 'Pitt Research Center'] },
        { label: 'West Oakland', style: 'living', buildings: ['Residence Hall', 'Oakland Commons'] },
      ],
      radius: [
        { label: '0-5mi', style: 'near' },
        { label: '5-10mi', style: 'mid' },
        { label: '10-25mi', style: 'out' },
        { label: '25+mi', style: 'far' },
      ],
      state: [
        { label: 'Oakland, PA', style: 'cali' },
        { label: 'Johnstown', style: 'texas' },
        { label: 'Greensburg', style: 'florida' },
        { label: 'Bradford', style: 'ny' },
        { label: 'Erie', style: 'us' },
        { label: 'Harrisburg', style: 'uk' },
      ],
      country: [
        { label: 'United States', style: 'us' },
        { label: 'Pennsylvania', style: 'ca' },
        { label: 'Ohio', style: 'uk' },
        { label: 'Maryland', style: 'in' },
      ],
    },
  },
  michigan: {
    label: 'University of Michigan',
    schoolName: 'University of Michigan',
    mainCampusName: 'Ann Arbor',
    branchLabel: 'Regional campuses',
    defaultQuery: 'Show me where Alex Lee is on campus',
    presets: [
      'Show me where Alex Lee is on the University of Michigan Ann Arbor campus',
      'Show me which Michigan applicants have pending offers',
      'Where are the international students around Ann Arbor?',
      'Show me admitted students across Michigan campuses',
    ],
    people: [
      { name: 'Alex Lee', location: 'Hatcher Library', zone: 'Central Campus', status: 'On campus', x: 58, y: 38 },
      { name: 'Priya Shah', location: 'North Hall', zone: 'North Campus', status: 'Offer pending', x: 72, y: 28 },
      { name: 'Noah Kim', location: 'Michigan Union', zone: 'South Campus', status: 'Offer pending', x: 46, y: 62 },
      { name: 'Leila Hassan', location: 'Engineering Center', zone: 'North Campus', status: 'Registered student', x: 78, y: 52 },
      { name: 'Mateo Silva', location: 'Ross School', zone: 'Central Campus', status: 'International student', x: 62, y: 52 },
    ],
    groupResults: [
      { name: 'Priya Shah', cohort: 'Offer pending', location: 'North Hall' },
      { name: 'Noah Kim', cohort: 'Offer pending', location: 'Michigan Union' },
      { name: 'Mia Torres', cohort: 'Offer pending', location: 'Central Campus' },
      { name: 'Ezra Jones', cohort: 'Offer pending', location: 'Engineering Center' },
      { name: 'Amina Yusuf', cohort: 'Offer pending', location: 'South Campus' },
    ],
    zones: {
      campus: [
        { label: 'Central Campus', style: 'north', buildings: ['Hatcher Library', 'Angell Hall'] },
        { label: 'North Campus', style: 'science', buildings: ['Engineering Center', 'School of Music'] },
        { label: 'South Campus', style: 'student', buildings: ['Michigan Union', 'Medical Center'] },
        { label: 'East Campus', style: 'research', buildings: ['Research Labs', 'North Hall'] },
        { label: 'West Campus', style: 'living', buildings: ['Residence Hall', 'Northwood'] },
      ],
      radius: [
        { label: '0-5mi', style: 'near' },
        { label: '5-10mi', style: 'mid' },
        { label: '10-20mi', style: 'out' },
        { label: '20+mi', style: 'far' },
      ],
      state: [
        { label: 'Ann Arbor, MI', style: 'cali' },
        { label: 'Detroit', style: 'texas' },
        { label: 'Flint', style: 'florida' },
        { label: 'Grand Rapids', style: 'ny' },
        { label: 'Kalamazoo', style: 'us' },
        { label: 'Lansing', style: 'uk' },
      ],
      country: [
        { label: 'United States', style: 'us' },
        { label: 'Michigan', style: 'ca' },
        { label: 'Illinois', style: 'uk' },
        { label: 'Ohio', style: 'in' },
      ],
    },
  },
  pennState: {
    label: 'Penn State',
    schoolName: 'Penn State University',
    mainCampusName: 'University Park',
    branchLabel: 'Commonwealth campuses',
    defaultQuery: 'Show me where Sam Brooks is on campus',
    presets: [
      'Show me where Sam Brooks is on the Penn State University Park campus',
      'Show me all Penn State offers that have not accepted',
      'Which students are within 10 miles of University Park?',
      'Show me admitted students across Penn State campuses',
    ],
    people: [
      { name: 'Sam Brooks', location: 'Pattee Library', zone: 'University Park', status: 'On campus', x: 57, y: 34 },
      { name: 'Olivia Kent', location: 'Hammond Building', zone: 'Academic Core', status: 'Offer pending', x: 42, y: 26 },
      { name: 'Daniel Park', location: 'Bryce Jordan Center', zone: 'South District', status: 'Offer pending', x: 50, y: 60 },
      { name: 'Nadia Ali', location: 'Engineering Unit', zone: 'Academic Core', status: 'Registered student', x: 72, y: 52 },
      { name: 'Marcus Diaz', location: 'Hub Building', zone: 'North District', status: 'International student', x: 80, y: 46 },
    ],
    groupResults: [
      { name: 'Olivia Kent', cohort: 'Offer pending', location: 'Hammond Building' },
      { name: 'Daniel Park', cohort: 'Offer pending', location: 'Bryce Jordan Center' },
      { name: 'Carmen Ruiz', cohort: 'Offer pending', location: 'Academic Core' },
      { name: 'Jacob Lee', cohort: 'Offer pending', location: 'Engineering Unit' },
      { name: 'Rina Patel', cohort: 'Offer pending', location: 'North District' },
    ],
    zones: {
      campus: [
        { label: 'Academic Core', style: 'north', buildings: ['Pattee Library', 'Hammond Building'] },
        { label: 'North District', style: 'science', buildings: ['Engineering Unit', 'Innovation Hub'] },
        { label: 'South District', style: 'student', buildings: ['Bryce Jordan Center', 'Student Union'] },
        { label: 'Research Row', style: 'research', buildings: ['Research Labs', 'Agronomy'] },
        { label: 'Residence Zone', style: 'living', buildings: ['East Halls', 'Pollock Commons'] },
      ],
      radius: [
        { label: '0-5mi', style: 'near' },
        { label: '5-10mi', style: 'mid' },
        { label: '10-20mi', style: 'out' },
        { label: '20+mi', style: 'far' },
      ],
      state: [
        { label: 'University Park, PA', style: 'cali' },
        { label: 'Abington', style: 'texas' },
        { label: 'Altoona', style: 'florida' },
        { label: 'Harrisburg', style: 'ny' },
        { label: 'Erie', style: 'us' },
        { label: 'Behrend', style: 'uk' },
      ],
      country: [
        { label: 'United States', style: 'us' },
        { label: 'Pennsylvania', style: 'ca' },
        { label: 'New York', style: 'uk' },
        { label: 'Ohio', style: 'in' },
      ],
    },
  },
}

export const getCampusVisualizerModel = (campusKey = 'pitt', customConfig = {}) => {
  const schoolConfig = CAMPUS_SCHOOL_PRESETS[campusKey] || CAMPUS_SCHOOL_PRESETS.pitt
  const config = { ...CAMPUS_VISUALIZER_BASE, ...schoolConfig, ...customConfig }

  return {
    ...config,
    presets: customConfig.presets || schoolConfig.presets || CAMPUS_VISUALIZER_BASE.presets,
    people: customConfig.people || schoolConfig.people || CAMPUS_VISUALIZER_BASE.people,
    groupResults: customConfig.groupResults || schoolConfig.groupResults || CAMPUS_VISUALIZER_BASE.groupResults,
    zones: {
      ...CAMPUS_VISUALIZER_BASE.zones,
      ...(schoolConfig.zones || {}),
      ...(customConfig.zones || {}),
    },
  }
}

export const campusMapSetupConfig = typeof window !== 'undefined' && window.HIGHERED_CAMPUS_CONFIG
  ? window.HIGHERED_CAMPUS_CONFIG
  : {}

export const buildCampusIncidentJiraMetadata = (incident = {}) => {
  const jira = incident.jira || {}
  const dispatch = incident.dispatch || {}

  return {
    issueKey: jira.issueKey || `PITT-${String(incident.id || 'INC').replace(/[^0-9]/g, '') || '0001'}`,
    project: jira.project || 'Campus Safety',
    summary: jira.summary || incident.title || 'Campus incident',
    status: jira.status || incident.status || 'Open',
    assignee: jira.assignee || 'Security desk',
    reporter: jira.reporter || 'Campus operations',
    priority: jira.priority || incident.severity || 'medium',
    lastUpdated: jira.lastUpdated || 'just now',
    dispatchStatus: dispatch.status || 'Queued',
    dispatchOwner: dispatch.owner || 'Dispatch team',
    dispatchEta: dispatch.eta || 'Pending',
    syncStatus: jira.syncStatus || 'Synced to Jira',
    linkedTickets: Array.isArray(jira.linkedTickets) ? jira.linkedTickets : [],
  }
}

export const CAMPUS_VISUALIZER_MODEL = getCampusVisualizerModel('pitt', campusMapSetupConfig)
export const CAMPUS_MAP_DEFAULTS = {
  viewMode: 'campus',
  queryMode: 'text',
  cohort: 'all',
  campusKey: 'pitt',
  selectedIncidentId: null,
  incidentSeverity: 'all',
  queryText: CAMPUS_VISUALIZER_MODEL.defaultQuery || 'Show me where Joe Smith is on campus',
  lastJiraSyncByIncident: {},
}
export const readCampusMapState = () => {
  const stored = window.localStorage.getItem('highered-campus-map-state')

  if (!stored) {
    return { ...CAMPUS_MAP_DEFAULTS }
  }

  try {
    return { ...CAMPUS_MAP_DEFAULTS, ...JSON.parse(stored) }
  } catch {
    return { ...CAMPUS_MAP_DEFAULTS }
  }
}
export let campusMapState = readCampusMapState()

export const saveCampusMapState = (nextState = campusMapState) => {
  campusMapState = nextState
  window.localStorage.setItem('highered-campus-map-state', JSON.stringify(nextState))
}
export const RECRUITING_RESIDENCY_CONFIG = {
  all: { label: 'All residency groups', share: 1, travelBias: 1 },
  local: { label: 'Local', share: 0.24, travelBias: 0.52 },
  in_state: { label: 'In-state', share: 0.52, travelBias: 0.74 },
  out_of_state: { label: 'Out-of-state', share: 0.34, travelBias: 1.18 },
  international: { label: 'International', share: 0.14, travelBias: 1.36 },
}
export const LIFECYCLE_JOURNEY_CONFIG = {
  admissions: {
    label: 'Admissions',
    stageIds: ['apply', 'recruit', 'admissions_workflow', 'institution_decision'],
    route: 'student/admissions',
  },
  enrollment: {
    label: 'Enrollment',
    stageIds: ['student_decision', 'acknowledge', 'enroll', 'enrollment_workflow'],
    route: 'student/enrollment',
  },
  registration: {
    label: 'Registration',
    stageIds: ['register', 'registration_workflow', 'student_status'],
    route: 'student/registration',
  },
  student_lifecycle: {
    label: 'Student lifecycle',
    stageIds: [
      'apply',
      'recruit',
      'admissions_workflow',
      'institution_decision',
      'student_decision',
      'acknowledge',
      'enroll',
      'enrollment_workflow',
      'register',
      'registration_workflow',
      'student_status',
    ],
  },
}
