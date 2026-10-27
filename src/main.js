import './tokens.css'
import './style.css'
import { GLOBAL_THEME_IDS, GLOBAL_THEME_STORAGE_KEY } from '@highered/shared-personalization'
import {
  applyStudentOverride,
  respondToWaitlistOffer,
  selectRegistrationPlan,
  startStateSyncIfConfigured,
  subscribe as subscribeDemoState,
} from '@highered/demo-state'
import { html, raw, toHtml } from '@highered/shared-ui'
import { bindDemoControls, renderDemoControls } from './demo-controls.js'
import { landingViewFor } from '@highered/intent-experience'
import { bindIntentInbox, renderIntentInbox } from './intent-inbox-view.js'
import { bindModuleScreenMockups, renderModuleScreenMockups } from './module-screen-mockups.js'
import { normalizeCatalogMarketplaceState, renderCatalogMarketplace } from './catalog-marketplace.js'
import { discoverCatalogKnowledge, getQueryCatalogRuntimeConfig, searchCatalogKnowledge } from './services/query-catalog-service.js'
import { bindFinanceStudio, renderFinanceStudio } from './finance-studio.js'
import { bindRecruitmentFunnel, renderRecruitmentFunnel } from './recruitment-funnel.js'
import { bindAcceptanceStudio, renderAcceptanceStudio } from './enrollment-acceptance-studio.js'
import { bindRecruitmentGeoStudio, renderRecruitmentGeoStudio } from './recruitment-geo-studio.js'
import { bindApplicationStatusCohorts, renderApplicationStatusCohorts } from './application-status-cohorts.js'
import { bindHousingMatchStudio, renderHousingMatchStudio } from './housing-match-studio.js'
import { bindHousingArrivalStudio, renderHousingArrivalStudio } from './housing-arrival-studio.js'
import { bindHousingNotificationDesigner, renderHousingNotificationDesigner } from './housing-notification-designer.js'
import { bindDiningPlanStudio, renderDiningPlanStudio } from './dining-plan-studio.js'
import { bindDiningOperationsStudio, renderDiningOperationsStudio } from './dining-operations-studio.js'
import {
  appendGradebookAuditEntry as appendGradebookAuditEntryController,
  getGradebookFinalizeValidation as getGradebookFinalizeValidationController,
  hasGradebookEditAccess as hasGradebookEditAccessController,
  mergeGradebookRows as mergeGradebookRowsController,
  normalizeGradebookState as normalizeGradebookStateController,
  parseDelimitedGradeRows as parseDelimitedGradeRowsController,
  parseOcrGradeRows as parseOcrGradeRowsController,
  readFileAsText as readFileAsTextController,
  renderGradebookAdvancedTools as renderGradebookAdvancedToolsView,
  runOcrForFile as runOcrForFileController,
  serializeGradebookCsv as serializeGradebookCsvExport,
} from './gradebook-controller.js'
import {
  GRADEBOOK_SOURCE_OPTIONS,
  GRADE_ENTRY_METHODS,
  applyDefaultGradeWithExceptions,
  buildCurvePreview,
  buildDemoGradeSourceRows,
  buildGradeCompletionMessage,
  buildRelativeUnderstandingIndex,
  normalizeGradebookSourceName,
  parseVoiceGradeResponses,
} from './gradebook-demo.js'
import {
  buildMockCalendarIcsDownload,
  buildMockCalendarSyncOutcome,
  buildMockScheduleSubmissionTrace,
  buildMockScheduleDecision,
  buildMockStudentScheduleOptions,
  buildAIRouterTurnModel,
} from './integrations/ai-router-client.js'
import {
  MARKETCIRCLE_CAMPAIGN_DEFAULTS,
  buildMarketCircleCampaignDraftModel,
  MARKETCIRCLE_CAMPAIGN_WIZARD_STEPS,
  MARKETCIRCLE_COMMAND_TEMPLATES,
  MARKETCIRCLE_WORKFLOW_TEMPLATES,
  buildMarketCircleCampaignDashboardModel,
  buildMarketCircleCampaignPlanModel,
  buildMarketCircleCampaignWizardDefaults,
} from './integrations/marketcircle-client.js'
import { buildLogMapCohortViewModel } from './integrations/logmap-client.js'
import { checkAttachments, loadOrder } from './contracts/module-attachment.js'
import { syncCampusIncidentToJira } from './integrations/jira-client.js'
import {
  createIMBaselineInterview,
  resumeIMBaselineInterview,
} from './integrations/im-interview-script.js'
import {
  applyAidDecisionToStudentRecord,
  getSystemEmailRuntimeConfig,
} from './integrations/system-email-client.js'
import {
  getFAProviderRuntimeConfig,
  buildInstitutionalAidSchedulerPlan,
} from './integrations/fa-provider-client.js'
import {
  exportSEIMEvent,
  getSEIMRuntimeConfig,
} from './integrations/seim-client.js'
import {
  getKubernetesStatusSummary,
  getKubernetesRuntimeConfig,
} from './integrations/kubernetes-client.js'
import {
  academicsWorkspaceModel,
  aiInteractionModel,
  admissionsWorkspaceModel,
  awardTypes,
  courseCatalogModel,
  coreObjectModels,
  dormWorkspaceModel,
  educatorSupportModel,
  enrollmentWorkspaceModel,
  financeModel,
  financeWorkspaceModel,
  foodPlanWorkspaceModel,
  friendCourseSharingModel,
  friendCourseSharingChannelModel,
  globalPlatformModel,
  integrationModel,
  institutionDomainModel,
  institutionalStrategyModel,
  operationsWorkspaceModel,
  organizationTopology,
  parkingWorkspaceModel,
  peopleWorkspaceModel,
  pointOfViewCatalog,
  platformModuleCatalog,
  portalThemes,
  privacyComplianceModel,
  programsWorkspaceModel,
  modulePackageRegistry,
  projectRoadmap,
  recruitingWorkspaceModel,
  registrationWorkspaceModel,
  rulesEngineModel,
  roleProfiles,
  recordsWorkspaceModel,
  safetyWorkspaceModel,
  sampleUsers,
  sampleUser,
  schedulingModel,
  serviceModel,
  sharedUiConcepts,
  advisingModel,
  architectureContractModel,
  securityPolicies,
  segregationCheck,
  lifecycleWorkflowModel,
  studentDomainModel,
  studentHealthWorkspaceModel,
  studentIdWorkspaceModel,
  supportWorkspaceModel,
  getVisibleProjectTree,
} from './portal-data.js'

const app = document.querySelector('#app')
const root = document.documentElement
const STORAGE_KEYS = {
  theme: 'highered-theme',
  customTheme: 'highered-custom-theme',
  scenario: 'highered-scenario',
  schedulePreferences: 'highered-schedule-preferences',
  scheduleEdits: 'highered-schedule-edits',
  catalogWorkbench: 'highered-catalog-workbench',
  recruitingWorkbench: 'highered-recruiting-workbench',
  lifecycleSimulations: 'highered-lifecycle-simulations',
  grades: 'highered-grades-state',
  friendShare: 'highered-friend-share-state',
  friendShareLog: 'highered-friend-share-log',
  friendAi: 'highered-friend-ai-state',
  studentPortal: 'highered-student-portal-state',
  financialAidWorkPortal: 'highered-financial-aid-work-portal-state',
  studentAidDiscovery: 'highered-student-aid-discovery-state',
  systemEmailInbox: 'highered-system-email-inbox-state',
}
const TIME_WINDOW_OPTIONS = ['8:00 AM', '9:00 AM', '9:30 AM', '10:00 AM', '10:30 AM', '11:00 AM', '12:00 PM', '1:30 PM', '5:30 PM', '6:00 PM', '6:30 PM', '8:00 PM']
const GRADEBOOK_GRADE_OPTIONS = ['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'D-', 'F', 'P', 'NP', 'I']
const GRADEBOOK_POINTS = {
  A: 4.0,
  'A-': 3.7,
  'B+': 3.3,
  B: 3.0,
  'B-': 2.7,
  'C+': 2.3,
  C: 2.0,
  'C-': 1.7,
  'D+': 1.3,
  D: 1.0,
  'D-': 0.7,
  F: 0.0,
}
const STUDENT_PORTAL_LANGUAGE_OPTIONS = [
  { value: 'en', label: 'English' },
  { value: 'es', label: 'Espanol' },
  { value: 'zh', label: 'Mandarin' },
  { value: 'ar', label: 'Arabic' },
]
const STUDENT_PORTAL_CHANNEL_OPTIONS = [
  { value: 'in_app', label: 'In-app chat' },
  { value: 'sms', label: 'SMS follow-up' },
  { value: 'voice', label: 'Voice assistant' },
]
const STUDENT_PORTAL_TIME_CONTEXT_OPTIONS = [
  { value: 'class_transition', label: 'Between classes' },
  { value: 'workday', label: 'Workday commute' },
  { value: 'late_night', label: 'Late night planning' },
]
const STUDENT_PORTAL_CALENDAR_PHASE_OPTIONS = [
  { value: 'add_drop', label: 'Add/drop window' },
  { value: 'midterm', label: 'Midterm checkpoint' },
  { value: 'finals', label: 'Finals period' },
  { value: 'break', label: 'Break and prep' },
]
const STUDENT_PORTAL_SUPPORT_CONTEXT_OPTIONS = [
  { value: 'first_gen', label: 'First-generation learner' },
  { value: 'working_student', label: 'Working student' },
  { value: 'international', label: 'International student' },
  { value: 'caregiver', label: 'Caregiver responsibilities' },
  { value: 'commuter', label: 'Daily commuter' },
]
const STUDENT_PORTAL_LANGUAGE_COPY = {
  en: {
    greeting: 'How can I help you move forward today?',
    summaryLead: 'Here is your current success plan.',
    memoryPrefix: 'Remembered context',
    noMemory: 'No saved memory yet. Add recurring constraints so future answers start from your reality.',
    phaseDetected: 'Academic calendar auto-detected',
    riskLabel: 'Student success risk',
    escalationReady: 'Advisor escalation available',
    escalationQueued: 'Advisor escalation queued',
    memoryPlaceholder: 'No memory signals saved yet.',
    queueEscalation: 'Queue advisor escalation',
    clearEscalation: 'Clear escalation',
    escalatedLabel: 'Escalated',
    riskLevels: {
      stable: 'Stable',
      watch: 'Watch',
      'high-risk': 'High risk',
    },
    actions: {
      matchedQuestion: '{{action}} ({{route}}).',
      unmatchedQuestion: 'Route this question to the best matching student workflow and show one next action first.',
      phase_add_drop: 'Check class fit, seat availability, and add/drop deadlines before committing changes.',
      phase_midterm: 'Focus on progress checkpoints and tutoring escalation for any course below target performance.',
      phase_finals: 'Prioritize exam readiness, wellness windows, and high-impact assignment completion.',
      phase_break: 'Plan next-term schedule drafts, aid checklist prep, and advisor follow-up while demand is lower.',
      time_class_transition: 'Keep steps fast and mobile-first: one-tap actions, short summaries, immediate confirmations.',
      time_workday: 'Favor asynchronous actions, SMS nudges, and commute-safe check-ins.',
      time_late_night: 'Use calm, low-friction guidance with next-morning reminders and advisor escalation options.',
      status_holds: 'Resolve {{count}} active hold{{suffix}} before registration changes.',
      status_waitlist: 'Review waitlist offer decisions now.',
      status_waitlist_expiry: 'Offer expires in {{hours}} hour{{suffix}}.',
      status_tasks: 'Clear top {{count}} task{{suffix}} to avoid cascading deadlines.',
      support_working_student: 'Protect work shifts while building schedule options and prioritize flexible modalities.',
      support_international: 'Include visa, enrollment load, and support-office checkpoints in next actions.',
      support_caregiver: 'Bias to predictable schedules and pre-plan support handoffs for peak workload weeks.',
      support_commuter: 'Reduce same-day campus switching and highlight route-aware timing buffers.',
      support_first_gen: 'Expand plain-language guidance and explain policy terms before decision prompts.',
      trigger_holds: '{{count}} hold{{suffix}} can block progress-sensitive actions.',
      trigger_hold_high: 'High-severity hold needs same-day remediation.',
      trigger_open_tasks: '{{count}} open tasks create deadline pressure.',
      trigger_waitlist_expiry: 'Waitlist decision expires in {{hours}} hour{{suffix}}.',
      trigger_financial_aid: 'Financial aid follow-up may affect enrollment certainty.',
      escalation_high_1: 'Queue advisor outreach now.',
      escalation_high_2: 'Bundle holds, aid, and schedule blockers in one handoff note.',
      escalation_watch_1: 'Offer advisor escalation if student does not complete top action in 24 hours.',
      escalation_watch_2: 'Send channel-specific reminder with one next step.',
      escalation_stable_1: 'No escalation required now.',
      escalation_stable_2: 'Continue proactive reminders aligned to daypart and calendar phase.',
    },
  },
  es: {
    greeting: 'Como puedo ayudarte a avanzar hoy?',
    summaryLead: 'Aqui esta tu plan de exito actual.',
    memoryPrefix: 'Contexto recordado',
    noMemory: 'Aun no hay memoria guardada. Agrega restricciones para respuestas mas utiles.',
    phaseDetected: 'Calendario academico detectado automaticamente',
    riskLabel: 'Riesgo de exito estudiantil',
    escalationReady: 'Escalamiento a asesor disponible',
    escalationQueued: 'Escalamiento a asesor en cola',
    memoryPlaceholder: 'Aun no hay senales de memoria guardadas.',
    queueEscalation: 'Poner escalamiento a asesor en cola',
    clearEscalation: 'Limpiar escalamiento',
    escalatedLabel: 'Escalado',
    riskLevels: {
      stable: 'Estable',
      watch: 'En observacion',
      'high-risk': 'Riesgo alto',
    },
    actions: {
      matchedQuestion: '{{action}} ({{route}}).',
      unmatchedQuestion: 'Enruta esta pregunta al mejor flujo estudiantil y muestra una sola accion siguiente primero.',
      phase_add_drop: 'Revisa ajuste de clases, cupos y fechas limite de altas y bajas antes de confirmar cambios.',
      phase_midterm: 'Prioriza puntos de control academicos y tutoria para cursos bajo meta.',
      phase_finals: 'Prioriza preparacion de examenes, ventanas de bienestar y tareas de mayor impacto.',
      phase_break: 'Planea borradores de horario, preparacion de ayuda financiera y seguimiento con asesoria.',
      time_class_transition: 'Mantener pasos rapidos y moviles: acciones de un toque, resumen corto y confirmaciones inmediatas.',
      time_workday: 'Priorizar acciones asincronas, recordatorios por SMS y seguimientos seguros en traslado.',
      time_late_night: 'Usar guia tranquila y de baja friccion con recordatorios para la manana siguiente.',
      status_holds: 'Resuelve {{count}} bloqueo{{suffix}} activo{{suffix}} antes de cambiar la inscripcion.',
      status_waitlist: 'Revisa ahora las decisiones de oferta en lista de espera.',
      status_waitlist_expiry: 'La oferta vence en {{hours}} hora{{suffix}}.',
      status_tasks: 'Completa las {{count}} tarea{{suffix}} principales para evitar retrasos en cadena.',
      support_working_student: 'Protege tus turnos laborales al construir horarios y prioriza modalidades flexibles.',
      support_international: 'Incluye verificacion de visa, carga de inscripcion y apoyo de oficina internacional.',
      support_caregiver: 'Prioriza horarios predecibles y planifica relevos de apoyo en semanas de mayor carga.',
      support_commuter: 'Reduce cambios de campus en el mismo dia y muestra margenes de traslado.',
      support_first_gen: 'Amplia guias en lenguaje sencillo y explica politicas antes de decidir.',
      trigger_holds: '{{count}} bloqueo{{suffix}} puede frenar acciones criticas de progreso.',
      trigger_hold_high: 'Un bloqueo de severidad alta requiere remediacion hoy.',
      trigger_open_tasks: '{{count}} tareas abiertas aumentan presion por plazos.',
      trigger_waitlist_expiry: 'La decision de lista de espera vence en {{hours}} hora{{suffix}}.',
      trigger_financial_aid: 'El seguimiento de ayuda financiera puede afectar la certeza de inscripcion.',
      escalation_high_1: 'Activa contacto con asesoria ahora.',
      escalation_high_2: 'Agrupa bloqueos, ayuda y conflictos de horario en una sola nota de traspaso.',
      escalation_watch_1: 'Ofrece escalamiento si no completa la accion principal en 24 horas.',
      escalation_watch_2: 'Envia recordatorio por canal con un unico siguiente paso.',
      escalation_stable_1: 'No se requiere escalamiento por ahora.',
      escalation_stable_2: 'Mantener recordatorios proactivos segun momento del dia y calendario.',
    },
  },
  zh: {
    greeting: 'Ni hao, jin tian wo zenme bang ni qian jin?',
    summaryLead: 'Zhe shi ni dang qian de cheng gong jihua.',
    memoryPrefix: 'Yijilu de qingjing',
    noMemory: 'Hai mei you baocun jiyi. Qing tianjia changqi yue shu.',
    phaseDetected: 'Xueqi jieduan yijing zidong panduan',
    riskLabel: 'Xuesheng chenggong fengxian',
    escalationReady: 'Ke yishangbao gei guwen',
    escalationQueued: 'Yijing paifa gei guwen',
    memoryPlaceholder: 'Hai meiyou baocun de jiyi xinhao.',
    queueEscalation: 'Pai dui guwen shengji',
    clearEscalation: 'Qingchu shengji',
    escalatedLabel: 'Yishengji',
    riskLevels: {
      stable: 'Wending',
      watch: 'Guanzhu',
      'high-risk': 'Gao fengxian',
    },
    actions: {
      matchedQuestion: '{{action}} ({{route}}).',
      unmatchedQuestion: 'Ba wenti luyou dao zui heshi de xuesheng liucheng, xian gei yige xiayibu dongzuo.',
      phase_add_drop: 'Zai queren tiaozheng qian, xian jiancha kecheng pipei, minge he xuan tui ke jiezhiri.',
      phase_midterm: 'Zhuyao guanzhu jieduan jiancha he chengji didian kecheng de fudao shengji.',
      phase_finals: 'Youxian chuli kaoshi zhunbei, jiankang chuangkou he gaoyingxiang zuoye.',
      phase_break: 'Zai danya qi jihua xia yi xueqi kebiao, zhuzue qingdan he guwen genjin.',
      time_class_transition: 'Baochi kuaisu yidong duan tiyan: yi jidianji, duan zhaiyao, jishi queren.',
      time_workday: 'Youxian yibu thaozuo, SMS tixing he tongqin youhao genjin.',
      time_late_night: 'Shiyong pingwen, didi zu se de yindao, bing anpai ciri zaochen tixing.',
      status_holds: 'Zai xiugai xuan ke qian, xian jiejue {{count}} ge zaihuo xianzhi.',
      status_waitlist: 'Xianzai jiancha hou bu mingdan luyong jueding.',
      status_waitlist_expiry: 'Luyong jiang zai {{hours}} xiaoshi hou daoqi.',
      status_tasks: 'Xian wancheng qian {{count}} xiang renwu, bimian jiezhi lian suo yanchi.',
      support_working_student: 'Goujian kebiao shi baohu gongzuo shiduan, youxian linghuo xuexi moshi.',
      support_international: 'Ba qianzheng, xuanke xuefen he guoji zhichi jiandian jiaru xiayibu.',
      support_caregiver: 'Youxian anpai yucexing kebiao, bing zai gaofeng zhou yu xian zuo zhichi jiaojie.',
      support_commuter: 'Jianshao dangri kuaxiaoqu wangfan, qiangdiao tongqin huanchong shijian.',
      support_first_gen: 'Shiyong geng tongsu de shuoming, zai juece qian xianshi zhengce ciyi.',
      trigger_holds: '{{count}} ge xianzhi keneng zudang guanjian jinzhan thaozuo.',
      trigger_hold_high: 'Gaoyanzhong xianzhi xuyao dangtian chuli.',
      trigger_open_tasks: '{{count}} xiang weiwancheng renwu zai zengjia jiezhi yali.',
      trigger_waitlist_expiry: 'Hou bu juece jiang zai {{hours}} xiaoshi hou daoqi.',
      trigger_financial_aid: 'Zizhu genjin keneng yingxiang xuanke quedingxing.',
      escalation_high_1: 'Liji anpai guwen lianxi.',
      escalation_high_2: 'Jiang xianzhi, zizhu he kebiao zudang zhenghe wei yitiao jiaojie jilu.',
      escalation_watch_1: 'Ru 24 xiaoshi nei wei wancheng zhuyao thaozuo, tigong guwen shengji.',
      escalation_watch_2: 'An qudao fasong dan yibu tixing.',
      escalation_stable_1: 'Dangqian zanbu xuyao shengji.',
      escalation_stable_2: 'Jixu an zhouqi yu xueqi jieduan fasong zudong tixing.',
    },
  },
  ar: {
    greeting: 'Kayfa yumkinuni musaeadatak fi altaqadum alyawm?',
    summaryLead: 'Hadha hu khutatuk alhaliat lilnajah.',
    memoryPrefix: 'Alsiyaq almahfuz',
    noMemory: 'La tujad dhakira mahfuza baed. Adif qayudan mutakarira.',
    phaseDetected: 'Tama taqyim marhalat altaqwim alakadimi aaliyan',
    riskLabel: 'Mukhatir najah altalib',
    escalationReady: 'Tasaeid almustashar mutah',
    escalationQueued: 'Tam ersal altas eid lilmustashar',
    memoryPlaceholder: 'La tujad isharat dhakira mahfuza baed.',
    queueEscalation: 'Idafat tas eid almustashar',
    clearEscalation: 'Masah altas eid',
    escalatedLabel: 'Tama altas eid',
    riskLevels: {
      stable: 'Mustaqir',
      watch: 'Muraqaba',
      'high-risk': 'Mukhatara aaliya',
    },
    actions: {
      matchedQuestion: '{{action}} ({{route}}).',
      unmatchedQuestion: 'Wajjih alsual ila afdal masar liltaelib waqaddim khatwa wahida talia awwalan.',
      phase_add_drop: 'Rajea munasabat almuqarrarat walmaqaeid wamawaeid alhadhf walidafa qabla alta akid.',
      phase_midterm: 'Rakkiz ealaa nuqat mutabaeat altaqadum wataseid altadrees lilmuqararat duna almustahdaf.',
      phase_finals: 'Qaddim istiidad alikhtibarat wanawafidh alraaha waikmal almahami dhat alathar alakbar.',
      phase_break: 'Khatit lijadwal alfasil alqadim watahdir qaimat aldaem almi wa mutabaeat almustashar.',
      time_class_transition: 'Hafiz ealaa khutuwat sariaa wa mutawafiqa mae alhatif: naqratan, mulakhas qasir, wata kid fawri.',
      time_workday: 'Aatie afdalya lil iijraat ghayr almutazamina watadhkirat SMS wamutabaeat amina athna altanqol.',
      time_late_night: 'Istakhdim irshadan hadi an waqali al iihkak mae tadhkirat fisabah altali.',
      status_holds: 'Hillu {{count}} qayd{{suffix}} nashit{{suffix}} qabla taghyir altasjil.',
      status_waitlist: 'Rajea qararat eard qaimat alintizar alan.',
      status_waitlist_expiry: 'Yantahi aleard baed {{hours}} saa{{suffix}}.',
      status_tasks: 'Anjiz awla {{count}} muhima{{suffix}} litajanub taakhirat mutasalsila.',
      support_working_student: 'Ahmi awqat aleamal eind bina jadwalak waqaddim alkhyarat almarina.',
      support_international: 'Adif nuqat taftish altaashira wahaml altasjil wadaem maktab alttalaba alduwaliin.',
      support_caregiver: 'Aatie afdalya lijadawil mutawaqaea wakhatit liintiqal aldaem fi asabie aldhaghit.',
      support_commuter: 'Qallil altanqol bayn alharamayn fi nafis alyawm waazhhar huwamish alwaqt.',
      support_first_gen: 'Wassie alsharh biallugha alsahla washrah almustalahat qabl alqarar.',
      trigger_holds: '{{count}} qayd{{suffix}} qad yaequ taqadum al iijraat almuhima.',
      trigger_hold_high: 'Qayd bi shidda aaliya yahtaj iilaa muelajat fi nafs alyawm.',
      trigger_open_tasks: '{{count}} maham maftuha tuzid daght almawaeid.',
      trigger_waitlist_expiry: 'Qarar qaimat alintizar yantahi baed {{hours}} saa{{suffix}}.',
      trigger_financial_aid: 'Mutabaeat aldaem almi qad tuathir ealaa istiqrar altasjil.',
      escalation_high_1: 'Abda tawaasul almustashar fawran.',
      escalation_high_2: 'Ajma qayud waaldaem waeaqabat aljadwal fi mulahaza wahida lil iihala.',
      escalation_watch_1: 'Ared altas eid idha lam yukmil alttalib al iijraa alraisi fi 24 saa.',
      escalation_watch_2: 'Arsil tadhkira hasab alqanaa bikhutwa wahida talia.',
      escalation_stable_1: 'La yujad hajah lilttas eid alan.',
      escalation_stable_2: 'Astamir fi altadhkirat alistibaqia hasab waqt alyawm wamarhalat altaqwim.',
    },
  },
}

const STUDENT_PORTAL_QUESTION_ACTION_TRANSLATIONS = {
  es: {
    'What classes should I take next?': 'Crea opciones de horario segun avance academico',
    'What is my schedule today or this week?': 'Muestra mi horario en vivo de hoy y de la semana',
    'Can I get into this class?': 'Revisa elegibilidad y alternativa recomendada',
    'What do I still need to finish?': 'Explica requisitos pendientes',
    'What do I owe and how do I pay?': 'Revisa saldo, ayuda y opciones de pago',
    'Who do I talk to and what happens next?': 'Conecta con apoyo correcto y siguiente paso',
  },
  zh: {
    'What classes should I take next?': 'Shengcheng fuhe peiyang lujing de paike xuanxiang',
    'What is my schedule today or this week?': 'Xianshi jintian he benzhou shishi kebiao',
    'Can I get into this class?': 'Jiancha zige bing gei chutiandai fang an',
    'What do I still need to finish?': 'Jieshi shengyu yaoqiu he xiayibu',
    'What do I owe and how do I pay?': 'Jiancha yue, zizhu he zhifu xuanxiang',
    'Who do I talk to and what happens next?': 'Lianjie heshi zhichi bing xianshi xiayibu',
  },
  ar: {
    'What classes should I take next?': 'Ibni khiyarat jadwal mutawafiqa mae masarak aldirasi',
    'What is my schedule today or this week?': 'Arid jadwali alyawm wahaadha alusbue bishakl mubashir',
    'Can I get into this class?': 'Tahqiq alahliya wa iqtirah albadil alafdal',
    'What do I still need to finish?': 'Sharh almutatalabat almutabaqiya wal khatwa altaliya',
    'What do I owe and how do I pay?': 'Murajaat alrasid waldaem wa khiyarat alddafe',
    'Who do I talk to and what happens next?': 'Alttawasul mae aljihah alsahiha maea alkhutwa altaliya',
  },
}

const replaceTemplateTokens = (template, tokens = {}) => {
  return Object.entries(tokens).reduce((result, [key, value]) => {
    return result.replaceAll(`{{${key}}}`, String(value))
  }, template)
}

const getLocalizedStudentActionCopy = (language) => {
  const copy = getStudentPortalLanguageCopy(language)
  return copy.actions || STUDENT_PORTAL_LANGUAGE_COPY.en.actions
}

const getLocalizedCommonQuestionAction = (question, language) => {
  const map = STUDENT_PORTAL_QUESTION_ACTION_TRANSLATIONS[language]
  return map?.[question.label] || question.action
}

const getStudentPortalLanguageCopy = (language) => {
  return STUDENT_PORTAL_LANGUAGE_COPY[language] || STUDENT_PORTAL_LANGUAGE_COPY.en
}

const normalizeMonthDayToDayOfYear = (monthDay) => {
  const [monthText, dayText] = String(monthDay || '').split('-')
  const month = Number.parseInt(monthText || '', 10)
  const day = Number.parseInt(dayText || '', 10)

  if (Number.isNaN(month) || Number.isNaN(day) || month < 1 || month > 12 || day < 1 || day > 31) {
    return null
  }

  const date = new Date(2024, month - 1, day)
  const start = new Date(2024, 0, 1)
  const delta = date.getTime() - start.getTime()
  return Math.floor(delta / 86400000) + 1
}

const detectAcademicCalendarPhase = (date = new Date(), windows = studentDomainModel.academicCalendarWindows) => {
  const dayOfYearStart = new Date(date.getFullYear(), 0, 1)
  const dayOfYear = Math.floor((date.getTime() - dayOfYearStart.getTime()) / 86400000) + 1

  if (Array.isArray(windows) && windows.length) {
    const matchedWindow = windows.find((window) => {
      const startDay = normalizeMonthDayToDayOfYear(window.start)
      const endDay = normalizeMonthDayToDayOfYear(window.end)

      if (!window.phase || startDay === null || endDay === null) {
        return false
      }

      if (startDay <= endDay) {
        return dayOfYear >= startDay && dayOfYear <= endDay
      }

      return dayOfYear >= startDay || dayOfYear <= endDay
    })

    if (matchedWindow && STUDENT_PORTAL_CALENDAR_PHASE_OPTIONS.some((option) => option.value === matchedWindow.phase)) {
      return matchedWindow.phase
    }
  }

  const month = date.getMonth() + 1
  if ([1, 2, 8, 9].includes(month)) return 'add_drop'
  if ([3, 4, 10, 11].includes(month)) return 'midterm'
  if ([5, 12].includes(month)) return 'finals'
  return 'break'
}

const buildStudentSuccessRiskModel = (user = {}, portalState = {}) => {
  let score = 86
  const actionCopy = getLocalizedStudentActionCopy(portalState.language)
  const triggers = []

  const holdCount = Number(user.status?.activeHolds || 0)
  if (holdCount > 0) {
    score -= holdCount * 12
    triggers.push(replaceTemplateTokens(actionCopy.trigger_holds, {
      count: holdCount,
      suffix: holdCount === 1 ? '' : 's',
    }))
  }

  const severity = String(user.status?.holdSeverity || 'none')
  if (severity === 'high') {
    score -= 16
    triggers.push(actionCopy.trigger_hold_high)
  } else if (severity === 'medium') {
    score -= 9
  } else if (severity === 'low') {
    score -= 4
  }

  const openTasks = Number(user.status?.openTasks || 0)
  if (openTasks > 0) {
    score -= Math.min(openTasks * 3, 18)
    triggers.push(replaceTemplateTokens(actionCopy.trigger_open_tasks, {
      count: openTasks,
    }))
  }

  const waitlistOffers = Number(user.status?.waitlistOffers || 0)
  if (waitlistOffers > 0) {
    score -= Math.min(waitlistOffers * 5, 12)
    const expiryHours = Number(user.status?.waitlistExpiryHours)
    if (!Number.isNaN(expiryHours) && expiryHours <= 6) {
      score -= 8
      triggers.push(replaceTemplateTokens(actionCopy.trigger_waitlist_expiry, {
        hours: expiryHours,
        suffix: expiryHours === 1 ? '' : 's',
      }))
    }
  }

  const aidState = String(user.status?.financialAid || '').toLowerCase()
  if (aidState.includes('pending') || aidState.includes('review')) {
    score -= 8
    triggers.push(actionCopy.trigger_financial_aid)
  }

  if (portalState.timeContext === 'late_night') {
    score -= 4
  }

  const supportCount = Array.isArray(portalState.supportContexts) ? portalState.supportContexts.length : 0
  if (supportCount >= 2) {
    score -= 4
  }

  const clampedScore = Math.max(0, Math.min(100, Math.round(score)))
  let level = 'stable'
  if (clampedScore < 50) {
    level = 'high-risk'
  } else if (clampedScore < 70) {
    level = 'watch'
  }

  const escalationPlan = level === 'high-risk'
    ? [actionCopy.escalation_high_1, actionCopy.escalation_high_2]
    : level === 'watch'
    ? [actionCopy.escalation_watch_1, actionCopy.escalation_watch_2]
    : [actionCopy.escalation_stable_1, actionCopy.escalation_stable_2]

  return {
    score: clampedScore,
    level,
    triggers,
    escalationPlan,
  }
}

const getFriendShareState = () => {
  try {
    return JSON.parse(window.localStorage.getItem(STORAGE_KEYS.friendShare) || '{}')
  } catch {
    return {}
  }
}

const saveFriendShareState = (nextState) => {
  window.localStorage.setItem(STORAGE_KEYS.friendShare, JSON.stringify(nextState))
}

const getFriendAiState = () => {
  try {
    return JSON.parse(window.localStorage.getItem(STORAGE_KEYS.friendAi) || '{}')
  } catch {
    return {}
  }
}

const saveFriendAiState = (nextState) => {
  window.localStorage.setItem(STORAGE_KEYS.friendAi, JSON.stringify(nextState))
}

const getFriendShareLog = () => {
  try {
    return JSON.parse(window.localStorage.getItem(STORAGE_KEYS.friendShareLog) || '[]')
  } catch {
    return []
  }
}

const saveFriendShareLog = (nextEntries) => {
  window.localStorage.setItem(STORAGE_KEYS.friendShareLog, JSON.stringify(nextEntries))
}

const logFriendShareStatus = (status, context = {}) => {
  const entry = {
    status,
    timestamp: new Date().toISOString(),
    ...context,
  }
  const log = [entry, ...getFriendShareLog()].slice(0, 20)
  saveFriendShareLog(log)
  console.info(`[friend-share] ${status}`, entry)
}

const getFriendCourseAnswer = (user) => {
  const question = getFriendAiState().question || 'Which classes are my friends taking?'
  const confirmedMembers = friendCourseSharingModel.friendGroups
    .flatMap((group) => group.members.filter((member) => member.consent === 'SMS confirmed' && member.overlap))

  if (!confirmedMembers.length) {
    return 'No confirmed peer overlaps are visible yet. Request a friend confirmation by SMS to compare your schedule and find shared courses.'
  }

  const sections = confirmedMembers
    .map((member) => `${member.name} is in ${member.classes.join(', ')}`)
    .join('; ')

  return `Based on your confirmed friend groups, ${question.toLowerCase()} Your current overlap is strongest with ${sections}. That makes it easy to coordinate on ${confirmedMembers[0].classes[0]} and ${confirmedMembers[0].classes[1]} before registration.`
}

const PEER_CALENDAR_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']
const PEER_CALENDAR_SLOTS = ['9:00 AM', '10:00 AM', '11:00 AM', '1:00 PM', '2:00 PM', '3:00 PM']

const buildPeerCourseOverlayModel = () => {
  const meetingPatterns = friendCourseSharingModel.courseMeetingPatterns || {}
  const mySchedule = friendCourseSharingModel.mySchedule || []
  const entries = []
  const groups = friendCourseSharingModel.friendGroups || []
  const confirmedByGroup = groups.map((group) => ({
    ...group,
    confirmedMembers: group.members.filter((member) => member.consent === 'SMS confirmed'),
  }))

  mySchedule.forEach((course) => {
    const pattern = meetingPatterns[course.code]
    if (!pattern) return
    pattern.days.forEach((day) => {
      entries.push({
        day,
        slot: pattern.slot,
        course: course.code,
        owner: 'You',
        group: 'Your schedule',
      })
    })
  })

  confirmedByGroup.forEach((group) => {
    group.confirmedMembers.forEach((member) => {
      member.classes.forEach((courseCode) => {
        const pattern = meetingPatterns[courseCode]
        if (!pattern) return
        pattern.days.forEach((day) => {
          entries.push({
            day,
            slot: pattern.slot,
            course: courseCode,
            owner: member.name,
            group: group.name,
          })
        })
      })
    })
  })

  const mySet = new Set(mySchedule.map((course) => course.code))
  const vennGroups = confirmedByGroup.slice(0, 2)
  const groupA = vennGroups[0]
  const groupB = vennGroups[1]

  const groupCourseSet = (group) => new Set(
    (group?.confirmedMembers || []).flatMap((member) => member.classes),
  )

  const setA = groupCourseSet(groupA)
  const setB = groupCourseSet(groupB)
  const intersect = (left, right) => [...left].filter((item) => right.has(item))

  const myAndA = intersect(mySet, setA)
  const myAndB = intersect(mySet, setB)
  const aAndB = intersect(setA, setB)
  const allThree = myAndA.filter((course) => setB.has(course))

  return {
    entries,
    mySet,
    groupA,
    groupB,
    setA,
    setB,
    myAndA,
    myAndB,
    aAndB,
    allThree,
  }
}

const renderPeerScheduleCalendar = (overlayModel) => {
  const cellMap = overlayModel.entries.reduce((map, entry) => {
    const key = `${entry.day}__${entry.slot}`
    map[key] = map[key] || []
    map[key].push(entry)
    return map
  }, {})

  const headerHtml = PEER_CALENDAR_DAYS
    .map((day) => `<span class="peer-calendar-day">${day}</span>`)
    .join('')

  const bodyHtml = PEER_CALENDAR_SLOTS
    .map((slot) => {
      const dayCellsHtml = PEER_CALENDAR_DAYS
        .map((day) => {
          const entries = cellMap[`${day}__${slot}`] || []
          const itemsHtml = entries.length
            ? entries
              .map((entry) => `<span class="peer-calendar-chip ${entry.owner === 'You' ? 'self' : 'peer'}">${entry.owner} · ${entry.course}</span>`)
              .join('')
            : '<span class="peer-calendar-empty">No overlap</span>'

          return `<div class="peer-calendar-cell">${itemsHtml}</div>`
        })
        .join('')

      return `
        <div class="peer-calendar-row">
          <span class="peer-calendar-time">${slot}</span>
          ${dayCellsHtml}
        </div>
      `
    })
    .join('')

  return `
    <div class="peer-calendar-grid">
      <div class="peer-calendar-header">
        <span class="peer-calendar-time">Time</span>
        ${headerHtml}
      </div>
      ${bodyHtml}
    </div>
  `
}

const renderPeerScheduleVenn = (overlayModel) => {
  const labelA = overlayModel.groupA?.name || 'Group A'
  const labelB = overlayModel.groupB?.name || 'Group B'

  return `
    <div class="peer-venn-panel">
      <div class="peer-venn-stage">
        <div class="peer-venn-circle mine">
          <strong>You</strong>
          <span>${overlayModel.mySet.size} courses</span>
        </div>
        <div class="peer-venn-circle group-a">
          <strong>${labelA}</strong>
          <span>${overlayModel.setA.size} courses</span>
        </div>
        <div class="peer-venn-circle group-b">
          <strong>${labelB}</strong>
          <span>${overlayModel.setB.size} courses</span>
        </div>
        <div class="peer-venn-core">
          <strong>${overlayModel.allThree.length}</strong>
          <span>shared by all</span>
        </div>
      </div>
      <div class="peer-venn-summary-grid">
        <article class="catalog-card">
          <h4>You ∩ ${labelA}</h4>
          ${renderPillRow(overlayModel.myAndA.length ? overlayModel.myAndA : ['No shared courses'])}
        </article>
        <article class="catalog-card">
          <h4>You ∩ ${labelB}</h4>
          ${renderPillRow(overlayModel.myAndB.length ? overlayModel.myAndB : ['No shared courses'])}
        </article>
        <article class="catalog-card">
          <h4>${labelA} ∩ ${labelB}</h4>
          ${renderPillRow(overlayModel.aAndB.length ? overlayModel.aAndB : ['No shared courses'])}
        </article>
      </div>
    </div>
  `
}

const buildFriendShareChannelPayload = ({ targetName, phone, code, status = 'sent' }) => ({
  ...friendCourseSharingChannelModel.examplePayload,
  status,
  recipient: phone,
  target: targetName,
  code,
  purpose: `One-time consent for peer course visibility with ${targetName}`,
  channelSystem: friendCourseSharingChannelModel.channelSystem,
})
const NUMBER_FORMAT = new Intl.NumberFormat('en-US')
const SIMULATION_RUN_FORMATTER = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
})
const RECRUITING_DEFAULT_WORKBENCH = {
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
const RECRUITING_PERIOD_CONFIG = {
  current_class: { label: 'Current class', suspectBase: 1680, prospectBase: 540, travelBias: 0.38 },
  next_semester: { label: 'Next semester', suspectBase: 3240, prospectBase: 980, travelBias: 0.54 },
  next_year: { label: 'Next academic year', suspectBase: 5480, prospectBase: 1240, travelBias: 0.66 },
  custom_period: { label: 'Academic-calendar custom period', suspectBase: 2120, prospectBase: 760, travelBias: 0.49 },
}
const RECRUITING_SUBDIVISION_CONFIG = {
  program: { label: 'Campus or program interest', slices: 4, recruiterBias: 0.58, alumniBias: 0.18 },
  geography: { label: 'Geography and travel radius', slices: 6, recruiterBias: 0.46, alumniBias: 0.34 },
  score_band: { label: 'Prospect score band', slices: 5, recruiterBias: 0.52, alumniBias: 0.12 },
  affinity: { label: 'Aid sensitivity or legacy signal', slices: 4, recruiterBias: 0.41, alumniBias: 0.29 },
  modality: { label: 'Channel preference: virtual or in-person', slices: 3, recruiterBias: 0.28, alumniBias: 0.16 },
}
const RECRUITING_MEETING_MODE_CONFIG = {
  virtual: { label: 'Virtual-first', travelShare: 0.18, virtualShare: 0.82 },
  mixed: { label: 'Mixed', travelShare: 0.44, virtualShare: 0.56 },
  in_person: { label: 'In-person-first', travelShare: 0.74, virtualShare: 0.26 },
}
const RECRUITING_SOURCE_CONFIG = {
  blended: { label: 'Blended sources', volumeBias: 1, qualityBias: 1, complexityBias: 1 },
  paid: { label: 'Paid source data', volumeBias: 1.18, qualityBias: 0.88, complexityBias: 1.24 },
  inbound: { label: 'Inbound interest', volumeBias: 0.82, qualityBias: 1.12, complexityBias: 0.84 },
  interaction: { label: 'Past interactions', volumeBias: 0.68, qualityBias: 1.08, complexityBias: 0.92 },
  relationship: { label: 'Relationship intelligence', volumeBias: 0.44, qualityBias: 1.18, complexityBias: 0.72 },
}
const CAMPUS_VISUALIZER_BASE = {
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

const CAMPUS_SCHOOL_PRESETS = {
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

const getCampusVisualizerModel = (campusKey = 'pitt', customConfig = {}) => {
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

const campusMapSetupConfig = typeof window !== 'undefined' && window.HIGHERED_CAMPUS_CONFIG
  ? window.HIGHERED_CAMPUS_CONFIG
  : {}

const buildCampusIncidentJiraMetadata = (incident = {}) => {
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

const CAMPUS_VISUALIZER_MODEL = getCampusVisualizerModel('pitt', campusMapSetupConfig)
const CAMPUS_MAP_DEFAULTS = {
  viewMode: 'campus',
  queryMode: 'text',
  cohort: 'all',
  campusKey: 'pitt',
  selectedIncidentId: null,
  incidentSeverity: 'all',
  queryText: CAMPUS_VISUALIZER_MODEL.defaultQuery || 'Show me where Joe Smith is on campus',
  lastJiraSyncByIncident: {},
}
const readCampusMapState = () => {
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
let campusMapState = readCampusMapState()

const saveCampusMapState = (nextState = campusMapState) => {
  campusMapState = nextState
  window.localStorage.setItem('highered-campus-map-state', JSON.stringify(nextState))
}
const RECRUITING_RESIDENCY_CONFIG = {
  all: { label: 'All residency groups', share: 1, travelBias: 1 },
  local: { label: 'Local', share: 0.24, travelBias: 0.52 },
  in_state: { label: 'In-state', share: 0.52, travelBias: 0.74 },
  out_of_state: { label: 'Out-of-state', share: 0.34, travelBias: 1.18 },
  international: { label: 'International', share: 0.14, travelBias: 1.36 },
}
const LIFECYCLE_JOURNEY_CONFIG = {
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
const SCHEDULING_MODULE_IDS = new Set(['registration', 'academics', 'programs'])
const STUDENT_FACING_MODULE_IDS = new Set([
  'admissions',
  'enrollment',
  'registration',
  'academics',
  'finances',
  'support',
  'records',
  'student-health',
  'dorms',
  'food-plans',
  'student-id',
  'parking',
])
const DOMAIN_CATALOG_GROUPS = {
  student: ['Student Lifecycle', 'Academic Delivery', 'Campus Life'],
  institution: ['Academic Delivery', 'Campus Life', 'Institutional Operations'],
}
const STUDENT_DOMAIN_GROUPS = [
  {
    title: 'Lifecycle and learning',
    ids: ['admissions', 'enrollment', 'registration', 'academics', 'records'],
  },
  {
    title: 'Money and support',
    ids: ['finances', 'support', 'student-health'],
  },
  {
    title: 'Campus life and access',
    ids: ['dorms', 'food-plans', 'student-id', 'parking'],
  },
]
const INSTITUTION_DOMAIN_GROUPS = [
  {
    title: 'Identity and academic governance',
    ids: ['identity', 'programs'],
  },
  {
    title: 'Operational control',
    ids: ['operations', 'safety'],
  },
  {
    title: 'Assurance and insight',
    ids: ['compliance', 'reports'],
  },
]

let activeScenarioId = window.localStorage.getItem(STORAGE_KEYS.scenario) || sampleUser.id

const readSchedulePreferenceOverrides = () => {
  const stored = window.localStorage.getItem(STORAGE_KEYS.schedulePreferences)

  if (!stored) {
    return {}
  }

  try {
    return JSON.parse(stored)
  } catch {
    return {}
  }
}

let schedulePreferenceOverrides = readSchedulePreferenceOverrides()

const readScheduleEditOverrides = () => {
  const stored = window.localStorage.getItem(STORAGE_KEYS.scheduleEdits)

  if (!stored) {
    return {}
  }

  try {
    return JSON.parse(stored)
  } catch {
    return {}
  }
}

let scheduleEditOverrides = readScheduleEditOverrides()

const readRecruitingWorkbenchOverrides = () => {
  const stored = window.localStorage.getItem(STORAGE_KEYS.recruitingWorkbench)

  if (!stored) {
    return {}
  }

  try {
    return JSON.parse(stored)
  } catch {
    return {}
  }
}

let recruitingWorkbenchOverrides = readRecruitingWorkbenchOverrides()

const readLifecycleSimulationOverrides = () => {
  const stored = window.localStorage.getItem(STORAGE_KEYS.lifecycleSimulations)

  if (!stored) {
    return {}
  }

  try {
    return JSON.parse(stored)
  } catch {
    return {}
  }
}

let lifecycleSimulationOverrides = readLifecycleSimulationOverrides()

const readGradebookOverrides = () => {
  const stored = window.localStorage.getItem(STORAGE_KEYS.grades)

  if (!stored) {
    return {}
  }

  try {
    return JSON.parse(stored)
  } catch {
    return {}
  }
}

let gradebookOverrides = readGradebookOverrides()

const writeSchedulePreferenceOverrides = () => {
  window.localStorage.setItem(STORAGE_KEYS.schedulePreferences, JSON.stringify(schedulePreferenceOverrides))
}

const writeScheduleEditOverrides = () => {
  window.localStorage.setItem(STORAGE_KEYS.scheduleEdits, JSON.stringify(scheduleEditOverrides))
}

const writeRecruitingWorkbenchOverrides = () => {
  window.localStorage.setItem(STORAGE_KEYS.recruitingWorkbench, JSON.stringify(recruitingWorkbenchOverrides))
}

const writeLifecycleSimulationOverrides = () => {
  window.localStorage.setItem(STORAGE_KEYS.lifecycleSimulations, JSON.stringify(lifecycleSimulationOverrides))
}

const writeGradebookOverrides = () => {
  window.localStorage.setItem(STORAGE_KEYS.grades, JSON.stringify(gradebookOverrides))
}

const readStudentPortalOverrides = () => {
  const stored = window.localStorage.getItem(STORAGE_KEYS.studentPortal)

  if (!stored) {
    return {}
  }

  try {
    return JSON.parse(stored)
  } catch {
    return {}
  }
}

let studentPortalOverrides = readStudentPortalOverrides()

const writeStudentPortalOverrides = () => {
  window.localStorage.setItem(STORAGE_KEYS.studentPortal, JSON.stringify(studentPortalOverrides))
}

const normalizeStudentPortalState = (state = {}) => {
  const language = String(state.language || 'en')
  const channel = String(state.channel || 'in_app')
  const timeContext = String(state.timeContext || 'class_transition')
  const calendarPhase = String(state.calendarPhase || 'add_drop')
  const autoCalendarPhase = state.autoCalendarPhase !== false
  const supportContexts = Array.isArray(state.supportContexts)
    ? state.supportContexts.map((value) => String(value)).filter((value) => STUDENT_PORTAL_SUPPORT_CONTEXT_OPTIONS.some((option) => option.value === value))
    : []
  const inboxMessages = Array.isArray(state.inboxMessages)
    ? state.inboxMessages.map((message) => ({
        id: String(message.id || `msg-${Math.random().toString(36).slice(2, 8)}`),
        source: String(message.source || 'Financial aid'),
        subject: String(message.subject || 'Portal message'),
        preview: String(message.preview || ''),
        sentAt: String(message.sentAt || new Date().toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })),
        unread: Number(message.unread || 0),
        channel: String(message.channel || 'financial-aid'),
      })).slice(0, 8)
    : []

  return {
    language: STUDENT_PORTAL_LANGUAGE_OPTIONS.some((option) => option.value === language) ? language : 'en',
    channel: STUDENT_PORTAL_CHANNEL_OPTIONS.some((option) => option.value === channel) ? channel : 'in_app',
    timeContext: STUDENT_PORTAL_TIME_CONTEXT_OPTIONS.some((option) => option.value === timeContext) ? timeContext : 'class_transition',
    calendarPhase: STUDENT_PORTAL_CALENDAR_PHASE_OPTIONS.some((option) => option.value === calendarPhase) ? calendarPhase : detectAcademicCalendarPhase(),
    autoCalendarPhase,
    activeQuestion: String(state.activeQuestion || '').trim() || 'What should I do next to stay on track this week?',
    supportContexts,
    memories: Array.isArray(state.memories) ? state.memories.map((entry) => String(entry || '').trim()).filter(Boolean).slice(0, 6) : [],
    memoryDraft: String(state.memoryDraft || '').trim(),
    lastSummary: String(state.lastSummary || '').trim(),
    escalationStatus: String(state.escalationStatus || '').trim(),
    escalationQueuedAt: String(state.escalationQueuedAt || '').trim(),
    escalationChannel: String(state.escalationChannel || '').trim(),
    inboxMessages,
    lastUpdatedAt: String(state.lastUpdatedAt || '').trim(),
  }
}

const getStudentPortalState = (userId) => normalizeStudentPortalState(studentPortalOverrides[userId])

const saveStudentPortalState = (userId, nextState) => {
  studentPortalOverrides = {
    ...studentPortalOverrides,
    [userId]: normalizeStudentPortalState(nextState),
  }
  writeStudentPortalOverrides()
}

const readSystemEmailInbox = () => {
  const stored = window.localStorage.getItem(STORAGE_KEYS.systemEmailInbox)
  if (!stored) {
    return []
  }

  try {
    const parsed = JSON.parse(stored)
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

const writeSystemEmailInbox = (items = []) => {
  window.localStorage.setItem(STORAGE_KEYS.systemEmailInbox, JSON.stringify(Array.isArray(items) ? items : []))
}

const processIncomingAidDecisionEmail = ({ studentId, email }) => {
  const user = getUserById(studentId)
  const result = applyAidDecisionToStudentRecord({ student: user, inboundEmail: email })

  if (!result.applied) {
    return { ...result, updated: false }
  }

  const currentStudentState = getStudentPortalState(studentId)
  const inboxMessages = Array.isArray(currentStudentState.inboxMessages) ? currentStudentState.inboxMessages : []
  inboxMessages.unshift(result.portalMessage)
  saveStudentPortalState(studentId, {
    ...currentStudentState,
    inboxMessages: inboxMessages.slice(0, 8),
    lastUpdatedAt: new Date().toISOString(),
  })

  const userIndex = sampleUsers.findIndex((entry) => entry.id === studentId)
  if (userIndex >= 0) {
    sampleUsers[userIndex] = {
      ...sampleUsers[userIndex],
      status: {
        ...(sampleUsers[userIndex].status || {}),
        ...result.updatedStudent.status,
      },
    }
  }

  return {
    ...result,
    updated: true,
  }
}

const buildStudentSuccessCopilotModel = (user, portalState) => {
  const languageCopy = getStudentPortalLanguageCopy(portalState.language)
  const actionCopy = getLocalizedStudentActionCopy(portalState.language)
  const effectiveCalendarPhase = portalState.autoCalendarPhase ? detectAcademicCalendarPhase() : portalState.calendarPhase
  const riskModel = buildStudentSuccessRiskModel(user, portalState)
  const statusActions = []

  if (Number(user.status.activeHolds || 0) > 0) {
    statusActions.push(replaceTemplateTokens(actionCopy.status_holds, {
      count: user.status.activeHolds,
      suffix: user.status.activeHolds === 1 ? '' : 's',
    }))
  }
  if (Number(user.status.waitlistOffers || 0) > 0) {
    const expiryHint = typeof user.status.waitlistExpiryHours === 'number'
      ? ` ${replaceTemplateTokens(actionCopy.status_waitlist_expiry, {
        hours: user.status.waitlistExpiryHours,
        suffix: user.status.waitlistExpiryHours === 1 ? '' : 's',
      })}`
      : ''
    statusActions.push(`${actionCopy.status_waitlist}${expiryHint}`)
  }
  if (Number(user.status.openTasks || 0) > 0) {
    statusActions.push(replaceTemplateTokens(actionCopy.status_tasks, {
      count: Math.min(Number(user.status.openTasks), 3),
      suffix: Number(user.status.openTasks) === 1 ? '' : 's',
    }))
  }

  const supportActions = portalState.supportContexts
    .map((context) => {
      if (context === 'working_student') return actionCopy.support_working_student
      if (context === 'international') return actionCopy.support_international
      if (context === 'caregiver') return actionCopy.support_caregiver
      if (context === 'commuter') return actionCopy.support_commuter
      if (context === 'first_gen') return actionCopy.support_first_gen
      return ''
    })
    .filter(Boolean)

  const matchedQuestion = studentDomainModel.commonQuestionCards.find((question) => {
    return portalState.activeQuestion.toLowerCase().includes(question.label.toLowerCase().slice(0, 12))
      || question.label.toLowerCase().includes(portalState.activeQuestion.toLowerCase().slice(0, 12))
  })

  const planActions = [
    matchedQuestion
      ? replaceTemplateTokens(actionCopy.matchedQuestion, {
        action: getLocalizedCommonQuestionAction(matchedQuestion, portalState.language),
        route: matchedQuestion.route,
      })
      : actionCopy.unmatchedQuestion,
    actionCopy[`phase_${effectiveCalendarPhase}`],
    actionCopy[`time_${portalState.timeContext}`],
    ...statusActions,
    ...supportActions,
  ].slice(0, 6)

  const localizedRiskLevel = languageCopy.riskLevels?.[riskModel.level] || formatIntentLabel(riskModel.level)

  const escalationStatusLabel = portalState.escalationStatus === 'queued'
    ? languageCopy.escalationQueued
    : languageCopy.escalationReady

  return {
    greeting: languageCopy.greeting,
    summaryLead: languageCopy.summaryLead,
    planActions,
    effectiveCalendarPhase,
    phaseDetectedLabel: languageCopy.phaseDetected,
    riskLabel: languageCopy.riskLabel,
    localizedRiskLevel,
    riskModel,
    shouldAutoEscalate: riskModel.level === 'high-risk',
    escalationStatusLabel,
    memoryLine: portalState.memories.length
      ? `${languageCopy.memoryPrefix}: ${portalState.memories.join(' | ')}`
      : languageCopy.noMemory,
    queueEscalationLabel: languageCopy.queueEscalation,
    clearEscalationLabel: languageCopy.clearEscalation,
    escalatedLabel: languageCopy.escalatedLabel,
    memoryPlaceholder: languageCopy.memoryPlaceholder,
  }
}

const normalizeGradebookStudent = (student = {}, index = 0) => {
  const name = String(student.name || '').trim()
  const grade = String(student.grade || '').trim().toUpperCase()
  return {
    id: String(student.id || `student-${index + 1}`),
    name,
    grade: GRADEBOOK_GRADE_OPTIONS.includes(grade) ? grade : '',
    comment: String(student.comment || '').trim(),
    source: String(student.source || 'manual'),
  }
}

const normalizeGradebookAuditEntry = (entry = {}, index = 0) => {
  const action = String(entry.action || '').trim().toLowerCase()
  if (!['finalize', 'unlock'].includes(action)) {
    return null
  }

  const timestamp = String(entry.timestamp || '').trim()
  const actor = String(entry.actor || '').trim() || 'Unknown'
  const note = String(entry.note || '').trim()
  return {
    id: String(entry.id || `${action}-${timestamp || index + 1}`),
    action,
    timestamp,
    actor,
    note,
  }
}

const appendGradebookAuditEntry = (state = {}, entry = {}) => {
  const existing = Array.isArray(state.lockHistory) ? state.lockHistory : []
  return {
    ...state,
    lockHistory: [
      ...existing,
      {
        id: String(entry.id || `${escapeHtml(entry.action || 'event')}-${Date.now()}`),
        action: String(entry.action || '').trim().toLowerCase(),
        timestamp: String(entry.timestamp || new Date().toISOString()).trim(),
        actor: String(entry.actor || '').trim() || 'Unknown',
        note: String(entry.note || '').trim(),
      },
    ].slice(-25),
  }
}

const normalizeGradebookState = (state = {}) => {
  const students = Array.isArray(state.students)
    ? state.students.map((student, index) => normalizeGradebookStudent(student, index)).filter((student) => student.name)
    : []
  const activeIndexRaw = Number.parseInt(state.activeIndex, 10)
  const activeIndex = Number.isNaN(activeIndexRaw)
    ? 0
    : Math.max(0, Math.min(activeIndexRaw, Math.max(0, students.length - 1)))

  return {
    teacherName: String(state.teacherName || '').trim(),
    className: String(state.className || '').trim(),
    assignment: String(state.assignment || 'All assignments').trim() || 'All assignments',
    section: String(state.section || 'All sections').trim() || 'All sections',
    studentSearch: String(state.studentSearch || '').trim(),
    rosterText: String(state.rosterText || '').trim(),
    ocrText: String(state.ocrText || '').trim(),
    voiceText: String(state.voiceText || '').trim().slice(0, 8000),
    defaultGrade: GRADEBOOK_GRADE_OPTIONS.includes(String(state.defaultGrade || '').trim().toUpperCase())
      ? String(state.defaultGrade || '').trim().toUpperCase()
      : 'B',
    defaultComment: String(state.defaultComment || '').trim().slice(0, 1200),
    defaultExceptionsText: String(state.defaultExceptionsText || '').trim().slice(0, 8000),
    curveAdjustment: Math.max(-1, Math.min(1, Number.parseFloat(state.curveAdjustment) || 0.3)),
    importStatus: String(state.importStatus || '').trim(),
    finalized: Boolean(state.finalized),
    finalizedAt: String(state.finalizedAt || '').trim(),
    finalizedBy: String(state.finalizedBy || '').trim(),
    lockHistory: Array.isArray(state.lockHistory)
      ? state.lockHistory
        .map((entry, index) => normalizeGradebookAuditEntry(entry, index))
        .filter(Boolean)
        .slice(-25)
      : [],
    students,
    activeIndex,
  }
}

const getGradebookState = (userId) => normalizeGradebookStateController(gradebookOverrides[userId])

const saveGradebookState = (userId, nextState) => {
  gradebookOverrides = {
    ...gradebookOverrides,
    [userId]: normalizeGradebookStateController(nextState),
  }
  writeGradebookOverrides()
}

const parseSimpleCsvLine = (line = '') => {
  const values = []
  let current = ''
  let inQuotes = false

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index]

    if (char === '"') {
      if (inQuotes && line[index + 1] === '"') {
        current += '"'
        index += 1
      } else {
        inQuotes = !inQuotes
      }
      continue
    }

    if (char === ',' && !inQuotes) {
      values.push(current.trim())
      current = ''
      continue
    }

    current += char
  }

  values.push(current.trim())
  return values
}

const parseDelimitedGradeRows = (rawText = '', source = 'spreadsheet') => {
  const lines = String(rawText)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

  if (!lines.length) {
    return []
  }

  const delimiter = lines[0].includes('\t') ? '\t' : ','
  const rows = lines.map((line) => (delimiter === '\t' ? line.split('\t').map((value) => value.trim()) : parseSimpleCsvLine(line)))

  const header = rows[0].map((value) => value.toLowerCase())
  const studentIndex = header.findIndex((value) => ['student', 'student_name', 'name'].includes(value))
  const gradeIndex = header.findIndex((value) => ['grade', 'score', 'mark'].includes(value))
  const commentIndex = header.findIndex((value) => ['comment', 'comments', 'note', 'notes', 'feedback'].includes(value))
  const hasHeader = studentIndex >= 0 || gradeIndex >= 0 || commentIndex >= 0

  const startIndex = hasHeader ? 1 : 0
  const resolvedStudentIndex = studentIndex >= 0 ? studentIndex : 0
  const resolvedGradeIndex = gradeIndex >= 0 ? gradeIndex : 1
  const resolvedCommentIndex = commentIndex >= 0 ? commentIndex : 2

  const parsed = []
  for (let index = startIndex; index < rows.length; index += 1) {
    const row = rows[index]
    const name = String(row[resolvedStudentIndex] || '').trim()
    if (!name) {
      continue
    }
    const rawGrade = String(row[resolvedGradeIndex] || '').trim().toUpperCase()
    const grade = GRADEBOOK_GRADE_OPTIONS.includes(rawGrade) ? rawGrade : ''
    const comment = String(row[resolvedCommentIndex] || '').trim()
    parsed.push({ name, grade, comment, source })
  }

  return parsed
}

const parseOcrGradeRows = (rawText = '') => {
  const text = String(rawText || '')
  const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  const gradePattern = '(A\\+|A-|A|B\\+|B-|B|C\\+|C-|C|D\\+|D-|D|F|P|NP|I|INCOMPLETE)'
  const entryRegex = new RegExp(`^(?:\\d+[.)]\\s*)?(.+?)\\s*[|,:;-]\\s*${gradePattern}(?:\\s*[|,:;-]\\s*(.*))?$`, 'i')
  const entryRegexLoose = new RegExp(`^(?:\\d+[.)]\\s*)?(.+?)\\s+${gradePattern}(?:\\s+(.*))?$`, 'i')

  let teacherName = ''
  let className = ''
  const rows = []

  lines.forEach((line) => {
    const lowered = line.toLowerCase()
    if (lowered.startsWith('teacher:')) {
      teacherName = line.split(':').slice(1).join(':').trim()
      return
    }
    if (lowered.startsWith('class:') || lowered.startsWith('course:')) {
      className = line.split(':').slice(1).join(':').trim()
      return
    }

    const match = line.match(entryRegex) || line.match(entryRegexLoose)
    if (!match) {
      return
    }

    const name = String(match[1] || '').trim()
    if (!name) {
      return
    }
    const rawGrade = String(match[2] || '').trim().toUpperCase()
    const normalizedGrade = rawGrade === 'INCOMPLETE' ? 'I' : rawGrade
    const grade = GRADEBOOK_GRADE_OPTIONS.includes(normalizedGrade) ? normalizedGrade : ''
    const comment = String(match[3] || '').trim()
    rows.push({ name, grade, comment, source: 'ocr' })
  })

  if (!rows.length) {
    return {
      teacherName,
      className,
      rows: parseDelimitedGradeRows(text, 'ocr'),
    }
  }

  return { teacherName, className, rows }
}

const mergeGradebookRows = (existingStudents = [], incomingRows = []) => {
  const existing = Array.isArray(existingStudents) ? existingStudents : []
  const incoming = Array.isArray(incomingRows) ? incomingRows : []
  if (!existing.length) {
    return incoming.map((row, index) => ({ id: row.id || `student-${index + 1}`, name: row.name, grade: row.grade, comment: row.comment, source: row.source }))
  }
  const byName = new Map(incoming.map((row) => [String(row.name || '').trim().toLowerCase(), row]))
  const matchedNames = new Set()
  const merged = existing.map((student) => {
    const key = String(student.name || '').trim().toLowerCase()
    const incoming = byName.get(key)
    if (!incoming) return student
    matchedNames.add(key)
    return { ...student, grade: incoming.grade, comment: incoming.comment, source: incoming.source }
  })
  incoming.filter((row) => !matchedNames.has(String(row.name || '').trim().toLowerCase())).forEach((row, index) => {
    merged.push({ id: row.id || `imported-${index + 1}`, name: row.name, grade: row.grade, comment: row.comment, source: row.source })
  })
  return merged
}

const readFileAsText = (file) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(reader.error || new Error('Unable to read file.'))
    reader.readAsText(file)
  })
}

const runOcrForFile = async (file) => {
  if (!file) {
    return ''
  }

  if (file.type.startsWith('text/') || file.name.toLowerCase().endsWith('.csv') || file.name.toLowerCase().endsWith('.tsv')) {
    return readFileAsText(file)
  }

  if (file.type === 'application/pdf') {
    throw new Error('PDF OCR is not supported in-browser yet. Export text from your scanner and paste it below.')
  }

  if (!file.type.startsWith('image/')) {
    throw new Error('Use an image, text, CSV, or TSV file for grade import.')
  }

  const tesseract = await import('tesseract.js')
  const { data } = await tesseract.recognize(file, 'eng')
  return String(data?.text || '')
}

const hasGradebookEditAccess = (user = {}) => {
  const roles = Array.isArray(user.roles) ? user.roles : []
  if (roles.includes('educator') || roles.includes('institution-admin')) {
    return true
  }

  const persona = String(user.persona || '').toLowerCase()
  if (persona.includes('teacher') || persona.includes('registrar')) {
    return true
  }

  return false
}

const getGradebookFinalizeValidation = (gradebookState = {}) => {
  const students = Array.isArray(gradebookState.students) ? gradebookState.students : []
  const missingGradeStudents = students.filter((student) => !String(student.grade || '').trim())
  const missingCount = missingGradeStudents.length
  return {
    canFinalize: students.length > 0 && missingCount === 0,
    missingCount,
    missingNames: missingGradeStudents.slice(0, 6).map((student) => student.name),
    hasMoreMissing: missingCount > 6,
  }
}

const renderGradebookAdvancedTools = ({ gradebookState, gradebookEditable }) => {
  const relativeIndex = buildRelativeUnderstandingIndex(gradebookState.students)
  const curvePreview = buildCurvePreview({ students: gradebookState.students, adjustment: gradebookState.curveAdjustment })
  const gradeOptions = GRADEBOOK_GRADE_OPTIONS.map((grade) => `<option value="${grade}" ${gradebookState.defaultGrade === grade ? 'selected' : ''}>${grade}</option>`).join('')
  const curveSample = curvePreview.changes.slice(0, 3).map((change) => `${escapeHtml(change.name)}: ${escapeHtml(change.from)} → ${escapeHtml(change.to)}`).join(' · ')
  return `
    <div class="gradebook-method-intro"><div><p class="eyebrow">Multiple entry methods</p><h3>Capture grades the way work actually gets graded—then review before records change.</h3><p>Every method preserves its source and ends in a teacher-controlled record. Voice and handwriting are capture aids, not autonomous grading.</p></div><div class="gradebook-method-pills">${GRADE_ENTRY_METHODS.map((method) => `<span>${escapeHtml(method.label)}</span>`).join('')}</div></div>
    <div class="gradebook-method-grid">
      <section><p class="eyebrow">Voice call-and-response</p><h4>Review a transcript, then load it</h4><p>Say or paste one line per learner: <code>Ava Chen | A- | concise feedback</code>. Microphone capture is optional and the transcript remains editable.</p><label class="scenario-switch"><span>Reviewed transcript</span><textarea data-grades-voice-text rows="6" placeholder="Ava Chen | A- | Strong lab synthesis&#10;Marcus Hill | B+ | Revise citations" ${gradebookEditable ? '' : 'disabled'}>${escapeHtml(gradebookState.voiceText)}</textarea></label><div class="workflow-template-row"><button type="button" class="secondary-button" data-grades-action="start-voice" ${gradebookEditable ? '' : 'disabled'}>Start microphone capture</button><button type="button" class="secondary-button" data-grades-action="parse-voice" ${gradebookEditable ? '' : 'disabled'}>Review and load transcript</button></div></section>
      <section><p class="eyebrow">Default with exceptions</p><h4>Set a documented starting point</h4><p>Apply a declared default to the loaded roster, then name every exception. Use only when course policy supports it; this does not infer an exception.</p><label class="scenario-switch"><span>Default grade</span><select data-grades-default-grade ${gradebookEditable ? '' : 'disabled'}>${gradeOptions}</select></label><label class="scenario-switch"><span>Default comment</span><input data-grades-default-comment value="${escapeHtml(gradebookState.defaultComment)}" placeholder="Complete work received." ${gradebookEditable ? '' : 'disabled'} /></label><label class="scenario-switch"><span>Exceptions</span><textarea data-grades-default-exceptions rows="4" placeholder="Ava Chen | A | Excellent synthesis" ${gradebookEditable ? '' : 'disabled'}>${escapeHtml(gradebookState.defaultExceptionsText)}</textarea></label><button type="button" class="secondary-button" data-grades-action="apply-default" ${gradebookEditable ? '' : 'disabled'}>Apply default and named exceptions</button></section>
      <section><p class="eyebrow">Curve grading</p><h4>Preview the policy decision first</h4><p>Adjust only existing A–F grades. Pass/fail and incomplete records are unchanged, and the teacher must review the complete impact before applying.</p><label class="scenario-switch"><span>Curve adjustment · ${gradebookState.curveAdjustment >= 0 ? '+' : ''}${gradebookState.curveAdjustment.toFixed(1)} points</span><input data-grades-curve-adjustment type="range" min="-1" max="1" step="0.1" value="${gradebookState.curveAdjustment}" ${gradebookEditable ? '' : 'disabled'} /></label><p class="gradebook-curve-preview"><strong>${curvePreview.changes.length}</strong> of ${curvePreview.eligibleCount} comparable grades would change${curveSample ? `: ${curveSample}` : '.'}</p><button type="button" class="secondary-button" data-grades-action="apply-curve" ${gradebookEditable && curvePreview.changes.length ? '' : 'disabled'}>Apply reviewed curve</button></section>
    </div>
    <div class="gradebook-analysis"><div><p class="eyebrow">AI-assisted analysis</p><h3>Relative understanding index</h3><p>${escapeHtml(relativeIndex.evidence)} ${escapeHtml(relativeIndex.guardrail)}</p></div><div class="gradebook-analysis-score"><strong>${relativeIndex.score === null ? '—' : `${relativeIndex.score}`}</strong><span>/ 100</span><small>${escapeHtml(relativeIndex.band)} · ${relativeIndex.coverage}% grade coverage</small></div></div>
    <div class="gradebook-analysis-metrics"><article><strong>${relativeIndex.coverage}%</strong><span>rubric evidence coverage</span><small>Only grade records with A–F values contribute.</small></article><article><strong>${curvePreview.eligibleCount}</strong><span>curve-eligible records</span><small>Pass/fail and incomplete remain untouched.</small></article><article><strong>Human review</strong><span>required before posting</span><small>AI may summarize class-level evidence; it cannot issue a grade.</small></article></div>
  `
}

const escapeCsvField = (value = '') => {
  const text = String(value)
  if (/[",\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`
  }
  return text
}

const serializeGradebookCsv = (gradebookState = {}) => {
  const header = ['teacher', 'class', 'student', 'grade', 'comment', 'source']
  const rows = (gradebookState.students || []).map((student) => [
    gradebookState.teacherName || '',
    gradebookState.className || '',
    student.name || '',
    student.grade || '',
    student.comment || '',
    student.source || '',
  ])

  return [
    header.join(','),
    ...rows.map((row) => row.map((value) => escapeCsvField(value)).join(',')),
  ].join('\n')
}

const downloadTextFile = ({ content, fileName, mimeType = 'text/plain;charset=utf-8' }) => {
  const blob = new Blob([content], { type: mimeType })
  const downloadUrl = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = downloadUrl
  link.download = fileName
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 0)
}

const clampNumber = (value, min, max, fallback) => {
  const parsedValue = Number.parseInt(value, 10)

  if (Number.isNaN(parsedValue)) {
    return fallback
  }

  return Math.min(max, Math.max(min, parsedValue))
}

const getStudentPortalClassMessageStore = () => {
  const raw = window.localStorage.getItem('highered-student-portal-class-messages-v1')
  if (!raw) {
    return {}
  }

  try {
    const parsed = JSON.parse(raw)
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

const saveStudentPortalClassMessageStore = (nextStore = {}) => {
  window.localStorage.setItem('highered-student-portal-class-messages-v1', JSON.stringify(nextStore))
}

const sendGradebookCompletionToStudentPortal = ({ studentName, teacherName, className, grade, source, comment }) => {
  const message = buildGradeCompletionMessage({ studentName, teacherName, className, grade, source, comment })
  const targetId = sampleUsers.find((student) => student.name.toLowerCase() === String(studentName || '').trim().toLowerCase())?.id
    || sampleUsers.find((student) => student.name.split(' ')[0].toLowerCase() === String(studentName || '').trim().split(' ')[0].toLowerCase())?.id
    || 'student-full'

  const nextStore = getStudentPortalClassMessageStore()
  nextStore[targetId] = {
    ...message,
    teacherName: message.teacherName || 'Instructor message',
    updatedAt: message.updatedAt,
    isRead: false,
  }
  saveStudentPortalClassMessageStore(nextStore)
  return { targetId, message }
}

const normalizeRecruitingWorkbenchState = (state = {}) => {
  const normalizedState = {
    ...RECRUITING_DEFAULT_WORKBENCH,
    ...state,
  }

  if (!RECRUITING_PERIOD_CONFIG[normalizedState.campaignPeriod]) {
    normalizedState.campaignPeriod = RECRUITING_DEFAULT_WORKBENCH.campaignPeriod
  }

  if (!['suspects', 'prospects'].includes(normalizedState.populationType)) {
    normalizedState.populationType = RECRUITING_DEFAULT_WORKBENCH.populationType
  }

  if (!RECRUITING_SUBDIVISION_CONFIG[normalizedState.subdivisionMode]) {
    normalizedState.subdivisionMode = RECRUITING_DEFAULT_WORKBENCH.subdivisionMode
  }

  if (!RECRUITING_MEETING_MODE_CONFIG[normalizedState.meetingMode]) {
    normalizedState.meetingMode = RECRUITING_DEFAULT_WORKBENCH.meetingMode
  }

  if (!RECRUITING_SOURCE_CONFIG[normalizedState.sourceMix]) {
    normalizedState.sourceMix = RECRUITING_DEFAULT_WORKBENCH.sourceMix
  }

  if (!['all', 'male', 'female', 'nonbinary'].includes(normalizedState.genderFilter)) {
    normalizedState.genderFilter = RECRUITING_DEFAULT_WORKBENCH.genderFilter
  }

  if (!RECRUITING_RESIDENCY_CONFIG[normalizedState.residencyFilter]) {
    normalizedState.residencyFilter = RECRUITING_DEFAULT_WORKBENCH.residencyFilter
  }

  if (!['include', 'only', 'exclude'].includes(normalizedState.legacyFilter)) {
    normalizedState.legacyFilter = RECRUITING_DEFAULT_WORKBENCH.legacyFilter
  }

  if (!['include', 'only', 'exclude'].includes(normalizedState.siblingFilter)) {
    normalizedState.siblingFilter = RECRUITING_DEFAULT_WORKBENCH.siblingFilter
  }

  if (!['metro_area', 'state', 'travel_cluster'].includes(normalizedState.mapAggregation)) {
    normalizedState.mapAggregation = RECRUITING_DEFAULT_WORKBENCH.mapAggregation
  }

  normalizedState.selectedMapRegion = typeof normalizedState.selectedMapRegion === 'string' && normalizedState.selectedMapRegion.trim()
    ? normalizedState.selectedMapRegion
    : RECRUITING_DEFAULT_WORKBENCH.selectedMapRegion

  normalizedState.workflowPrompt = typeof normalizedState.workflowPrompt === 'string' && normalizedState.workflowPrompt.trim()
    ? normalizedState.workflowPrompt
    : RECRUITING_DEFAULT_WORKBENCH.workflowPrompt

  normalizedState.mapQuery = typeof normalizedState.mapQuery === 'string' && normalizedState.mapQuery.trim()
    ? normalizedState.mapQuery
    : RECRUITING_DEFAULT_WORKBENCH.mapQuery

  normalizedState.campaignCommand = typeof normalizedState.campaignCommand === 'string' && normalizedState.campaignCommand.trim()
    ? normalizedState.campaignCommand
    : RECRUITING_DEFAULT_WORKBENCH.campaignCommand
  normalizedState.campaignWizardActive = Boolean(normalizedState.campaignWizardActive)
  normalizedState.campaignWizardStep = clampNumber(
    normalizedState.campaignWizardStep,
    0,
    RECRUITING_CAMPAIGN_WIZARD_STEPS.length - 1,
    RECRUITING_DEFAULT_WORKBENCH.campaignWizardStep,
  )
  normalizedState.campaignName = String(normalizedState.campaignName || RECRUITING_DEFAULT_WORKBENCH.campaignName)
  normalizedState.campaignAudience = String(normalizedState.campaignAudience || RECRUITING_DEFAULT_WORKBENCH.campaignAudience)
  normalizedState.campaignGeography = String(normalizedState.campaignGeography || RECRUITING_DEFAULT_WORKBENCH.campaignGeography)
  normalizedState.campaignChannels = String(normalizedState.campaignChannels || RECRUITING_DEFAULT_WORKBENCH.campaignChannels)
  normalizedState.campaignMaleMessage = String(normalizedState.campaignMaleMessage || RECRUITING_DEFAULT_WORKBENCH.campaignMaleMessage)
  normalizedState.campaignFemaleMessage = String(normalizedState.campaignFemaleMessage || RECRUITING_DEFAULT_WORKBENCH.campaignFemaleMessage)
  normalizedState.campaignMediaSource = String(normalizedState.campaignMediaSource || RECRUITING_DEFAULT_WORKBENCH.campaignMediaSource)
  normalizedState.campaignMediaReels = String(normalizedState.campaignMediaReels || RECRUITING_DEFAULT_WORKBENCH.campaignMediaReels)
  normalizedState.campaignStartDate = String(normalizedState.campaignStartDate || RECRUITING_DEFAULT_WORKBENCH.campaignStartDate)
  normalizedState.campaignEndDate = String(normalizedState.campaignEndDate || RECRUITING_DEFAULT_WORKBENCH.campaignEndDate)
  normalizedState.campaignNotificationMode = ['summary', 'milestones', 'exceptions', 'all'].includes(normalizedState.campaignNotificationMode)
    ? normalizedState.campaignNotificationMode
    : RECRUITING_DEFAULT_WORKBENCH.campaignNotificationMode
  normalizedState.campaignNotificationChannel = ['SMS', 'Email', 'Slack'].includes(normalizedState.campaignNotificationChannel)
    ? normalizedState.campaignNotificationChannel
    : RECRUITING_DEFAULT_WORKBENCH.campaignNotificationChannel
  normalizedState.campaignDashboardRequested = Boolean(normalizedState.campaignDashboardRequested)

  normalizedState.academicFit = clampNumber(normalizedState.academicFit, 0, 100, RECRUITING_DEFAULT_WORKBENCH.academicFit)
  normalizedState.yieldLikelihood = clampNumber(normalizedState.yieldLikelihood, 0, 100, RECRUITING_DEFAULT_WORKBENCH.yieldLikelihood)
  normalizedState.needAidFit = clampNumber(normalizedState.needAidFit, 0, 100, RECRUITING_DEFAULT_WORKBENCH.needAidFit)
  normalizedState.geography = clampNumber(normalizedState.geography, 0, 100, RECRUITING_DEFAULT_WORKBENCH.geography)
  normalizedState.legacyAffinity = clampNumber(normalizedState.legacyAffinity, 0, 100, RECRUITING_DEFAULT_WORKBENCH.legacyAffinity)
  normalizedState.channelReadiness = clampNumber(normalizedState.channelReadiness, 0, 100, RECRUITING_DEFAULT_WORKBENCH.channelReadiness)
  normalizedState.minGpa = Math.min(4, Math.max(0, Number.parseFloat(normalizedState.minGpa) || RECRUITING_DEFAULT_WORKBENCH.minGpa))

  return normalizedState
}

const getRecruitingWorkbenchState = (userId) => {
  return normalizeRecruitingWorkbenchState(recruitingWorkbenchOverrides[userId])
}

const saveRecruitingWorkbenchOverride = (userId, nextState) => {
  recruitingWorkbenchOverrides = {
    ...recruitingWorkbenchOverrides,
    [userId]: normalizeRecruitingWorkbenchState(nextState),
  }
  writeRecruitingWorkbenchOverrides()
}

const resetRecruitingWorkbenchOverride = (userId) => {
  recruitingWorkbenchOverrides = Object.fromEntries(
    Object.entries(recruitingWorkbenchOverrides).filter(([key]) => key !== userId),
  )
  writeRecruitingWorkbenchOverrides()
}

const getLifecycleSimulationState = (userId, journeyKey) => {
  const userOverrides = lifecycleSimulationOverrides[userId] || {}
  const journeyOverrides = userOverrides[journeyKey] || {}

  return {
    filterMode: journeyOverrides.filterMode === 'unresolved' ? 'unresolved' : 'all',
    hasSimulated: Boolean(journeyOverrides.hasSimulated),
    promoted: Boolean(journeyOverrides.promoted),
    runCount: clampNumber(journeyOverrides.runCount, 0, 999, 0),
    lastRunLabel: typeof journeyOverrides.lastRunLabel === 'string' && journeyOverrides.lastRunLabel.trim()
      ? journeyOverrides.lastRunLabel
      : 'Not run yet',
  }
}

const saveLifecycleSimulationState = (userId, journeyKey, nextState) => {
  lifecycleSimulationOverrides = {
    ...lifecycleSimulationOverrides,
    [userId]: {
      ...(lifecycleSimulationOverrides[userId] || {}),
      [journeyKey]: {
        ...getLifecycleSimulationState(userId, journeyKey),
        ...nextState,
      },
    },
  }
  writeLifecycleSimulationOverrides()
}

const resetLifecycleSimulationState = (userId, journeyKey) => {
  const userOverrides = lifecycleSimulationOverrides[userId] || {}
  const nextUserOverrides = Object.fromEntries(
    Object.entries(userOverrides).filter(([key]) => key !== journeyKey),
  )

  lifecycleSimulationOverrides = {
    ...lifecycleSimulationOverrides,
    [userId]: nextUserOverrides,
  }

  if (!Object.keys(nextUserOverrides).length) {
    lifecycleSimulationOverrides = Object.fromEntries(
      Object.entries(lifecycleSimulationOverrides).filter(([key]) => key !== userId),
    )
  }

  writeLifecycleSimulationOverrides()
}

const getRecruitingFactorEntries = (workbenchState) => {
  const rawFactors = [
    { key: 'academicFit', label: 'Academic fit', value: workbenchState.academicFit },
    { key: 'yieldLikelihood', label: 'Yield likelihood', value: workbenchState.yieldLikelihood },
    { key: 'needAidFit', label: 'Need + aid fit', value: workbenchState.needAidFit },
    { key: 'geography', label: 'Geography', value: workbenchState.geography },
    { key: 'legacyAffinity', label: 'Legacy / affinity', value: workbenchState.legacyAffinity },
    { key: 'channelReadiness', label: 'Channel readiness', value: workbenchState.channelReadiness },
  ]
  const total = rawFactors.reduce((sum, factor) => sum + factor.value, 0) || 1

  return rawFactors
    .map((factor) => ({
      ...factor,
      share: Math.round((factor.value / total) * 1000) / 10,
    }))
    .sort((left, right) => right.share - left.share)
}

const buildRecruitingWorkbenchViewModel = (user) => {
  const workbenchState = getRecruitingWorkbenchState(user.id)
  const period = RECRUITING_PERIOD_CONFIG[workbenchState.campaignPeriod]
  const subdivision = RECRUITING_SUBDIVISION_CONFIG[workbenchState.subdivisionMode]
  const meetingMode = RECRUITING_MEETING_MODE_CONFIG[workbenchState.meetingMode]
  const sourceMix = RECRUITING_SOURCE_CONFIG[workbenchState.sourceMix]
  const residency = RECRUITING_RESIDENCY_CONFIG[workbenchState.residencyFilter]
  const factorEntries = getRecruitingFactorEntries(workbenchState)
  const topFactors = factorEntries.slice(0, 3)
  const basePopulation = workbenchState.populationType === 'suspects' ? period.suspectBase : period.prospectBase
  const academicMultiplier = 1 + (workbenchState.academicFit - RECRUITING_DEFAULT_WORKBENCH.academicFit) / 180
  const yieldMultiplier = 1 + (workbenchState.yieldLikelihood - RECRUITING_DEFAULT_WORKBENCH.yieldLikelihood) / 220
  const gpaMultiplier = Math.max(0.28, 1 - ((workbenchState.minGpa - 2) * 0.22))
  const genderShare = workbenchState.genderFilter === 'all' ? 1 : workbenchState.genderFilter === 'nonbinary' ? 0.06 : 0.48
  const legacyShare = workbenchState.legacyFilter === 'only' ? 0.16 : workbenchState.legacyFilter === 'exclude' ? 0.84 : 1
  const siblingShare = workbenchState.siblingFilter === 'only' ? 0.08 : workbenchState.siblingFilter === 'exclude' ? 0.92 : 1
  const filterMultiplier = sourceMix.volumeBias * residency.share * gpaMultiplier * genderShare * legacyShare * siblingShare
  const sourceComplexity = sourceMix.complexityBias + (workbenchState.legacyFilter === 'only' ? 0.18 : 0) + (workbenchState.siblingFilter === 'only' ? 0.12 : 0)
  const populationTotal = Math.max(24, Math.round(basePopulation * academicMultiplier * yieldMultiplier * sourceMix.qualityBias * filterMultiplier))
  const promotedProspects = workbenchState.populationType === 'suspects'
    ? Math.round(populationTotal * (0.14 + factorEntries[0].share / 150 + factorEntries[1].share / 300))
    : populationTotal
  const cohortSlices = subdivision.slices + (workbenchState.populationType === 'prospects' ? 1 : 0)
  const recruiterAssignments = Math.max(1, Math.round(promotedProspects * subdivision.recruiterBias * 0.12))
  const alumniHandoffs = Math.max(0, Math.round(promotedProspects * (subdivision.alumniBias + workbenchState.legacyAffinity / 500) * 0.18))
  const travelPlans = Math.max(
    1,
    Math.round(
      cohortSlices
      * meetingMode.travelShare
      * residency.travelBias
      * (1 + workbenchState.geography / 160)
      * (1 + period.travelBias / 3),
    ),
  )
  const virtualAppointments = Math.max(
    6,
    Math.round(promotedProspects * meetingMode.virtualShare * (0.16 + workbenchState.channelReadiness / 220)),
  )
  const localInterviewCandidates = Math.max(0, Math.round(alumniHandoffs * (1 + workbenchState.geography / 200)))
  const inPersonAppointments = Math.max(4, Math.round(promotedProspects * meetingMode.travelShare * 0.22))
  const automationLane = workbenchState.populationType === 'suspects' ? 'Suspect nurture + pre-screen' : 'Prospect scoring + recruiter follow-up'
  const ownershipLane = subdivision.label
  const genderLabel = workbenchState.genderFilter === 'all'
    ? 'all students'
    : workbenchState.genderFilter === 'nonbinary'
    ? 'nonbinary students'
    : `${workbenchState.genderFilter} students`
  const gpaLabel = `${workbenchState.minGpa.toFixed(1)} GPA and above`
  const residencyLabel = residency.label.toLowerCase()
  const mapQuery = workbenchState.mapQuery.trim() || RECRUITING_DEFAULT_WORKBENCH.mapQuery
  const mappedPopulation = Math.max(12, Math.round(promotedProspects * (0.74 + workbenchState.geography / 500)))
  const nycCount = Math.max(4, Math.round(mappedPopulation * 0.34))
  const longIslandCount = Math.max(3, Math.round(mappedPopulation * 0.2))
  const hudsonValleyCount = Math.max(2, Math.round(mappedPopulation * 0.15))
  const northJerseyCount = Math.max(2, Math.round(mappedPopulation * 0.13))
  const connecticutCount = Math.max(1, Math.round(mappedPopulation * 0.1))
  const internationalCount = Math.max(1, mappedPopulation - (nycCount + longIslandCount + hudsonValleyCount + northJerseyCount + connecticutCount))
  const mapTiles = [
    {
      label: 'New York City',
      count: nycCount,
      intensity: 'high',
      note: 'Dense inquiry and event-attendance overlap with strong alumni coverage.',
    },
    {
      label: 'Long Island',
      count: longIslandCount,
      intensity: 'medium',
      note: 'Strong commuter and campus-visit population for local yield plays.',
    },
    {
      label: 'Hudson Valley',
      count: hudsonValleyCount,
      intensity: 'medium',
      note: 'Travel-efficient school visits and recruiter field meetings.',
    },
    {
      label: 'Northern New Jersey',
      count: northJerseyCount,
      intensity: 'medium',
      note: 'Cross-state slice with strong virtual-to-visit conversion patterns.',
    },
    {
      label: 'Connecticut',
      count: connecticutCount,
      intensity: 'low',
      note: 'Smaller cluster with good counselor and family-affinity signals.',
    },
    {
      label: 'International',
      count: internationalCount,
      intensity: 'low',
      note: 'Remote-first follow-up and visa-aware planning rather than field travel.',
    },
  ].map((tile) => ({
    ...tile,
    id: slugifyLabel(tile.label),
  }))
  const selectedMapRegion = mapTiles.find((tile) => tile.id === workbenchState.selectedMapRegion) || mapTiles[0]
  // Hoisted because routingSuggestions below needs it, and it cannot reference
  // selectedRegionDetail from inside the object literal that defines it. It
  // previously read selectedMapRegion.recruiterOwner, which never existed —
  // the resulting TypeError left the whole recruiting workspace blank.
  const selectedRecruiterOwner = selectedMapRegion.intensity === 'high'
    ? 'Metro recruiting pod'
    : selectedMapRegion.intensity === 'medium'
      ? 'Regional recruiter'
      : 'Specialty follow-up pod'
  const selectedRegionDetail = {
    label: selectedMapRegion.label,
    recruiterOwner: selectedRecruiterOwner,
    alumniOwner: selectedMapRegion.label === 'International' ? 'Virtual alumni ambassador team' : 'Nearby alumni interview team',
    territorySummary: selectedMapRegion.note,
    metrics: [
      {
        label: 'Visible prospects',
        value: NUMBER_FORMAT.format(selectedMapRegion.count),
        note: 'Current slice members matching the active map filters.',
      },
      {
        label: 'Recruiter assignments',
        value: NUMBER_FORMAT.format(Math.max(1, Math.round(selectedMapRegion.count * 0.12))),
        note: 'Recommended active recruiter-owned caseload for this region.',
      },
      {
        label: 'Alumni interviews',
        value: NUMBER_FORMAT.format(Math.max(0, Math.round(selectedMapRegion.count * (selectedMapRegion.label === 'International' ? 0.06 : 0.1)))),
        note: 'Nearby or virtual alumni capacity suggested by the region slice.',
      },
      {
        label: 'Meeting plan',
        value: selectedMapRegion.label === 'International'
          ? `${NUMBER_FORMAT.format(Math.max(2, Math.round(selectedMapRegion.count * 0.22)))} virtual holds`
          : `${NUMBER_FORMAT.format(Math.max(1, Math.round(selectedMapRegion.count * 0.04)))} travel clusters`,
        note: selectedMapRegion.label === 'International'
          ? 'Remote-first advising and yield follow-up.'
          : 'Field travel and appointment clustering for this territory.',
      },
    ],
    routingSuggestions: [
      `Assign ${selectedMapRegion.label} to ${selectedRecruiterOwner.toLowerCase()} with ${meetingMode.label.toLowerCase()} outreach.`,
      selectedMapRegion.label === 'International'
        ? 'Keep travel disabled and route meetings into visa-aware virtual follow-up.'
        : 'Offer in-person meetings first where alumni coverage and visit density are strong.',
      workbenchState.legacyFilter === 'only'
        ? 'Preserve family-affinity context on every recruiter and alumni handoff.'
        : 'Use legacy and sibling signals as tiebreakers for higher-touch follow-up.',
      `Carry the ${subdivision.label.toLowerCase()} cohort definition forward so assignments, travel, and reporting stay aligned.`,
    ],
    nextActions: [
      `Open ${selectedMapRegion.label} recruiter assignments.`,
      selectedMapRegion.label === 'International'
        ? 'Queue virtual information sessions and counselor-led follow-up.'
        : 'Generate travel stops and meeting windows from the active map slice.',
      'Send nearby alumni interview candidates into the local outreach queue.',
    ],
  }
  const routeCards = [
    {
      title: 'Recruiter-owned slice',
      count: `${NUMBER_FORMAT.format(recruiterAssignments)} active assignments`,
      detail: `${ownershipLane} drives the primary split for ${Math.round(promotedProspects * subdivision.recruiterBias)} people in ${period.label.toLowerCase()}.`,
    },
    {
      title: 'Alumni interview handoff',
      count: `${NUMBER_FORMAT.format(localInterviewCandidates)} local candidates`,
      detail: `${meetingMode.label} routing favors nearby alumni whenever geography and affinity stay above threshold.`,
    },
    {
      title: 'Travel + virtual plan',
      count: `${NUMBER_FORMAT.format(travelPlans)} travel clusters · ${NUMBER_FORMAT.format(virtualAppointments)} virtual holds`,
      detail: `${automationLane} remains attached so recruiters, workflows, and meeting plans stay synchronized.`,
    },
  ]

  return {
    workbenchState,
    period,
    subdivision,
    meetingMode,
    sourceMix,
    residency,
    filterMultiplier,
    sourceComplexity,
    populationTotal,
    mappedPopulation,
    mapQuery,
    mapTiles,
    selectedMapRegion,
    selectedRegionDetail,
    factorEntries,
    topFactors,
    summaryCards: [
      {
        label: workbenchState.populationType === 'suspects' ? 'Active suspect cohort' : 'Active prospect cohort',
        value: NUMBER_FORMAT.format(populationTotal),
        note: `${period.label} population tuned by source mix, GPA, residency, and yield emphasis.`,
      },
      {
        label: workbenchState.populationType === 'suspects' ? 'Promoted to prospect review' : 'Prospects in scorer',
        value: NUMBER_FORMAT.format(promotedProspects),
        note: workbenchState.populationType === 'suspects'
          ? 'Qualified suspects advance into higher-touch prospect workflows.'
          : 'Prospects stay bound to the active period rubric and routing rules.',
      },
      {
        label: 'Recruiter + alumni coverage',
        value: `${NUMBER_FORMAT.format(recruiterAssignments + alumniHandoffs)}`,
        note: `${NUMBER_FORMAT.format(recruiterAssignments)} recruiter-owned assignments plus ${NUMBER_FORMAT.format(alumniHandoffs)} alumni handoffs.`,
      },
      {
        label: 'Meeting plan load',
        value: `${NUMBER_FORMAT.format(inPersonAppointments)} / ${NUMBER_FORMAT.format(virtualAppointments)}`,
        note: 'In-person and virtual appointment demand adjusts with channel and travel emphasis.',
      },
    ],
    narrative: `${period.label} ${workbenchState.populationType} cohort from ${sourceMix.label.toLowerCase()}, filtered to ${genderLabel}, ${gpaLabel}, and ${residencyLabel}, then split by ${subdivision.label.toLowerCase()} with ${meetingMode.label.toLowerCase()} outreach. Top weighted factors: ${topFactors.map((factor) => factor.label).join(', ')}.`,
    routeCards,
  }
}

const RECRUITING_WORKFLOW_TEMPLATES = MARKETCIRCLE_WORKFLOW_TEMPLATES
const RECRUITING_COMMAND_TEMPLATES = MARKETCIRCLE_COMMAND_TEMPLATES
const RECRUITING_CAMPAIGN_WIZARD_STEPS = MARKETCIRCLE_CAMPAIGN_WIZARD_STEPS

const buildRecruitingCampaignPlanModel = (user) => {
  return buildMarketCircleCampaignPlanModel({
    workbenchState: getRecruitingWorkbenchState(user.id),
    periodConfig: RECRUITING_PERIOD_CONFIG,
  })
}

const buildRecruitingCampaignWizardDefaults = (campaignPlan) => {
  return buildMarketCircleCampaignWizardDefaults(campaignPlan)
}

const buildRecruitingCampaignDraftModel = (user) => {
  const workbenchState = getRecruitingWorkbenchState(user.id)
  const campaignPlan = buildRecruitingCampaignPlanModel(user)

  return buildMarketCircleCampaignDraftModel({
    workbenchState,
    campaignPlan,
  })
}

const buildRecruitingCampaignDashboardModel = (user) => {
  const workbenchState = getRecruitingWorkbenchState(user.id)
  const campaignPlan = buildRecruitingCampaignPlanModel(user)
  const workbench = buildRecruitingWorkbenchViewModel(user)

  return buildMarketCircleCampaignDashboardModel({
    workbenchState,
    campaignPlan,
    workbenchSummaryCards: workbench.summaryCards,
    numberFormatter: NUMBER_FORMAT,
  })
}

const renderRecruitingCampaignWizardStepFields = (workbenchState, campaignDashboard, currentStepId) => {
  if (currentStepId === 'foundation') {
    return `
      <div class="schedule-preference-editor">
        <label class="scenario-switch">
          <span>Campaign name</span>
          <input type="text" value="${workbenchState.campaignName}" data-recruiting-control="campaignName" />
        </label>
        <label class="theme-switch">
          <span>Campaign period</span>
          <select data-recruiting-control="campaignPeriod">
            ${renderRecruitingControlSelect(workbenchState.campaignPeriod, [
              { value: 'current_class', label: 'Current class' },
              { value: 'next_semester', label: 'Next semester' },
              { value: 'next_year', label: 'Next academic year' },
              { value: 'custom_period', label: 'Academic-calendar custom period' },
            ])}
          </select>
        </label>
        <label class="scenario-switch">
          <span>Audience</span>
          <input type="text" value="${workbenchState.campaignAudience}" data-recruiting-control="campaignAudience" />
        </label>
        <label class="theme-switch">
          <span>Geography</span>
          <select data-recruiting-control="campaignGeography">
            ${renderRecruitingControlSelect(workbenchState.campaignGeography, [
              { value: 'In-state', label: 'In-state' },
              { value: 'Regional', label: 'Regional' },
              { value: 'National', label: 'National' },
              { value: 'Custom territory', label: 'Custom territory' },
            ])}
          </select>
        </label>
      </div>
    `
  }

  if (currentStepId === 'channels') {
    return `
      <div class="schedule-preference-editor">
        <label class="scenario-switch">
          <span>Channels</span>
          <input type="text" value="${workbenchState.campaignChannels}" data-recruiting-control="campaignChannels" />
        </label>
        <label class="scenario-switch">
          <span>Male message</span>
          <input type="text" value="${workbenchState.campaignMaleMessage}" data-recruiting-control="campaignMaleMessage" />
        </label>
        <label class="scenario-switch">
          <span>Female message</span>
          <input type="text" value="${workbenchState.campaignFemaleMessage}" data-recruiting-control="campaignFemaleMessage" />
        </label>
        <label class="scenario-switch">
          <span>Media source</span>
          <input type="text" value="${workbenchState.campaignMediaSource}" data-recruiting-control="campaignMediaSource" />
        </label>
        <label class="scenario-switch">
          <span>Media reels</span>
          <input type="text" value="${workbenchState.campaignMediaReels}" data-recruiting-control="campaignMediaReels" />
        </label>
      </div>
    `
  }

  if (currentStepId === 'schedule') {
    return `
      <div class="schedule-preference-editor">
        <label class="scenario-switch">
          <span>Start date</span>
          <input type="text" value="${workbenchState.campaignStartDate}" data-recruiting-control="campaignStartDate" />
        </label>
        <label class="scenario-switch">
          <span>End date</span>
          <input type="text" value="${workbenchState.campaignEndDate}" data-recruiting-control="campaignEndDate" />
        </label>
        <label class="theme-switch">
          <span>Notify on</span>
          <select data-recruiting-control="campaignNotificationMode">
            ${renderRecruitingControlSelect(workbenchState.campaignNotificationMode, [
              { value: 'summary', label: 'Daily summary' },
              { value: 'milestones', label: 'Milestones' },
              { value: 'exceptions', label: 'Exceptions' },
              { value: 'all', label: 'All outcomes' },
            ])}
          </select>
        </label>
        <label class="theme-switch">
          <span>Delivery channel</span>
          <select data-recruiting-control="campaignNotificationChannel">
            ${renderRecruitingControlSelect(workbenchState.campaignNotificationChannel, [
              { value: 'SMS', label: 'SMS' },
              { value: 'Email', label: 'Email' },
              { value: 'Slack', label: 'Slack' },
            ])}
          </select>
        </label>
      </div>
    `
  }

  return `
    <div class="workflow-export-panel">
      <div class="calendar-action-row">
        <button type="button" class="secondary-button" data-recruiting-wizard-action="request_dashboard">Request dashboard</button>
        <button type="button" class="secondary-button" data-recruiting-wizard-action="reset">Reset campaign draft</button>
      </div>
      <pre class="json-preview">${escapeHtml(campaignDashboard.metadataPreview)}</pre>
    </div>
  `
}

const renderRecruitingCampaignWizard = (user, campaignDashboard) => {
  const workbenchState = getRecruitingWorkbenchState(user.id)
  const activeStep = RECRUITING_CAMPAIGN_WIZARD_STEPS[workbenchState.campaignWizardStep] || RECRUITING_CAMPAIGN_WIZARD_STEPS[0]
  const progressHtml = RECRUITING_CAMPAIGN_WIZARD_STEPS
    .map((step, index) => `<span class="payment-pill ${index === workbenchState.campaignWizardStep ? 'active-wizard-pill' : ''}">${index + 1}. ${step.label}</span>`)
    .join('')

  if (!workbenchState.campaignWizardActive) {
    return `
      <div class="workflow-export-panel">
        <p>Start with <strong>New campaign</strong> and the system will prompt for the metadata needed to complete the campaign.</p>
        <div class="calendar-action-row">
          <button type="button" class="secondary-button" data-recruiting-wizard-action="start">New campaign</button>
          <button type="button" class="secondary-button" data-recruiting-wizard-action="fill_from_command">Use parsed command</button>
          <button type="button" class="secondary-button" data-recruiting-wizard-action="request_dashboard">Request dashboard</button>
        </div>
      </div>
    `
  }

  return `
    <div class="workflow-export-panel">
      <div class="award-pill-row wizard-pill-row">${progressHtml}</div>
      <div class="panel campaign-wizard-panel">
        <p class="eyebrow accent">${activeStep.label}</p>
        <h3>${activeStep.prompt}</h3>
        ${renderRecruitingCampaignWizardStepFields(workbenchState, campaignDashboard, activeStep.id)}
      </div>
      <div class="calendar-action-row">
        <button type="button" class="secondary-button" data-recruiting-wizard-action="back" ${workbenchState.campaignWizardStep === 0 ? 'disabled' : ''}>Back</button>
        <button type="button" class="secondary-button" data-recruiting-wizard-action="next">${workbenchState.campaignWizardStep === RECRUITING_CAMPAIGN_WIZARD_STEPS.length - 1 ? 'Finish review' : 'Next prompt'}</button>
      </div>
    </div>
  `
}

const renderRecruitingNotifications = (notifications) => {
  return notifications
    .map(
      (entry) => `
        <article class="catalog-card workflow-step-card">
          <div class="object-card-top">
            <h4>${entry.title}</h4>
            <span>${entry.delivery}</span>
          </div>
          <p>${entry.detail}</p>
        </article>
      `,
    )
    .join('')
}

const buildRecruitingWorkflowDesignerModel = (user) => {
  const workbenchState = getRecruitingWorkbenchState(user.id)
  const prompt = (workbenchState.workflowPrompt || '').trim() || RECRUITING_DEFAULT_WORKBENCH.workflowPrompt
  const normalizedPrompt = prompt.toLowerCase()
  const period = RECRUITING_PERIOD_CONFIG[workbenchState.campaignPeriod]
  const subdivision = RECRUITING_SUBDIVISION_CONFIG[workbenchState.subdivisionMode]
  const meetingMode = RECRUITING_MEETING_MODE_CONFIG[workbenchState.meetingMode]

  const includes = (terms) => terms.some((term) => normalizedPrompt.includes(term))

  const signals = {
    suspects: includes(['suspect', 'lead feed', 'source list', 'purchased']),
    prospects: includes(['prospect', 'applicant', 'early decision', 'inquiry', 'direct admit']),
    scoring: includes(['score', 'rubric', 'academic fit', 'scholarship', 'criteria']),
    geography: includes(['geography', 'region', 'midwest', 'radius', 'territory', 'travel']),
    alumni: includes(['alumni', 'legacy', 'interview team', 'ambassador']),
    virtual: {
      hidden: true,
      enabled: includes(['virtual', 'sms', 'text', 'remote', 'video']),
    },
    travel: includes(['travel', 'school visit', 'roadshow', 'in-person', 'campus visit']),
    appointment: includes(['appointment', 'meeting', 'interview', 'visit']),
    scholarship: includes(['scholarship', 'aid', 'need', 'package']),
    approval: includes(['approve', 'review', 'provost', 'registrar', 'exception']),
  }

  const steps = [
    {
      label: 'Campaign intake',
      owner: 'Provost + registrar',
      detail: `Create a ${period.label.toLowerCase()} campaign brief from the prompt and bind targets, team, and source scope.`,
      output: 'Period-bound campaign shell with ownership and target metrics.',
    },
  ]

  if (signals.suspects || workbenchState.populationType === 'suspects') {
    steps.push({
      label: 'Source normalization',
      owner: 'Recruiting operations',
      detail: 'Normalize suspect feeds, dedupe person and organization records, and apply light-fit filters before high-touch routing.',
      output: 'Suspect cohort with source lineage and minimum-fit screen.',
    })
  }

  if (signals.prospects || workbenchState.populationType === 'prospects') {
    steps.push({
      label: 'Prospect qualification',
      owner: 'Recruiting lead',
      detail: 'Promote qualified people into prospect review using inquiry, early-decision, direct-admit, and affinity signals.',
      output: 'Recruiter-ready prospect slice tied to the campaign period.',
    })
  }

  if (signals.scoring || signals.scholarship || workbenchState.populationType === 'prospects') {
    steps.push({
      label: 'Rubric scoring',
      owner: 'Admissions scorer',
      detail: 'Score the cohort against the active period rubric, including academic fit, yield, and aid sensitivity where requested.',
      output: 'Versioned score band with scholarship and review flags.',
    })
  }

  steps.push({
    label: 'Cohort subdivision',
    owner: 'Recruiting lead',
    detail: `Split the cohort by ${subdivision.label.toLowerCase()} so outreach ownership, travel, and reporting stay aligned.`,
    output: `${subdivision.slices} reusable cohort slices ready for assignment.`,
  })

  steps.push({
    label: 'Recruiter routing',
    owner: 'Recruiting manager',
    detail: 'Assign each slice to a recruiter or workflow lane based on score, capacity, and regional coverage.',
    output: 'Recruiter queue with coverage rules and escalation path.',
  })

  if (signals.alumni) {
    steps.push({
      label: 'Alumni handoff',
      owner: 'Alumni captain',
      detail: 'Route nearby legacy or affinity-heavy slices to geographically close alumni for in-person interviews.',
      output: 'Interview team assignments with accept/decline status.',
    })
  }

  if (signals.travel || workbenchState.meetingMode === 'in_person') {
    steps.push({
      label: 'Travel planning',
      owner: 'Field recruiter',
      detail: 'Cluster school visits, local meetings, and counselor stops into a travel plan derived from the same cohort definition.',
      output: 'Travel plan with appointment windows and regional stops.',
    })
  }

  if (signals.virtual.enabled || workbenchState.meetingMode !== 'in_person') {
    steps.push({
      label: 'Virtual outreach',
      owner: 'Digital engagement',
      detail: `Offer ${meetingMode.label.toLowerCase()} appointments, SMS nudges, and reminders when in-person coverage is weak or delayed.`,
      output: 'Virtual hold queue with reminders and channel preference.',
    })
  }

  if (signals.appointment) {
    steps.push({
      label: 'Meeting orchestration',
      owner: 'Scheduler service',
      detail: 'Create meeting holds, protect recruiter calendars, and preserve transcripts and outcomes back on the cohort record.',
      output: 'Confirmed appointments with transcript and disposition hooks.',
    })
  }

  steps.push({
    label: 'Outcome review',
    owner: signals.approval ? 'Provost or registrar review' : 'Recruiting lead',
    detail: 'Review unresolved high-fit prospects, empty assignment lanes, and period exceptions before release to the next workflow.',
    output: 'Decision-ready queue with traceable exceptions.',
  })

  const branches = [
    workbenchState.populationType === 'suspects'
      ? 'If a suspect clears baseline fit, promote to prospect review; otherwise keep the person in broad nurture.'
      : 'If a prospect misses the current score threshold, hold for re-score or redirect to lower-touch outreach.',
    signals.alumni
      ? 'If geography and affinity are strong, hand the slice to a nearby alumni team before recruiter travel is booked.'
      : 'If local alumni coverage is absent, keep ownership with the recruiter or a virtual outreach workflow.',
    signals.travel || workbenchState.meetingMode === 'in_person'
      ? 'If in-person demand exceeds travel capacity, spill lower-priority meetings into virtual scheduling.'
      : 'If virtual response stalls, escalate the highest-fit students into counselor or recruiter follow-up.',
  ]

  const inferenceCards = [
    {
      label: 'Drafted tasks',
      value: `${steps.length}`,
      note: 'AI breaks the prompt into scheduler-ready workflow stages with explicit owners and outputs.',
    },
    {
      label: 'Branch paths',
      value: `${branches.length}`,
      note: 'Each flow includes promotion, routing, and meeting-mode fallback logic for human review.',
    },
    {
      label: 'Notification lanes',
      value: `${signals.virtual.enabled ? 'SMS + email' : 'Email + task queue'}`,
      note: 'Outbound communication mode is inferred from the prompt and the selected meeting model.',
    },
    {
      label: 'Approval scope',
      value: signals.approval ? 'Provost / registrar' : 'Recruiting lead',
      note: 'Governance escalates automatically when the prompt mentions higher-trust review or exceptions.',
    },
  ]

  const inferredSignals = [
    period.label,
    workbenchState.populationType === 'suspects' ? 'Suspect workflow' : 'Prospect workflow',
    subdivision.label,
    meetingMode.label,
    ...(signals.alumni ? ['Alumni routing'] : []),
    ...(signals.travel ? ['Travel planning'] : []),
    ...(signals.virtual.hidden ? [] : ['SMS / virtual nudges']),
    ...(signals.scoring ? ['Rubric scoring'] : []),
  ]

  return {
    prompt,
    branches,
    steps,
    inferenceCards,
    inferredSignals,
  }
}

const slugifyLabel = (value = '') => {
  return String(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

const inferRecruitingStepExecutionType = (step) => {
  if (step.label === 'Virtual outreach' || step.label === 'Alumni handoff') {
    return 'sms'
  }

  if (step.label === 'Outcome review' || step.label === 'Meeting orchestration') {
    return 'task'
  }

  if (step.label === 'Campaign intake') {
    return 'text'
  }

  return 'api'
}

const buildRecruitingStepConfig = ({ step, workbenchState, workbench, workflowDesigner }) => {
  const executionType = inferRecruitingStepExecutionType(step)

  if (executionType === 'text') {
    return {
      message: `Create ${workbench.period.label.toLowerCase()} recruiting campaign for ${workbenchState.populationType} with ${workbench.subdivision.label.toLowerCase()} routing.`,
    }
  }

  if (executionType === 'sms') {
    return {
      to: workbenchState.populationType === 'suspects' ? '{{suspect.primary_phone}}' : '{{prospect.primary_phone}}',
      message: step.label === 'Alumni handoff'
        ? 'New local interview candidate ready for alumni review: {{person.full_name}}'
        : 'You still have recruiting next steps. Pick a meeting time or reply for help.',
      human_workflow: step.label === 'Alumni handoff',
      timeout_seconds: step.label === 'Alumni handoff' ? 7200 : 1800,
      remediation_action: step.label === 'Alumni handoff' ? 'email' : 'retry',
      remediation_email: step.label === 'Alumni handoff' ? 'alumni-ops@example.edu' : undefined,
      retry_times: step.label === 'Virtual outreach' ? 2 : undefined,
    }
  }

  if (executionType === 'task') {
    return {
      task_id: step.label === 'Meeting orchestration' ? 'scheduler-appointment-orchestration-template' : 'provost-registrar-review-template',
      handoff_context: {
        campaign_period: workbench.period.label,
        population_type: workbenchState.populationType,
        prompt: workflowDesigner.prompt,
      },
    }
  }

  return {
    url: step.label === 'Rubric scoring'
      ? 'https://example.edu/api/recruiting/rubric-score'
      : step.label === 'Recruiter routing'
      ? 'https://example.edu/api/recruiting/route-cohort'
      : step.label === 'Travel planning'
      ? 'https://example.edu/api/recruiting/travel-plan'
      : 'https://example.edu/api/recruiting/workflow-step',
    method: 'POST',
    intent_expression: step.label === 'Recruiter routing' ? 'cohort.score_band exists' : undefined,
    payload_template: {
      campaign_period: workbenchState.campaignPeriod,
      population_type: workbenchState.populationType,
      subdivision_mode: workbenchState.subdivisionMode,
      step: step.label,
    },
  }
}

const buildSchedulerFlowGraphFromRecruiting = ({ user, workbenchState, workbench, workflowDesigner }) => {
  const decisionStepId = 'step-routing-decision'
  const laneY = {
    alumni: 48,
    core: 148,
    field: 272,
    digital: 396,
  }
  const labelToLane = {
    'Campaign intake': 'core',
    'Source normalization': 'core',
    'Prospect qualification': 'core',
    'Rubric scoring': 'core',
    'Cohort subdivision': 'core',
    'Recruiter routing': 'core',
    'Routing decision': 'core',
    'Alumni handoff': 'alumni',
    'Travel planning': 'field',
    'Virtual outreach': 'digital',
    'Meeting orchestration': 'field',
    'Outcome review': 'core',
  }
  const branchOrderedLabels = ['Alumni handoff', 'Travel planning', 'Virtual outreach', 'Meeting orchestration']
  const coreStepsBeforeDecision = []
  const branchSteps = []
  let finalReviewStep = null

  workflowDesigner.steps.forEach((step) => {
    if (step.label === 'Outcome review') {
      finalReviewStep = step
      return
    }

    if (branchOrderedLabels.includes(step.label)) {
      branchSteps.push(step)
      return
    }

    coreStepsBeforeDecision.push(step)
  })

  const recruiterRoutingIndex = coreStepsBeforeDecision.findIndex((step) => step.label === 'Recruiter routing')
  const firstChannelStep = branchSteps[0]
  const shouldInsertDecision = recruiterRoutingIndex !== -1 && firstChannelStep && workflowDesigner.branches.length

  const orderedSteps = [...coreStepsBeforeDecision]

  if (shouldInsertDecision) {
    orderedSteps.splice(recruiterRoutingIndex + 1, 0, {
      label: 'Routing decision',
      owner: 'Recruiting manager',
      detail: 'Evaluate routing conditions to decide whether the cohort enters high-touch field lanes or a lighter digital path.',
      output: 'YES and NO branch exits for downstream outreach handling.',
      isSyntheticDecision: true,
    })
  }

  orderedSteps.push(...branchOrderedLabels
    .map((label) => branchSteps.find((step) => step.label === label))
    .filter(Boolean))

  if (finalReviewStep) {
    orderedSteps.push(finalReviewStep)
  }

  const decisionColumnIndex = orderedSteps.findIndex((step) => step.label === 'Routing decision')
  const yesPathLabels = branchOrderedLabels.filter((label) => orderedSteps.some((step) => step.label === label))
  const yesPathStartLabel = yesPathLabels[0] || (finalReviewStep ? finalReviewStep.label : null)
  const noPathStartLabel = orderedSteps.some((step) => step.label === 'Virtual outreach')
    ? 'Virtual outreach'
    : finalReviewStep?.label || null

  const flowSteps = orderedSteps.map((step, index) => {
    const lane = labelToLane[step.label] || 'core'
    const branchOffset = shouldInsertDecision && index > decisionColumnIndex ? 1 : 0
    const positionX = 140 + ((index + branchOffset) * 240)
    const positionY = laneY[lane]

    return {
      id: step.isSyntheticDecision ? decisionStepId : `step-${index + 1}-${slugifyLabel(step.label)}`,
      name: step.label,
      execution_type: step.isSyntheticDecision ? 'decision' : inferRecruitingStepExecutionType(step),
      config: step.isSyntheticDecision
        ? {
            decision_mode: 'or',
            decision_conditions: workflowDesigner.branches,
            intent_expression: 'cohort.priority_score >= 80',
          }
        : buildRecruitingStepConfig({ step, workbenchState, workbench, workflowDesigner }),
      order_index: index,
      position_x: positionX,
      position_y: positionY,
      lane,
    }
  })

  const normalizedSteps = flowSteps.map((step, index) => ({
    ...step,
    task_id: `recruiting-${user.id}`,
    order_index: index,
  }))

  const connections = []

  const getStepByName = (name) => normalizedSteps.find((step) => step.name === name)
  const connect = (sourceStepId, targetStepId, label) => {
    if (!sourceStepId || !targetStepId || sourceStepId === targetStepId) {
      return
    }

    const connectionId = `connection-${slugifyLabel(sourceStepId)}-${slugifyLabel(targetStepId)}-${slugifyLabel(label)}`

    if (connections.some((connection) => connection.id === connectionId)) {
      return
    }

    connections.push({
      id: connectionId,
      source_step_id: sourceStepId,
      target_step_id: targetStepId,
      label,
    })
  }

  const preDecisionNames = shouldInsertDecision
    ? coreStepsBeforeDecision.map((step) => step.label).concat('Routing decision')
    : orderedSteps.map((step) => step.label)

  preDecisionNames.forEach((name, index) => {
    const currentStep = getStepByName(name)
    const nextStep = getStepByName(preDecisionNames[index + 1])

    if (currentStep && nextStep) {
      connect(currentStep.id, nextStep.id, 'then')
    }
  })

  if (shouldInsertDecision) {
    const decisionStep = getStepByName('Routing decision')
    const yesTarget = yesPathStartLabel ? getStepByName(yesPathStartLabel) : finalReviewStep ? getStepByName(finalReviewStep.label) : null
    const noTarget = noPathStartLabel ? getStepByName(noPathStartLabel) : finalReviewStep ? getStepByName(finalReviewStep.label) : null

    connect(decisionStep?.id, yesTarget?.id, 'YES')
    connect(decisionStep?.id, noTarget?.id, 'NO')
  }

  yesPathLabels.forEach((label, index) => {
    const currentStep = getStepByName(label)
    const nextStep = getStepByName(yesPathLabels[index + 1])

    if (currentStep && nextStep) {
      connect(currentStep.id, nextStep.id, 'then')
    }
  })

  if (finalReviewStep) {
    const finalReviewNode = getStepByName(finalReviewStep.label)
    const branchTerminalCandidates = [
      yesPathLabels[yesPathLabels.length - 1],
      noPathStartLabel,
    ].filter(Boolean)

    branchTerminalCandidates.forEach((label) => {
      const sourceStep = getStepByName(label)

      if (sourceStep && finalReviewNode && sourceStep.id !== finalReviewNode.id) {
        connect(sourceStep.id, finalReviewNode.id, label === noPathStartLabel && label !== yesPathLabels[yesPathLabels.length - 1] ? 'merge' : 'then')
      }
    })
  }

  return {
    steps: normalizedSteps.map(({ task_id, lane, ...step }) => step),
    connections,
    layoutHints: {
      decision_step_id: shouldInsertDecision ? decisionStepId : null,
      lane_y: laneY,
      yes_path_labels: yesPathLabels,
      no_path_entry_label: noPathStartLabel,
      merge_target_label: finalReviewStep?.label || null,
    },
  }
}

const buildRecruitingWorkflowExportModel = (user) => {
  const campaignPlan = buildRecruitingCampaignPlanModel(user)
  const campaignDraft = buildRecruitingCampaignDraftModel(user)
  const campaignDashboard = buildRecruitingCampaignDashboardModel(user)
  const workbenchState = getRecruitingWorkbenchState(user.id)
  const workbench = buildRecruitingWorkbenchViewModel(user)
  const workflowDesigner = buildRecruitingWorkflowDesignerModel(user)
  const campaignId = `recruiting-${workbenchState.campaignPeriod}-${workbenchState.populationType}-${user.id}`
  const availableFrom = new Date()
  const availableUntil = new Date(availableFrom.getTime() + (180 * 24 * 60 * 60 * 1000))
  const schedulerFlowGraph = buildSchedulerFlowGraphFromRecruiting({ user, workbenchState, workbench, workflowDesigner })
  const factorWeights = workbench.factorEntries.map((factor) => ({
    factor_key: factor.key,
    label: factor.label,
    weight_input: factor.value,
    normalized_share: factor.share,
  }))
  const branches = workflowDesigner.branches.map((branch, index) => ({
    id: `branch_${index + 1}`,
    condition: branch,
  }))
  const exportPayload = {
    schema_version: '2026-08-26.recruiting-workflow.v2',
    workflow_type: 'recruiting_campaign_orchestration',
    source: 'HigherEd recruiting workspace',
    generated_at: new Date().toISOString(),
    campaign_command: {
      input: campaignPlan.command,
      draft: campaignPlan.draftPayload,
      marketcircle_request: campaignPlan.request,
      marketcircle_response: campaignPlan.response,
    },
    marketcircle_operations: {
      command_parse: {
        request: campaignPlan.request,
        response: campaignPlan.response,
      },
      draft_initialize: {
        request: campaignDraft.request,
        response: campaignDraft.response,
      },
      dashboard_preview: {
        request: campaignDashboard.request,
        response: campaignDashboard.response,
      },
    },
    campaign: {
      id: campaignId,
      period_key: workbenchState.campaignPeriod,
      period_label: workbench.period.label,
      population_type: workbenchState.populationType,
      subdivision_mode: workbenchState.subdivisionMode,
      subdivision_label: workbench.subdivision.label,
      meeting_mode: workbenchState.meetingMode,
      meeting_mode_label: workbench.meetingMode.label,
      narrative: workbench.narrative,
    },
    governance: {
      primary_owners: ['Provost', 'Registrar'],
      execution_owner: workflowDesigner.inferenceCards.find((card) => card.label === 'Approval scope')?.value || 'Recruiting lead',
      record_objects: ['person', 'organization', 'campaign', 'cohort', 'workflow'],
    },
    cohort: {
      active_population: Number.parseInt(String(workbench.summaryCards[0].value).replace(/,/g, ''), 10),
      promoted_or_scored_population: Number.parseInt(String(workbench.summaryCards[1].value).replace(/,/g, ''), 10),
      factor_weights: factorWeights,
      inferred_signals: workflowDesigner.inferredSignals,
    },
    routing: {
      route_cards: workbench.routeCards,
      branch_rules: branches,
      notifications: [
        {
          channel: workflowDesigner.inferredSignals.includes('SMS / virtual nudges') ? 'sms' : 'email',
          trigger: 'No meeting scheduled after routing',
          audience: workbenchState.populationType === 'suspects' ? 'suspect cohort' : 'prospect cohort',
        },
        {
          channel: 'task_queue',
          trigger: 'High-fit unresolved candidate',
          audience: 'recruiting team',
        },
      ],
    },
    scheduler_task_create: {
      name: `${workbench.period.label} ${workbenchState.populationType} orchestration`,
      description: workflowDesigner.prompt,
      owner: 'Provost + Registrar',
      security_level: 'standard',
      status: 'draft',
      execution_type: 'task',
      available_from: availableFrom.toISOString(),
      available_until: availableUntil.toISOString(),
      steps: [],
    },
    scheduler_flow_graph: {
      steps: schedulerFlowGraph.steps,
      connections: schedulerFlowGraph.connections,
    },
    scheduler_handoff: {
      engine: 'scheduler',
      endpoint_shape: 'ScheduledTaskCreate + FlowGraphUpdate',
      prompt: workflowDesigner.prompt,
      inferred_execution_types: [...new Set(schedulerFlowGraph.steps.map((step) => step.execution_type))],
      task_count: schedulerFlowGraph.steps.length,
      connection_count: schedulerFlowGraph.connections.length,
      layout_hints: schedulerFlowGraph.layoutHints,
    },
  }

  return {
    fileName: `${campaignId}-workflow.json`,
    payload: exportPayload,
    preview: JSON.stringify(exportPayload, null, 2),
  }
}

const getUserById = (userId) => {
  return sampleUsers.find((user) => user.id === userId) || sampleUser
}

const mergeUserSchedulePreferences = (user) => {
  const override = schedulePreferenceOverrides[user.id]

  if (!override) {
    return user
  }

  return {
    ...user,
    schedulePreferences: {
      ...(user.schedulePreferences || {}),
      ...override,
    },
  }
}

const mergeUserScheduleEdits = (user) => {
  const override = scheduleEditOverrides[user.id]

  if (!override) {
    return user
  }

  return {
    ...user,
    scheduleEdits: {
      ...(user.scheduleEdits || {}),
      ...override,
    },
  }
}

const getBaseSchedulePreferences = (userId) => {
  return getUserById(userId).schedulePreferences || {}
}

const getTimeOptionIndex = (value) => {
  const index = TIME_WINDOW_OPTIONS.indexOf(value)
  return index === -1 ? 0 : index
}

const normalizeSchedulePreferences = (schedulePreferences = {}) => {
  const earliestClassTime = schedulePreferences.earliestClassTime || '10:00 AM'
  const latestClassTime = schedulePreferences.latestClassTime || '6:00 PM'
  const earliestIndex = getTimeOptionIndex(earliestClassTime)
  const latestIndex = getTimeOptionIndex(latestClassTime)
  const normalizedStart = earliestIndex <= latestIndex ? earliestClassTime : latestClassTime
  const normalizedEnd = latestIndex >= earliestIndex ? latestClassTime : earliestClassTime

  return {
    ...schedulePreferences,
    earliestClassTime: normalizedStart,
    latestClassTime: normalizedEnd,
  }
}

const saveSchedulePreferenceOverride = (userId, nextSchedulePreferences) => {
  schedulePreferenceOverrides = {
    ...schedulePreferenceOverrides,
    [userId]: normalizeSchedulePreferences(nextSchedulePreferences),
  }
  writeSchedulePreferenceOverrides()
}

const resetSchedulePreferenceOverride = (userId) => {
  schedulePreferenceOverrides = Object.fromEntries(
    Object.entries(schedulePreferenceOverrides).filter(([key]) => key !== userId),
  )
  writeSchedulePreferenceOverrides()
}

const saveScheduleEditOverride = (userId, nextScheduleEdits) => {
  scheduleEditOverrides = {
    ...scheduleEditOverrides,
    [userId]: nextScheduleEdits,
  }
  writeScheduleEditOverrides()
}

const resetScheduleEditOverride = (userId) => {
  scheduleEditOverrides = Object.fromEntries(
    Object.entries(scheduleEditOverrides).filter(([key]) => key !== userId),
  )
  writeScheduleEditOverrides()
}

const getActiveUser = () => {
  // applyStudentOverride merges @highered/demo-state last, so a stage advanced
  // on any surface is reflected here. The lifecycle stage is still derived by
  // the contract from these flags — nothing stores a stage.
  return applyStudentOverride(
    mergeUserScheduleEdits(mergeUserSchedulePreferences(getUserById(activeScenarioId)))
  )
}

const readCatalogWorkbenchOverrides = () => {
  const stored = window.localStorage.getItem(STORAGE_KEYS.catalogWorkbench)

  if (!stored) {
    return {}
  }

  try {
    return JSON.parse(stored)
  } catch {
    return {}
  }
}

let catalogWorkbenchOverrides = readCatalogWorkbenchOverrides()
let catalogQueryStates = {}
let catalogQueryRequestSequence = 0

const writeCatalogWorkbenchOverrides = () => {
  window.localStorage.setItem(STORAGE_KEYS.catalogWorkbench, JSON.stringify(catalogWorkbenchOverrides))
}

const getDefaultCatalogRole = (user = {}) => {
  if ((user.roles || []).some((role) => ['staff', 'academic-advisor', 'registrar', 'educator'].includes(role))) {
    return 'academic-advisor'
  }

  if ((user.roles || []).includes('enrollee')) {
    return 'new-student'
  }

  if ((user.roles || []).some((role) => ['student-full', 'student-part'].includes(role))) {
    return 'returning-student'
  }

  return 'applicant'
}

const getCatalogWorkbenchDefaults = (user = {}) => {
  const roleKey = getDefaultCatalogRole(user)
  const roleProfile = pointOfViewCatalog[roleKey] || pointOfViewCatalog['returning-student']

  return {
    roleKey,
    queryText: roleProfile.prompts[0] || 'What classes fit my role and schedule?',
    ...normalizeCatalogMarketplaceState({}, user),
  }
}

const normalizeCatalogWorkbenchState = (state = {}, user = {}) => {
  const defaults = getCatalogWorkbenchDefaults(user)
  const roleKey = pointOfViewCatalog[state.roleKey] ? state.roleKey : defaults.roleKey
  const fallbackQuery = pointOfViewCatalog[roleKey]?.prompts[0] || defaults.queryText
  const queryText = String(state.queryText || fallbackQuery).trim()

  return {
    roleKey,
    queryText: queryText || fallbackQuery,
    ...normalizeCatalogMarketplaceState(state, user),
  }
}

const getCatalogWorkbenchState = (userId, user = getActiveUser()) => {
  return normalizeCatalogWorkbenchState(catalogWorkbenchOverrides[userId], user)
}

const saveCatalogWorkbenchOverride = (userId, nextState, user = getActiveUser()) => {
  catalogWorkbenchOverrides = {
    ...catalogWorkbenchOverrides,
    [userId]: normalizeCatalogWorkbenchState(nextState, user),
  }
  writeCatalogWorkbenchOverrides()
}

const resetCatalogWorkbenchOverride = (userId) => {
  catalogWorkbenchOverrides = Object.fromEntries(
    Object.entries(catalogWorkbenchOverrides).filter(([key]) => key !== userId),
  )
  writeCatalogWorkbenchOverrides()
}

const getCatalogQueryState = (userId) => catalogQueryStates[userId] || {
  status: 'idle',
  results: [],
  documents: 0,
  error: null,
  query: '',
}

const setCatalogQueryState = (userId, state) => {
  catalogQueryStates = { ...catalogQueryStates, [userId]: state }
}

const runCatalogQuery = async (user) => {
  const query = getCatalogWorkbenchState(user.id, user).queryText
  const config = getQueryCatalogRuntimeConfig()
  const requestId = ++catalogQueryRequestSequence
  setCatalogQueryState(user.id, { ...getCatalogQueryState(user.id), status: 'loading', error: null, query })
  renderApp()
  try {
    const documents = await discoverCatalogKnowledge({ config })
    const results = await searchCatalogKnowledge(query, {
      config,
      documentIds: documents.map((document) => document.id),
    })
    if (requestId !== catalogQueryRequestSequence) return
    setCatalogQueryState(user.id, { status: 'success', results, documents: documents.length, error: null, query })
  } catch (error) {
    if (requestId !== catalogQueryRequestSequence) return
    setCatalogQueryState(user.id, {
      ...getCatalogQueryState(user.id), status: 'error', results: [], error: error.message || 'Catalog retrieval failed.', query,
    })
  }
  renderApp()
}

const tokenizeCatalogText = (value = '') => {
  return String(value).toLowerCase().match(/[a-z0-9]+/g) || []
}

const buildCatalogRagCorpus = (user = {}, roleKey = 'returning-student') => {
  const roleProfile = pointOfViewCatalog[roleKey] || pointOfViewCatalog['returning-student']
  const catalogCourses = ['academic-advisor', 'registrar'].includes(roleKey)
    ? courseCatalogModel.catalogCourses
    : courseCatalogModel.getCatalogCoursesForUser(user)

  return [
    {
      id: 'catalog-overview',
      kind: 'overview',
      title: `${roleProfile.label} catalog overview`,
      summary: `Search facets: ${courseCatalogModel.searchFacets.join(', ')}. Registration rules: ${courseCatalogModel.rulesEngineChecks.join('; ')}.`,
      detail: courseCatalogModel.versioningPrinciples.join(' '),
      text: [
        roleProfile.label,
        roleProfile.audience,
        roleProfile.prompts.join(' '),
        courseCatalogModel.searchFacets.join(' '),
        courseCatalogModel.sectionAttributes.join(' '),
        courseCatalogModel.rulesEngineChecks.join(' '),
        courseCatalogModel.scheduleViews.join(' '),
        courseCatalogModel.versioningPrinciples.join(' '),
      ].join(' '),
      tags: ['overview', 'registration-rules'],
      citation: 'courseCatalogModel',
      priority: 6,
      roleKeys: ['applicant', 'new-student', 'returning-student', 'academic-advisor', 'registrar'],
    },
    ...courseCatalogModel.academicPeriods.map((period) => ({
      id: `period-${period.id}`,
      kind: 'period',
      title: period.label,
      summary: `${period.status}. ${period.note}`,
      detail: `Version status: ${period.status}. Updated ${period.updatedBy || 'registrar office'}.`,
      text: [period.label, period.status, period.note, period.id].join(' '),
      tags: ['academic-period'],
      citation: period.id,
      priority: 2,
      roleKeys: ['academic-advisor', 'registrar', 'returning-student'],
    })),
    ...courseCatalogModel.coverageViews.map((view) => ({
      id: `coverage-${view.subject.toLowerCase()}`,
      kind: 'coverage',
      title: `${view.subject} capacity`,
      summary: `${view.coverage} with ${view.enrollment} enrollment.`,
      detail: view.note,
      text: [view.subject, view.coverage, view.enrollment, view.note].join(' '),
      tags: ['capacity', 'coverage'],
      citation: view.subject,
      priority: 1,
      roleKeys: ['academic-advisor', 'registrar'],
    })),
    ...catalogCourses.map((course) => ({
      id: course.id,
      kind: 'course',
      title: `${course.code} ${course.title}`,
      summary: `${course.subject} · ${course.schedule} · ${course.format}`,
      detail: course.notes,
      text: [
        course.code,
        course.title,
        course.subject,
        course.format,
        course.schedule,
        course.instructor,
        course.status,
        course.level,
        course.tags.join(' '),
        course.requiredFor.join(' '),
        course.programEligibility.join(' '),
        course.notes,
      ].join(' '),
      tags: course.tags,
      citation: course.version,
      course,
      priority: course.status === 'Open' ? 5 : 3,
      roleKeys: ['applicant', 'new-student', 'returning-student', 'academic-advisor', 'registrar'],
    })),
  ]
}

const buildCatalogRagAnswer = (user = {}, state = getCatalogWorkbenchDefaults(user)) => {
  const roleProfile = pointOfViewCatalog[state.roleKey] || pointOfViewCatalog['returning-student']
  const corpus = buildCatalogRagCorpus(user, state.roleKey)
  const queryText = String(state.queryText || '').trim()
  const queryTokens = tokenizeCatalogText(queryText)

  const rankedDocs = corpus
    .map((doc) => {
      const docTokens = tokenizeCatalogText(doc.text)
      const overlap = queryTokens.reduce((count, token) => count + (docTokens.includes(token) ? 1 : 0), 0)
      const courseCodeMatch = doc.course?.code && queryText.toLowerCase().includes(doc.course.code.toLowerCase()) ? 10 : 0
      const titleMatch = doc.course?.title && queryText.toLowerCase().includes(doc.course.title.toLowerCase()) ? 6 : 0
      const roleBonus = doc.roleKeys?.includes(state.roleKey) ? 4 : 0
      const promptBonus = queryTokens.length && roleProfile.prompts.some((prompt) => prompt.toLowerCase().includes(queryText.toLowerCase())) ? 2 : 0

      return {
        ...doc,
        score: (doc.priority || 0) + overlap * 2 + courseCodeMatch + titleMatch + roleBonus + promptBonus,
      }
    })
    .sort((left, right) => right.score - left.score)

  const topDocs = (queryTokens.length ? rankedDocs : rankedDocs.filter((doc) => doc.kind === 'course').sort((left, right) => right.score - left.score))
    .slice(0, 4)

  const matchedCourses = topDocs.filter((doc) => doc.course).slice(0, 3)
  const answer = queryTokens.length
    ? `For the ${roleProfile.label} lens, I found ${topDocs.length} catalog matches for “${queryText}”.`
    : `Use the ${roleProfile.label} lens to ask for courses, rules, or schedule fit. Start with one of the suggested prompts below.`

  const recommendation = matchedCourses.length
    ? `Best course matches: ${matchedCourses.map((doc) => doc.course.code).join(', ')}. Compare schedule, seats, and registration rules before committing.`
    : 'Ask for a course code, subject, or rule topic to get a tighter answer.'

  const ruleMatches = courseCatalogModel.rulesEngineChecks.slice(0, 3)

  return {
    roleProfile,
    queryText,
    answer,
    recommendation,
    ruleMatches,
    topDocs,
    matchedCourses,
    suggestedPrompts: roleProfile.prompts.slice(0, 4),
  }
}

const buildCatalogSchedulePlanner = (user = {}) => {
  const scheduleOptions = buildMockStudentScheduleOptions(user, {
    task: 'registration_guidance',
    context: {
      schedulePreferences: user.schedulePreferences || {},
      draftScheduleEdits: user.scheduleEdits || {},
    },
  })

  const scheduleDecision = buildMockScheduleDecision(scheduleOptions)

  return {
    scheduleOptions,
    scheduleDecision,
    registrationRules: courseCatalogModel.rulesEngineChecks,
    summary: scheduleOptions.length
      ? `${scheduleOptions.filter((option) => option.passed).length} of 3 attempts pass the current rules.`
      : 'No schedule attempts could be generated yet.',
  }
}

const readToken = (name) => getComputedStyle(root).getPropertyValue(name).trim()

// These are read from tokens.css before the initial theme is applied. That
// keeps the custom editor's reset palette in the same contract as the presets.
const defaultCustomTheme = {
  bg: readToken('--custom-default-bg'),
  bgElevated: readToken('--custom-default-bg-elevated'),
  bgMuted: readToken('--custom-default-bg-muted'),
  panel: readToken('--custom-default-panel'),
  border: readToken('--custom-default-border'),
  text: readToken('--custom-default-text'),
  textSoft: readToken('--custom-default-text-soft'),
  accent: readToken('--custom-default-accent'),
  accentStrong: readToken('--custom-default-accent-strong'),
}

const getCustomThemeState = () => {
  try {
    const parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEYS.customTheme) || '{}')
    return {
      ...defaultCustomTheme,
      ...parsed,
    }
  } catch (error) {
    return { ...defaultCustomTheme }
  }
}

const applyCustomThemePalette = (customTheme = getCustomThemeState()) => {
  const palette = {
    bg: customTheme.bg || defaultCustomTheme.bg,
    bgElevated: customTheme.bgElevated || defaultCustomTheme.bgElevated,
    bgMuted: customTheme.bgMuted || defaultCustomTheme.bgMuted,
    panel: customTheme.panel || defaultCustomTheme.panel,
    border: customTheme.border || defaultCustomTheme.border,
    text: customTheme.text || defaultCustomTheme.text,
    textSoft: customTheme.textSoft || defaultCustomTheme.textSoft,
    accent: customTheme.accent || defaultCustomTheme.accent,
    accentStrong: customTheme.accentStrong || defaultCustomTheme.accentStrong,
  }

  root.style.setProperty('--bg', palette.bg)
  root.style.setProperty('--bg-elevated', palette.bgElevated)
  root.style.setProperty('--bg-muted', palette.bgMuted)
  root.style.setProperty('--panel', palette.panel)
  root.style.setProperty('--border', palette.border)
  root.style.setProperty('--text', palette.text)
  root.style.setProperty('--text-soft', palette.textSoft)
  root.style.setProperty('--accent', palette.accent)
  root.style.setProperty('--accent-strong', palette.accentStrong)
}

const resetCustomThemePalette = () => {
  root.style.removeProperty('--bg')
  root.style.removeProperty('--bg-elevated')
  root.style.removeProperty('--bg-muted')
  root.style.removeProperty('--panel')
  root.style.removeProperty('--border')
  root.style.removeProperty('--text')
  root.style.removeProperty('--text-soft')
  root.style.removeProperty('--accent')
  root.style.removeProperty('--accent-strong')
  window.localStorage.setItem(STORAGE_KEYS.customTheme, JSON.stringify(defaultCustomTheme))
}

const THEME_PRESET_GALLERY = portalThemes.filter((theme) => theme.value !== 'custom')

const THEME_PREVIEW_SECTIONS = [
  { id: 'overview', label: 'Overview', subtitle: 'Opening portal' },
  { id: 'student', label: 'Student', subtitle: 'Academic services' },
  { id: 'teacher', label: 'Teacher', subtitle: 'Grading workflow' },
  { id: 'work', label: 'Work', subtitle: 'Operations portal' },
]

const themeOptions = portalThemes
  .map((theme) => html`<option value="${theme.value}">${theme.label}</option>`)

const scenarioOptions = sampleUsers
  .map((user) => html`<option value="${user.id}">${user.persona}</option>`)


const getCurrentRoute = () => {
  const hash = window.location.hash.replace('#', '').trim()
  // Staff and administrators land on the approver inbox; everyone else on the overview.
  return hash || landingViewFor(getActiveUser())
}

const parseRoute = (route) => {
  const [sectionId, itemId, childIndex] = route.split('/')

  return {
    route,
    sectionId: route === 'overview' ? null : sectionId,
    itemId: itemId || null,
    childIndex: childIndex === undefined ? null : Number(childIndex),
  }
}

const getSectionByRoute = (user, route) => {
  const visibleSections = getVisibleProjectTree(user)
  const { sectionId } = parseRoute(route)

  return visibleSections.find((section) => section.id === sectionId) || null
}

const getItemByRoute = (user, route) => {
  const section = getSectionByRoute(user, route)
  const { itemId } = parseRoute(route)

  if (!section || !itemId) {
    return null
  }

  return section.items.find((item) => item.id === itemId) || null
}

const getChildByRoute = (user, route) => {
  const item = getItemByRoute(user, route)
  const { childIndex } = parseRoute(route)

  if (!item || childIndex === null || Number.isNaN(childIndex)) {
    return null
  }

  return item.children[childIndex] || null
}

const renderObjectBadges = (objectKeys = []) => {
  return objectKeys
    .map((key) => `<span class="object-badge">${coreObjectModels[key].label}</span>`)
    .join('')
}

const renderObjectCards = (objectKeys = []) => {
  return objectKeys
    .map((key) => {
      const model = coreObjectModels[key]

      return `
        <article class="object-card">
          <div class="object-card-top">
            <h4>${model.label}</h4>
            <span>Core object</span>
          </div>
          <p>${model.summary}</p>
          <div class="object-meta">
            <strong>Hierarchy</strong>
            <p>${model.hierarchy.join(' → ')}</p>
          </div>
          <div class="object-meta">
            <strong>Sub-types</strong>
            <p>${model.subtypes.join(', ')}</p>
          </div>
        </article>
      `
    })
    .join('')
}

const renderTopologyTree = (nodes = []) => {
  return nodes
    .map(
      (node) => `
        <li>
          <div class="topology-node">
            <div>
              <strong>${node.name}</strong>
              <p>${node.type}</p>
            </div>
            ${node.attribute ? `<span class="topology-attribute">${node.attribute}</span>` : ''}
          </div>
          ${node.children?.length ? `<ul class="topology-branch">${renderTopologyTree(node.children)}</ul>` : ''}
        </li>
      `,
    )
    .join('')
}

const renderRelationshipModes = () => {
  return organizationTopology.relationshipModes
    .map(
      (mode) => `
        <article class="relationship-card relationship-${mode.color}">
          <h4>${mode.label}</h4>
          <p>${mode.details}</p>
        </article>
      `,
    )
    .join('')
}

const renderServiceModel = () => {
  return Object.values(serviceModel)
    .map(
      (actor) => `
        <article class="service-card">
          <h4>${actor.label}</h4>
          <span>${actor.role}</span>
          <p>${actor.responsibility}</p>
        </article>
      `,
    )
    .join('')
}

const renderFundingCards = () => {
  return financeModel.fundingSources
    .map(
      (source) => `
        <article class="finance-card">
          <h4>${source.label}</h4>
          <p>${source.description}</p>
        </article>
      `,
    )
    .join('')
}

const renderClassTypeCards = () => {
  return schedulingModel.classTypes
    .map(
      (classType) => `
        <article class="schedule-card">
          <h4>${classType.label}</h4>
          <p>${classType.description}</p>
        </article>
      `,
    )
    .join('')
}

const renderPointOfViewCards = (keys = []) => {
  return keys
    .map((key) => pointOfViewCatalog[key])
    .filter(Boolean)
    .map(
      (pointOfView) => `
        <article class="pov-card">
          <div class="pov-card-top">
            <h4>${pointOfView.label}</h4>
            <span>${pointOfView.audience}</span>
          </div>
          <ul class="pov-list">
            ${pointOfView.prompts.map((prompt) => `<li>${prompt}</li>`).join('')}
          </ul>
        </article>
      `,
    )
    .join('')
}

const renderAiCapabilityCards = () => {
  return aiInteractionModel.capabilities
    .map(
      (capability) => `
        <article class="ai-card">
          <h4>${capability}</h4>
          <p>${aiInteractionModel.studentExperience.summary}</p>
        </article>
      `,
    )
    .join('')
}

const renderSimpleCards = (items, className) => {
  return items
    .map(
      (item) => `
        <article class="${className}">
          <p>${item}</p>
        </article>
      `,
    )
    .join('')
}

const renderModuleCatalog = () => {
  return renderCatalogCards(platformModuleCatalog)
}

const renderCatalogCards = (groups = []) => {
  return groups
    .map(
      (group) => `
        <article class="catalog-card">
          <h4>${group.group}</h4>
          <ul class="catalog-list">
            ${group.modules.map((moduleName) => `<li>${moduleName}</li>`).join('')}
          </ul>
        </article>
      `,
    )
    .join('')
}

const renderMetricCards = (entries, cardClass, labelClass) => {
  return entries
    .map(
      (entry) => `
        <article class="${cardClass}">
          <span class="${labelClass}">${entry.label}</span>
          <strong>${entry.value}</strong>
          <p>${escapeHtml(entry.note)}</p>
        </article>
      `,
    )
    .join('')
}

const renderPillRow = (items = []) => {
  return `<div class="award-pill-row">${items.map((item) => `<span class="payment-pill">${item}</span>`).join('')}</div>`
}

const renderTimeOptionList = (selectedValue) => {
  return TIME_WINDOW_OPTIONS
    .map((value) => `<option value="${value}" ${selectedValue === value ? 'selected' : ''}>${value}</option>`)
    .join('')
}

const renderSchedulePreferenceEditor = (user) => {
  const baseSchedulePreferences = getBaseSchedulePreferences(user.id)
  const schedulePreferences = user.schedulePreferences || {}
  const noFridayClasses = schedulePreferences.excludedDays?.includes('Friday')
  const protectWorkBlocks = Boolean(schedulePreferences.workBlocks?.length)
  const preferOnline = schedulePreferences.preferredModalities?.includes('Online')

  return `
    <div class="schedule-preference-editor">
      <label class="theme-switch">
        <span>No class before</span>
        <select data-schedule-pref="earliestClassTime">${renderTimeOptionList(schedulePreferences.earliestClassTime || '10:00 AM')}</select>
      </label>
      <label class="theme-switch">
        <span>No class after</span>
        <select data-schedule-pref="latestClassTime">${renderTimeOptionList(schedulePreferences.latestClassTime || '6:00 PM')}</select>
      </label>
      <label class="toggle-row">
        <input type="checkbox" data-schedule-pref="noFridayClasses" ${noFridayClasses ? 'checked' : ''} />
        <span>No classes on Friday</span>
      </label>
      ${baseSchedulePreferences.workBlocks?.length
        ? `<label class="toggle-row">
            <input type="checkbox" data-schedule-pref="protectWorkBlocks" ${protectWorkBlocks ? 'checked' : ''} />
            <span>Protect work blocks</span>
          </label>`
        : ''}
      <label class="toggle-row">
        <input type="checkbox" data-schedule-pref="preferOnline" ${preferOnline ? 'checked' : ''} />
        <span>Prefer online or hybrid when possible</span>
      </label>
      <button type="button" class="secondary-button" data-reset-schedule-preferences="${user.id}">Reset to scenario defaults</button>
    </div>
  `
}

const renderScheduleBEditEditor = (user) => {
  const scheduleBEdits = user.scheduleEdits?.scheduleB || {}
  const defaultBioTime = user.roles.includes('student-part') ? '2:00 PM' : '11:00 AM'

  return `
    <div class="schedule-preference-editor">
      <label class="theme-switch">
        <span>Move BIO-220 to</span>
        <select data-schedule-edit="bioTime">
          ${['9:00 AM', '11:00 AM', '2:00 PM', '4:00 PM'].map((value) => `<option value="${value}" ${(scheduleBEdits.bioTime || defaultBioTime) === value ? 'selected' : ''}>${value}</option>`).join('')}
        </select>
      </label>
      <label class="theme-switch">
        <span>STAT-210 section</span>
        <select data-schedule-edit="statsMode">
          <option value="online_async" ${(!scheduleBEdits.statsMode || scheduleBEdits.statsMode === 'online_async') ? 'selected' : ''}>Online async</option>
          <option value="friday_live" ${scheduleBEdits.statsMode === 'friday_live' ? 'selected' : ''}>Friday 4:00 PM live</option>
        </select>
      </label>
      <label class="toggle-row">
        <input type="checkbox" data-schedule-edit="addEveningLab" ${scheduleBEdits.addEveningLab ? 'checked' : ''} />
        <span>Add evening lab at 7:00 PM</span>
      </label>
      <button type="button" class="secondary-button" data-reset-schedule-edits="${user.id}">Reset Schedule B draft</button>
    </div>
  `
}

const renderFriendCourseAssistant = (user) => {
  const friendAiState = getFriendAiState()
  const question = friendAiState.question || 'Which classes are my friends taking?'
  const reply = friendAiState.answer || getFriendCourseAnswer(user)

  return `
    <div class="safety-assistant-chat">
      <div class="safety-assistant-message assistant">
        <span>AI assistant</span>
        <p>${reply}</p>
      </div>
      <div class="safety-assistant-message operator">
        <span>Student</span>
        <p>${question}</p>
      </div>
    </div>
    <div class="friend-assistant-input">
      <input type="text" data-friend-ai-question value="${question}" aria-label="Ask which friends are in the same classes" />
      <button type="button" class="secondary-button selected" data-friend-ai-submit>Ask assistant</button>
    </div>
  `
}

const renderFriendShareModal = () => {
  const state = getFriendShareState()

  if (!state.isOpen) {
    return ''
  }

  const visibleStatus = ['queued', 'sent'].includes((state.status || 'queued').toLowerCase())
    ? (state.status || 'queued').toLowerCase()
    : 'queued'
  const channelPayload = buildFriendShareChannelPayload({
    targetName: state.name || 'friend group',
    phone: state.phone || '+1 (412) 555-0142',
    code: state.code || '483921',
    status: visibleStatus,
  })

  return `
    <div class="friend-share-modal" role="dialog" aria-modal="true" aria-label="SMS confirmation">
      <div class="friend-share-panel">
        <p class="eyebrow">${friendCourseSharingChannelModel.channelSystem} · ${friendCourseSharingChannelModel.channel}</p>
        <h3>Confirm course visibility for ${state.name || 'friend group'}</h3>
        <p>We’ll send a one-time code to ${state.phone || '+1 (412) 555-0142'} before sharing course overlap.</p>
        <div class="friend-share-code">${state.code || '483921'}</div>
        <div class="friend-share-channel-box">
          <strong>SMS consent payload</strong>
          <small>${channelPayload.eventType} · ${visibleStatus}</small>
          <span>${channelPayload.recipient}</span>
        </div>
        <label class="friend-code-input">
          <span>Enter SMS code</span>
          <input type="text" data-friend-code-input value="" placeholder="483921" />
        </label>
        <div class="course-catalog-actions">
          <button type="button" class="secondary-button selected" data-friend-confirm>Confirm</button>
          <button type="button" class="secondary-button" data-close-friend-share>Cancel</button>
        </div>
      </div>
    </div>
  `
}

const renderRecruitingControlSelect = (selectedValue, options) => {
  return options
    .map((option) => `<option value="${option.value}" ${selectedValue === option.value ? 'selected' : ''}>${option.label}</option>`)
    .join('')
}

const renderRecruitingWorkbenchEditor = (user) => {
  const workbenchState = getRecruitingWorkbenchState(user.id)

  return `
    <div class="recruiting-workbench-controls">
      <div class="schedule-preference-editor">
        <label class="theme-switch">
          <span>Campaign period</span>
          <select data-recruiting-control="campaignPeriod">
            ${renderRecruitingControlSelect(workbenchState.campaignPeriod, [
              { value: 'current_class', label: 'Current class' },
              { value: 'next_semester', label: 'Next semester' },
              { value: 'next_year', label: 'Next academic year' },
              { value: 'custom_period', label: 'Academic-calendar custom period' },
            ])}
          </select>
        </label>
        <label class="theme-switch">
          <span>Population</span>
          <select data-recruiting-control="populationType">
            ${renderRecruitingControlSelect(workbenchState.populationType, [
              { value: 'suspects', label: 'Suspects' },
              { value: 'prospects', label: 'Prospects' },
            ])}
          </select>
        </label>
        <label class="theme-switch">
          <span>Cohort split</span>
          <select data-recruiting-control="subdivisionMode">
            ${renderRecruitingControlSelect(workbenchState.subdivisionMode, [
              { value: 'program', label: 'Campus or program interest' },
              { value: 'geography', label: 'Geography and travel radius' },
              { value: 'score_band', label: 'Prospect score band' },
              { value: 'affinity', label: 'Aid sensitivity or legacy signal' },
              { value: 'modality', label: 'Channel preference: virtual or in-person' },
            ])}
          </select>
        </label>
        <label class="theme-switch">
          <span>Meeting mode</span>
          <select data-recruiting-control="meetingMode">
            ${renderRecruitingControlSelect(workbenchState.meetingMode, [
              { value: 'virtual', label: 'Virtual-first' },
              { value: 'mixed', label: 'Mixed' },
              { value: 'in_person', label: 'In-person-first' },
            ])}
          </select>
        </label>
        <button type="button" class="secondary-button" data-reset-recruiting-workbench="${user.id}">Reset recruiting workbench</button>
      </div>
    </div>
  `
}

const renderRecruitingCohortBuilderEditor = (user) => {
  const workbenchState = getRecruitingWorkbenchState(user.id)

  return `
    <div class="recruiting-workbench-controls">
      <div class="schedule-preference-editor">
        <label class="theme-switch">
          <span>Source mix</span>
          <select data-recruiting-control="sourceMix">
            ${renderRecruitingControlSelect(workbenchState.sourceMix, [
              { value: 'blended', label: 'Blended sources' },
              { value: 'paid', label: 'Paid source data' },
              { value: 'inbound', label: 'Inbound interest' },
              { value: 'interaction', label: 'Past interactions' },
              { value: 'relationship', label: 'Relationship intelligence' },
            ])}
          </select>
        </label>
        <label class="theme-switch">
          <span>Gender</span>
          <select data-recruiting-control="genderFilter">
            ${renderRecruitingControlSelect(workbenchState.genderFilter, [
              { value: 'all', label: 'All students' },
              { value: 'male', label: 'Male students' },
              { value: 'female', label: 'Female students' },
              { value: 'nonbinary', label: 'Nonbinary students' },
            ])}
          </select>
        </label>
        <label class="theme-switch">
          <span>Minimum GPA</span>
          <select data-recruiting-control="minGpa">
            ${renderRecruitingControlSelect(String(workbenchState.minGpa), [
              { value: '2.5', label: '2.5 and above' },
              { value: '3', label: '3.0 and above' },
              { value: '3.25', label: '3.25 and above' },
              { value: '3.5', label: '3.5 and above' },
              { value: '3.75', label: '3.75 and above' },
            ])}
          </select>
        </label>
        <label class="theme-switch">
          <span>Residency</span>
          <select data-recruiting-control="residencyFilter">
            ${renderRecruitingControlSelect(workbenchState.residencyFilter, [
              { value: 'all', label: 'All residency groups' },
              { value: 'local', label: 'Local' },
              { value: 'in_state', label: 'In-state' },
              { value: 'out_of_state', label: 'Out-of-state' },
              { value: 'international', label: 'International' },
            ])}
          </select>
        </label>
        <label class="theme-switch">
          <span>Legacy signal</span>
          <select data-recruiting-control="legacyFilter">
            ${renderRecruitingControlSelect(workbenchState.legacyFilter, [
              { value: 'include', label: 'Include legacy' },
              { value: 'only', label: 'Legacy only' },
              { value: 'exclude', label: 'Exclude legacy' },
            ])}
          </select>
        </label>
        <label class="theme-switch">
          <span>Sibling signal</span>
          <select data-recruiting-control="siblingFilter">
            ${renderRecruitingControlSelect(workbenchState.siblingFilter, [
              { value: 'include', label: 'Include sibling signal' },
              { value: 'only', label: 'Sibling only' },
              { value: 'exclude', label: 'Exclude sibling signal' },
            ])}
          </select>
        </label>
        <label class="theme-switch">
          <span>Map grouping</span>
          <select data-recruiting-control="mapAggregation">
            ${renderRecruitingControlSelect(workbenchState.mapAggregation, [
              { value: 'metro_area', label: 'Metro area' },
              { value: 'state', label: 'State' },
              { value: 'travel_cluster', label: 'Travel cluster' },
            ])}
          </select>
        </label>
      </div>
    </div>
  `
}

const renderRecruitingFactorSliders = (user) => {
  const workbenchState = getRecruitingWorkbenchState(user.id)

  return `
    <div class="recruiting-slider-grid">
      ${[
        ['academicFit', 'Academic fit'],
        ['yieldLikelihood', 'Yield likelihood'],
        ['needAidFit', 'Need + aid fit'],
        ['geography', 'Geography'],
        ['legacyAffinity', 'Legacy / affinity'],
        ['channelReadiness', 'Channel readiness'],
      ]
        .map(
          ([key, label]) => `
            <label class="range-row">
              <span>${label}</span>
              <strong>${workbenchState[key]}</strong>
              <input type="range" min="0" max="100" step="1" value="${workbenchState[key]}" data-recruiting-control="${key}" />
            </label>
          `,
        )
        .join('')}
    </div>
  `
}

const renderRecruitingTrendCloud = (factorEntries) => {
  return `
    <div class="trend-cloud">
      ${factorEntries
        .map(
          (factor, index) => `
            <span class="trend-chip" style="font-size: ${0.94 + ((factorEntries.length - index) * 0.07)}rem">
              ${factor.label} · ${factor.share}%
            </span>
          `,
        )
        .join('')}
    </div>
  `
}

const renderRecruitingRouteCards = (routeCards) => {
  return routeCards
    .map(
      (card) => `
        <article class="catalog-card route-card">
          <div class="object-card-top">
            <h4>${card.title}</h4>
            <span>${card.count}</span>
          </div>
          <p>${card.detail}</p>
        </article>
      `,
    )
    .join('')
}

const renderRecruitingCohortSourceCards = (cards) => {
  return cards
    .map(
      (card) => `
        <article class="catalog-card route-card">
          <div class="object-card-top">
            <h4>${card.label}</h4>
            <span>${card.examples.length} examples</span>
          </div>
          <p>${card.summary}</p>
          ${renderPillRow(card.examples)}
        </article>
      `,
    )
    .join('')
}

const renderRecruitingMapTiles = (tiles = [], selectedRegionId = '') => {
  return `
    <div class="recruiting-map-grid">
      ${tiles
        .map(
          (tile) => `
            <button type="button" class="recruiting-map-tile recruiting-map-tile-${tile.intensity} ${selectedRegionId === tile.id ? 'active' : ''}" data-recruiting-map-tile="${tile.id}">
              <span>${tile.label}</span>
              <strong>${NUMBER_FORMAT.format(tile.count)}</strong>
              <p>${tile.note}</p>
            </button>
          `,
        )
        .join('')}
    </div>
  `
}

const renderRecruitingRegionDetail = (detail) => {
  if (!detail) {
    return ''
  }

  return `
    <div class="workflow-export-panel">
      <div class="object-card-top">
        <h3>${detail.label}</h3>
        <span>${detail.recruiterOwner}</span>
      </div>
      <p>${detail.territorySummary}</p>
      <div class="enrollment-summary-grid">${renderMetricCards(detail.metrics, 'enrollment-summary-card', 'enrollment-summary-label')}</div>
      <div class="info-grid module-grid">
        <div class="panel admissions-panel-block">
          <h3>Recruiter and alumni routing</h3>
          <p><strong>Recruiter owner</strong> ${detail.recruiterOwner}</p>
          <p><strong>Alumni owner</strong> ${detail.alumniOwner}</p>
          <ul class="policy-list compact-policy-list">${renderListItems(detail.routingSuggestions)}</ul>
        </div>
        <div class="panel admissions-panel-block">
          <h3>Suggested next actions</h3>
          <ul class="policy-list compact-policy-list">${renderListItems(detail.nextActions)}</ul>
        </div>
      </div>
    </div>
  `
}

const renderRecruitingMapQueryEditor = (user) => {
  const workbenchState = getRecruitingWorkbenchState(user.id)

  return `
    <div class="workflow-prompt-editor">
      <label class="workflow-prompt-label" for="recruiting-map-query">Ask for a map slice in plain English</label>
      <textarea id="recruiting-map-query" data-recruiting-control="mapQuery" rows="4">${workbenchState.mapQuery}</textarea>
      <div class="workflow-template-row">
        ${recruitingWorkspaceModel.cohortMapPrompts
          .map(
            (prompt, index) => `
              <button type="button" class="secondary-button" data-recruiting-map-prompt="${index}">Load map example ${index + 1}</button>
            `,
          )
          .join('')}
      </div>
    </div>
  `
}

const renderRecruitingWorkflowPromptEditor = (user) => {
  const workbenchState = getRecruitingWorkbenchState(user.id)

  return `
    <div class="workflow-prompt-editor">
      <label class="workflow-prompt-label" for="recruiting-workflow-prompt">Describe the recruiting workflow in plain English</label>
      <textarea id="recruiting-workflow-prompt" data-recruiting-control="workflowPrompt" rows="6">${workbenchState.workflowPrompt}</textarea>
      <div class="workflow-template-row">
        <button type="button" class="secondary-button" data-recruiting-template="suspect_nurture">Load suspect nurture example</button>
        <button type="button" class="secondary-button" data-recruiting-template="prospect_yield">Load prospect yield example</button>
        <button type="button" class="secondary-button" data-recruiting-template="regional_travel">Load travel example</button>
      </div>
    </div>
  `
}

const renderRecruitingCampaignCommandEditor = (user) => {
  const workbenchState = getRecruitingWorkbenchState(user.id)

  return `
    <div class="workflow-prompt-editor">
      <label class="workflow-prompt-label" for="recruiting-campaign-command">Describe the campaign or plan command</label>
      <textarea id="recruiting-campaign-command" data-recruiting-control="campaignCommand" rows="6">${workbenchState.campaignCommand}</textarea>
      <div class="workflow-template-row">
        <button type="button" class="secondary-button" data-recruiting-command-template="statewide_yield">Load statewide example</button>
        <button type="button" class="secondary-button" data-recruiting-command-template="inquiry_nurture">Load inquiry example</button>
        <button type="button" class="secondary-button" data-recruiting-command-template="legacy_push">Load legacy example</button>
      </div>
    </div>
  `
}

const renderRecruitingChannelBindings = (channelBindings) => {
  return channelBindings
    .map(
      (binding) => `
        <article class="catalog-card workflow-step-card">
          <div class="object-card-top">
            <h4>${binding.channel}</h4>
            <span>${binding.asset}</span>
          </div>
          <p>Channel asset binding inferred from the natural-language campaign command.</p>
        </article>
      `,
    )
    .join('')
}

const renderRecruitingWorkflowSteps = (steps) => {
  return steps
    .map(
      (step, index) => `
        <article class="catalog-card workflow-step-card">
          <div class="object-card-top">
            <h4>${index + 1}. ${step.label}</h4>
            <span>${step.owner}</span>
          </div>
          <p>${step.detail}</p>
          <p><strong>Output</strong> ${step.output}</p>
        </article>
      `,
    )
    .join('')
}

const renderRecruitingWorkflowExportPanel = (user) => {
  const exportModel = buildRecruitingWorkflowExportModel(user)

  return `
    <div class="workflow-export-panel">
      <div class="calendar-action-row">
        <button type="button" class="secondary-button" data-download-recruiting-workflow="ready">Download scheduler JSON</button>
        <span>${exportModel.fileName}</span>
      </div>
      <pre class="json-preview">${escapeHtml(exportModel.preview)}</pre>
    </div>
  `
}

const buildAIRouterExampleViewModel = (user) => {
  const turnModel = buildAIRouterTurnModel(user)
  const { requestBody, responseBody, response } = turnModel
  const scheduleOptions = buildMockStudentScheduleOptions(user, requestBody)
  const scheduleDecision = buildMockScheduleDecision(scheduleOptions)
  const scheduleSubmissionTrace = buildMockScheduleSubmissionTrace(user, requestBody, scheduleOptions)
  const calendarSyncOutcome = buildMockCalendarSyncOutcome(user, requestBody, scheduleOptions, scheduleSubmissionTrace)
  const calendarIcsDownload = buildMockCalendarIcsDownload(user, scheduleOptions, scheduleSubmissionTrace)
  const { context = {} } = requestBody
  const liveStatus = context.liveStatus || {}
  const schedulePreferences = context.schedulePreferences || {}
  const draftScheduleEdits = context.draftScheduleEdits || {}
  const summaryContext = [
    `${context.persona} persona`,
    `${context.visibleModules?.length || 0} visible student modules`,
    `${liveStatus.activeHolds || 0} active hold${liveStatus.activeHolds === 1 ? '' : 's'}`,
    `${liveStatus.waitlistOffers || 0} waitlist offer${liveStatus.waitlistOffers === 1 ? '' : 's'}`,
    schedulePreferences.earliestClassTime ? `No class before ${schedulePreferences.earliestClassTime}` : null,
    schedulePreferences.latestClassTime ? `No class after ${schedulePreferences.latestClassTime}` : null,
    schedulePreferences.excludedDays?.length ? `No classes on ${schedulePreferences.excludedDays.join(', ')}` : null,
    schedulePreferences.workBlocks?.length ? `Work blocks: ${schedulePreferences.workBlocks.join(', ')}` : null,
    draftScheduleEdits.scheduleB?.bioTime ? `Draft Schedule B BIO-220: ${draftScheduleEdits.scheduleB.bioTime}` : null,
    draftScheduleEdits.scheduleB?.statsMode === 'friday_live' ? 'Draft Schedule B STAT-210: Friday live' : null,
    draftScheduleEdits.scheduleB?.addEveningLab ? 'Draft Schedule B includes evening lab' : null,
    `Allowed next actions: ${(context.allowedActions || []).join(', ')}`,
  ]
    .filter(Boolean)

  if (liveStatus.todaySchedule) {
    summaryContext.splice(4, 0, `Today: ${liveStatus.todaySchedule}`)
  }

  return {
    turnModel,
    requestBody,
    responseBody,
    response,
    scheduleOptions,
    scheduleDecision,
    scheduleSubmissionTrace,
    calendarSyncOutcome,
    calendarIcsDownload,
    payload: {
      question: requestBody.history[0]?.content || aiInteractionModel.aiRouterExamplePayload.question,
      task: requestBody.task,
      clientProfile: requestBody.clientProfile,
      preferredModel: requestBody.preferredModel,
      context: summaryContext,
    },
  }
}

const formatIntentLabel = (value = '') => {
  return value
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

const escapeHtml = (value = '') => {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

const renderListItems = (items = []) => {
  return items.map((item) => `<li>${item}</li>`).join('')
}

const LIFECYCLE_SIMULATION_BLOCKERS = new Set(['Needs review', 'Build next'])

const getLifecycleBlockerPlan = (scenario) => {
  const requiresDesign = scenario.result === 'Build next'
  return {
    ...scenario,
    action: requiresDesign ? 'Design the missing branch' : 'Review the exception path',
    owner: requiresDesign ? `${scenario.owner || scenario.stageLabel} workflow owner` : `${scenario.owner || scenario.stageLabel} and policy owner`,
    gate: requiresDesign
      ? 'Add the branch, evidence, and recovery outcome; then rerun this scenario.'
      : 'Confirm the exception owner, notice, recovery timeline, and approval record.',
  }
}

const buildLifecycleSimulationDashboard = ({ selectedStages, simulationState }) => {
  const scenarioEntries = selectedStages.flatMap((stage) => {
    return (stage.workflow?.scenarios || []).map((scenario) => ({
      ...scenario,
      stageLabel: stage.label,
      workflowLabel: stage.workflow.label,
      module: stage.module,
      owner: stage.owner,
    }))
  })
  const blockerCount = scenarioEntries.filter((scenario) => LIFECYCLE_SIMULATION_BLOCKERS.has(scenario.result)).length
  const alternateCount = scenarioEntries.filter((scenario) => scenario.result !== 'Pass').length
  const currentState = simulationState.promoted && simulationState.hasSimulated && blockerCount === 0
    ? 'Active'
    : simulationState.hasSimulated
      ? blockerCount === 0 ? 'Ready to activate' : 'Simulating'
      : 'Draft'
  const filteredScenarios = simulationState.filterMode === 'unresolved'
    ? scenarioEntries.filter((scenario) => LIFECYCLE_SIMULATION_BLOCKERS.has(scenario.result))
    : scenarioEntries
  const blockers = scenarioEntries
    .filter((scenario) => LIFECYCLE_SIMULATION_BLOCKERS.has(scenario.result))
    .map(getLifecycleBlockerPlan)

  return {
    currentState,
    canPromote: simulationState.hasSimulated && blockerCount === 0,
    childWorkflowCount: selectedStages.filter((stage) => stage.workflow).length,
    scenarioCount: scenarioEntries.length,
    blockerCount,
    alternateCount,
    blockers,
    filteredScenarios,
    metrics: [
      {
        label: 'Child workflows',
        value: `${selectedStages.filter((stage) => stage.workflow).length}`,
        note: 'Versioned workflow steps inside the parent journey.',
      },
      {
        label: 'Simulated paths',
        value: `${scenarioEntries.length}`,
        note: simulationState.hasSimulated ? `Last run: ${simulationState.lastRunLabel}` : 'Run a full simulation to validate branch coverage.',
      },
      {
        label: 'Activation blockers',
        value: `${blockerCount}`,
        note: blockerCount ? 'Named branches need a design decision or accountable sign-off.' : 'No blocking branches remain for this journey.',
      },
      {
        label: 'Parent state',
        value: currentState,
        note: simulationState.promoted && blockerCount === 0 ? 'The parent workflow is live.' : 'Promotion should follow successful simulation coverage.',
      },
    ],
    summary: simulationState.hasSimulated
      ? blockerCount
        ? `${blockerCount} activation blocker${blockerCount === 1 ? ' needs' : 's need'} an accountable next step before activation.`
        : 'All modeled branches passed simulation and are ready for activation.'
      : 'This workflow set is still in draft. Run simulation before making it active.',
  }
}

const renderLifecycleBlockerCards = (blockers = []) => {
  if (!blockers.length) {
    return '<p class="lifecycle-blocker-clear"><strong>Activation gate clear.</strong> No unresolved branch requires design or sign-off.</p>'
  }

  return `<div class="catalog-grid compact-catalog-grid lifecycle-blocker-grid">${blockers.map((blocker) => `
    <article class="catalog-card lifecycle-blocker-card simulation-outcome-${slugifyLabel(blocker.result)}">
      <div class="object-card-top"><h4>${escapeHtml(blocker.label)}</h4><span>${escapeHtml(blocker.result)}</span></div>
      <p><strong>${escapeHtml(blocker.action)}</strong></p>
      <p>${escapeHtml(blocker.gate)}</p>
      <dl><div><dt>Accountable owner</dt><dd>${escapeHtml(blocker.owner)}</dd></div><div><dt>Evidence to resolve</dt><dd>${escapeHtml(blocker.note)}</dd></div></dl>
    </article>
  `).join('')}</div>`
}

const buildLifecycleJourneySummary = (userId, journeyKey) => {
  const journey = LIFECYCLE_JOURNEY_CONFIG[journeyKey]
  const selectedStages = lifecycleWorkflowModel.stages.filter((stage) => journey.stageIds.includes(stage.id))
  const simulationState = getLifecycleSimulationState(userId, journeyKey)
  const dashboard = buildLifecycleSimulationDashboard({ selectedStages, simulationState })

  return {
    ...dashboard,
    journeyKey,
    label: journey.label,
    route: journey.route,
    simulationState,
  }
}

const renderLifecycleChainDashboard = ({ userId }) => {
  const parentSummary = buildLifecycleJourneySummary(userId, 'student_lifecycle')
  const childSummaries = ['admissions', 'enrollment', 'registration'].map((journeyKey) => buildLifecycleJourneySummary(userId, journeyKey))
  const phaseCardsHtml = childSummaries
    .map(
      (summary, index) => `
        <article class="catalog-card lifecycle-phase-card">
          <div class="object-card-top">
            <h4>${index + 1}. ${summary.label}</h4>
            <span>${summary.blockerCount} blocker${summary.blockerCount === 1 ? '' : 's'}</span>
          </div>
          <p><strong>${summary.currentState}</strong></p>
          <p>${summary.summary}</p>
          <div class="workflow-step-meta">
            <span class="workflow-state-badge workflow-state-${slugifyLabel(summary.currentState)}">${summary.currentState}</span>
            <span>${summary.childWorkflowCount} child workflows</span>
            <span>${summary.scenarioCount} simulated paths</span>
          </div>
          ${summary.route ? `<button type="button" class="secondary-button" data-route="${summary.route}">Open ${summary.label}</button>` : ''}
        </article>
      `,
    )
    .join('')
  const scenarioCardsHtml = parentSummary.filteredScenarios.length
    ? parentSummary.filteredScenarios.slice(0, 6)
      .map(
        (scenario) => `
          <article class="catalog-card lifecycle-simulation-card simulation-outcome-${slugifyLabel(scenario.result)}">
            <div class="object-card-top">
              <h4>${scenario.label}</h4>
              <span>${scenario.stageLabel}</span>
            </div>
            <p><strong>${scenario.workflowLabel}</strong></p>
            <p>${escapeHtml(scenario.note)}</p>
            <span class="workflow-state-badge simulation-result-badge simulation-result-${slugifyLabel(scenario.result)}">${escapeHtml(scenario.result)}</span>
          </article>
        `,
      )
      .join('')
    : `
      <article class="catalog-card lifecycle-simulation-card">
        <div class="object-card-top">
          <h4>Lifecycle ready for activation</h4>
          <span>Student lifecycle</span>
        </div>
        <p><strong>All prioritized branches are currently resolved.</strong></p>
        <p>Run the complete simulation again after making draft changes to any child workflow.</p>
        <span class="workflow-state-badge workflow-state-ready-to-activate">Ready to activate</span>
      </article>
    `

  return renderWorkspaceSection({
    sectionClass: 'platform-panel',
    eyebrow: 'Lifecycle simulation',
    title: 'Institution-wide student lifecycle dashboard',
    contentHtml: `
      <div class="workflow-export-panel lifecycle-simulation-toolbar">
        <p>Admissions, enrollment, and registration are chained as one parent workflow. Run the full simulation, inspect unresolved branches, and promote the parent journey only when every child workflow is ready.</p>
        <div class="workflow-template-row">
          <button type="button" class="secondary-button" data-lifecycle-simulation-action="run" data-lifecycle-journey="student_lifecycle">Run complete lifecycle simulation</button>
          <button type="button" class="secondary-button" data-lifecycle-simulation-action="toggle_filter" data-lifecycle-journey="student_lifecycle">${parentSummary.simulationState.filterMode === 'unresolved' ? 'Show all lifecycle paths' : 'Show only unresolved lifecycle paths'}</button>
          <button type="button" class="secondary-button" data-lifecycle-simulation-action="promote" data-lifecycle-journey="student_lifecycle" ${parentSummary.canPromote ? '' : 'disabled'}>Promote full lifecycle</button>
          <button type="button" class="secondary-button" data-lifecycle-simulation-action="reset" data-lifecycle-journey="student_lifecycle">Reset lifecycle draft</button>
        </div>
      </div>
      <div class="panel admissions-panel-block">
        <h3>Parent workflow state</h3>
        <p>${parentSummary.summary}</p>
        <div class="enrollment-summary-grid">${renderMetricCards(parentSummary.metrics, 'enrollment-summary-card', 'enrollment-summary-label')}</div>
        <div class="simulation-dashboard-meta">
          <span class="workflow-state-badge workflow-state-${slugifyLabel(parentSummary.currentState)}">${parentSummary.currentState}</span>
          <span>${parentSummary.simulationState.runCount} full simulation run${parentSummary.simulationState.runCount === 1 ? '' : 's'}</span>
          <span>${childSummaries.filter((summary) => summary.currentState === 'Active').length} of ${childSummaries.length} child journeys active</span>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid lifecycle-phase-grid">${phaseCardsHtml}</div>
      <div class="panel admissions-panel-block">
        <h3>Activation blockers · ${parentSummary.blockerCount}</h3>
        <p>Each blocker names the branch, accountable owner, and the exact design or sign-off gate. Promotion stays disabled until they are resolved and re-simulated.</p>
      </div>
      ${renderLifecycleBlockerCards(parentSummary.blockers)}
      <div class="panel admissions-panel-block">
        <h3>Coverage scenarios</h3>
        <p>Review happy paths and alternate paths separately from the activation gate.</p>
      </div>
      <div class="catalog-grid compact-catalog-grid">${scenarioCardsHtml}</div>
    `,
  })
}

const FRIENDLY_CONTRACT_FIELD_LABELS = {
  operation: 'Assistant flow',
  reason: 'Purpose',
  systemPrompt: 'Assistant guidelines',
  history: 'Conversation history',
  task: 'Student need',
  clientProfile: 'Student profile',
  preferredModel: 'Response style',
  budgetRemaining: 'Budget headroom',
  dailySpend: 'Today spend',
  dailyBudget: 'Daily budget target',
  context: 'Current context',
  requestedArtifacts: 'Requested outputs',
  route: 'Delivery context',
  text: 'Student-facing answer',
  provider: 'AI provider',
  selected_provider: 'Chosen assistant path',
  fallback_used: 'Fallback used',
  intent: 'Recommended next step',
  artifacts: 'Structured outputs',
  commandText: 'Campaign instructions',
  campaignContext: 'Campaign context',
  campaignDraft: 'Draft campaign',
  dashboardPreview: 'Campaign snapshot',
  notificationsPreview: 'Operator updates',
  missingFields: 'Still needed',
}

const FRIENDLY_CONTRACT_VALUE_LABELS = {
  student_answer: 'Student answer',
  schedule_guidance: 'Schedule guidance',
  handoff_recommendation: 'Support handoff',
  campaign_draft: 'Campaign draft',
  dashboard_preview: 'Dashboard preview',
  notifications_preview: 'Operator notifications',
  missing_fields: 'Missing details',
  intent: 'Next-step intent',
  student_portal: 'Student portal',
  registration_workspace: 'Registration workspace',
  student_support: 'Student support',
  campaign_command_center: 'Campaign command center',
  campaign_wizard: 'Guided campaign setup',
  campaign_dashboard: 'Campaign dashboard',
  guided_turn: 'Guided assistant turn',
  command_parse: 'Command interpretation',
  guided_draft: 'Guided setup',
  dashboard_preview: 'Dashboard preview',
  service_response: 'Service result',
  mock: 'Prototype preview',
  live: 'Live service',
  'mock-fallback': 'Preview after live fallback',
  string: 'Text',
  array: 'List',
  object: 'Structured details',
  number: 'Number',
  boolean: 'Yes / no',
}

const getFriendlyContractLabel = (value = '') => {
  if (FRIENDLY_CONTRACT_VALUE_LABELS[value]) {
    return FRIENDLY_CONTRACT_VALUE_LABELS[value]
  }

  if (FRIENDLY_CONTRACT_FIELD_LABELS[value]) {
    return FRIENDLY_CONTRACT_FIELD_LABELS[value]
  }

  return value
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\b\w/g, (match) => match.toUpperCase())
}

const renderMarketCircleSchemaCards = (entries = []) => {
  return entries
    .map(
      (entry) => `
        <article class="catalog-card contract-schema-card">
          <div class="object-card-top">
            <h4>${getFriendlyContractLabel(entry.field)}</h4>
            <span>${entry.required}</span>
          </div>
          <p><strong>${getFriendlyContractLabel(entry.type)}</strong></p>
          <p>${entry.description}</p>
        </article>
      `,
    )
    .join('')
}

const renderServiceContractSummary = (model) => {
  const routePills = [
    model.operationContract?.label,
    getFriendlyContractLabel(model.request?.route?.surface),
    getFriendlyContractLabel(model.request?.route?.interaction),
    getFriendlyContractLabel(model.clientConfig?.mode),
  ].filter(Boolean)
  const connectionSummary = model.clientConfig
    ? `
      <div class="contract-connection-summary">
        <p><strong>Connection mode</strong> ${getFriendlyContractLabel(model.clientConfig.mode)}</p>
        <p><strong>Service destination</strong> ${model.clientConfig.endpoint}</p>
        <p><strong>Access setup</strong> ${model.clientConfig.authConfigured ? 'Configured' : 'Not configured'}</p>
      </div>
    `
    : ''

  return `
    <div class="workflow-export-panel">
      <p>${model.request?.reason || 'No contract request metadata supplied yet.'}</p>
      ${renderPillRow((model.request?.requestedArtifacts || []).map((item) => getFriendlyContractLabel(item)))}
      ${routePills.length ? renderPillRow(routePills) : ''}
      ${connectionSummary}
      <div class="catalog-grid compact-catalog-grid contract-schema-grid">
        ${renderMarketCircleSchemaCards(model.operationContract.requestSchema)}
      </div>
      <div class="catalog-grid compact-catalog-grid contract-schema-grid">
        ${renderMarketCircleSchemaCards(model.operationContract.responseSchema)}
      </div>
      <pre class="json-preview">${escapeHtml(model.curlExample)}</pre>
    </div>
  `
}

const renderLifecycleJourney = ({
  journeyKey,
  userId,
  title,
  intro,
  stageIds = [],
  workflowStates = lifecycleWorkflowModel.workflowStates,
  statusStates = lifecycleWorkflowModel.statusStates,
  branchRules = lifecycleWorkflowModel.branchRules,
  orchestrationRules = lifecycleWorkflowModel.orchestrationRules,
  simulationChecklist = lifecycleWorkflowModel.simulationChecklist,
}) => {
  const selectedStages = lifecycleWorkflowModel.stages.filter((stage) => stageIds.includes(stage.id))
  const simulationState = getLifecycleSimulationState(userId, journeyKey)
  const simulationDashboard = buildLifecycleSimulationDashboard({ selectedStages, simulationState })
  const stageCardsHtml = selectedStages
    .map(
      (stage, index) => `
        <article class="catalog-card workflow-step-card">
          <div class="object-card-top">
            <h4>${index + 1}. ${stage.label}</h4>
            <span>${stage.owner}</span>
          </div>
          <p><strong>${stage.outcome}</strong></p>
          <p>${stage.note}</p>
          ${stage.workflow ? `<div class="workflow-step-meta"><span class="workflow-meta-label">Child workflow</span><strong>${stage.workflow.label}</strong><span class="workflow-state-badge workflow-state-${slugifyLabel(stage.workflow.state)}">${stage.workflow.state}</span><p>${stage.workflow.coverage}</p></div>` : ''}
        </article>
      `,
    )
    .join('')
  const childWorkflowCardsHtml = selectedStages
    .map((stage) => {
      if (!stage.workflow) {
        return ''
      }

      return `
        <article class="catalog-card lifecycle-simulation-card">
          <div class="object-card-top">
            <h4>${stage.workflow.label}</h4>
            <span>${stage.module}</span>
          </div>
          <p><strong>${stage.label}</strong> is controlled as its own workflow version.</p>
          <p>${stage.workflow.coverage}</p>
          <span class="workflow-state-badge workflow-state-${slugifyLabel(stage.workflow.state)}">${stage.workflow.state}</span>
        </article>
      `
    })
    .join('')
  const simulationScenarioCardsHtml = simulationDashboard.filteredScenarios.length
    ? simulationDashboard.filteredScenarios
      .map(
        (scenario) => `
          <article class="catalog-card lifecycle-simulation-card simulation-outcome-${slugifyLabel(scenario.result)}">
            <div class="object-card-top">
              <h4>${scenario.label}</h4>
              <span>${scenario.stageLabel}</span>
            </div>
            <p><strong>${scenario.path}</strong></p>
            <p>${escapeHtml(scenario.note)}</p>
            <span class="workflow-state-badge simulation-result-badge simulation-result-${slugifyLabel(scenario.result)}">${escapeHtml(scenario.result)}</span>
          </article>
        `,
      )
      .join('')
    : `
      <article class="catalog-card lifecycle-simulation-card">
        <div class="object-card-top">
          <h4>All blocking paths cleared</h4>
          <span>${title}</span>
        </div>
        <p><strong>No unresolved simulation branches remain.</strong></p>
        <p>Show all paths to review happy-path and fallback-path coverage again.</p>
      </article>
    `

  return `
    <div class="workflow-export-panel">
      <p>${intro}</p>
      <div class="workflow-export-panel lifecycle-simulation-toolbar">
        <div class="workflow-template-row">
          <button type="button" class="secondary-button" data-lifecycle-simulation-action="run" data-lifecycle-journey="${journeyKey}">Run full simulation</button>
          <button type="button" class="secondary-button" data-lifecycle-simulation-action="toggle_filter" data-lifecycle-journey="${journeyKey}">${simulationState.filterMode === 'unresolved' ? 'Show all simulated paths' : 'Show only unresolved paths'}</button>
          <button type="button" class="secondary-button" data-lifecycle-simulation-action="promote" data-lifecycle-journey="${journeyKey}" ${simulationDashboard.canPromote ? '' : 'disabled'}>Promote to active</button>
          <button type="button" class="secondary-button" data-lifecycle-simulation-action="reset" data-lifecycle-journey="${journeyKey}">Reset draft</button>
        </div>
      </div>
      <div class="panel admissions-panel-block">
        <h3>Simulation dashboard</h3>
        <p>${simulationDashboard.summary}</p>
        <div class="enrollment-summary-grid">${renderMetricCards(simulationDashboard.metrics, 'enrollment-summary-card', 'enrollment-summary-label')}</div>
        <div class="simulation-dashboard-meta">
          <span class="workflow-state-badge workflow-state-${slugifyLabel(simulationDashboard.currentState)}">${simulationDashboard.currentState}</span>
          <span>${simulationState.runCount} simulation run${simulationState.runCount === 1 ? '' : 's'}</span>
          <span>${simulationDashboard.alternateCount} alternate branch${simulationDashboard.alternateCount === 1 ? '' : 'es'} modeled</span>
        </div>
      </div>
      <div class="panel admissions-panel-block lifecycle-blocker-summary">
        <h3>Activation blockers · ${simulationDashboard.blockerCount}</h3>
        <p>Design work and policy sign-off are separate gates. Each branch below identifies which one is needed and who is accountable.</p>
      </div>
      ${renderLifecycleBlockerCards(simulationDashboard.blockers)}
      <div class="info-grid module-grid">
        <div class="panel admissions-panel-block">
          <h3>Workflow lifecycle</h3>
          <p>This journey runs as a workflow of workflows. Each step has its own draft, simulation, and activation path.</p>
          ${renderPillRow(workflowStates)}
        </div>
        <div class="panel admissions-panel-block">
          <h3>Simulation gate</h3>
          <ul class="policy-list compact-policy-list">${renderListItems(simulationChecklist)}</ul>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">${stageCardsHtml}</div>
      <div class="panel admissions-panel-block">
        <h3>Workflow orchestration</h3>
        <ul class="policy-list compact-policy-list">${renderListItems(orchestrationRules)}</ul>
      </div>
      <div class="catalog-grid compact-catalog-grid">${childWorkflowCardsHtml}</div>
      <div class="panel admissions-panel-block">
        <h3>Simulation scenarios</h3>
        <p>Every branch should be simulated before the institution promotes a workflow version from draft to active.</p>
      </div>
      <div class="catalog-grid compact-catalog-grid">${simulationScenarioCardsHtml}</div>
      <div class="panel admissions-panel-block">
        <h3>${title} statuses</h3>
        ${renderPillRow(statusStates)}
      </div>
      <div class="panel admissions-panel-block">
        <h3>Workflow branches</h3>
        <ul class="policy-list compact-policy-list">${renderListItems(branchRules)}</ul>
      </div>
    </div>
  `
}

const getActiveRolesLabel = (user) => {
  return user.roles
    .map((role) => roleProfiles[role].label)
    .join(', ')
}

const renderSummaryList = ({ activeRoles, surface, primaryPovs }) => {
  return `
    <dl class="summary-list">
      <div>
        <dt>Active roles</dt>
        <dd>${activeRoles}</dd>
      </div>
      <div>
        <dt>Workspace pattern</dt>
        <dd>${surface}</dd>
      </div>
      <div>
        <dt>Primary POVs</dt>
        <dd>${primaryPovs}</dd>
      </div>
    </dl>
  `
}

const renderWorkspaceSection = ({ sectionClass, eyebrow, title, contentHtml }) => {
  return `
    <section class="panel ${sectionClass}">
      <div class="section-heading">
        <div>
          <p class="eyebrow">${eyebrow}</p>
          <h3>${title}</h3>
        </div>
      </div>
      ${contentHtml}
    </section>
  `
}

const renderPointOfViewSection = ({ sectionClass, title, pointOfViews }) => {
  return renderWorkspaceSection({
    sectionClass,
    eyebrow: 'Points of view',
    title,
    contentHtml: `
      <div class="pov-grid compact-pov-grid">
        ${renderPointOfViewCards(pointOfViews)}
      </div>
    `,
  })
}

const renderRulesEngineSection = ({ sectionClass, blockClass, moduleKey, title, context }) => {
  const outcomeHtml = renderListItems(rulesEngineModel.domainOutcomes[moduleKey] || [])
  const corePatternHtml = renderListItems(rulesEngineModel.corePatterns)
  const authoringControlHtml = renderListItems(rulesEngineModel.authoringControls)
  const feedbackLoopHtml = renderListItems(rulesEngineModel.feedbackLoop)
  const operatorHtml = renderPillRow(rulesEngineModel.operators)

  return renderWorkspaceSection({
    sectionClass,
    eyebrow: 'Shared rules engine',
    title,
    contentHtml: `
      <div class="info-grid module-grid">
        <div class="panel ${blockClass}">
          <h3>Engine pattern</h3>
          <p>${context}</p>
          <p>${rulesEngineModel.summary}</p>
          ${operatorHtml}
          <ul class="policy-list compact-policy-list">${corePatternHtml}</ul>
        </div>
        <div class="panel ${blockClass}">
          <h3>Module outcomes</h3>
          <ul class="policy-list compact-policy-list">${outcomeHtml}</ul>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel ${blockClass}">
          <h3>Authoring controls</h3>
          <ul class="policy-list compact-policy-list">${authoringControlHtml}</ul>
        </div>
        <div class="panel ${blockClass}">
          <h3>Learning loop</h3>
          <ul class="policy-list compact-policy-list">${feedbackLoopHtml}</ul>
        </div>
      </div>
    `,
  })
}

const getSupportProjectsForModules = (moduleIds = []) => {
  return integrationModel.supportProjects.filter(
    (project) => project.moduleIds?.includes('*') || moduleIds.some((moduleId) => project.moduleIds?.includes(moduleId)),
  )
}

const getSupportProjectsForModule = (moduleId) => {
  return getSupportProjectsForModules([moduleId])
}

const renderSupportProjectCards = (moduleId) => {
  return getSupportProjectsForModule(moduleId)
    .map(
      (project) => `
        <article class="catalog-card">
          <h4>${project.name}</h4>
          <p><strong>${project.role}</strong></p>
          <p>${project.summary}</p>
          ${renderPillRow(project.modules)}
        </article>
      `,
    )
    .join('')
}

const renderModuleProjectSection = ({ sectionClass, moduleId, eyebrow = 'Implementation support', title = 'Projects that can power this workspace' }) => {
  const projectCards = renderSupportProjectCards(moduleId)

  if (!projectCards) {
    return ''
  }

  return renderWorkspaceSection({
    sectionClass,
    eyebrow,
    title,
    contentHtml: `
      <div class="catalog-grid compact-catalog-grid">
        ${projectCards}
      </div>
    `,
  })
}

const renderDomainModuleWidgets = (section, domainLabel) => {
  return section.items
    .map((item) => {
      const pointOfViews = (item.pointOfViews || [])
        .map((povKey) => pointOfViewCatalog[povKey]?.label || povKey)
        .slice(0, 3)

      return `
        <article class="catalog-card module-widget-card">
          <div class="object-card-top">
            <h4>${item.label} widget</h4>
            <span>${domainLabel}</span>
          </div>
          <p><strong>${item.experience.surface}</strong></p>
          <p>${item.experience.intent}</p>
          ${pointOfViews.length ? `<p class="muted">POVs: ${pointOfViews.join(', ')}</p>` : ''}
          <button type="button" class="secondary-button" data-route="${section.id}/${item.id}">Open ${item.label}</button>
        </article>
      `
    })
    .join('')
}

const renderStudentDomain = (section, user) => {
  let studentPortalState = getStudentPortalState(user.id)
  let studentCopilotModel = buildStudentSuccessCopilotModel(user, studentPortalState)

  if (studentCopilotModel.shouldAutoEscalate && studentPortalState.escalationStatus !== 'queued') {
    const escalationTimestamp = new Date().toISOString()
    studentPortalState = normalizeStudentPortalState({
      ...studentPortalState,
      escalationStatus: 'queued',
      escalationQueuedAt: escalationTimestamp,
      escalationChannel: studentPortalState.channel || 'in_app',
      lastUpdatedAt: escalationTimestamp,
    })
    saveStudentPortalState(user.id, studentPortalState)
    studentCopilotModel = buildStudentSuccessCopilotModel(user, studentPortalState)
  }

  const isRtlLanguage = studentPortalState.language === 'ar'
  const copilotDirection = isRtlLanguage ? 'rtl' : 'ltr'
  const languageOptionHtml = STUDENT_PORTAL_LANGUAGE_OPTIONS
    .map((option) => `<option value="${option.value}" ${studentPortalState.language === option.value ? 'selected' : ''}>${option.label}</option>`)
    .join('')
  const channelOptionHtml = STUDENT_PORTAL_CHANNEL_OPTIONS
    .map((option) => `<option value="${option.value}" ${studentPortalState.channel === option.value ? 'selected' : ''}>${option.label}</option>`)
    .join('')
  const timeContextOptionHtml = STUDENT_PORTAL_TIME_CONTEXT_OPTIONS
    .map((option) => `<option value="${option.value}" ${studentPortalState.timeContext === option.value ? 'selected' : ''}>${option.label}</option>`)
    .join('')
  const calendarPhaseOptionHtml = STUDENT_PORTAL_CALENDAR_PHASE_OPTIONS
    .map((option) => `<option value="${option.value}" ${studentCopilotModel.effectiveCalendarPhase === option.value ? 'selected' : ''}>${option.label}</option>`)
    .join('')
  const supportContextOptionHtml = STUDENT_PORTAL_SUPPORT_CONTEXT_OPTIONS
    .map((option) => `
      <label class="student-success-check">
        <input type="checkbox" data-student-portal-support value="${option.value}" ${studentPortalState.supportContexts.includes(option.value) ? 'checked' : ''} />
        <span>${option.label}</span>
      </label>
    `)
    .join('')
  const memoryChipHtml = studentPortalState.memories.length
    ? studentPortalState.memories
      .map((entry, index) => `
        <button type="button" class="student-success-memory-chip" data-student-portal-action="remove-memory" data-memory-index="${index}">${entry}</button>
      `)
      .join('')
    : `<p class="muted">${studentCopilotModel.memoryPlaceholder}</p>`
  const activeRoles = getActiveRolesLabel(user)
  const summaryHtml = renderMetricCards(studentDomainModel.journeySummary, 'student-domain-summary-card', 'student-domain-summary-label')
  const interactionModeHtml = renderPillRow(studentDomainModel.interactionModes)
  const dailySignalHtml = renderPillRow(studentDomainModel.dailySignals)
  const questionSummaryHtml = renderMetricCards(studentDomainModel.questionSummary, 'student-domain-summary-card', 'student-domain-summary-label')
  const questionCategoryHtml = renderPillRow(studentDomainModel.questionCategories)
  const liveStatusSignalHtml = renderPillRow(studentDomainModel.liveStatusSignals)
  const aiRouterHandoffSummaryHtml = renderMetricCards(aiInteractionModel.aiRouterHandoffSummary, 'student-domain-summary-card', 'student-domain-summary-label')
  const aiRouterRequestFieldHtml = renderPillRow(aiInteractionModel.aiRouterRequestFields)
  const aiRouterContextFieldHtml = renderListItems(aiInteractionModel.aiRouterContextFields)
  const aiRouterIntentOutcomeHtml = renderListItems(aiInteractionModel.aiRouterIntentOutcomes)
  const aiRouterBoundaryRuleHtml = renderListItems(aiInteractionModel.aiRouterBoundaryRules)
  const aiRouterRequestSchemaHtml = aiInteractionModel.aiRouterRequestSchema
    .map(
      (field) => `
        <article class="catalog-card">
          <h4>${field.field}</h4>
          <p><strong>${field.type}</strong> · ${field.required}</p>
          <p>${field.description}</p>
        </article>
      `,
    )
    .join('')
  const aiRouterResponseSchemaHtml = aiInteractionModel.aiRouterResponseSchema
    .map(
      (field) => `
        <article class="catalog-card">
          <h4>${field.field}</h4>
          <p><strong>${field.type}</strong> · ${field.required}</p>
          <p>${field.description}</p>
        </article>
      `,
    )
    .join('')
  const aiRouterExample = buildAIRouterExampleViewModel(user)
  const urgencyRankingRuleHtml = renderListItems(studentDomainModel.urgencyRankingRules)
  const homeRoutingBehaviorHtml = renderListItems(studentDomainModel.homeRoutingBehaviors)
  const studentPromiseHtml = renderListItems(studentDomainModel.studentPromises)
  const visibleModules = section.items.length
  const personaQuickActions = studentDomainModel.personaQuickActions[user.id] || []
  const statusQuickActions = studentDomainModel.statusTriggeredQuickActions.filter((item) => {
    const statusValue = user.status[item.key]

    if (item.match === 'positive') {
      return Number(statusValue || 0) > 0
    }

    if (item.match === 'multiple') {
      return Number(statusValue || 0) > 1
    }

    if (item.match === 'present') {
      return Boolean(statusValue)
    }

    return statusValue === item.match
  }).map((item) => {
    let dynamicPriority = item.priority || 0

    if (item.key === 'waitlistOffers' && typeof user.status.waitlistExpiryHours === 'number') {
      dynamicPriority += Math.max(0, 24 - user.status.waitlistExpiryHours)
    }

    if (item.key === 'activeHolds') {
      const severityBoost = {
        high: 20,
        medium: 10,
        low: 5,
        none: 0,
      }
      dynamicPriority += severityBoost[user.status.holdSeverity] || 0
    }

    if (item.key === 'todaySchedule' && typeof user.status.nextEventMinutes === 'number') {
      dynamicPriority += Math.max(0, 90 - user.status.nextEventMinutes)
    }

    if (item.key === 'openTasks') {
      dynamicPriority += Math.min(Number(user.status.openTasks || 0) * 3, 18)
    }

    let reason = 'Shown now because it is one of the most important current student actions.'

    if (item.key === 'waitlistOffers') {
      if (typeof user.status.waitlistExpiryHours === 'number') {
        reason = `Shown first because your waitlist offer expires in ${user.status.waitlistExpiryHours} hour${user.status.waitlistExpiryHours === 1 ? '' : 's'}.`
      } else {
        reason = 'Shown first because a waitlist offer may expire quickly.'
      }
    }

    if (item.key === 'activeHolds') {
      const holdCount = Number(user.status.activeHolds || 0)
      reason = `Shown early because ${holdCount} hold${holdCount === 1 ? '' : 's'} ${holdCount === 1 ? 'is' : 'are'} blocking downstream actions, with ${user.status.holdSeverity || 'unknown'} severity.`
    }

    if (item.key === 'financialAid') {
      reason = 'Shown now because your aid is still pending and may need follow-up before other money questions are resolved.'
    }

    if (item.key === 'openTasks') {
      const taskCount = Number(user.status.openTasks || 0)
      reason = `Shown now because you have ${taskCount} open task${taskCount === 1 ? '' : 's'} that may affect today’s progress.`
    }

    if (item.key === 'todaySchedule') {
      if (typeof user.status.nextEventMinutes === 'number') {
        reason = `Shown now because your next scheduled event is in ${user.status.nextEventMinutes} minute${user.status.nextEventMinutes === 1 ? '' : 's'}.`
      } else {
        reason = 'Shown now because there is a current day-specific event or obligation to review.'
      }
    }

    return {
      ...item,
      dynamicPriority,
      reason,
    }
  }).sort((left, right) => right.dynamicPriority - left.dynamicPriority)
  const studentProjectHtml = getSupportProjectsForModules(section.items.map((item) => item.id))
    .map(
      (project) => `
        <article class="catalog-card">
          <h4>${project.name}</h4>
          <p><strong>${project.role}</strong></p>
          <p>${project.summary}</p>
          ${renderPillRow(project.modules)}
        </article>
      `,
    )
    .join('')
  const studentModuleWidgetHtml = renderDomainModuleWidgets(section, 'Student')

  const groupedModuleHtml = STUDENT_DOMAIN_GROUPS.map((group) => {
    const items = section.items.filter((item) => group.ids.includes(item.id))

    return `
      <article class="catalog-card">
        <h4>${group.title}</h4>
        <ul class="catalog-list">
          ${items.map((item) => `<li><strong>${item.label}</strong>: ${item.experience.intent}</li>`).join('')}
        </ul>
      </article>
    `
  }).join('')
  const moduleQuestionAlignmentHtml = section.items
    .map((item) => {
      const mapping = studentDomainModel.moduleQuestionMappings[item.id]

      if (!mapping) {
        return ''
      }

      return `
        <article class="catalog-card">
          <h4>${item.label}</h4>
          <p><strong>Shared questions</strong></p>
          ${renderPillRow(mapping.sharedQuestions)}
          <p><strong>Top actions</strong></p>
          ${renderPillRow(mapping.topActions)}
          <p>${mapping.note}</p>
        </article>
      `
    })
    .join('')
  const commonQuestionCardHtml = studentDomainModel.commonQuestionCards
    .map(
      (question) => `
        <article class="catalog-card">
          <h4>${question.label}</h4>
          <p><strong>${question.route}</strong></p>
          <p><strong>Next action</strong> ${question.action}</p>
          <p>${question.note}</p>
        </article>
      `,
    )
    .join('')
  const personaQuickActionHtml = personaQuickActions
    .map(
      (item) => `
        <article class="catalog-card">
          <h4>${item.label}</h4>
          <p><strong>${item.route}</strong></p>
          <p><strong>Quick action</strong> ${item.action}</p>
        </article>
      `,
    )
    .join('')
  const aiRouterExamplePayloadHtml = `
    <article class="catalog-card">
      <h4>${aiRouterExample.payload.question}</h4>
      <p><strong>Scenario</strong> ${user.persona}</p>
      <p><strong>Student need</strong> ${getFriendlyContractLabel(aiRouterExample.payload.task)}</p>
      <p><strong>Student profile</strong> ${aiRouterExample.payload.clientProfile}</p>
      <p><strong>Response style</strong> ${getFriendlyContractLabel(aiRouterExample.payload.preferredModel)}</p>
      <p><strong>Current context</strong></p>
      ${renderPillRow(aiRouterExample.payload.context)}
    </article>
  `
  const aiRouterExampleResponseHtml = `
    <article class="catalog-card">
      <h4>Student assistant answer</h4>
      <p>${aiRouterExample.response.text}</p>
      <p><strong>AI provider</strong> ${aiRouterExample.response.provider}</p>
      <p><strong>Chosen assistant path</strong> ${aiRouterExample.response.selectedProvider}</p>
      <p><strong>Why this answer path</strong> ${aiRouterExample.response.route.reason || 'No reason supplied.'}</p>
      <p><strong>Intent</strong></p>
      ${renderPillRow([
        formatIntentLabel(aiRouterExample.response.intent.type),
        aiRouterExample.response.intent.action ? formatIntentLabel(aiRouterExample.response.intent.action) : 'No workflow action',
        aiRouterExample.response.intent.confidence ? `${formatIntentLabel(aiRouterExample.response.intent.confidence)} confidence` : 'Confidence not supplied',
        aiRouterExample.response.fallbackUsed ? 'Fallback used' : 'Preferred route used',
      ])}
    </article>
  `
  const schedulePreferenceEditorHtml = user.schedulePreferences
    ? `
      <div class="panel student-domain-panel-block">
        <h3>Try restriction edits</h3>
        <p>Change schedule boundaries and recalculate A, B, and C instantly.</p>
        ${renderSchedulePreferenceEditor(user)}
      </div>
    `
    : ''
  const scheduleEditEditorHtml = aiRouterExample.scheduleOptions.length
    ? `
      <div class="panel student-domain-panel-block">
        <h3>Edit Schedule B and re-check</h3>
        <p>Stage a student edit, run the rules again, and watch the fallback target change.</p>
        ${renderScheduleBEditEditor(user)}
      </div>
    `
    : ''
  const aiRouterScheduleOptionHtml = aiRouterExample.scheduleOptions
    .map(
      (schedule) => `
        <article class="schedule-card">
          <h4>${schedule.label}</h4>
          <p><strong>${schedule.fit}</strong> · ${schedule.risk}</p>
          <p><strong>Status</strong> ${schedule.status}</p>
          <p><strong>Fallback order</strong> ${schedule.fallbackOrder}</p>
          <p><strong>Restriction outcome</strong> ${schedule.restrictionOutcome}</p>
          ${schedule.editSummary?.length ? `<p><strong>Student edits</strong></p>${renderPillRow(schedule.editSummary)}` : ''}
          <p><strong>Classes</strong></p>
          ${renderPillRow(schedule.classes)}
          <p><strong>Notes</strong></p>
          <ul class="policy-list compact-policy-list">${renderListItems(schedule.notes)}</ul>
          <p><strong>Next step</strong> ${schedule.downstreamAction}</p>
        </article>
      `,
    )
    .join('')
  const aiRouterScheduleDecisionHtml = aiRouterExample.scheduleDecision
    ? `
      <div class="panel student-domain-panel-block">
        <h3>Governed fallback decision</h3>
        <p><strong>Preferred option</strong> ${aiRouterExample.scheduleDecision.preferredLabel}</p>
        <p><strong>Submission target</strong> ${aiRouterExample.scheduleDecision.submittedLabel}</p>
        <p><strong>Fallback state</strong> ${aiRouterExample.scheduleDecision.fallbackTriggered ? 'Triggered' : 'Not triggered'}</p>
        <ul class="policy-list compact-policy-list">${renderListItems(aiRouterExample.scheduleDecision.explanation)}</ul>
      </div>
    `
    : ''
  const aiRouterSubmissionTraceHtml = aiRouterExample.scheduleSubmissionTrace
    ? aiRouterExample.scheduleSubmissionTrace.timeline
      .map(
        (entry) => `
          <article class="catalog-card">
            <h4>${entry.step}</h4>
            <p><strong>Status</strong> ${entry.status}</p>
            <p><strong>Channel</strong> ${entry.channel}</p>
            <p>${entry.detail}</p>
          </article>
        `,
      )
      .join('')
    : ''
  const aiRouterSmsTraceHtml = aiRouterExample.scheduleSubmissionTrace
    ? aiRouterExample.scheduleSubmissionTrace.smsTimeline
      .map(
        (entry, index) => `
          <article class="catalog-card">
            <h4>SMS ${index + 1}</h4>
            <p><strong>Status</strong> ${entry.status}</p>
            <p><strong>Audience</strong> ${entry.audience}</p>
            <p>${entry.message}</p>
          </article>
        `,
      )
      .join('')
    : ''
  const aiRouterCalendarDestinationHtml = aiRouterExample.calendarSyncOutcome?.destinations
    ?.map(
      (destination) => `
        <article class="catalog-card">
          <h4>${destination.destination}</h4>
          <p><strong>Status</strong> ${destination.status}</p>
          <p>${destination.detail}</p>
        </article>
      `,
    )
    .join('') || ''
  const aiRouterCalendarPayloadHtml = aiRouterExample.calendarSyncOutcome?.eventPayload
    ?.map(
      (entry) => `
        <article class="catalog-card">
          <h4>${entry.label}</h4>
          <p><strong>${entry.eventType}</strong></p>
          <p>${entry.detail}</p>
        </article>
      `,
    )
    .join('') || ''
  const aiRouterCalendarSummaryHtml = aiRouterExample.calendarSyncOutcome
    ? `
      <div class="panel student-domain-panel-block">
        <h3>Calendar follow-through</h3>
        <p><strong>Overall status</strong> ${aiRouterExample.calendarSyncOutcome.overallStatus}</p>
        <p><strong>${aiRouterExample.calendarSyncOutcome.exportSummary.format}</strong> ${aiRouterExample.calendarSyncOutcome.exportSummary.status}</p>
        <p>${aiRouterExample.calendarSyncOutcome.exportSummary.note}</p>
        <div class="calendar-action-row">
          <button
            type="button"
            class="secondary-button"
            data-download-ics="${aiRouterExample.calendarIcsDownload ? 'ready' : 'blocked'}"
            ${aiRouterExample.calendarIcsDownload ? '' : 'disabled'}
          >
            Download ICS file
          </button>
          ${aiRouterExample.calendarIcsDownload ? `<span>${aiRouterExample.calendarIcsDownload.eventCount} recurring event${aiRouterExample.calendarIcsDownload.eventCount === 1 ? '' : 's'} from ${aiRouterExample.calendarIcsDownload.sourceSchedule}</span>` : '<span>Available after one schedule completes governed submission.</span>'}
        </div>
      </div>
    `
    : ''
  const aiRouterCalendarPreviewHtml = aiRouterExample.calendarIcsDownload
    ? `
      <div class="panel student-domain-panel-block">
        <h3>ICS preview</h3>
        <p>Preview the generated calendar file before downloading it.</p>
        <p><strong>File</strong> ${aiRouterExample.calendarIcsDownload.fileName}</p>
        <pre>${escapeHtml(aiRouterExample.calendarIcsDownload.preview)}</pre>
      </div>
    `
    : ''
  const aiRouterExampleRequestJson = JSON.stringify(aiRouterExample.requestBody, null, 2)
  const aiRouterExampleResponseJson = JSON.stringify(aiRouterExample.responseBody, null, 2)
  const statusQuickActionHtml = statusQuickActions
    .map(
      (item) => `
        <article class="catalog-card">
          <h4>${item.label}</h4>
          <p><strong>${item.route}</strong></p>
          <p><strong>Urgency</strong> ${item.urgencyLabel} · score ${item.dynamicPriority}</p>
          <p><strong>Priority action</strong> ${item.action}</p>
          <p><strong>Why now</strong> ${item.reason}</p>
          <p>${item.note}</p>
        </article>
      `,
    )
    .join('')

  return `
    <section class="domain-hero student-domain-hero">
      <p class="eyebrow accent">${section.label} portal</p>
      <h3>UI-forward student system</h3>
      <p>${section.summary}</p>
    </section>

    <section class="student-domain-summary-grid">
      ${summaryHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel student-domain-panel-block">
        <h3>Interaction modes</h3>
        <p>${aiInteractionModel.studentExperience.summary}</p>
        ${interactionModeHtml}
        ${dailySignalHtml}
      </div>
      <div class="panel student-domain-panel-block">
        <h3>Current student context</h3>
        <dl class="summary-list">
          <div>
            <dt>Active roles</dt>
            <dd>${activeRoles}</dd>
          </div>
          <div>
            <dt>Visible modules</dt>
            <dd>${visibleModules}</dd>
          </div>
          <div>
            <dt>Study load</dt>
            <dd>${user.status.studyLoad}</dd>
          </div>
          <div>
            <dt>Financial aid</dt>
            <dd>${user.status.financialAid}</dd>
          </div>
          <div>
            <dt>Active holds</dt>
            <dd>${user.status.activeHolds ?? 0}</dd>
          </div>
          <div>
            <dt>Waitlist offers</dt>
            <dd>${user.status.waitlistOffers ?? 0}</dd>
          </div>
          <div>
            <dt>Open tasks</dt>
            <dd>${user.status.openTasks ?? 0}</dd>
          </div>
          <div>
            <dt>Today context</dt>
            <dd>${user.status.todaySchedule || 'No immediate event'}</dd>
          </div>
          <div>
            <dt>Hold severity</dt>
            <dd>${user.status.holdSeverity || 'none'}</dd>
          </div>
          <div>
            <dt>Waitlist expiry</dt>
            <dd>${typeof user.status.waitlistExpiryHours === 'number' ? `${user.status.waitlistExpiryHours} hours` : 'None'}</dd>
          </div>
          <div>
            <dt>Next event</dt>
            <dd>${typeof user.status.nextEventMinutes === 'number' ? `${user.status.nextEventMinutes} minutes` : 'No timed event'}</dd>
          </div>
        </dl>
      </div>
    </section>

    <section class="panel student-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Student home</p>
          <h3>Start from the questions students ask most</h3>
        </div>
      </div>
      <section class="student-domain-summary-grid">
        ${questionSummaryHtml}
      </section>
      <div class="info-grid module-grid">
        <div class="panel student-domain-panel-block">
          <h3>Question categories</h3>
          ${questionCategoryHtml}
        </div>
        <div class="panel student-domain-panel-block">
          <h3>Routing behavior</h3>
          ${liveStatusSignalHtml}
          <ul class="policy-list compact-policy-list">${homeRoutingBehaviorHtml}</ul>
        </div>
      </div>
      <div class="panel student-domain-panel-block">
        <h3>Urgency ranking rules</h3>
        <ul class="policy-list compact-policy-list">${urgencyRankingRuleHtml}</ul>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${commonQuestionCardHtml}
      </div>
    </section>

    <section class="panel student-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Student success copilot</p>
          <h3>AI-forward, conversational, and context-aware by default</h3>
        </div>
      </div>
      <div class="info-grid module-grid" dir="${copilotDirection}">
        <div class="panel student-domain-panel-block student-success-panel ${isRtlLanguage ? 'student-success-rtl' : ''}">
          <h3>Conversation setup</h3>
          <label class="scenario-switch">
            <span>Response language</span>
            <select data-student-portal-control="language">${languageOptionHtml}</select>
          </label>
          <label class="scenario-switch">
            <span>Primary channel</span>
            <select data-student-portal-control="channel">${channelOptionHtml}</select>
          </label>
          <label class="scenario-switch">
            <span>Time-of-day context</span>
            <select data-student-portal-control="timeContext">${timeContextOptionHtml}</select>
          </label>
          <label class="scenario-switch">
            <span>Academic calendar moment</span>
            <select data-student-portal-control="calendarPhase" ${studentPortalState.autoCalendarPhase ? 'disabled' : ''}>${calendarPhaseOptionHtml}</select>
          </label>
          <label class="student-success-check student-success-check-inline">
            <input type="checkbox" data-student-portal-control="autoCalendarPhase" ${studentPortalState.autoCalendarPhase ? 'checked' : ''} />
            <span>${studentCopilotModel.phaseDetectedLabel}: ${STUDENT_PORTAL_CALENDAR_PHASE_OPTIONS.find((option) => option.value === studentCopilotModel.effectiveCalendarPhase)?.label || 'Add/drop window'}</span>
          </label>
          <label class="scenario-switch">
            <span>Student question</span>
            <textarea rows="4" data-student-portal-control="activeQuestion" placeholder="What should I do next to stay on track this week?">${escapeHtml(studentPortalState.activeQuestion)}</textarea>
          </label>
          <div class="student-success-chip-row">
            ${studentDomainModel.commonQuestionCards
              .slice(0, 5)
              .map((question) => `<button type="button" class="secondary-button" data-student-portal-action="seed-question" data-seed-question="${question.label.replace(/"/g, '&quot;')}">${question.label}</button>`)
              .join('')}
          </div>
        </div>
        <div class="panel student-domain-panel-block student-success-panel ${isRtlLanguage ? 'student-success-rtl' : ''}">
          <h3>Memory and context foundation</h3>
          <p>Persist recurring constraints so answers stay useful across dayparts, channels, and academic phases.</p>
          <div class="student-success-check-grid">${supportContextOptionHtml}</div>
          <label class="scenario-switch">
            <span>Add memory note</span>
            <input type="text" data-student-portal-control="memoryDraft" value="${escapeHtml(studentPortalState.memoryDraft)}" placeholder="I work Monday-Thursday mornings and commute from off campus." />
          </label>
          <div class="workflow-template-row">
            <button type="button" class="secondary-button" data-student-portal-action="add-memory">Add memory</button>
            <button type="button" class="secondary-button" data-student-portal-action="clear-memory" ${studentPortalState.memories.length ? '' : 'disabled'}>Clear memory</button>
          </div>
          <div class="student-success-chip-row">${memoryChipHtml}</div>
        </div>
      </div>
      <div class="panel student-domain-panel-block student-success-response ${isRtlLanguage ? 'student-success-rtl' : ''}" dir="${copilotDirection}">
        <h3>Conversational guidance</h3>
        <p><strong>${studentCopilotModel.greeting}</strong></p>
        <p>${studentCopilotModel.summaryLead}</p>
        <ul class="policy-list compact-policy-list">${renderListItems(studentCopilotModel.planActions)}</ul>
        <p><strong>${studentCopilotModel.riskLabel}</strong> ${studentCopilotModel.riskModel.score}/100 · ${studentCopilotModel.localizedRiskLevel}</p>
        <ul class="policy-list compact-policy-list">${renderListItems(studentCopilotModel.riskModel.triggers)}</ul>
        <ul class="policy-list compact-policy-list">${renderListItems(studentCopilotModel.riskModel.escalationPlan)}</ul>
        <p><strong>${studentCopilotModel.escalationStatusLabel}</strong></p>
        <div class="workflow-template-row">
          <button type="button" class="secondary-button" data-student-portal-action="queue-escalation" ${studentPortalState.escalationStatus === 'queued' ? 'disabled' : ''}>${studentCopilotModel.queueEscalationLabel}</button>
          <button type="button" class="secondary-button" data-student-portal-action="clear-escalation" ${studentPortalState.escalationStatus === 'queued' ? '' : 'disabled'}>${studentCopilotModel.clearEscalationLabel}</button>
        </div>
        ${studentPortalState.escalationQueuedAt ? `<p><strong>${studentCopilotModel.escalatedLabel}</strong> ${new Date(studentPortalState.escalationQueuedAt).toLocaleString()} via ${escapeHtml(studentPortalState.escalationChannel || 'in_app')}.</p>` : ''}
        <p>${studentCopilotModel.memoryLine}</p>
        ${studentPortalState.lastUpdatedAt ? `<p><strong>Last updated</strong> ${new Date(studentPortalState.lastUpdatedAt).toLocaleString()}</p>` : ''}
      </div>
    </section>

    <section class="panel student-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Live priorities</p>
          <h3>Status-aware actions for ${user.persona}</h3>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${statusQuickActionHtml}
      </div>
    </section>

    <section class="panel student-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Quick actions</p>
          <h3>Prioritized for ${user.persona}</h3>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${personaQuickActionHtml}
      </div>
    </section>

    <section class="panel student-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Module widgets</p>
          <h3>Student widget for each module</h3>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${studentModuleWidgetHtml}
      </div>
    </section>

    <section class="panel student-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Journey map</p>
          <h3>Student modules grouped by need</h3>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${groupedModuleHtml}
      </div>
    </section>

    <section class="panel student-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Question alignment</p>
          <h3>Every student module should answer the same question catalog consistently</h3>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${moduleQuestionAlignmentHtml}
      </div>
    </section>

    <section class="panel student-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Student promise</p>
          <h3>Self-service first, guided when needed</h3>
        </div>
      </div>
      <div class="panel student-domain-panel-block">
        <ul class="policy-list compact-policy-list">${studentPromiseHtml}</ul>
      </div>
    </section>

    <section class="panel student-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Support stack</p>
          <h3>Projects that can power the student system</h3>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${studentProjectHtml}
      </div>
    </section>

    <section class="panel student-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Conversational guidance</p>
          <h3>Route student questions through a governed assistant</h3>
        </div>
      </div>
      <section class="student-domain-summary-grid">
        ${aiRouterHandoffSummaryHtml}
      </section>
      <div class="info-grid module-grid">
        <div class="panel student-domain-panel-block">
          <h3>Conversation setup</h3>
          ${aiRouterRequestFieldHtml}
        </div>
        <div class="panel student-domain-panel-block">
          <h3>HigherEd context payload</h3>
          <ul class="policy-list compact-policy-list">${aiRouterContextFieldHtml}</ul>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel student-domain-panel-block">
          <h3>Expected AI outcomes</h3>
          <ul class="policy-list compact-policy-list">${aiRouterIntentOutcomeHtml}</ul>
        </div>
        <div class="panel student-domain-panel-block">
          <h3>Boundary rules</h3>
          <ul class="policy-list compact-policy-list">${aiRouterBoundaryRuleHtml}</ul>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${aiRouterRequestSchemaHtml}
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${aiRouterResponseSchemaHtml}
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${aiRouterExamplePayloadHtml}
        ${aiRouterExampleResponseHtml}
      </div>
      <div class="info-grid module-grid">
        <div class="panel student-domain-panel-block">
          <h3>Assistant handoff design</h3>
          <p>The student UI now shows the guided answer design, connection mode, and a postable example for the active conversation flow.</p>
          ${renderServiceContractSummary(aiRouterExample.turnModel)}
        </div>
      </div>
      ${schedulePreferenceEditorHtml ? `<div class="info-grid module-grid">${schedulePreferenceEditorHtml}</div>` : ''}
      ${scheduleEditEditorHtml ? `<div class="info-grid module-grid">${scheduleEditEditorHtml}</div>` : ''}
      ${aiRouterScheduleDecisionHtml ? `<div class="info-grid module-grid">${aiRouterScheduleDecisionHtml}</div>` : ''}
      ${aiRouterScheduleOptionHtml ? `<div class="catalog-grid compact-catalog-grid">${aiRouterScheduleOptionHtml}</div>` : ''}
      ${aiRouterSubmissionTraceHtml ? `
        <div class="panel student-domain-panel-block">
          <h3>Submission trace</h3>
          <p>Simulate final rules checks, fallback movement, and governed handoff.</p>
          <div class="catalog-grid compact-catalog-grid">${aiRouterSubmissionTraceHtml}</div>
        </div>
      ` : ''}
      ${aiRouterSmsTraceHtml ? `
        <div class="panel student-domain-panel-block">
          <h3>SMS progress loop</h3>
          <p>Keep the student updated as validation, fallback, and submission states change.</p>
          <div class="catalog-grid compact-catalog-grid">${aiRouterSmsTraceHtml}</div>
        </div>
      ` : ''}
      ${aiRouterCalendarSummaryHtml ? `<div class="info-grid module-grid">${aiRouterCalendarSummaryHtml}</div>` : ''}
      ${aiRouterCalendarDestinationHtml ? `
        <div class="panel student-domain-panel-block">
          <h3>Calendar destinations</h3>
          <p>Offer school, Microsoft, Google, or one-time export paths without publishing draft schedules.</p>
          <div class="catalog-grid compact-catalog-grid">${aiRouterCalendarDestinationHtml}</div>
        </div>
      ` : ''}
      ${aiRouterCalendarPreviewHtml ? `<div class="info-grid module-grid">${aiRouterCalendarPreviewHtml}</div>` : ''}
      ${aiRouterCalendarPayloadHtml ? `
        <div class="panel student-domain-panel-block">
          <h3>Calendar payload</h3>
          <p>Build recurring class events only from the confirmed schedule and preserve sync traceability.</p>
          <div class="catalog-grid compact-catalog-grid">${aiRouterCalendarPayloadHtml}</div>
        </div>
      ` : ''}
      <div class="info-grid module-grid">
        <div class="panel student-domain-panel-block">
          <h3>Example student question payload</h3>
          <pre class="json-preview">${aiRouterExampleRequestJson}</pre>
        </div>
        <div class="panel student-domain-panel-block">
          <h3>Example assistant reply payload</h3>
          <pre class="json-preview">${aiRouterExampleResponseJson}</pre>
        </div>
      </div>
    </section>

    ${renderPointOfViewSection({
      sectionClass: 'student-domain-panel',
      title: 'Student questions across the lifecycle',
      pointOfViews: ['applicant', 'new-student', 'returning-student'],
    })}

    <section class="domain-guards panel">
      <h3>Access guardrails</h3>
      <ul class="policy-list">
        <li>Role and status scoping automatically determine which student modules and actions are visible.</li>
        <li>Protected academic, health, and financial workflows preserve domain-specific privacy boundaries.</li>
        <li>Students can move between self-service, AI guidance, and staffed help without losing context.</li>
      </ul>
    </section>
  `
}

const renderInstitutionDomain = (section, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const summaryHtml = renderMetricCards(institutionDomainModel.operationsSummary, 'institution-domain-summary-card', 'institution-domain-summary-label')
  const operatingModeHtml = renderPillRow(institutionDomainModel.operatingModes)
  const leadershipSignalHtml = renderPillRow(institutionDomainModel.leadershipSignals)
  const operatorPromiseHtml = renderListItems(institutionDomainModel.operatorPromises)
  const revenueGoalHtml = renderSimpleCards(institutionalStrategyModel.revenueGoals, 'strategy-card')
  const instructionalGoalHtml = renderSimpleCards(institutionalStrategyModel.instructionalGoals, 'strategy-card')
  const opsDomainHtml = renderSimpleCards(institutionalStrategyModel.operationsDomains, 'strategy-card')
  const institutionProjectHtml = getSupportProjectsForModules(section.items.map((item) => item.id))
    .map(
      (project) => `
        <article class="catalog-card">
          <h4>${project.name}</h4>
          <p><strong>${project.role}</strong></p>
          <p>${project.summary}</p>
          ${renderPillRow(project.modules)}
        </article>
      `,
    )
    .join('')
  const groupedModuleHtml = INSTITUTION_DOMAIN_GROUPS.map((group) => {
    const items = section.items.filter((item) => group.ids.includes(item.id))

    return `
      <article class="catalog-card">
        <h4>${group.title}</h4>
        <ul class="catalog-list">
          ${items.map((item) => `<li><strong>${item.label}</strong>: ${item.experience.intent}</li>`).join('')}
        </ul>
      </article>
    `
  }).join('')
  const institutionModuleWidgetHtml = renderDomainModuleWidgets(section, 'Institution')

  return `
    <section class="domain-hero institution-domain-hero">
      <p class="eyebrow accent">${section.label} portal</p>
      <h3>Operator and governance system</h3>
      <p>${section.summary}</p>
    </section>

    <section class="institution-domain-summary-grid">
      ${summaryHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel institution-domain-panel-block">
        <h3>Operating modes</h3>
        ${operatingModeHtml}
        ${leadershipSignalHtml}
      </div>
      <div class="panel institution-domain-panel-block">
        <h3>Current operator context</h3>
        <dl class="summary-list">
          <div>
            <dt>Active roles</dt>
            <dd>${activeRoles}</dd>
          </div>
          <div>
            <dt>Visible modules</dt>
            <dd>${section.items.length}</dd>
          </div>
          <div>
            <dt>Primary operating view</dt>
            <dd>Cross-functional institutional oversight</dd>
          </div>
          <div>
            <dt>Guardrail model</dt>
            <dd>Administrative and high-trust separation enforced</dd>
          </div>
        </dl>
      </div>
    </section>

    <section class="panel institution-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Module widgets</p>
          <h3>Institution widget for each module</h3>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${institutionModuleWidgetHtml}
      </div>
    </section>

    <section class="panel institution-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Operating map</p>
          <h3>Institution modules grouped by responsibility</h3>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${groupedModuleHtml}
      </div>
    </section>

    <section class="panel institution-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Institutional objectives</p>
          <h3>Revenue, instruction, and service operations</h3>
        </div>
      </div>
      <div class="strategy-section">
        <strong>Enrollment and revenue</strong>
        <div class="strategy-grid">${revenueGoalHtml}</div>
      </div>
      <div class="strategy-section">
        <strong>Instruction and progress</strong>
        <div class="strategy-grid">${instructionalGoalHtml}</div>
      </div>
      <div class="strategy-section">
        <strong>Finance and operations</strong>
        <div class="strategy-grid">${opsDomainHtml}</div>
      </div>
    </section>

    <section class="panel topology-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Entity topology</p>
          <h3>Soft-coupled organization model</h3>
        </div>
      </div>
      <p class="topology-summary">${organizationTopology.summary}</p>
      <div class="topology-grid">
        <div class="topology-tree-wrap">
          <ul class="topology-tree">
            ${renderTopologyTree(organizationTopology.hierarchy)}
          </ul>
        </div>
        <div class="relationship-grid">
          ${renderRelationshipModes()}
        </div>
      </div>
    </section>

    <section class="panel institution-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Operator promise</p>
          <h3>Governance clarity without breaking flow</h3>
        </div>
      </div>
      <div class="panel institution-domain-panel-block">
        <ul class="policy-list compact-policy-list">${operatorPromiseHtml}</ul>
      </div>
    </section>

    <section class="panel institution-domain-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Support stack</p>
          <h3>Projects that can power the institution system</h3>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${institutionProjectHtml}
      </div>
    </section>

    ${renderPointOfViewSection({
      sectionClass: 'institution-domain-panel',
      title: 'Operator and executive questions',
      pointOfViews: ['provost', 'academic-advisor', 'registrar', 'school-nurse', 'resident-advisor'],
    })}

    <section class="domain-guards panel">
      <h3>Access guardrails</h3>
      <ul class="policy-list">
        <li>High-trust administrative workflows remain separated from student self-service by role and domain boundaries.</li>
        <li>Institution-wide actions preserve auditability, approval context, and controlled disclosure requirements.</li>
        <li>Operators can coordinate across modules without collapsing specialized systems into a single brittle interface.</li>
      </ul>
    </section>
  `
}

const renderAdmissionsWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const recruitmentFunnelHtml = renderRecruitmentFunnel({ escapeHtml })
  const applicationStatusCohortsHtml = renderApplicationStatusCohorts({ escapeHtml })

  const pipelineHtml = renderMetricCards(
    admissionsWorkspaceModel.pipelineStages.map((stage) => ({
      label: stage.label,
      value: stage.count,
      note: stage.note,
    })),
    'admissions-stage-card',
    'admissions-stage-label',
  )

  const queueHtml = renderListItems(admissionsWorkspaceModel.actionQueues)
  const signalHtml = renderPillRow(admissionsWorkspaceModel.yieldSignals)
  const leverHtml = renderListItems(admissionsWorkspaceModel.offerLevers)
  const directAdmissionsSummaryHtml = renderMetricCards(
    admissionsWorkspaceModel.directAdmissionsSummary,
    'admissions-stage-card',
    'admissions-stage-label',
  )
  const decisionRulesHtml = renderMetricCards(
    admissionsWorkspaceModel.decisionRules,
    'admissions-stage-card',
    'admissions-stage-label',
  )
  const ruleBuilderSummaryHtml = renderMetricCards(
    admissionsWorkspaceModel.ruleBuilderSummary,
    'admissions-stage-card',
    'admissions-stage-label',
  )
  const criteriaHtml = renderListItems(admissionsWorkspaceModel.directAdmissionsCriteria)
  const directActionsHtml = renderListItems(admissionsWorkspaceModel.directAdmissionsActions)
  const rulesConsoleChecksHtml = renderListItems(admissionsWorkspaceModel.rulesConsoleChecks)
  const counselorWorkbenchesHtml = renderListItems(admissionsWorkspaceModel.counselorWorkbenches)
  const ruleTypeHtml = renderPillRow(admissionsWorkspaceModel.ruleTypes)
  const ruleFieldHtml = renderPillRow(admissionsWorkspaceModel.ruleBuilderFields)
  const ruleOperatorHtml = renderPillRow(admissionsWorkspaceModel.ruleBuilderOperators)
  const authoredRuleHtml = admissionsWorkspaceModel.authoredRules
    .map(
      (rule) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${rule.priority}. ${rule.name}</h4>
            <span>${rule.active ? 'Active' : 'Inactive'}</span>
          </div>
          <p><strong>${rule.type}</strong></p>
          <p>${rule.condition}</p>
          <p>${rule.outcome}</p>
        </article>
      `,
    )
    .join('')
  const decisionTraceHtml = renderListItems(admissionsWorkspaceModel.sampleDecisionTrace.explanation)
  const scholarshipRulesHtml = renderListItems(admissionsWorkspaceModel.scholarshipRules)
  const crmFlowsHtml = renderListItems(admissionsWorkspaceModel.crmIntegrationFlows)
  const partnerIntegrationHtml = admissionsWorkspaceModel.partnerIntegrations
    .map(
      (partner) => `
        <article class="catalog-card">
          <h4>${partner.name}</h4>
          <p><strong>${partner.role}</strong></p>
          <p>${partner.summary}</p>
          ${renderPillRow(partner.features)}
        </article>
      `,
    )
    .join('')
  const meltSignalsHtml = renderListItems(admissionsWorkspaceModel.meltPreventionSignals)
  const meltActionsHtml = renderListItems(admissionsWorkspaceModel.meltPreventionActions)
  const instantOfferJourneyHtml = renderMetricCards(
    admissionsWorkspaceModel.instantOfferJourney,
    'admissions-stage-card',
    'admissions-stage-label',
  )
  const studentNextStepsHtml = renderListItems(admissionsWorkspaceModel.studentNextSteps)

  return `
    <section class="domain-hero module-hero admissions-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="admissions-stage-grid">
      ${pipelineHtml}
    </section>

    ${recruitmentFunnelHtml}

    ${applicationStatusCohortsHtml}

    <section class="info-grid module-grid">
      <div class="panel admissions-panel-block">
        <h3>Yield and fit strategy</h3>
        <p>${item.strategyContext.emphasis}</p>
        ${renderSummaryList({
          activeRoles,
          surface: item.experience.surface,
          primaryPovs: 'Applicant',
        })}
      </div>
      <div class="panel admissions-panel-block">
        <h3>Current action queue</h3>
        <ul class="policy-list compact-policy-list">${queueHtml}</ul>
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'admissions-panel',
      eyebrow: 'Student journey',
      title: 'From application through admissions decision',
      contentHtml: renderLifecycleJourney({
        journeyKey: 'admissions',
        userId: user.id,
        title: 'Admissions',
        intro: 'Admissions begins when recruiting converts interest into an application and continues until the institution returns an offer, a denial, a waitlist result, or a request for more information. Each step runs as its own child workflow and should be simulated before that version goes live.',
        stageIds: ['apply', 'recruit', 'admissions_workflow', 'institution_decision'],
        statusStates: ['Prospect', 'Applicant', 'In review', 'More info needed', 'Waitlisted', 'Offered', 'Denied'],
        branchRules: [
          'If more information is needed, the student stays in the admissions workflow until the missing items are supplied and re-reviewed.',
          'If the student is waitlisted, the record remains active and can move to an offer later without starting over.',
          'If the application is denied, the institution closes the current cycle while preserving future recruiting context.',
        ],
      }),
    })}

    ${renderWorkspaceSection({
      sectionClass: 'admissions-panel',
      eyebrow: 'Direct admissions',
      title: 'Profile-based admit engine',
      contentHtml: `
        <section class="admissions-stage-grid">
          ${directAdmissionsSummaryHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Qualification rules</h3>
            <ul class="policy-list compact-policy-list">${criteriaHtml}</ul>
          </div>
          <div class="panel admissions-panel-block">
            <h3>Automated offer flow</h3>
            <ul class="policy-list compact-policy-list">${directActionsHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'admissions-panel',
      eyebrow: 'Operator console',
      title: 'Decision rules and counselor review',
      contentHtml: `
        <section class="admissions-stage-grid">
          ${decisionRulesHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Rules console</h3>
            <ul class="policy-list compact-policy-list">${rulesConsoleChecksHtml}</ul>
          </div>
          <div class="panel admissions-panel-block">
            <h3>Counselor workbench</h3>
            <ul class="policy-list compact-policy-list">${counselorWorkbenchesHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderRulesEngineSection({
      sectionClass: 'admissions-panel',
      blockClass: 'admissions-panel-block',
      moduleKey: 'admissions',
      title: 'Reusable admissions decision engine',
      context: 'Use ordered active rules like the pricing-engine pattern: evaluate applicant context, apply guardrails, return a decision trace, and learn from yield outcomes.',
    })}

    ${renderWorkspaceSection({
      sectionClass: 'admissions-panel',
      eyebrow: 'Rule builder',
      title: 'Author and preview admissions automation rules',
      contentHtml: `
        <section class="admissions-stage-grid">
          ${ruleBuilderSummaryHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Rule builder controls</h3>
            <p>Modeled after the bidmatch pattern: define ordered active rules using field, operator, value, and outcome actions rather than hard-coded admissions logic.</p>
            <strong>Rule types</strong>
            ${ruleTypeHtml}
            <strong>Available fields</strong>
            ${ruleFieldHtml}
            <strong>Operators</strong>
            ${ruleOperatorHtml}
          </div>
          <div class="panel admissions-panel-block">
            <h3>Decision trace preview</h3>
            <p><strong>Applicant</strong> ${admissionsWorkspaceModel.sampleDecisionTrace.applicant}</p>
            <p><strong>Matched rules</strong></p>
            ${renderPillRow(admissionsWorkspaceModel.sampleDecisionTrace.matchedRules)}
            <p><strong>Final outcome</strong> ${admissionsWorkspaceModel.sampleDecisionTrace.finalOutcome}</p>
            <ul class="policy-list compact-policy-list">${decisionTraceHtml}</ul>
          </div>
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${authoredRuleHtml}
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'admissions-panel',
      eyebrow: 'Decision support',
      title: 'Offer optimization',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Yield signals</h3>
            ${signalHtml}
          </div>
          <div class="panel admissions-panel-block">
            <h3>Offer levers</h3>
            <ul class="policy-list compact-policy-list">${leverHtml}</ul>
          </div>
          <div class="panel admissions-panel-block">
            <h3>Scholarship automation</h3>
            <ul class="policy-list compact-policy-list">${scholarshipRulesHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'admissions-panel',
      eyebrow: 'Integrations',
      title: 'CRM and inquiry sync',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Real-time lead movement</h3>
            <ul class="policy-list compact-policy-list">${crmFlowsHtml}</ul>
          </div>
          <div class="panel admissions-panel-block">
            <h3>Late-cycle melt signals</h3>
            <ul class="policy-list compact-policy-list">${meltSignalsHtml}</ul>
          </div>
          <div class="panel admissions-panel-block">
            <h3>AI-guided outreach</h3>
            <ul class="policy-list compact-policy-list">${meltActionsHtml}</ul>
          </div>
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${partnerIntegrationHtml}
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'admissions-panel',
      eyebrow: 'Student journey',
      title: 'Instant offer experience',
      contentHtml: `
        <section class="admissions-stage-grid">
          ${instantOfferJourneyHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Student next steps</h3>
            <ul class="policy-list compact-policy-list">${studentNextStepsHtml}</ul>
          </div>
          <div class="panel admissions-panel-block">
            <h3>Experience model</h3>
            <p>Let students move from profile match to offer review, questions, and commitment without losing context across screen, SMS, or voice.</p>
            ${renderPillRow(['Instant decision', 'Scholarship visibility', 'Advisor escalation', 'Transcript-backed AI'])}
          </div>
        </div>
      `,
    })}

    ${renderPointOfViewSection({
      sectionClass: 'admissions-panel',
      title: 'Applicant and admissions questions',
      pointOfViews: item.pointOfViews,
    })}

    <section class="panel ai-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Conversational AI</p>
          <h3>Admissions interaction channels</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel ai-subpanel">
          <h3>Supported channels</h3>
          <div class="award-pill-row">${aiInteractionModel.channels.map((channel) => `<span class="payment-pill">${channel}</span>`).join('')}</div>
        </div>
        <div class="panel ai-subpanel">
          <h3>AI behaviors</h3>
          <ul class="policy-list compact-policy-list">${aiInteractionModel.capabilities.map((capability) => `<li>${capability}</li>`).join('')}</ul>
        </div>
      </div>
    </section>

    ${renderModuleProjectSection({
      sectionClass: 'admissions-panel',
      moduleId: item.id,
      title: 'Projects that can power recruitment and applicant support',
    })}
  `
}

const buildCampusMapAnswer = (state = campusMapState, campusModel = getCampusVisualizerModel(state.campusKey || 'pitt')) => {
  const normalized = String(state.queryText || '').toLowerCase()
  const user = getActiveUser()
  const canViewIncidents = user.roles.some((role) => ['staff', 'institution-admin', 'educator'].includes(role))
  const selectedIncident = canViewIncidents
    ? (campusModel.incidents || []).find((incident) => incident.id === state.selectedIncidentId) || (campusModel.incidents || [])[0]
    : null

  if (selectedIncident) {
    const incidentMeta = buildCampusIncidentJiraMetadata(selectedIncident)
  const jiraSyncModel = syncCampusIncidentToJira(selectedIncident)

    return {
      title: selectedIncident.title,
      summary: selectedIncident.summary,
      details: [
        `Current status: ${selectedIncident.status}`,
        `Location: ${selectedIncident.location}`,
        `Jira sync: ${incidentMeta.issueKey} • ${incidentMeta.syncStatus}`,
        `Dispatch: ${incidentMeta.dispatchStatus} • ${incidentMeta.dispatchOwner}`,
        `Jira endpoint: ${jiraSyncModel.response.mode === 'live' ? jiraSyncModel.response.endpoint : 'mock mode'}`,
      ],
      list: [
        { label: 'What happened', value: selectedIncident.summary },
        { label: 'Jira ticket', value: `${incidentMeta.issueKey} • ${incidentMeta.project}` },
        { label: 'Dispatch', value: `${incidentMeta.dispatchOwner} • ${incidentMeta.dispatchStatus}` },
        { label: 'Sync payload', value: jiraSyncModel.response.message },
        { label: 'Comms', value: selectedIncident.comms.join(' • ') },
        { label: 'People involved', value: selectedIncident.people.join(' • ') },
      ],
    }
  }

  if (normalized.includes('joe smith')) {
    return {
      title: 'Joe Smith is on the Oakland campus',
      summary: 'Joe Smith is currently in Hillman Library in the Oakland Core, which is the strongest location signal for his academic cohort on the Pittsburgh campus.',
      details: [
        'Current zone: Oakland Core',
        'Building: Hillman Library',
        'Status: Present on campus',
        'Recommended next action: route advisor text and map the student to their lab group',
      ],
      list: [
        { label: 'Person', value: 'Joe Smith' },
        { label: 'Location', value: 'Hillman Library' },
        { label: 'Campus', value: 'University of Pittsburgh, Oakland' },
      ],
    }
  }

  if ((normalized.includes('offer') && (normalized.includes('not accepted') || normalized.includes('haven\'t accepted') || normalized.includes('not yet accepted'))) || normalized.includes('offers that haven\'t accepted')) {
    return {
      title: 'Pitt prospects with offers not yet accepted',
      summary: 'Five prospects have active offers, but none have accepted yet. The densest unresolved cluster is centered around the Oakland admissions and student union routes.',
      details: [
        'Active unresolved offers: 5',
        'Action priority: follow up with admissions and SMS outreach within 48 hours',
        'Most likely to convert: students near the Oakland campus and in-state applicants',
      ],
      list: CAMPUS_VISUALIZER_MODEL.groupResults.map((person) => ({ label: person.name, value: `${person.location} • ${person.cohort}` })),
    }
  }

  if (normalized.includes('international') && normalized.includes('10 miles')) {
    return {
      title: 'International students in the 10-mile radius',
      summary: 'Three international students are within a 10-mile radius of the Oakland campus, with the strongest cluster near Posvar Hall and the east side of campus.',
      details: [
        'Visible international students: 3',
        'Travel pattern: local transit and roommate pickups',
        'Suggested intervention: Pitt shuttle and welcome SMS',
      ],
      list: [
        { label: 'Shreya Chen', value: 'Posvar Hall • 7.4 miles' },
        { label: 'Aditi Rao', value: 'Oakland West • 8.1 miles' },
        { label: 'Kofi Mensah', value: 'Student Union • 9.6 miles' },
      ],
    }
  }

  if (normalized.includes('pennsylvania') || normalized.includes('branch campus') || normalized.includes('pennsylvania branch')) {
    return {
      title: 'Admitted students across Pennsylvania branch campuses',
      summary: 'Pennsylvania applications are concentrated across Oakland, Johnstown, Greensburg, Bradford, Erie, and Harrisburg sites, with the strongest yield signal in in-state and regional community ties.',
      details: [
        'Visible admitted students: 12',
        'Yield readiness: medium to high',
        'Action: prioritize alumni calls and local follow-up at branch campuses',
      ],
      list: [
        { label: 'Pennsylvania cluster', value: '12 admitted students' },
        { label: 'Strongest route', value: 'Oakland and regional branch corridor' },
      ],
    }
  }

  return {
    title: 'Current Pitt cohort slice',
    summary: `The ${state.viewMode} view is showing the active ${state.cohort} cohort with a focus on the current University of Pittsburgh map query.`,
    details: [
      'Data hygiene passed',
      'Map slice is ready for a live route or follow-up action',
      'AI and direct UI can both drive the same result set',
    ],
    list: CAMPUS_VISUALIZER_MODEL.people.slice(0, 3).map((person) => ({ label: person.name, value: `${person.zone} • ${person.status}` })),
  }
}

const renderCampusMapVisualizer = () => {
  const state = campusMapState
  const campusModel = getCampusVisualizerModel(state.campusKey || 'pitt')
  const user = getActiveUser()
  const canViewIncidents = user.roles.some((role) => ['staff', 'institution-admin', 'educator'].includes(role))
  const filteredIncidents = canViewIncidents
    ? (campusModel.incidents || []).filter((incident) => state.incidentSeverity === 'all' || incident.severity === state.incidentSeverity)
    : []
  const selectedIncident = filteredIncidents.find((incident) => incident.id === state.selectedIncidentId) || filteredIncidents[0] || null
  const incidentMeta = selectedIncident ? buildCampusIncidentJiraMetadata(selectedIncident) : null
  const jiraSyncModel = selectedIncident ? syncCampusIncidentToJira(selectedIncident) : null
  const answer = buildCampusMapAnswer(state, campusModel)
  const dispatchQueue = (campusModel.incidents || []).filter((incident) => Boolean(incident.dispatch)).map((incident) => {
    const metadata = buildCampusIncidentJiraMetadata(incident)
    const lastSyncedAt = state.lastJiraSyncByIncident?.[incident.id]

    return {
      id: incident.id,
      title: incident.title,
      issueKey: metadata.issueKey,
      status: metadata.dispatchStatus,
      owner: metadata.dispatchOwner,
      eta: metadata.dispatchEta,
      priority: metadata.priority,
      isSelected: selectedIncident?.id === incident.id,
      lastSyncedAt,
    }
  })
  const schoolOptions = Object.entries(CAMPUS_SCHOOL_PRESETS)
    .map(([key, config]) => `<option value="${key}" ${state.campusKey === key ? 'selected' : ''}>${config.label}</option>`)
    .join('')
  const viewButtons = campusModel.views
    .map(
      (view) => `
        <button type="button" class="secondary-button ${state.viewMode === view.value ? 'selected' : ''}" data-campus-view="${view.value}">
          ${view.label}
        </button>
      `,
    )
    .join('')
  const modeButtons = campusModel.queryModes
    .map(
      (mode) => `
        <button type="button" class="secondary-button ${state.queryMode === mode.value ? 'selected' : ''}" data-campus-query-mode="${mode.value}">
          ${mode.label}
        </button>
      `,
    )
    .join('')
  const cohortOptions = campusModel.cohorts
    .map((cohort) => `<option value="${cohort.value}" ${state.cohort === cohort.value ? 'selected' : ''}>${cohort.label}</option>`)
    .join('')
  const presetButtons = campusModel.presets
    .map((preset) => `<button type="button" class="secondary-button" data-campus-map-preset="${escapeHtml(preset)}">${preset}</button>`)
    .join('')

  const mapZoneMarkup = (campusModel.zones[state.viewMode] || campusModel.zones.campus)
    .map(
      (zone) => `
        <div class="campus-map-zone campus-zone-${zone.style}">
          <span class="campus-map-zone-label">${zone.label}</span>
          ${state.viewMode === 'campus' && Array.isArray(zone.buildings) && zone.buildings.length
            ? `<span class="campus-map-zone-buildings">${zone.buildings.join(' • ')}</span>`
            : ''}
        </div>
      `,
    )
    .join('')

  const markerMarkup = campusModel.people
    .filter((person) => {
      if (state.cohort === 'prospects') return person.status.includes('Offer')
      if (state.cohort === 'students') return !person.status.includes('Offer')
      if (state.cohort === 'international') return person.name === 'Shreya Chen' || person.name === 'Elena Gomez' || person.name === 'Mateo Silva' || person.name === 'Marcus Diaz'
      return true
    })
    .map(
      (person) => `
        <button type="button" class="campus-map-marker" style="left:${person.x}%; top:${person.y}%" data-campus-person="${escapeHtml(person.name)}">
          <span>${person.name}</span>
        </button>
      `,
    )
    .join('')

  const incidentMarkup = canViewIncidents
    ? filteredIncidents
      .map(
        (incident) => `
          <button type="button" class="campus-map-incident campus-map-incident-${incident.severity}" style="left:${incident.x}%; top:${incident.y}%" title="${escapeHtml(incident.title)}: ${escapeHtml(incident.location)}" data-campus-incident-id="${incident.id}">
            <span>${incident.type}</span>
          </button>
        `,
      )
      .join('')
    : ''

  const incidentDetailHtml = canViewIncidents && selectedIncident && incidentMeta
    ? `
      <div class="campus-incident-detail">
        <div class="campus-incident-header">
          <div>
            <p class="eyebrow">Security workflow</p>
            <h4>${selectedIncident.title}</h4>
          </div>
          <span class="campus-incident-severity campus-incident-severity-${selectedIncident.severity}">${selectedIncident.severity}</span>
        </div>
        <p>${selectedIncident.summary}</p>
        <div class="campus-incident-meta-grid">
          <div class="campus-incident-meta-item">
            <span>Jira issue</span>
            <strong>${incidentMeta.issueKey}</strong>
          </div>
          <div class="campus-incident-meta-item">
            <span>Status</span>
            <strong>${incidentMeta.status}</strong>
          </div>
          <div class="campus-incident-meta-item">
            <span>Assignee</span>
            <strong>${incidentMeta.assignee}</strong>
          </div>
          <div class="campus-incident-meta-item">
            <span>Dispatch</span>
            <strong>${incidentMeta.dispatchStatus}</strong>
          </div>
        </div>
        <div class="campus-incident-dispatch-list">
          <div class="campus-incident-dispatch-item">
            <strong>Sync</strong>
            <span>${incidentMeta.syncStatus} • ${incidentMeta.lastUpdated}</span>
          </div>
          <div class="campus-incident-dispatch-item">
            <strong>Owner</strong>
            <span>${incidentMeta.dispatchOwner} • ETA ${incidentMeta.dispatchEta}</span>
          </div>
          <div class="campus-incident-dispatch-item">
            <strong>Jira payload</strong>
            <span>${jiraSyncModel.response.mode === 'live' ? jiraSyncModel.response.endpoint : 'mock mode'} • ${jiraSyncModel.response.message}</span>
          </div>
          ${incidentMeta.linkedTickets.length ? `
            <div class="campus-incident-dispatch-item">
              <strong>Linked tickets</strong>
              <span>${incidentMeta.linkedTickets.join(' • ')}</span>
            </div>
          ` : ''}
        </div>
        <div class="campus-incident-actions-row">
          <button type="button" class="secondary-button" data-campus-jira-sync="${selectedIncident.id}">Sync to Jira</button>
          <button type="button" class="secondary-button" data-campus-jira-open="${selectedIncident.id}">Open issue</button>
        </div>
        <div class="campus-incident-action-list">
          ${selectedIncident.actions.map((action) => `
            <div class="campus-incident-action-item">
              <strong>${action.label}</strong>
              <span>${action.owner}</span>
              <em>${action.status}</em>
            </div>
          `).join('')}
        </div>
        <div class="campus-incident-timeline">
          ${selectedIncident.timeline.map((step) => `
            <div class="campus-incident-timeline-item">
              <span class="campus-incident-step-dot"></span>
              <div>
                <strong>${step.phase}</strong>
                <small>${step.time}</small>
              </div>
              <em>${step.status}</em>
            </div>
          `).join('')}
        </div>
      </div>
    `
    : ''

  const dispatchQueueHtml = dispatchQueue.length
    ? `
      <div class="campus-dispatch-board">
        <div class="campus-dispatch-header">
          <p class="eyebrow">Dispatch board</p>
          <h4>Jira-linked response queue</h4>
        </div>
        <div class="campus-dispatch-list">
          ${dispatchQueue.map((item) => `
            <button type="button" class="campus-dispatch-item ${item.isSelected ? 'selected' : ''}" data-campus-incident-id="${item.id}">
              <div>
                <strong>${item.title}</strong>
                <span>${item.issueKey} • ${item.status}</span>
              </div>
              <em>${item.owner} • ETA ${item.eta}</em>
              ${item.lastSyncedAt ? `<small>Last synced ${new Date(item.lastSyncedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</small>` : ''}
            </button>
          `).join('')}
        </div>
      </div>
    `
    : ''

  return `
    <section class="panel campus-map-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">LogMap starting point</p>
          <h3>Campus cohort map visualizer</h3>
        </div>
      </div>
      <div class="campus-visualizer-layout">
        <div class="campus-control-panel">
          <div class="campus-filter-group">
            <span class="filter-label">View</span>
            <div class="pill-row">${viewButtons}</div>
          </div>
          <div class="campus-filter-group">
            <span class="filter-label">Interaction</span>
            <div class="pill-row">${modeButtons}</div>
          </div>
          <label class="theme-switch">
            <span>School</span>
            <select data-campus-map-school>
              ${schoolOptions}
            </select>
          </label>
          <label class="theme-switch">
            <span>Cohort</span>
            <select data-campus-map-cohort>
              ${cohortOptions}
            </select>
          </label>
          ${canViewIncidents ? `
            <div class="campus-filter-group">
              <span class="filter-label">Incident severity</span>
              <div class="pill-row">
                ${['all', 'low', 'medium', 'high'].map((level) => `
                  <button type="button" class="secondary-button ${state.incidentSeverity === level ? 'selected' : ''}" data-campus-incident-filter="${level}">${level === 'all' ? 'All' : level}</button>
                `).join('')}
              </div>
            </div>
          ` : ''}
          <label class="workflow-prompt-label" for="campus-map-query">Ask a question</label>
          <textarea id="campus-map-query" data-campus-map-query rows="4">${escapeHtml(String(state.queryText || ''))}</textarea>
          <div class="workflow-template-row">${presetButtons}</div>
          <div class="campus-action-row">
            <button type="button" class="action-button" data-campus-map-run>Run query</button>
            <button type="button" class="secondary-button" data-campus-voice-button>Use voice</button>
          </div>
        </div>

        <div class="campus-map-stage">
          <div class="campus-map-viewport campus-view-${state.viewMode}">
            <div class="campus-map-surface">${mapZoneMarkup}</div>
            <div class="campus-map-markers">${incidentMarkup}${markerMarkup}</div>
          </div>
          <div class="campus-result-card">
            <h4>${answer.title}</h4>
            <p>${answer.summary}</p>
            <ul class="policy-list compact-policy-list">
              ${answer.details.map((detail) => `<li>${detail}</li>`).join('')}
            </ul>
            <div class="campus-result-list">
              ${answer.list.map((item) => `<div><strong>${item.label}</strong><span>${item.value}</span></div>`).join('')}
            </div>
            ${incidentDetailHtml}
            ${dispatchQueueHtml}
          </div>
        </div>
      </div>
    </section>
  `
}

const renderRecruitingWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const recruitmentGeoStudioHtml = renderRecruitmentGeoStudio({ escapeHtml })
  const campaignPlan = buildRecruitingCampaignPlanModel(user)
  const campaignDraft = buildRecruitingCampaignDraftModel(user)
  const campaignDashboard = buildRecruitingCampaignDashboardModel(user)
  const workbench = buildRecruitingWorkbenchViewModel(user)
  const logMapModel = buildLogMapCohortViewModel({ workbench, workbenchState: workbench.workbenchState })
  const workflowDesigner = buildRecruitingWorkflowDesignerModel(user)
  const workflowExportPanelHtml = renderRecruitingWorkflowExportPanel(user)
  const summaryHtml = renderMetricCards(recruitingWorkspaceModel.campaignSummary, 'admissions-stage-card', 'admissions-stage-label')
  const campaignCommandSummaryHtml = renderMetricCards(campaignPlan.summaryCards, 'admissions-stage-card', 'admissions-stage-label')
  const campaignDashboardSummaryHtml = renderMetricCards(campaignDashboard.summaryCards, 'admissions-stage-card', 'admissions-stage-label')
  const workbenchSummaryHtml = renderMetricCards(workbench.summaryCards, 'admissions-stage-card', 'admissions-stage-label')
  const workflowInferenceHtml = renderMetricCards(workflowDesigner.inferenceCards, 'admissions-stage-card', 'admissions-stage-label')
  const periodHtml = renderPillRow(recruitingWorkspaceModel.campaignPeriods)
  const queueHtml = renderListItems(recruitingWorkspaceModel.actionQueues)
  const principleHtml = renderListItems(recruitingWorkspaceModel.operatingPrinciples)
  const campaignCardsHtml = recruitingWorkspaceModel.sampleCampaigns
    .map(
      (campaign) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${campaign.label}</h4>
            <span>${campaign.period}</span>
          </div>
          <p><strong>Target</strong> ${campaign.target}</p>
          <p><strong>Owner</strong> ${campaign.owner}</p>
          <p><strong>Team</strong></p>
          ${renderPillRow(campaign.team)}
          <p><strong>Suspects</strong> ${campaign.suspects}</p>
          <p><strong>Prospects</strong> ${campaign.prospects}</p>
          <p>${escapeHtml(campaign.note)}</p>
        </article>
      `,
    )
    .join('')
  const suspectSourceHtml = renderPillRow(recruitingWorkspaceModel.suspectSources)
  const prospectSourceHtml = renderPillRow(recruitingWorkspaceModel.prospectSources)
  const suspectWorkflowHtml = renderListItems(recruitingWorkspaceModel.suspectWorkflow)
  const prospectWorkflowHtml = renderListItems(recruitingWorkspaceModel.prospectWorkflow)
  const cohortSummaryHtml = renderMetricCards(recruitingWorkspaceModel.cohortSummary, 'admissions-stage-card', 'admissions-stage-label')
  const cohortBuilderSummaryHtml = renderMetricCards(recruitingWorkspaceModel.cohortBuilderSummary, 'admissions-stage-card', 'admissions-stage-label')
  const cohortSourceCardsHtml = renderRecruitingCohortSourceCards(recruitingWorkspaceModel.cohortSourceCards)
  const cohortHygieneHtml = renderListItems(recruitingWorkspaceModel.cohortHygieneRules)
  const cohortIntelligenceHtml = renderListItems(recruitingWorkspaceModel.cohortIntelligenceFactors)
  const cohortMapPromptHtml = renderListItems(recruitingWorkspaceModel.cohortMapPrompts)
  const cohortMapPrincipleHtml = renderListItems(recruitingWorkspaceModel.cohortMapPrinciples)
  const subdivisionHtml = renderListItems(recruitingWorkspaceModel.cohortSubdivisionModes)
  const weightedFactorHtml = recruitingWorkspaceModel.weightedFactors
    .map(
      (factor) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${factor.label}</h4>
            <span>${factor.weight}</span>
          </div>
          <p>${factor.note}</p>
        </article>
      `,
    )
    .join('')
  const trendCloudPromptHtml = renderListItems(recruitingWorkspaceModel.trendCloudPrompts)
  const assignmentModeHtml = renderPillRow(recruitingWorkspaceModel.assignmentModes)
  const interviewRoutingHtml = renderListItems(recruitingWorkspaceModel.interviewRoutingRules)
  const travelPlanningSummaryHtml = renderMetricCards(recruitingWorkspaceModel.travelPlanningSummary, 'admissions-stage-card', 'admissions-stage-label')
  const travelPlanningFlowHtml = renderListItems(recruitingWorkspaceModel.travelPlanningFlow)
  const rubricSummaryHtml = renderMetricCards(recruitingWorkspaceModel.rubricSummary, 'admissions-stage-card', 'admissions-stage-label')
  const rubricVersionRuleHtml = renderListItems(recruitingWorkspaceModel.rubricVersionRules)
  const periodRubricHtml = recruitingWorkspaceModel.periodRubrics
    .map(
      (rubric) => `
        <article class="catalog-card">
          <h4>${rubric.period}</h4>
          <p><strong>${rubric.emphasis}</strong></p>
          <p>${rubric.note}</p>
        </article>
      `,
    )
    .join('')
  const trendCloudHtml = renderRecruitingTrendCloud(workbench.factorEntries)
  const routeCardsHtml = renderRecruitingRouteCards(workbench.routeCards)
  const mapTileHtml = renderRecruitingMapTiles(workbench.mapTiles, workbench.selectedMapRegion.id)
  const selectedRegionDetailHtml = renderRecruitingRegionDetail(workbench.selectedRegionDetail)
  const channelBindingHtml = renderRecruitingChannelBindings(campaignPlan.channelBindings)
  const campaignNotificationHtml = renderRecruitingNotifications(campaignDashboard.notifications)
  const workflowStepHtml = renderRecruitingWorkflowSteps(workflowDesigner.steps)
  const workflowSignalHtml = renderPillRow(workflowDesigner.inferredSignals)
  const workflowBranchHtml = renderListItems(workflowDesigner.branches)
  const logMapSummaryHtml = renderMetricCards(logMapModel.summaryCards, 'admissions-stage-card', 'admissions-stage-label')

  return `
    <section class="domain-hero module-hero admissions-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="admissions-stage-grid">
      ${summaryHtml}
    </section>

    ${recruitmentGeoStudioHtml}

    ${renderWorkspaceSection({
      sectionClass: 'admissions-panel',
      eyebrow: 'Campaign command center',
      title: 'Turn plain-English recruiting commands into campaign drafts',
      contentHtml: `
        <section class="admissions-stage-grid">
          ${campaignCommandSummaryHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Command intake</h3>
            <p>Campaign and plan management should accept natural-language instructions for audience, channel, asset, and timing setup.</p>
            ${renderRecruitingCampaignCommandEditor(user)}
          </div>
          <div class="panel admissions-panel-block">
            <h3>Inferred campaign rules</h3>
            <ul class="policy-list compact-policy-list">${renderListItems(campaignPlan.audienceRules)}</ul>
            <pre class="json-preview">${escapeHtml(campaignPlan.preview)}</pre>
          </div>
        </div>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Campaign planning input</h3>
            <p>The workspace turns natural-language campaign instructions into a structured planning payload.</p>
            <pre class="json-preview">${escapeHtml(JSON.stringify(campaignPlan.request, null, 2))}</pre>
          </div>
          <div class="panel admissions-panel-block">
            <h3>Drafted campaign result</h3>
            <p>The planning service returns a normalized draft, any missing details, and readiness signals for the dashboard.</p>
            <pre class="json-preview">${escapeHtml(JSON.stringify(campaignPlan.response, null, 2))}</pre>
          </div>
        </div>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Campaign intake design</h3>
            <p>The command center now shows the guided intake design, requested outputs, and a postable service example.</p>
            ${renderServiceContractSummary(campaignPlan)}
          </div>
        </div>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>New campaign workflow</h3>
            ${renderRecruitingCampaignWizard(user, campaignDashboard)}
            <h3>Guided setup input</h3>
            <pre class="json-preview">${escapeHtml(JSON.stringify(campaignDraft.request, null, 2))}</pre>
            <h3>Guided setup result</h3>
            <pre class="json-preview">${escapeHtml(JSON.stringify(campaignDraft.response, null, 2))}</pre>
          </div>
          <div class="panel admissions-panel-block">
            <h3>Requestable dashboard</h3>
            <p>Campaign dashboards should be available on demand and summarize launch readiness, touch volume, and expected response signals.</p>
            ${campaignDashboard.dashboardRequested ? `
              <section class="admissions-stage-grid">
                ${campaignDashboardSummaryHtml}
              </section>
              <div class="award-pill-row">${campaignDashboard.channelPills.map((channel) => `<span class="payment-pill">${channel}</span>`).join('')}</div>
            ` : '<p>Dashboard not requested yet. Start a new campaign or press request dashboard to generate it.</p>'}
            <h3>Dashboard planning input</h3>
            <pre class="json-preview">${escapeHtml(JSON.stringify(campaignDashboard.request, null, 2))}</pre>
            <h3>Dashboard planning result</h3>
            <pre class="json-preview">${escapeHtml(JSON.stringify(campaignDashboard.response, null, 2))}</pre>
          </div>
        </div>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Guided setup design</h3>
            <p>The guided wizard has its own design for draft assembly and missing-detail detection.</p>
            ${renderServiceContractSummary(campaignDraft)}
          </div>
          <div class="panel admissions-panel-block">
            <h3>Dashboard design</h3>
            <p>The dashboard step stays separate so campaign metrics can be refreshed without rebuilding the original plan.</p>
            ${renderServiceContractSummary(campaignDashboard)}
          </div>
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${channelBindingHtml}
        </div>
        <div class="panel admissions-panel-block">
          <h3>Notification delivery</h3>
          <p>Certain campaign results should be pushed to operators without waiting for someone to open the dashboard.</p>
          <div class="catalog-grid compact-catalog-grid">${campaignNotificationHtml}</div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'admissions-panel',
      eyebrow: 'Recruiting workbench',
      title: 'Shape a live cohort before routing it into outreach',
      contentHtml: `
        <section class="admissions-stage-grid">
          ${workbenchSummaryHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Cohort controls</h3>
            <p>${workbench.narrative}</p>
            ${renderRecruitingWorkbenchEditor(user)}
          </div>
          <div class="panel admissions-panel-block">
            <h3>Cohort builder filters</h3>
            <p>Mix paid, inbound, and prior-interaction sources, then refine by GPA, gender, residency, legacy, and sibling signals.</p>
            ${renderRecruitingCohortBuilderEditor(user)}
          </div>
        </div>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Weighted factor tuning</h3>
            <p>Adjust rubric emphasis and routing signals to simulate how the next cohort should be pursued.</p>
            ${renderRecruitingFactorSliders(user)}
          </div>
          <div class="panel admissions-panel-block">
            <h3>Map query</h3>
            <p>Ask for the slice in plain English, then let the map reflect the governed cohort definition.</p>
            ${renderRecruitingMapQueryEditor(user)}
          </div>
        </div>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Trend cloud preview</h3>
            <p>These are the strongest weighted factors shaping the active cohort definition.</p>
            ${trendCloudHtml}
          </div>
          <div class="panel admissions-panel-block">
            <h3>Routing recommendations</h3>
            <div class="catalog-grid compact-catalog-grid">${routeCardsHtml}</div>
          </div>
        </div>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Map-ready prompts</h3>
            <ul class="policy-list compact-policy-list">${cohortMapPromptHtml}</ul>
          </div>
          <div class="panel admissions-panel-block">
            <h3>LogMap handoff rules</h3>
            <ul class="policy-list compact-policy-list">${cohortMapPrincipleHtml}</ul>
          </div>
        </div>
        <section class="admissions-stage-grid">
          ${logMapSummaryHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Recruiting territory map</h3>
            <p><strong>Active question</strong> ${workbench.mapQuery}</p>
            ${mapTileHtml}
          </div>
          <div class="panel admissions-panel-block">
            <h3>LogMap preview</h3>
            <p>HigherEd owns the cohort truth, filters, dedupe, and permissions. LogMap owns geospatial rendering and map interactions.</p>
            ${renderServiceContractSummary(logMapModel)}
          </div>
        </div>
        <div class="panel admissions-panel-block">
          <h3>Selected region plan</h3>
          <p>Pick any visible region on the map to inspect recruiter ownership, alumni routing, and travel or virtual follow-up suggestions.</p>
          ${selectedRegionDetailHtml}
        </div>
        ${renderCampusMapVisualizer()}
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'admissions-panel',
      eyebrow: 'Prompt-to-flow design',
      title: 'Describe the workflow and let AI draft the operating graph',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Plain-English prompt</h3>
            <p>Use natural language to describe recruiting intent, routing rules, channels, and approvals before refining the flow.</p>
            ${renderRecruitingWorkflowPromptEditor(user)}
          </div>
          <div class="panel admissions-panel-block">
            <h3>AI inferred flow signals</h3>
            ${workflowSignalHtml}
            <ul class="policy-list compact-policy-list">${trendCloudPromptHtml}</ul>
          </div>
        </div>
        <section class="admissions-stage-grid">
          ${workflowInferenceHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Draft branch logic</h3>
            <ul class="policy-list compact-policy-list">${workflowBranchHtml}</ul>
          </div>
          <div class="panel admissions-panel-block">
            <h3>Execution fit</h3>
            <ul class="policy-list compact-policy-list">
              <li>Each drafted step stays compatible with scheduler-style task orchestration and routed ownership.</li>
              <li>Prospect scoring remains tied to the active academic-period rubric and its historical version.</li>
              <li>Recruiter, alumni, and travel work inherit the same cohort definition so field execution stays synchronized.</li>
            </ul>
          </div>
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${workflowStepHtml}
        </div>
        <div class="panel admissions-panel-block">
          <h3>Scheduler handoff preview</h3>
          <p>Export the drafted recruiting flow as structured JSON for downstream workflow orchestration.</p>
          ${workflowExportPanelHtml}
        </div>
      `,
    })}

    <section class="info-grid module-grid">
      <div class="panel admissions-panel-block">
        <h3>Campaign operating model</h3>
        <p>${item.strategyContext.emphasis}</p>
        ${periodHtml}
        ${renderSummaryList({
          activeRoles,
          surface: item.experience.surface,
          primaryPovs: 'Provost, Registrar, Recruiting Lead',
        })}
      </div>
      <div class="panel admissions-panel-block">
        <h3>Current action queue</h3>
        <ul class="policy-list compact-policy-list">${queueHtml}</ul>
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'admissions-panel',
      eyebrow: 'Campaign design',
      title: 'Run 1-to-many campaigns by academic period',
      contentHtml: `
        <div class="panel admissions-panel-block">
          <ul class="policy-list compact-policy-list">${principleHtml}</ul>
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${campaignCardsHtml}
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'admissions-panel',
      eyebrow: 'Sourcing split',
      title: 'Keep suspects and prospects on different workflows',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Suspect inputs</h3>
            ${suspectSourceHtml}
            <ul class="policy-list compact-policy-list">${suspectWorkflowHtml}</ul>
          </div>
          <div class="panel admissions-panel-block">
            <h3>Prospect inputs</h3>
            ${prospectSourceHtml}
            <ul class="policy-list compact-policy-list">${prospectWorkflowHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'admissions-panel',
      eyebrow: 'Cohort builder',
      title: 'Blend sources, clean data, and build a governed recruiting slice',
      contentHtml: `
        <section class="admissions-stage-grid">
          ${cohortBuilderSummaryHtml}
        </section>
        <div class="catalog-grid compact-catalog-grid">
          ${cohortSourceCardsHtml}
        </div>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Data hygiene</h3>
            <ul class="policy-list compact-policy-list">${cohortHygieneHtml}</ul>
          </div>
          <div class="panel admissions-panel-block">
            <h3>Intelligence factors</h3>
            <ul class="policy-list compact-policy-list">${cohortIntelligenceHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'admissions-panel',
      eyebrow: 'Cohort analysis',
      title: 'Subdivide cohorts and inspect weighted factors',
      contentHtml: `
        <section class="admissions-stage-grid">
          ${cohortSummaryHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Subdivision modes</h3>
            <ul class="policy-list compact-policy-list">${subdivisionHtml}</ul>
          </div>
          <div class="panel admissions-panel-block">
            <h3>Trend cloud prompts</h3>
            <ul class="policy-list compact-policy-list">${trendCloudPromptHtml}</ul>
          </div>
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${weightedFactorHtml}
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'admissions-panel',
      eyebrow: 'Assignment and outreach',
      title: 'Route cohort slices to recruiters, alumni, and travel plans',
      contentHtml: `
        <section class="admissions-stage-grid">
          ${travelPlanningSummaryHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Assignment modes</h3>
            ${assignmentModeHtml}
          </div>
          <div class="panel admissions-panel-block">
            <h3>Routing rules</h3>
            <ul class="policy-list compact-policy-list">${interviewRoutingHtml}</ul>
          </div>
          <div class="panel admissions-panel-block">
            <h3>Travel and meeting flow</h3>
            <ul class="policy-list compact-policy-list">${travelPlanningFlowHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'admissions-panel',
      eyebrow: 'Scoring governance',
      title: 'Score prospects against period-specific admission rubrics',
      contentHtml: `
        <section class="admissions-stage-grid">
          ${rubricSummaryHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel admissions-panel-block">
            <h3>Rubric versioning rules</h3>
            <ul class="policy-list compact-policy-list">${rubricVersionRuleHtml}</ul>
          </div>
          <div class="panel admissions-panel-block">
            <h3>Academic-period rubric shifts</h3>
            <div class="catalog-grid compact-catalog-grid">${periodRubricHtml}</div>
          </div>
        </div>
      `,
    })}

    ${renderRulesEngineSection({
      sectionClass: 'admissions-panel',
      blockClass: 'admissions-panel-block',
      moduleKey: 'recruiting',
      title: 'Use the shared rules engine for cohort scoring and assignment',
      context: 'Recruiting should score suspects and prospects with versioned academic-period rules, then route people into campaigns, cohort slices, and outreach ownership without losing historical traceability.',
    })}

    ${renderPointOfViewSection({
      sectionClass: 'admissions-panel',
      title: 'Provost, registrar, recruiter, and alumni questions',
      pointOfViews: item.pointOfViews,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'admissions-panel',
      moduleId: item.id,
      title: 'Projects that can power recruiting, cohort routing, and outreach operations',
    })}
  `
}

const renderFinanceWorkspace = (section, item, user) => {
  const activeRoles = user.roles
    .map((role) => roleProfiles[role].label)
    .join(', ')
  const routeByLaunchPadKey = {
    billing: `${section.id}/${item.id}/0`,
    aid_eligibility: `${section.id}/${item.id}/1`,
    work_study_compliance: `${section.id}/${item.id}/2`,
  }

  const balanceHtml = financeWorkspaceModel.balanceSummary
    .map(
      (entry) => `
        <article class="finance-summary-card">
          <span class="finance-summary-label">${entry.label}</span>
          <strong>${entry.value}</strong>
          <p>${escapeHtml(entry.note)}</p>
        </article>
      `,
    )
    .join('')

  const queueHtml = financeWorkspaceModel.workQueues
    .map((entry) => `<li>${entry}</li>`)
    .join('')

  const signalHtml = financeWorkspaceModel.financeSignals
    .map((signal) => `<span class="payment-pill">${signal}</span>`)
    .join('')

  const functionHtml = financeWorkspaceModel.staffFunctions
    .map((fn) => `<li>${fn}</li>`)
    .join('')
  const paymentPostingOutcomeHtml = financeWorkspaceModel.paymentPostingContract.requiredOutcomes
    .map((entry) => `<li>${entry}</li>`)
    .join('')
  const paymentPostingFieldHtml = financeWorkspaceModel.paymentPostingContract.journalEntryFields
    .map((field) => `<span class="payment-pill">${field}</span>`)
    .join('')
  const journalAgentDispatchHtml = financeWorkspaceModel.journalProcessingAgent.dispatchModes
    .map((entry) => `<li>${entry}</li>`)
    .join('')
  const journalAgentStageHtml = financeWorkspaceModel.journalProcessingAgent.processingStages
    .map((entry) => `<li>${entry}</li>`)
    .join('')
  const journalAgentMediationHtml = financeWorkspaceModel.journalProcessingAgent.mediationOutputs
    .map((entry) => `<li>${entry}</li>`)
    .join('')
  const journalAgentReasonCodeHtml = financeWorkspaceModel.journalProcessingAgent.unresolvedReasonCodes
    .map((entry) => `<span class="payment-pill">${entry}</span>`)
    .join('')
  const aidEligibilityDecisionHtml = financeWorkspaceModel.aidEligibilityScaffold.decisionStates
    .map((entry) => `<span class="payment-pill">${entry}</span>`)
    .join('')
  const aidEligibilityContextHtml = financeWorkspaceModel.aidEligibilityScaffold.contextFields
    .map((entry) => `<span class="payment-pill">${entry}</span>`)
    .join('')
  const aidEligibilityOperatorHtml = financeWorkspaceModel.aidEligibilityScaffold.operators
    .map((entry) => `<span class="payment-pill">${entry}</span>`)
    .join('')
  const aidEligibilityRuleExampleHtml = financeWorkspaceModel.aidEligibilityScaffold.ruleExamples
    .map((entry) => `<li>${entry}</li>`)
    .join('')
  const aidEligibilityOutputHtml = financeWorkspaceModel.aidEligibilityScaffold.requiredOutputs
    .map((entry) => `<li>${entry}</li>`)
    .join('')
  const aidSchedulerStepHtml = financeWorkspaceModel.aidEligibilityScaffold.schedulerWorkflow.steps
    .map((entry) => `<li>${entry}</li>`)
    .join('')
  const aidSchedulerTransitionHtml = financeWorkspaceModel.aidEligibilityScaffold.schedulerWorkflow.transitions
    .map((entry) => `<li>${entry}</li>`)
    .join('')
  const aidSchedulerRecordFieldHtml = financeWorkspaceModel.aidEligibilityScaffold.schedulerWorkflow.executionRecordFields
    .map((entry) => `<span class="payment-pill">${entry}</span>`)
    .join('')
  const billingLaunchPadHtml = financeWorkspaceModel.billingLaunchPad
    .map(
      (entry) => `
        <button type="button" class="action-card" data-route="${routeByLaunchPadKey[entry.route] || `${section.id}/${item.id}`}">
          <span class="action-label">${entry.status}</span>
          <strong>${entry.label}</strong>
          <p>${entry.summary}</p>
          <p><strong>Package</strong> ${entry.packageName}</p>
        </button>
      `,
    )
    .join('')

  const fundingHtml = renderFundingCards()
  const paymentMethods = financeModel.paymentMethods
    .map((method) => `<span class="payment-pill">${method}</span>`)
    .join('')
  const financeStudioHtml = renderFinanceStudio({ escapeHtml })

  return `
    <section class="domain-hero module-hero finance-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="finance-summary-grid">
      ${balanceHtml}
    </section>

    ${financeStudioHtml}

    <section class="info-grid module-grid">
      <div class="panel finance-panel-block">
        <h3>Student funding model</h3>
        <p>${item.financeContext.fundingModel}</p>
        <div class="finance-grid compact-finance-grid">
          ${fundingHtml}
        </div>
      </div>
      <div class="panel finance-panel-block">
        <h3>Payment operations</h3>
        <p>${item.financeContext.paymentModel}</p>
        <div class="award-pill-row">${paymentMethods}</div>
      </div>
    </section>

    <section class="panel finance-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Case management</p>
          <h3>Risk, queue, and staff operations</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel finance-panel-block">
          <h3>Current work queue</h3>
          <ul class="policy-list compact-policy-list">${queueHtml}</ul>
        </div>
        <div class="panel finance-panel-block">
          <h3>Risk signals</h3>
          <div class="award-pill-row">${signalHtml}</div>
          <dl class="summary-list">
            <div>
              <dt>Active roles</dt>
              <dd>${activeRoles}</dd>
            </div>
            <div>
              <dt>Workspace pattern</dt>
              <dd>${item.experience.surface}</dd>
            </div>
            <div>
              <dt>Primary POVs</dt>
              <dd>Returning Student, Registrar</dd>
            </div>
          </dl>
        </div>
      </div>
    </section>

    <section class="panel finance-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Institutional support</p>
          <h3>Finance office workflow</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel finance-panel-block">
          <h3>Operational context</h3>
          <p>${item.operationsContext.emphasis}</p>
          <ul class="policy-list compact-policy-list">${functionHtml}</ul>
        </div>
        <div class="panel finance-panel-block">
          <h3>Advising and AI channels</h3>
          <div class="award-pill-row">${advisingModel.channels.map((channel) => `<span class="payment-pill">${channel}</span>`).join('')}</div>
          <ul class="policy-list compact-policy-list">${aiInteractionModel.capabilities.map((capability) => `<li>${capability}</li>`).join('')}</ul>
        </div>
      </div>
    </section>

    <section class="panel finance-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Payment posting contract</p>
          <h3>Credit account and journal entry are both required</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel finance-panel-block">
          <h3>Posting rule</h3>
          <p>${financeWorkspaceModel.paymentPostingContract.summary}</p>
          <ul class="policy-list compact-policy-list">${paymentPostingOutcomeHtml}</ul>
        </div>
        <div class="panel finance-panel-block">
          <h3>Journal entry scaffold</h3>
          <p>Finance module must receive this minimum entry shape for every posted payment.</p>
          <div class="award-pill-row">${paymentPostingFieldHtml}</div>
        </div>
      </div>
    </section>

    <section class="panel finance-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Agent dispatch pattern</p>
          <h3>Journal processing agent with mediation handoff</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel finance-panel-block">
          <h3>Dispatch and processing</h3>
          <p>${financeWorkspaceModel.journalProcessingAgent.summary}</p>
          <p><strong>Dispatch modes</strong></p>
          <ul class="policy-list compact-policy-list">${journalAgentDispatchHtml}</ul>
          <p><strong>Processing stages</strong></p>
          <ul class="policy-list compact-policy-list">${journalAgentStageHtml}</ul>
        </div>
        <div class="panel finance-panel-block">
          <h3>Mediation outputs</h3>
          <ul class="policy-list compact-policy-list">${journalAgentMediationHtml}</ul>
          <p><strong>Unresolved reason codes</strong></p>
          <div class="award-pill-row">${journalAgentReasonCodeHtml}</div>
        </div>
      </div>
    </section>

    <section class="panel finance-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Aid eligibility scaffold</p>
          <h3>BidMatch-style rules with Scheduler workflow orchestration</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel finance-panel-block">
          <h3>Rules engine shape</h3>
          <p>${financeWorkspaceModel.aidEligibilityScaffold.summary}</p>
          <p><strong>Decision states</strong></p>
          <div class="award-pill-row">${aidEligibilityDecisionHtml}</div>
          <p><strong>Context fields</strong></p>
          <div class="award-pill-row">${aidEligibilityContextHtml}</div>
          <p><strong>Operators</strong></p>
          <div class="award-pill-row">${aidEligibilityOperatorHtml}</div>
          <ul class="policy-list compact-policy-list">${aidEligibilityRuleExampleHtml}</ul>
        </div>
        <div class="panel finance-panel-block">
          <h3>Workflow orchestration</h3>
          <p>${financeWorkspaceModel.aidEligibilityScaffold.schedulerWorkflow.taskModel}</p>
          <ul class="policy-list compact-policy-list">${aidSchedulerStepHtml}</ul>
          <p><strong>Transitions</strong></p>
          <ul class="policy-list compact-policy-list">${aidSchedulerTransitionHtml}</ul>
          <p><strong>Execution record fields</strong></p>
          <div class="award-pill-row">${aidSchedulerRecordFieldHtml}</div>
          <p><strong>Required outputs</strong></p>
          <ul class="policy-list compact-policy-list">${aidEligibilityOutputHtml}</ul>
        </div>
      </div>
    </section>

    <section class="panel finance-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Billing launch pad</p>
          <h3>Scaffolded billing projects by package boundary</h3>
        </div>
      </div>
      <div class="subproject-actions">
        ${billingLaunchPadHtml}
      </div>
    </section>

    <section class="panel finance-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Points of view</p>
          <h3>Finance questions and self-service</h3>
        </div>
      </div>
      <div class="pov-grid compact-pov-grid">
        ${renderPointOfViewCards(item.pointOfViews)}
      </div>
    </section>

    ${renderModuleProjectSection({
      sectionClass: 'finance-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power finance outreach and authorization',
    })}
  `
}

const renderEnrollmentWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const acceptanceStudioHtml = renderAcceptanceStudio({ escapeHtml })
  const summaryHtml = renderMetricCards(enrollmentWorkspaceModel.matriculationSummary, 'enrollment-summary-card', 'enrollment-summary-label')
  const modeHtml = renderPillRow(enrollmentWorkspaceModel.matriculationModes)
  const signalHtml = renderPillRow(enrollmentWorkspaceModel.readinessSignals)
  const studentPromptHtml = renderListItems(enrollmentWorkspaceModel.studentPrompts)
  const queueHtml = renderListItems(enrollmentWorkspaceModel.requestQueues)
  const readinessOutcomeHtml = renderListItems(enrollmentWorkspaceModel.readinessOutcomes)
  const handoffMilestoneHtml = renderListItems(enrollmentWorkspaceModel.handoffMilestones)
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'New Student, Registrar',
  })

  return `
    <section class="domain-hero module-hero enrollment-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="enrollment-summary-grid">
      ${summaryHtml}
    </section>

    ${acceptanceStudioHtml}

    <section class="info-grid module-grid">
      <div class="panel enrollment-panel-block">
        <h3>Matriculation modes</h3>
        <p>${item.matriculationContext.emphasis}</p>
        ${modeHtml}
      </div>
      <div class="panel enrollment-panel-block">
        <h3>Readiness and status signals</h3>
        ${signalHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'enrollment-workspace-panel',
      eyebrow: 'Student journey',
      title: 'From offer decision into enrollment',
      contentHtml: renderLifecycleJourney({
        journeyKey: 'enrollment',
        userId: user.id,
        title: 'Enrollment',
        intro: 'Enrollment starts after the institution makes an offer and the student decides whether to accept or reject it. If the student accepts, the institution acknowledges the commitment and begins matriculation. Each child workflow should prove its paths in simulation before activation.',
        stageIds: ['student_decision', 'acknowledge', 'enroll', 'enrollment_workflow'],
        statusStates: ['Offered', 'Offer accepted', 'Offer declined', 'Enrolling', 'Enrolled'],
        branchRules: [
          'If the student rejects the offer, the institution acknowledges the outcome and closes the current enrollment path.',
          'If the student accepts the offer, congratulatory and next-step messages should launch immediately.',
          'The student becomes enrolled only after required readiness items, identity steps, and financial commitments are satisfied or waived.',
        ],
      }),
    })}

    ${renderWorkspaceSection({
      sectionClass: 'enrollment-workspace-panel',
      eyebrow: 'Offer acceptance',
      title: 'Student decision and commitment prompts',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Student questions</h3>
            <ul class="policy-list compact-policy-list">${studentPromptHtml}</ul>
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Matriculation handoff</h3>
            <ul class="policy-list compact-policy-list">${handoffMilestoneHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'enrollment-workspace-panel',
      eyebrow: 'Readiness decisioning',
      title: 'Checks before matriculation is confirmed',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Student and institution queue</h3>
            <ul class="policy-list compact-policy-list">${queueHtml}</ul>
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Typical outcomes</h3>
            <ul class="policy-list compact-policy-list">${readinessOutcomeHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'enrollment-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power offer acceptance, orchestration, and matriculation',
    })}

    ${renderPointOfViewSection({
      sectionClass: 'enrollment-workspace-panel',
      title: 'Matriculation and verification questions',
      pointOfViews: item.pointOfViews,
    })}
  `
}

let registrationDecisionStudiosModule = null
let registrationDecisionStudiosLoad = null

const loadRegistrationDecisionStudios = () => {
  if (registrationDecisionStudiosModule) {
    return Promise.resolve(registrationDecisionStudiosModule)
  }

  if (!registrationDecisionStudiosLoad) {
    registrationDecisionStudiosLoad = import('./registration-workspace-composition.js')
      .then((module) => {
        registrationDecisionStudiosModule = module
        renderApp()
        return module
      })
      .catch((error) => {
        registrationDecisionStudiosLoad = null
        console.error('Unable to load registration decision studios.', error)
        return null
      })
  }

  return registrationDecisionStudiosLoad
}

const renderRegistrationDecisionStudios = (input) => {
  if (registrationDecisionStudiosModule) {
    return registrationDecisionStudiosModule.renderRegistrationDecisionStudios(input)
  }

  void loadRegistrationDecisionStudios()
  return `
    <section class="panel workspace-loading-state" aria-live="polite">
      <p class="eyebrow">Loading registration workspace</p>
      <h3>Preparing your planning and seat-request tools</h3>
      <p>Schedule, section, and request detail load only when this workspace is opened.</p>
    </section>
  `
}

const renderRegistrationWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const summaryHtml = renderMetricCards(registrationWorkspaceModel.registrationSummary, 'enrollment-summary-card', 'enrollment-summary-label')
  const modeHtml = renderPillRow(registrationWorkspaceModel.registrationModes)
  const signalHtml = renderPillRow(registrationWorkspaceModel.registrationSignals)
  const aiFlowHtml = renderMetricCards(registrationWorkspaceModel.aiRegistrationFlow, 'enrollment-summary-card', 'enrollment-summary-label')
  const ruleBuilderSummaryHtml = renderMetricCards(registrationWorkspaceModel.ruleBuilderSummary, 'enrollment-summary-card', 'enrollment-summary-label')
  const overrideSummaryHtml = renderMetricCards(registrationWorkspaceModel.overrideSummary, 'enrollment-summary-card', 'enrollment-summary-label')
  const workflowSummaryHtml = renderMetricCards(registrationWorkspaceModel.workflowSummary, 'enrollment-summary-card', 'enrollment-summary-label')
  const workflowAuthoringSummaryHtml = renderMetricCards(registrationWorkspaceModel.workflowAuthoringSummary, 'enrollment-summary-card', 'enrollment-summary-label')
  const waitlistSummaryHtml = renderMetricCards(registrationWorkspaceModel.waitlistSummary, 'enrollment-summary-card', 'enrollment-summary-label')
  const comparisonSignalHtml = renderPillRow(registrationWorkspaceModel.comparisonSignals)
  const restrictionHtml = renderPillRow(registrationWorkspaceModel.studentRestrictions)
  const calendarSyncSummaryHtml = renderMetricCards(registrationWorkspaceModel.calendarSyncSummary, 'enrollment-summary-card', 'enrollment-summary-label')
  const calendarDestinationHtml = renderPillRow(registrationWorkspaceModel.calendarDestinations)
  const calendarAuthSignalHtml = renderPillRow(registrationWorkspaceModel.calendarAuthSignals)
  const overrideSignalHtml = renderPillRow(registrationWorkspaceModel.overrideSignals)
  const workflowTaskFieldHtml = renderPillRow(registrationWorkspaceModel.workflowTaskFields)
  const workflowExecutionTypeHtml = renderPillRow(registrationWorkspaceModel.workflowExecutionTypes)
  const waitlistSignalHtml = renderPillRow(registrationWorkspaceModel.waitlistSignals)
  const statusProgressionHtml = renderPillRow(lifecycleWorkflowModel.statusStates)
  const restrictionEditorHtml = registrationWorkspaceModel.restrictionEditorOptions
    .map(
      (option) => `
        <article class="catalog-card">
          <h4>${option.label}</h4>
          <p><strong>${option.value}</strong></p>
          <p>${option.note}</p>
        </article>
      `,
    )
    .join('')
  const restrictionHandlingHtml = renderListItems(registrationWorkspaceModel.restrictionHandling)
  const scheduleComparisonHtml = registrationWorkspaceModel.scheduleComparison
    .map(
      (schedule) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${schedule.label}</h4>
            <span>${schedule.status}</span>
          </div>
          <p><strong>${schedule.fit}</strong></p>
          <p>${schedule.risk}</p>
          <p><strong>Fallback order</strong> ${schedule.fallbackOrder}</p>
          <p><strong>Restriction outcome</strong> ${schedule.restrictionOutcome}</p>
          ${renderPillRow(schedule.classes)}
          <ul class="policy-list compact-policy-list">${renderListItems(schedule.notes)}</ul>
        </article>
      `,
    )
    .join('')
  const searchPromptHtml = renderListItems(registrationWorkspaceModel.searchPrompts)
  const queueHtml = renderListItems(registrationWorkspaceModel.requestQueues)
  const rulesOutcomeHtml = renderListItems(registrationWorkspaceModel.rulesOutcomes)
  const scheduleAutomationHtml = renderListItems(registrationWorkspaceModel.scheduleAutomationModes)
  const inventoryBehaviorHtml = renderListItems(registrationWorkspaceModel.inventoryBehavior)
  const overrideQueueHtml = renderListItems(registrationWorkspaceModel.overrideQueues)
  const overrideWorkflowHtml = renderListItems(registrationWorkspaceModel.overrideWorkflows)
  const workflowPrincipleHtml = renderListItems(registrationWorkspaceModel.workflowPrinciples)
  const workflowBranchHtml = renderListItems(registrationWorkspaceModel.workflowBranches)
  const workflowAuthoringPromptHtml = renderListItems(registrationWorkspaceModel.workflowAuthoringPrompts)
  const workflowAiInferenceHtml = renderListItems(registrationWorkspaceModel.workflowAiInferences)
  const workflowRefinementModeHtml = renderListItems(registrationWorkspaceModel.workflowRefinementModes)
  const waitlistAuthoringPromptHtml = renderListItems(registrationWorkspaceModel.waitlistAuthoringPrompts)
  const waitlistAiInferenceHtml = renderListItems(registrationWorkspaceModel.waitlistAiInferences)
  const waitlistBranchHtml = renderListItems(registrationWorkspaceModel.waitlistBranches)
  const waitlistTimerHtml = renderListItems(registrationWorkspaceModel.waitlistTimers)
  const approvalGuardrailHtml = renderListItems(registrationWorkspaceModel.approvalGuardrails)
  const calendarDeliveryModeHtml = renderListItems(registrationWorkspaceModel.calendarDeliveryModes)
  const calendarDeliveryFlowHtml = renderListItems(registrationWorkspaceModel.calendarDeliveryFlow)
  const calendarSyncStateHtml = renderListItems(registrationWorkspaceModel.calendarSyncStates)
  const calendarPayloadSummaryHtml = renderMetricCards(registrationWorkspaceModel.calendarPayloadSummary, 'enrollment-summary-card', 'enrollment-summary-label')
  const calendarPayloadFieldHtml = renderPillRow(registrationWorkspaceModel.calendarPayloadFields)
  const calendarRecurringPatternHtml = renderListItems(registrationWorkspaceModel.calendarRecurringPatterns)
  const calendarResyncRuleHtml = renderListItems(registrationWorkspaceModel.calendarResyncRules)
  const calendarProviderStateHtml = registrationWorkspaceModel.calendarProviderStates
    .map(
      (provider) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${provider.provider}</h4>
            <span>${provider.status}</span>
          </div>
          <p><strong>${provider.accountType}</strong></p>
          <p><strong>Next action</strong> ${provider.action}</p>
          <p>${provider.note}</p>
        </article>
      `,
    )
    .join('')
  const calendarExceptionScenarioHtml = registrationWorkspaceModel.calendarExceptionScenarios
    .map(
      (scenario) => `
        <article class="catalog-card">
          <h4>${scenario.label}</h4>
          <p><strong>Trigger</strong> ${scenario.trigger}</p>
          <p>${scenario.calendarAction}</p>
        </article>
      `,
    )
    .join('')
  const sampleCalendarPayloadHtml = registrationWorkspaceModel.sampleCalendarPayloads
    .map(
      (payload) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${payload.label}</h4>
            <span>${payload.status}</span>
          </div>
          <p><strong>${payload.pattern}</strong></p>
          ${renderPillRow(payload.details)}
        </article>
      `,
    )
    .join('')
  const ruleTypeHtml = renderPillRow(registrationWorkspaceModel.ruleTypes)
  const ruleFieldHtml = renderPillRow(registrationWorkspaceModel.ruleBuilderFields)
  const ruleOperatorHtml = renderPillRow(registrationWorkspaceModel.ruleBuilderOperators)
  const authoredRuleHtml = registrationWorkspaceModel.authoredRules
    .map(
      (rule) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${rule.priority}. ${rule.name}</h4>
            <span>${rule.active ? 'Active' : 'Inactive'}</span>
          </div>
          <p><strong>${rule.type}</strong></p>
          <p>${rule.condition}</p>
          <p>${rule.outcome}</p>
        </article>
      `,
    )
    .join('')
  const decisionTraceHtml = renderListItems(registrationWorkspaceModel.sampleDecisionTrace.explanation)
  const overrideScenarioHtml = registrationWorkspaceModel.overrideScenarios
    .map(
      (scenario) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${scenario.label}</h4>
            <span>${scenario.status}</span>
          </div>
          <p><strong>${scenario.owner}</strong></p>
          <p>${escapeHtml(scenario.note)}</p>
          <p><strong>Calendar impact</strong> ${scenario.calendarImpact}</p>
        </article>
      `,
    )
    .join('')
  const overrideTraceHtml = renderListItems(registrationWorkspaceModel.sampleOverrideTrace.explanation)
  const workflowStepHtml = registrationWorkspaceModel.workflowFlowSteps
    .map(
      (step) => `
        <article class="catalog-card">
          <h4>${step.label}</h4>
          <p><strong>${step.type}</strong></p>
          <p>${step.note}</p>
        </article>
      `,
    )
    .join('')
  const workflowHistoryHtml = registrationWorkspaceModel.workflowExecutionHistory
    .map(
      (entry) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${entry.step}</h4>
            <span>${entry.status}</span>
          </div>
          <p><strong>${entry.trigger}</strong></p>
          <p>${entry.detail}</p>
        </article>
      `,
    )
    .join('')
  const workflowDesignerOutputHtml = renderMetricCards(registrationWorkspaceModel.workflowDesignerOutputs, 'enrollment-summary-card', 'enrollment-summary-label')
  const waitlistStepHtml = registrationWorkspaceModel.waitlistFlowSteps
    .map(
      (step) => `
        <article class="catalog-card">
          <h4>${step.label}</h4>
          <p><strong>${step.type}</strong></p>
          <p>${step.note}</p>
        </article>
      `,
    )
    .join('')
  const waitlistScenarioHtml = registrationWorkspaceModel.waitlistScenarios
    .map(
      (scenario) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${scenario.label}</h4>
            <span>${scenario.status}</span>
          </div>
          <p>${escapeHtml(scenario.note)}</p>
        </article>
      `,
    )
    .join('')
  const waitlistHistoryHtml = registrationWorkspaceModel.waitlistExecutionHistory
    .map(
      (entry) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${entry.step}</h4>
            <span>${entry.status}</span>
          </div>
          <p><strong>${entry.trigger}</strong></p>
          <p>${entry.detail}</p>
        </article>
      `,
    )
    .join('')
  const searchFacetHtml = renderPillRow(courseCatalogModel.searchFacets)
  const sectionAttributeHtml = renderPillRow(courseCatalogModel.sectionAttributes)
  const scheduleViewHtml = renderListItems(courseCatalogModel.scheduleViews)
  const rulesEngineHtml = renderListItems(courseCatalogModel.rulesEngineChecks)
  const classTypeHtml = renderClassTypeCards()
  const registrationStudioOptions = buildMockStudentScheduleOptions(user, {
    task: 'registration_guidance',
    context: {
      schedulePreferences: user.schedulePreferences || {},
      draftScheduleEdits: user.scheduleEdits || {},
    },
  })
  const registrationDecisionStudiosHtml = renderRegistrationDecisionStudios({
    user,
    scheduleOptions: registrationStudioOptions,
    courses: courseCatalogModel.catalogCourses,
    escapeHtml,
  })
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'New Student, Returning Student, Registrar',
  })

  return `
    <section class="domain-hero module-hero enrollment-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="enrollment-summary-grid">
      ${summaryHtml}
    </section>

    ${registrationDecisionStudiosHtml}



    ${renderWorkspaceSection({
      sectionClass: 'enrollment-workspace-panel',
      eyebrow: 'Student journey',
      title: 'From enrollment into registration and status',
      contentHtml: renderLifecycleJourney({
        journeyKey: 'registration',
        userId: user.id,
        title: 'Registration',
        intro: 'Registration is its own downstream process. Once the student is enrolled, they request classes, the schedule runs through rules and inventory checks, and the resulting status is published back to the student and staff. Every draft workflow should be simulated across success, fallback, and block paths before activation.',
        stageIds: ['register', 'registration_workflow', 'student_status'],
        statusStates: ['Enrolled', 'Registering', 'Waitlisted', 'Registered', 'Active student'],
        branchRules: [
          'If a requested section fails rules or has no seat, the system should try the next valid schedule or a waitlist path before giving up.',
          'If the student adds schedule restrictions, every revision must pass through the same registration workflow before submission.',
          'Final student status should clearly show whether the learner is registered, partially registered, waitlisted, or blocked.',
        ],
      }),
    })}

    <section class="info-grid module-grid">
      <div class="panel enrollment-panel-block">
        <h3>Registration modes</h3>
        <p>${item.schedulingContext.emphasis}</p>
        ${modeHtml}
      </div>
      <div class="panel enrollment-panel-block">
        <h3>Search and status signals</h3>
        ${signalHtml}
        <p><strong>Status progression</strong></p>
        ${statusProgressionHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'enrollment-workspace-panel',
      eyebrow: 'AI-first registration',
      title: 'Schedule builder, student edits, and guided prompts',
      contentHtml: `
        <section class="enrollment-summary-grid">
          ${aiFlowHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Search facets</h3>
            ${searchFacetHtml}
            ${sectionAttributeHtml}
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Common student prompts</h3>
            <ul class="policy-list compact-policy-list">${searchPromptHtml}</ul>
          </div>
        </div>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Student restrictions</h3>
            ${restrictionHtml}
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Constraint handling</h3>
            <ul class="policy-list compact-policy-list">${restrictionHandlingHtml}</ul>
          </div>
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${restrictionEditorHtml}
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'enrollment-workspace-panel',
      eyebrow: 'Student comparison',
      title: 'Compare schedules A, B, and C before submission',
      contentHtml: `
        <div class="panel enrollment-panel-block">
          <h3>Comparison signals</h3>
          ${comparisonSignalHtml}
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${scheduleComparisonHtml}
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'enrollment-workspace-panel',
      eyebrow: 'Task orchestration',
      title: 'Construct registration as explicit tasks and branching flows',
      contentHtml: `
        <section class="enrollment-summary-grid">
          ${workflowSummaryHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Task fields</h3>
            ${workflowTaskFieldHtml}
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Execution types</h3>
            ${workflowExecutionTypeHtml}
          </div>
        </div>
        <section class="enrollment-summary-grid">
          ${workflowAuthoringSummaryHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Author in plain English</h3>
            <ul class="policy-list compact-policy-list">${workflowAuthoringPromptHtml}</ul>
          </div>
          <div class="panel enrollment-panel-block">
            <h3>What AI should infer</h3>
            <ul class="policy-list compact-policy-list">${workflowAiInferenceHtml}</ul>
          </div>
        </div>
        <section class="enrollment-summary-grid">
          ${workflowDesignerOutputHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Flow principles</h3>
            <ul class="policy-list compact-policy-list">${workflowPrincipleHtml}</ul>
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Branch logic</h3>
            <ul class="policy-list compact-policy-list">${workflowBranchHtml}</ul>
          </div>
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${workflowStepHtml}
        </div>
        <div class="panel enrollment-panel-block">
          <h3>Refine in the flow designer</h3>
          <ul class="policy-list compact-policy-list">${workflowRefinementModeHtml}</ul>
        </div>
        <div class="panel enrollment-panel-block">
          <h3>Execution history preview</h3>
          <div class="catalog-grid compact-catalog-grid">
            ${workflowHistoryHtml}
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'enrollment-workspace-panel',
      eyebrow: 'Waitlist orchestration',
      title: 'Author AI-driven waitlist offers, timers, and acceptance flows',
      contentHtml: `
        <section class="enrollment-summary-grid">
          ${waitlistSummaryHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Waitlist signals</h3>
            ${waitlistSignalHtml}
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Author in plain English</h3>
            <ul class="policy-list compact-policy-list">${waitlistAuthoringPromptHtml}</ul>
          </div>
        </div>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>What AI should infer</h3>
            <ul class="policy-list compact-policy-list">${waitlistAiInferenceHtml}</ul>
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Branch and expiry logic</h3>
            <ul class="policy-list compact-policy-list">${waitlistBranchHtml}</ul>
          </div>
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${waitlistStepHtml}
        </div>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Timer behavior</h3>
            <ul class="policy-list compact-policy-list">${waitlistTimerHtml}</ul>
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Execution history preview</h3>
            <div class="catalog-grid compact-catalog-grid">
              ${waitlistHistoryHtml}
            </div>
          </div>
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${waitlistScenarioHtml}
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'enrollment-workspace-panel',
      eyebrow: 'Overrides and approvals',
      title: 'Guide advisor and registrar decisions when schedules need exceptions',
      contentHtml: `
        <section class="enrollment-summary-grid">
          ${overrideSummaryHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Approval signals</h3>
            ${overrideSignalHtml}
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Override workflows</h3>
            <ul class="policy-list compact-policy-list">${overrideWorkflowHtml}</ul>
          </div>
        </div>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Review queues</h3>
            <ul class="policy-list compact-policy-list">${overrideQueueHtml}</ul>
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Approval guardrails</h3>
            <ul class="policy-list compact-policy-list">${approvalGuardrailHtml}</ul>
          </div>
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${overrideScenarioHtml}
        </div>
        <div class="panel enrollment-panel-block">
          <h3>Override trace preview</h3>
          <p><strong>Student</strong> ${registrationWorkspaceModel.sampleOverrideTrace.student}</p>
          <p><strong>Requested by</strong> ${registrationWorkspaceModel.sampleOverrideTrace.requestedBy}</p>
          <p><strong>Approver chain</strong></p>
          ${renderPillRow(registrationWorkspaceModel.sampleOverrideTrace.approvers)}
          <p><strong>Final outcome</strong> ${registrationWorkspaceModel.sampleOverrideTrace.finalOutcome}</p>
          <ul class="policy-list compact-policy-list">${overrideTraceHtml}</ul>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'enrollment-workspace-panel',
      eyebrow: 'Final delivery',
      title: 'Download or sync the confirmed schedule to personal or school calendars',
      contentHtml: `
        <section class="enrollment-summary-grid">
          ${calendarSyncSummaryHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Calendar destinations</h3>
            ${calendarDestinationHtml}
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Delivery flow</h3>
            <ul class="policy-list compact-policy-list">${calendarDeliveryFlowHtml}</ul>
          </div>
        </div>
        <div class="panel enrollment-panel-block">
          <h3>Supported handoff modes</h3>
          <ul class="policy-list compact-policy-list">${calendarDeliveryModeHtml}</ul>
        </div>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Auth and policy signals</h3>
            ${calendarAuthSignalHtml}
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Sync-state handling</h3>
            <ul class="policy-list compact-policy-list">${calendarSyncStateHtml}</ul>
          </div>
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${calendarProviderStateHtml}
        </div>
        <section class="enrollment-summary-grid">
          ${calendarPayloadSummaryHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Payload fields</h3>
            ${calendarPayloadFieldHtml}
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Recurring pattern handling</h3>
            <ul class="policy-list compact-policy-list">${calendarRecurringPatternHtml}</ul>
          </div>
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${calendarExceptionScenarioHtml}
        </div>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Cancel and resync rules</h3>
            <ul class="policy-list compact-policy-list">${calendarResyncRuleHtml}</ul>
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Sample published events</h3>
            <div class="catalog-grid compact-catalog-grid">
              ${sampleCalendarPayloadHtml}
            </div>
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'enrollment-workspace-panel',
      eyebrow: 'Rules and fallback',
      title: 'Validate schedules before automated submission',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Rules checks</h3>
            <ul class="policy-list compact-policy-list">${rulesEngineHtml}</ul>
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Typical outcomes</h3>
            <ul class="policy-list compact-policy-list">${rulesOutcomeHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderRulesEngineSection({
      sectionClass: 'enrollment-workspace-panel',
      blockClass: 'enrollment-panel-block',
      moduleKey: 'registration',
      title: 'Reusable registration rules engine',
      context: 'Apply deterministic schedule-validation rules against live instructional supply so option A, B, and C can be checked, submitted, and explained consistently.',
    })}

    ${renderWorkspaceSection({
      sectionClass: 'enrollment-workspace-panel',
      eyebrow: 'Rule builder',
      title: 'Author and preview registration automation rules',
      contentHtml: `
        <section class="enrollment-summary-grid">
          ${ruleBuilderSummaryHtml}
        </section>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Rule builder controls</h3>
            <p>Define ordered rules for eligibility, conflicts, fallback order, inventory handling, and SMS notifications so the AI can submit schedules safely on the student’s behalf.</p>
            <strong>Rule types</strong>
            ${ruleTypeHtml}
            <strong>Available fields</strong>
            ${ruleFieldHtml}
            <strong>Operators</strong>
            ${ruleOperatorHtml}
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Decision trace preview</h3>
            <p><strong>Student</strong> ${registrationWorkspaceModel.sampleDecisionTrace.applicant}</p>
            <p><strong>Matched rules</strong></p>
            ${renderPillRow(registrationWorkspaceModel.sampleDecisionTrace.matchedRules)}
            <p><strong>Final outcome</strong> ${registrationWorkspaceModel.sampleDecisionTrace.finalOutcome}</p>
            <ul class="policy-list compact-policy-list">${decisionTraceHtml}</ul>
          </div>
        </div>
        <div class="catalog-grid compact-catalog-grid">
          ${authoredRuleHtml}
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'enrollment-workspace-panel',
      eyebrow: 'Automation and inventory',
      title: 'Fallback submission, notifications, and downstream demand impact',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Request queue</h3>
            <ul class="policy-list compact-policy-list">${queueHtml}</ul>
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Schedule views</h3>
            <ul class="policy-list compact-policy-list">${scheduleViewHtml}</ul>
          </div>
        </div>
        <div class="info-grid module-grid">
          <div class="panel enrollment-panel-block">
            <h3>Schedule automation</h3>
            <ul class="policy-list compact-policy-list">${scheduleAutomationHtml}</ul>
          </div>
          <div class="panel enrollment-panel-block">
            <h3>Supported class structures</h3>
            <div class="schedule-grid compact-schedule-grid">
              ${classTypeHtml}
            </div>
          </div>
        </div>
        <div class="panel enrollment-panel-block">
          <h3>Inventory behavior</h3>
          <ul class="policy-list compact-policy-list">${inventoryBehaviorHtml}</ul>
        </div>
      `,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'enrollment-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power AI schedule building, orchestration, and student notifications',
    })}

    ${renderPointOfViewSection({
      sectionClass: 'enrollment-workspace-panel',
      title: 'Schedule-building and submission questions',
      pointOfViews: item.pointOfViews,
    })}
  `
}

const renderRecordsWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const canEditGradebook = hasGradebookEditAccessController(user)
  const gradebookState = getGradebookState(user.id)
  const gradebookLocked = Boolean(gradebookState.finalized)
  const gradebookEditable = canEditGradebook && !gradebookLocked
  const finalizeValidation = getGradebookFinalizeValidationController(gradebookState)
  const summaryHtml = renderMetricCards(recordsWorkspaceModel.recordSummary, 'records-summary-card', 'records-summary-label')
  const viewHtml = renderPillRow(recordsWorkspaceModel.recordViews)
  const signalHtml = renderPillRow(recordsWorkspaceModel.disclosureSignals)
  const queueHtml = renderListItems(recordsWorkspaceModel.recordQueues)
  const auditHtml = renderListItems(recordsWorkspaceModel.auditControls)
  const frameworkHtml = renderPillRow(privacyComplianceModel.frameworks.map((framework) => framework.label))
  const privacyCapabilityHtml = renderListItems(privacyComplianceModel.capabilities)
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'Returning Student, Registrar',
  })
  const gradebookAssignments = ['All assignments', 'Midterm Exam', 'Lab 3', 'Reading Reflection', 'Final project']
  const gradebookSections = ['All sections', 'Section A', 'Section B', 'Section C']
  const studentSearchText = String(gradebookState.studentSearch || '').trim().toLowerCase()
  const filteredStudents = gradebookState.students.filter((student) => {
    const matchesAssignment = gradebookState.assignment === 'All assignments' || gradebookState.assignment === '' || gradebookState.assignment === 'All assignments'
    const matchesSection = gradebookState.section === 'All sections' || gradebookState.section === '' || gradebookState.section === 'All sections'
    const matchesSearch = !studentSearchText || student.name.toLowerCase().includes(studentSearchText)
    return matchesAssignment && matchesSection && matchesSearch
  })
  const totalStudents = filteredStudents.length
  const gradedStudents = filteredStudents.filter((student) => student.grade).length
  const averageGpaValues = filteredStudents
    .map((student) => GRADEBOOK_POINTS[student.grade])
    .filter((value) => typeof value === 'number')
  const averageGpa = averageGpaValues.length
    ? (averageGpaValues.reduce((sum, value) => sum + value, 0) / averageGpaValues.length).toFixed(2)
    : 'N/A'
  const activeIndex = Math.max(0, Math.min(gradebookState.activeIndex, Math.max(0, filteredStudents.length - 1)))
  const activeStudent = filteredStudents[activeIndex] || gradebookState.students[0] || null
  const gradebookSummaryHtml = renderMetricCards([
    {
      label: 'Roster size',
      value: `${totalStudents}`,
      note: 'Students currently loaded for this class.',
    },
    {
      label: 'Graded',
      value: `${gradedStudents}`,
      note: 'Students with a saved grade value.',
    },
    {
      label: 'Remaining',
      value: `${Math.max(0, totalStudents - gradedStudents)}`,
      note: 'Students still awaiting a grade entry.',
    },
    {
      label: 'Average GPA',
      value: `${averageGpa}`,
      note: 'Computed from A-F scale grades only.',
    },
  ], 'records-summary-card', 'records-summary-label')
  const gradebookRowsHtml = totalStudents
    ? filteredStudents
      .map((student, index) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${index + 1}. ${escapeHtml(student.name)}</h4>
            <span>${escapeHtml(student.grade || 'Pending')}</span>
          </div>
          <p><strong>Source</strong> ${normalizeGradebookSourceName(student.source || 'manual')}</p>
          <p><strong>Assignment</strong> ${escapeHtml(gradebookState.assignment || 'All assignments')}</p>
          <p>${escapeHtml(student.comment || 'No comment yet.')}</p>
        </article>
      `)
      .join('')
    : '<p class="muted">No students match the current teacher portal filters.</p>'
  const gradeOptionsHtml = GRADEBOOK_GRADE_OPTIONS
    .map((grade) => `<option value="${grade}" ${activeStudent?.grade === grade ? 'selected' : ''}>${grade}</option>`)
    .join('')
  const lockStatusText = gradebookLocked
    ? `Finalized${gradebookState.finalizedBy ? ` by ${escapeHtml(gradebookState.finalizedBy)}` : ''}${gradebookState.finalizedAt ? ` on ${new Date(gradebookState.finalizedAt).toLocaleString()}` : ''}`
    : 'Draft (editable)'
  const accessBadgeClass = canEditGradebook ? 'gradebook-access-editable' : 'gradebook-access-readonly'
  const accessBadgeLabel = canEditGradebook ? 'Can edit grades' : 'Read-only grades'
  const auditTrailHtml = gradebookState.lockHistory.length
    ? gradebookState.lockHistory
      .slice()
      .reverse()
      .map((entry) => `
        <article class="gradebook-audit-item">
          <div class="object-card-top">
            <h4>${entry.action === 'finalize' ? 'Finalized' : 'Unlocked'}</h4>
            <span>${entry.timestamp ? new Date(entry.timestamp).toLocaleString() : 'Timestamp unavailable'}</span>
          </div>
          <p><strong>Actor</strong> ${escapeHtml(entry.actor)}</p>
          ${entry.note ? `<p>${escapeHtml(entry.note)}</p>` : ''}
        </article>
      `)
      .join('')
    : '<p class="muted">No finalize or unlock actions recorded yet.</p>'

  return `
    <section class="domain-hero module-hero records-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="records-summary-grid">
      ${summaryHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel records-panel-block">
        <h3>Protected record views</h3>
        ${viewHtml}
      </div>
      <div class="panel records-panel-block">
        <h3>Disclosure and access signals</h3>
        ${signalHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'records-workspace-panel',
      eyebrow: 'Protected operations',
      title: 'Transcript, attendance, and grade-review queue',
      contentHtml: `
        <div class="panel records-panel-block">
          <ul class="policy-list compact-policy-list">${queueHtml}</ul>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'records-workspace-panel',
      eyebrow: 'Interactive grading',
      title: 'Teacher -> class -> students grading workflow',
      contentHtml: `
        <section class="records-summary-grid">
          ${gradebookSummaryHtml}
        </section>

        <div class="panel records-panel-block">
          <h3>Teacher portal</h3>
          <div class="gradebook-access-row">
            <span class="workflow-state-badge ${accessBadgeClass}">${accessBadgeLabel}</span>
          </div>
          <div class="info-grid module-grid">
            <label class="scenario-switch">
              <span>Assignment</span>
              <select data-grades-assignment ${gradebookEditable ? '' : 'disabled'}>
                ${gradebookAssignments.map((assignment) => `<option value="${assignment}" ${gradebookState.assignment === assignment ? 'selected' : ''}>${assignment}</option>`).join('')}
              </select>
            </label>
            <label class="scenario-switch">
              <span>Section</span>
              <select data-grades-section ${gradebookEditable ? '' : 'disabled'}>
                ${gradebookSections.map((section) => `<option value="${section}" ${gradebookState.section === section ? 'selected' : ''}>${section}</option>`).join('')}
              </select>
            </label>
            <label class="scenario-switch">
              <span>Student search</span>
              <input data-grades-student-search type="search" value="${escapeHtml(gradebookState.studentSearch || '')}" placeholder="Search student name" ${gradebookEditable ? '' : 'disabled'} />
            </label>
          </div>
          <p><strong>Status</strong> ${lockStatusText}</p>
          <p>${canEditGradebook ? (gradebookLocked ? 'This gradebook is locked. Unlock to edit values.' : 'You can edit and finalize this gradebook.') : 'Read-only view. Only teacher or registrar personas can edit grades.'}</p>
          ${!gradebookLocked && totalStudents > 0 && !finalizeValidation.canFinalize ? `
            <div class="gradebook-warning-block">
              <p><strong>Finalize check</strong> ${finalizeValidation.missingCount} student(s) are missing a grade.</p>
              <p>Missing: ${finalizeValidation.missingNames.join(', ')}${finalizeValidation.hasMoreMissing ? ', ...' : ''}</p>
            </div>
          ` : ''}
          <div class="workflow-template-row">
            <button type="button" class="secondary-button" data-grades-action="export-csv" ${totalStudents ? '' : 'disabled'}>Export grades CSV</button>
            <button type="button" class="secondary-button" data-grades-action="finalize-gradebook" ${canEditGradebook && !gradebookLocked && finalizeValidation.canFinalize ? '' : 'disabled'}>Finalize gradebook</button>
            <button type="button" class="secondary-button" data-grades-action="unlock-gradebook" ${canEditGradebook && gradebookLocked ? '' : 'disabled'}>Unlock gradebook</button>
          </div>
        </div>

        <div class="panel records-panel-block">
          <h3>Finalize and unlock audit trail</h3>
          <div class="catalog-grid compact-catalog-grid">${auditTrailHtml}</div>
        </div>

        <div class="info-grid module-grid">
          <div class="panel records-panel-block">
            <h3>Teacher and class setup</h3>
            <label class="scenario-switch">
              <span>Teacher name</span>
              <input data-grades-teacher type="text" value="${escapeHtml(gradebookState.teacherName)}" placeholder="Ms. Rivera" ${gradebookEditable ? '' : 'disabled'} />
            </label>
            <label class="scenario-switch">
              <span>Class</span>
              <input data-grades-class type="text" value="${escapeHtml(gradebookState.className)}" placeholder="Biology 201 - Period 2" ${gradebookEditable ? '' : 'disabled'} />
            </label>
            <label class="scenario-switch">
              <span>Roster (one student per line)</span>
              <textarea data-grades-roster rows="7" placeholder="Alex Kim&#10;Riya Patel&#10;Noah Green" ${gradebookEditable ? '' : 'disabled'}>${escapeHtml(gradebookState.rosterText)}</textarea>
            </label>
            <div class="workflow-template-row">
              <button type="button" class="secondary-button" data-grades-action="save-metadata" ${gradebookEditable ? '' : 'disabled'}>Save teacher + class</button>
              <button type="button" class="secondary-button" data-grades-action="load-roster" ${gradebookEditable ? '' : 'disabled'}>Load roster list</button>
              <button type="button" class="secondary-button" data-grades-action="reset-gradebook" ${gradebookEditable ? '' : 'disabled'}>Reset gradebook</button>
            </div>
          </div>

          <div class="panel records-panel-block">
            <h3>Prompt teacher student-by-student</h3>
            ${activeStudent ? `
              <p><strong>Current student</strong> ${escapeHtml(activeStudent.name)}</p>
              <p><strong>Teacher</strong> ${escapeHtml(gradebookState.teacherName || 'Not set')} · <strong>Class</strong> ${escapeHtml(gradebookState.className || 'Not set')}</p>
              <label class="scenario-switch">
                <span>Grade</span>
                <select data-grades-grade ${gradebookEditable ? '' : 'disabled'}>
                  <option value="">Select grade</option>
                  ${gradeOptionsHtml}
                </select>
              </label>
              <label class="scenario-switch">
                <span>Comment (optional)</span>
                <textarea data-grades-comment rows="4" placeholder="Strong lab participation and clear write-ups." ${gradebookEditable ? '' : 'disabled'}>${escapeHtml(activeStudent.comment || '')}</textarea>
              </label>
              <div class="workflow-template-row">
                <button type="button" class="secondary-button" data-grades-action="previous-student" ${gradebookEditable ? '' : 'disabled'}>Previous</button>
                <button type="button" class="secondary-button" data-grades-action="save-next" data-grades-student-index="${activeIndex}" ${gradebookEditable ? '' : 'disabled'}>Save grade and next student</button>
              </div>
            ` : '<p class="muted">Load students to begin interactive grading prompts.</p>'}
            ${gradebookState.importStatus ? `<p><strong>Status</strong> ${escapeHtml(gradebookState.importStatus)}</p>` : ''}
          </div>
        </div>

        <div class="info-grid module-grid">
          <div class="panel records-panel-block">
            <h3>Demo grade sources</h3>
            <p>Preload realistic grade data from common workflows: AI interview, spreadsheet imports, OCR scans, and legacy Excel records.</p>
            <div class="workflow-template-row">
              ${GRADEBOOK_SOURCE_OPTIONS.map((source) => `
                <button type="button" class="secondary-button" data-grades-demo-source="${source.id}" ${gradebookEditable ? '' : 'disabled'}>${source.label}</button>
              `).join('')}
            </div>
          </div>

          <div class="panel records-panel-block">
            <h3>Import from spreadsheet</h3>
            <p>Upload CSV or TSV with columns like <code>student,grade,comment</code>. Teacher and class columns are optional.</p>
            <label class="scenario-switch">
              <span>Spreadsheet file</span>
              <input data-grades-sheet-file type="file" accept=".csv,.tsv,text/csv,text/tab-separated-values,text/plain" ${gradebookEditable ? '' : 'disabled'} />
            </label>
            <button type="button" class="secondary-button" data-grades-action="import-sheet" ${gradebookEditable ? '' : 'disabled'}>Load spreadsheet grades</button>
          </div>
        </div>

        <div class="info-grid module-grid">
          <div class="panel records-panel-block">
            <h3>Scan document (OCR)</h3>
            <p>Upload a handwritten or printed grading sheet for OCR review, or paste extracted text directly. Expected row format: <code>Student Name - B+ - comment</code>. Verify handwriting-derived values before loading.</p>
            <label class="scenario-switch">
              <span>Scan file (image/text/CSV)</span>
              <input data-grades-ocr-file type="file" accept="image/*,.txt,.csv,.tsv,text/plain,text/csv" ${gradebookEditable ? '' : 'disabled'} />
            </label>
            <div class="workflow-template-row">
              <button type="button" class="secondary-button" data-grades-action="run-ocr-file" ${gradebookEditable ? '' : 'disabled'}>Run OCR and load</button>
            </div>
            <label class="scenario-switch">
              <span>OCR text</span>
              <textarea data-grades-ocr-text rows="7" placeholder="Teacher: Ms. Rivera&#10;Class: Biology 201 - Period 2&#10;Alex Kim - A - Great analysis" ${gradebookEditable ? '' : 'disabled'}>${escapeHtml(gradebookState.ocrText)}</textarea>
            </label>
            <button type="button" class="secondary-button" data-grades-action="parse-ocr-text" ${gradebookEditable ? '' : 'disabled'}>Parse OCR text into grades</button>
          </div>

          <div class="panel records-panel-block">
            <h3>Source reference</h3>
            <ul class="policy-list compact-policy-list">
              ${GRADEBOOK_SOURCE_OPTIONS.map((source) => `<li><strong>${source.label}</strong> — ${source.description}</li>`).join('')}
            </ul>
          </div>
        </div>

        ${renderGradebookAdvancedToolsView({ gradebookState, gradebookEditable, escapeHtml })}

        <div class="panel records-panel-block">
          <h3>Student grades</h3>
          <div class="catalog-grid compact-catalog-grid">${gradebookRowsHtml}</div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'records-workspace-panel',
      eyebrow: 'Disclosure discipline',
      title: 'FERPA-aware release and audit controls',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel records-panel-block">
            <h3>Applicable frameworks</h3>
            ${frameworkHtml}
            <p>${privacyComplianceModel.summary}</p>
          </div>
          <div class="panel records-panel-block">
            <h3>Control capabilities</h3>
            <ul class="policy-list compact-policy-list">${privacyCapabilityHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'records-workspace-panel',
      eyebrow: 'Audit posture',
      title: 'Traceability without breaking protected-record boundaries',
      contentHtml: `
        <div class="panel records-panel-block">
          <ul class="policy-list compact-policy-list">${auditHtml}</ul>
        </div>
      `,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'records-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power records access, knowledge, and disclosure workflows',
    })}

    ${renderPointOfViewSection({
      sectionClass: 'records-workspace-panel',
      title: 'Records and disclosure questions',
      pointOfViews: item.pointOfViews,
    })}
  `
}

const renderTeacherPortalPage = (user = getActiveUser()) => {
  const canEditGradebook = hasGradebookEditAccessController(user)
  const gradebookState = getGradebookState(user.id)
  const gradebookLocked = Boolean(gradebookState.finalized)
  const gradebookEditable = canEditGradebook && !gradebookLocked
  const finalizeValidation = getGradebookFinalizeValidationController(gradebookState)
  const totalStudents = gradebookState.students.length
  const gradedStudents = gradebookState.students.filter((student) => student.grade).length
  const averageGpaValues = gradebookState.students
    .map((student) => GRADEBOOK_POINTS[student.grade])
    .filter((value) => typeof value === 'number')
  const averageGpa = averageGpaValues.length
    ? (averageGpaValues.reduce((sum, value) => sum + value, 0) / averageGpaValues.length).toFixed(2)
    : 'N/A'
  const activeIndex = Math.max(0, Math.min(gradebookState.activeIndex, Math.max(0, totalStudents - 1)))
  const activeStudent = gradebookState.students[activeIndex] || null
  const gradebookAssignments = ['All assignments', 'Midterm Exam', 'Lab 3', 'Reading Reflection', 'Final project']
  const gradebookSections = ['All sections', 'Section A', 'Section B', 'Section C']
  const studentSearchText = String(gradebookState.studentSearch || '').trim().toLowerCase()
  const filteredStudents = gradebookState.students.filter((student) => {
    const matchesSearch = !studentSearchText || student.name.toLowerCase().includes(studentSearchText)
    const matchesAssignment = gradebookState.assignment === 'All assignments' || gradebookState.assignment === '' || gradebookState.assignment === undefined
    const matchesSection = gradebookState.section === 'All sections' || gradebookState.section === '' || gradebookState.section === undefined
    return matchesAssignment && matchesSection && matchesSearch
  })
  const gradebookSummaryHtml = renderMetricCards([
    {
      label: 'Roster size',
      value: `${filteredStudents.length}`,
      note: 'Students currently visible for this assignment view.',
    },
    {
      label: 'Graded',
      value: `${filteredStudents.filter((student) => student.grade).length}`,
      note: 'Students with a saved grade value.',
    },
    {
      label: 'Remaining',
      value: `${Math.max(0, filteredStudents.length - filteredStudents.filter((student) => student.grade).length)}`,
      note: 'Students still awaiting a grade entry.',
    },
    {
      label: 'Average GPA',
      value: `${averageGpa}`,
      note: 'Computed from A-F grades only.',
    },
  ], 'records-summary-card', 'records-summary-label')
  const gradeOptionsHtml = GRADEBOOK_GRADE_OPTIONS
    .map((grade) => `<option value="${grade}" ${activeStudent?.grade === grade ? 'selected' : ''}>${grade}</option>`)
    .join('')
  const lockStatusText = gradebookLocked
    ? `Finalized${gradebookState.finalizedBy ? ` by ${escapeHtml(gradebookState.finalizedBy)}` : ''}${gradebookState.finalizedAt ? ` on ${new Date(gradebookState.finalizedAt).toLocaleString()}` : ''}`
    : 'Draft (editable)'
  const accessBadgeClass = canEditGradebook ? 'gradebook-access-editable' : 'gradebook-access-readonly'
  const accessBadgeLabel = canEditGradebook ? 'Can edit grades' : 'Read-only grades'
  const auditTrailHtml = gradebookState.lockHistory.length
    ? gradebookState.lockHistory
      .slice()
      .reverse()
      .map((entry) => `
        <article class="gradebook-audit-item">
          <div class="object-card-top">
            <h4>${entry.action === 'finalize' ? 'Finalized' : 'Unlocked'}</h4>
            <span>${entry.timestamp ? new Date(entry.timestamp).toLocaleString() : 'Timestamp unavailable'}</span>
          </div>
          <p><strong>Actor</strong> ${escapeHtml(entry.actor)}</p>
          ${entry.note ? `<p>${escapeHtml(entry.note)}</p>` : ''}
        </article>
      `)
      .join('')
    : '<p class="muted">No finalize or unlock actions recorded yet.</p>'
  const gradebookRowsHtml = filteredStudents.length
    ? filteredStudents
      .map((student, index) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${index + 1}. ${escapeHtml(student.name)}</h4>
            <span>${escapeHtml(student.grade || 'Pending')}</span>
          </div>
          <p><strong>Source</strong> ${normalizeGradebookSourceName(student.source || 'manual')}</p>
          <p><strong>Assignment</strong> ${escapeHtml(gradebookState.assignment || 'All assignments')}</p>
          <p>${escapeHtml(student.comment || 'No comment yet.')}</p>
        </article>
      `)
      .join('')
    : '<p class="muted">No students match the current teacher portal filters.</p>'

  return `
    <section class="domain-hero module-hero records-hero">
      <p class="eyebrow accent">Teacher portal</p>
      <h3>Instructor gradebook</h3>
      <p>Manage class records, assignment scoring, and communication with students from a dedicated teacher workspace.</p>
      <div class="object-badge-row">${renderObjectBadges(['person', 'organization'])}</div>
    </section>

    <section class="records-summary-grid">
      ${gradebookSummaryHtml}
    </section>

    <div class="panel records-panel-block">
      <h3>Teacher portal</h3>
      <div class="gradebook-access-row">
        <span class="workflow-state-badge ${accessBadgeClass}">${accessBadgeLabel}</span>
      </div>
      <div class="info-grid module-grid">
        <label class="scenario-switch">
          <span>Assignment</span>
          <select data-grades-assignment ${gradebookEditable ? '' : 'disabled'}>
            ${gradebookAssignments.map((assignment) => `<option value="${assignment}" ${gradebookState.assignment === assignment ? 'selected' : ''}>${assignment}</option>`).join('')}
          </select>
        </label>
        <label class="scenario-switch">
          <span>Section</span>
          <select data-grades-section ${gradebookEditable ? '' : 'disabled'}>
            ${gradebookSections.map((section) => `<option value="${section}" ${gradebookState.section === section ? 'selected' : ''}>${section}</option>`).join('')}
          </select>
        </label>
        <label class="scenario-switch">
          <span>Student search</span>
          <input data-grades-student-search type="search" value="${escapeHtml(gradebookState.studentSearch || '')}" placeholder="Search student name" ${gradebookEditable ? '' : 'disabled'} />
        </label>
      </div>
      <p><strong>Status</strong> ${lockStatusText}</p>
      <p>${canEditGradebook ? (gradebookLocked ? 'This gradebook is locked. Unlock to edit values.' : 'You can edit and finalize this gradebook.') : 'Read-only view. Only teacher or registrar personas can edit grades.'}</p>
      ${!gradebookLocked && filteredStudents.length > 0 && !finalizeValidation.canFinalize ? `
        <div class="gradebook-warning-block">
          <p><strong>Finalize check</strong> ${finalizeValidation.missingCount} student(s) are missing a grade.</p>
          <p>Missing: ${finalizeValidation.missingNames.join(', ')}${finalizeValidation.hasMoreMissing ? ', ...' : ''}</p>
        </div>
      ` : ''}
      <div class="workflow-template-row">
        <button type="button" class="secondary-button" data-grades-action="export-csv" ${filteredStudents.length ? '' : 'disabled'}>Export grades CSV</button>
        <button type="button" class="secondary-button" data-grades-action="finalize-gradebook" ${canEditGradebook && !gradebookLocked && finalizeValidation.canFinalize ? '' : 'disabled'}>Finalize gradebook</button>
        <button type="button" class="secondary-button" data-grades-action="unlock-gradebook" ${canEditGradebook && gradebookLocked ? '' : 'disabled'}>Unlock gradebook</button>
      </div>
    </div>

    <div class="info-grid module-grid">
      <div class="panel records-panel-block">
        <h3>Teacher and class setup</h3>
        <label class="scenario-switch">
          <span>Teacher name</span>
          <input data-grades-teacher type="text" value="${escapeHtml(gradebookState.teacherName)}" placeholder="Ms. Rivera" ${gradebookEditable ? '' : 'disabled'} />
        </label>
        <label class="scenario-switch">
          <span>Class</span>
          <input data-grades-class type="text" value="${escapeHtml(gradebookState.className)}" placeholder="Biology 201 - Period 2" ${gradebookEditable ? '' : 'disabled'} />
        </label>
        <label class="scenario-switch">
          <span>Roster (one student per line)</span>
          <textarea data-grades-roster rows="7" placeholder="Alex Kim&#10;Riya Patel&#10;Noah Green" ${gradebookEditable ? '' : 'disabled'}>${escapeHtml(gradebookState.rosterText)}</textarea>
        </label>
        <div class="workflow-template-row">
          <button type="button" class="secondary-button" data-grades-action="save-metadata" ${gradebookEditable ? '' : 'disabled'}>Save teacher + class</button>
          <button type="button" class="secondary-button" data-grades-action="load-roster" ${gradebookEditable ? '' : 'disabled'}>Load roster list</button>
          <button type="button" class="secondary-button" data-grades-action="reset-gradebook" ${gradebookEditable ? '' : 'disabled'}>Reset gradebook</button>
        </div>
      </div>

      <div class="panel records-panel-block">
        <h3>Prompt teacher student-by-student</h3>
        ${activeStudent ? `
          <p><strong>Current student</strong> ${escapeHtml(activeStudent.name)}</p>
          <p><strong>Teacher</strong> ${escapeHtml(gradebookState.teacherName || 'Not set')} · <strong>Class</strong> ${escapeHtml(gradebookState.className || 'Not set')}</p>
          <label class="scenario-switch">
            <span>Grade</span>
            <select data-grades-grade ${gradebookEditable ? '' : 'disabled'}>
              <option value="">Select grade</option>
              ${gradeOptionsHtml}
            </select>
          </label>
          <label class="scenario-switch">
            <span>Comment (optional)</span>
            <textarea data-grades-comment rows="4" placeholder="Strong lab participation and clear write-ups." ${gradebookEditable ? '' : 'disabled'}>${escapeHtml(activeStudent.comment || '')}</textarea>
          </label>
          <div class="workflow-template-row">
            <button type="button" class="secondary-button" data-grades-action="previous-student" ${gradebookEditable ? '' : 'disabled'}>Previous</button>
            <button type="button" class="secondary-button" data-grades-action="save-next" data-grades-student-index="${activeIndex}" ${gradebookEditable ? '' : 'disabled'}>Save grade and next student</button>
          </div>
        ` : '<p class="muted">Load students to begin interactive grading prompts.</p>'}
        ${gradebookState.importStatus ? `<p><strong>Status</strong> ${escapeHtml(gradebookState.importStatus)}</p>` : ''}
      </div>
    </div>

    <div class="info-grid module-grid">
      <div class="panel records-panel-block">
        <h3>Demo grade sources</h3>
        <p>Preload realistic grade data from common workflows: AI interview, spreadsheet imports, OCR scans, and legacy Excel records.</p>
        <div class="workflow-template-row">
          ${GRADEBOOK_SOURCE_OPTIONS.map((source) => `
            <button type="button" class="secondary-button" data-grades-demo-source="${source.id}" ${gradebookEditable ? '' : 'disabled'}>${source.label}</button>
          `).join('')}
        </div>
      </div>

      <div class="panel records-panel-block">
        <h3>Import from spreadsheet</h3>
        <p>Upload CSV or TSV with columns like <code>student,grade,comment</code>. Teacher and class columns are optional.</p>
        <label class="scenario-switch">
          <span>Spreadsheet file</span>
          <input data-grades-sheet-file type="file" accept=".csv,.tsv,text/csv,text/tab-separated-values,text/plain" ${gradebookEditable ? '' : 'disabled'} />
        </label>
        <button type="button" class="secondary-button" data-grades-action="import-sheet" ${gradebookEditable ? '' : 'disabled'}>Load spreadsheet grades</button>
      </div>
    </div>

    <div class="info-grid module-grid">
      <div class="panel records-panel-block">
        <h3>Scan document (OCR)</h3>
        <p>Upload a handwritten or printed grading sheet for OCR review, or paste extracted text directly. Expected row format: <code>Student Name - B+ - comment</code>. Verify handwriting-derived values before loading.</p>
        <label class="scenario-switch">
          <span>Scan file (image/text/CSV)</span>
          <input data-grades-ocr-file type="file" accept="image/*,.txt,.csv,.tsv,text/plain,text/csv" ${gradebookEditable ? '' : 'disabled'} />
        </label>
        <div class="workflow-template-row">
          <button type="button" class="secondary-button" data-grades-action="run-ocr-file" ${gradebookEditable ? '' : 'disabled'}>Run OCR and load</button>
        </div>
        <label class="scenario-switch">
          <span>OCR text</span>
          <textarea data-grades-ocr-text rows="7" placeholder="Teacher: Ms. Rivera&#10;Class: Biology 201 - Period 2&#10;Alex Kim - A - Great analysis" ${gradebookEditable ? '' : 'disabled'}>${escapeHtml(gradebookState.ocrText)}</textarea>
        </label>
        <button type="button" class="secondary-button" data-grades-action="parse-ocr-text" ${gradebookEditable ? '' : 'disabled'}>Parse OCR text into grades</button>
      </div>

      <div class="panel records-panel-block">
        <h3>Source reference</h3>
        <ul class="policy-list compact-policy-list">
          ${GRADEBOOK_SOURCE_OPTIONS.map((source) => `<li><strong>${source.label}</strong> — ${source.description}</li>`).join('')}
        </ul>
      </div>
    </div>

    ${renderGradebookAdvancedToolsView({ gradebookState, gradebookEditable, escapeHtml })}

    <div class="panel records-panel-block">
      <h3>Student grades</h3>
      <div class="catalog-grid compact-catalog-grid">${gradebookRowsHtml}</div>
    </div>

    <div class="panel records-panel-block">
      <h3>Finalize and unlock audit trail</h3>
      <div class="catalog-grid compact-catalog-grid">${auditTrailHtml}</div>
    </div>
  `
}

const renderAcademicsWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const progressHtml = renderMetricCards(academicsWorkspaceModel.progressSummary, 'academics-summary-card', 'academics-summary-label')
  const decisionHtml = renderListItems(academicsWorkspaceModel.decisionQuestions)
  const advisingQueueHtml = renderListItems(academicsWorkspaceModel.advisingQueues)
  const planningSignalHtml = renderPillRow(academicsWorkspaceModel.planningSignals)
  const advisingWorkflowSummaryHtml = renderMetricCards(academicsWorkspaceModel.advisingWorkflowSummary, 'academics-summary-card', 'academics-summary-label')
  const completionModelHtml = academicsWorkspaceModel.completionModels
    .map(
      (model) => `
        <article class="catalog-card">
          <h4>${model.label}</h4>
          <p>${model.description}</p>
        </article>
      `,
    )
    .join('')
  const learnerProgressViewHtml = renderListItems(academicsWorkspaceModel.learnerProgressViews)
  const planningPolicyHtml = renderListItems(academicsWorkspaceModel.planningPolicies)
  const educatorToolHtml = renderListItems(academicsWorkspaceModel.educatorTools)
  const catalogSignalHtml = renderListItems(academicsWorkspaceModel.catalogSignals)
  const peerQuestionHtml = renderListItems(friendCourseSharingModel.studentQuestions)
  const peerTrustHtml = renderListItems(friendCourseSharingModel.trustModel)
  const friendAiHtml = renderFriendCourseAssistant(user)
  const peerOverlayModel = buildPeerCourseOverlayModel()
  const peerCalendarOverlayHtml = renderPeerScheduleCalendar(peerOverlayModel)
  const peerVennOverlayHtml = renderPeerScheduleVenn(peerOverlayModel)
  const peerShareCardsHtml = friendCourseSharingModel.friendGroups
    .map(
      (group) => `
        <article class="catalog-card peer-course-card">
          <div class="object-card-top">
            <h4>${group.name}</h4>
            <span>${group.status}</span>
          </div>
          <div class="friend-overlap-row">
            ${group.overlap.map((course) => `<span class="payment-pill">${course}</span>`).join('')}
          </div>
          <div class="friend-member-list">
            ${group.members
              .map(
                (member) => `
                  <div class="friend-member-row">
                    <div>
                      <strong>${member.name}</strong>
                      <small>${member.program}</small>
                    </div>
                    <div class="friend-member-meta">
                      <span>${member.consent}</span>
                      ${member.overlap ? '<em>Same course overlap</em>' : '<em>No overlap</em>'}
                    </div>
                  </div>
                `,
              )
              .join('')}
          </div>
          <div class="course-catalog-actions">
            <button type="button" class="secondary-button selected" data-friend-share-action="request" data-friend-share-target="${group.id}" data-friend-share-name="${group.name}">Request access</button>
            <button type="button" class="secondary-button" data-friend-share-action="share" data-friend-share-target="${group.id}" data-friend-share-name="${group.name}">Share my classes</button>
          </div>
        </article>
      `,
    )
    .join('')
  const catalogFacetHtml = renderPillRow(courseCatalogModel.searchFacets)
  const catalogAttributeHtml = renderPillRow(courseCatalogModel.sectionAttributes)
  const versioningHtml = renderListItems(courseCatalogModel.versioningPrinciples)
  const rulesEngineHtml = renderListItems(courseCatalogModel.rulesEngineChecks)
  const scheduleViewHtml = renderListItems(courseCatalogModel.scheduleViews)
  const classTypeHtml = renderClassTypeCards()
  const aiChannels = renderPillRow(aiInteractionModel.channels)
  const advisingModes = renderPillRow(advisingModel.modes)
  const advisingChannels = renderPillRow(advisingModel.channels)
  const advisingWorkflowSignalHtml = renderPillRow(academicsWorkspaceModel.advisingWorkflowSignals)
  const advisingAuthoringPromptHtml = renderListItems(academicsWorkspaceModel.advisingAuthoringPrompts)
  const advisingAiInferenceHtml = renderListItems(academicsWorkspaceModel.advisingAiInferences)
  const advisingBranchHtml = renderListItems(academicsWorkspaceModel.advisingBranches)
  const advisingSessionArtifactHtml = renderListItems(academicsWorkspaceModel.advisingSessionArtifacts)
  const advisingFollowupTimerHtml = renderListItems(academicsWorkspaceModel.advisingFollowupTimers)
  const advisingWorkflowStepHtml = academicsWorkspaceModel.advisingFlowSteps
    .map(
      (step) => `
        <article class="catalog-card">
          <h4>${step.label}</h4>
          <p><strong>${step.type}</strong></p>
          <p>${step.note}</p>
        </article>
      `,
    )
    .join('')
  const advisingWorkflowScenarioHtml = academicsWorkspaceModel.advisingWorkflowScenarios
    .map(
      (scenario) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${scenario.label}</h4>
            <span>${scenario.status}</span>
          </div>
          <p>${escapeHtml(scenario.note)}</p>
        </article>
      `,
    )
    .join('')
  const advisingExecutionHistoryHtml = academicsWorkspaceModel.advisingExecutionHistory
    .map(
      (entry) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${entry.step}</h4>
            <span>${entry.status}</span>
          </div>
          <p><strong>${entry.trigger}</strong></p>
          <p>${entry.detail}</p>
        </article>
      `,
    )
    .join('')
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'New Student, Returning Student',
  })
  const catalogWorkbenchState = getCatalogWorkbenchState(user.id, user)
  const catalogWorkbenchAnswer = buildCatalogRagAnswer(user, catalogWorkbenchState)
  const catalogQueryConfig = getQueryCatalogRuntimeConfig()
  const catalogQueryState = getCatalogQueryState(user.id)
  const liveCatalogResults = catalogQueryState.status === 'success' ? catalogQueryState.results : []
  const hasLiveCatalogResponse = catalogQueryState.status === 'success'
  const catalogEvidenceStatus = catalogQueryState.status === 'loading'
    ? 'Query is retrieving authorized catalog evidence…'
    : catalogQueryState.status === 'error'
      ? catalogQueryState.error
      : hasLiveCatalogResponse
        ? `Query returned ${liveCatalogResults.length} cited passage${liveCatalogResults.length === 1 ? '' : 's'} from ${catalogQueryState.documents} catalog document${catalogQueryState.documents === 1 ? '' : 's'}.`
        : catalogQueryConfig.configured
          ? 'Ready to retrieve evidence from the Query catalog service.'
          : 'Demo evidence is shown until VITE_QUERY_SERVICE_URL is configured.'
  const catalogAnswerView = hasLiveCatalogResponse ? {
    answer: `Query found ${liveCatalogResults.length} catalog source${liveCatalogResults.length === 1 ? '' : 's'} for “${catalogQueryState.query}”.`,
    recommendation: 'Review the cited source passages below. Catalog discovery does not confirm a section, seat, registration eligibility, or a final degree-audit result.',
    matchedCourses: [],
    ruleMatches: liveCatalogResults.flatMap((result) => result.matchedTokens || []).slice(0, 4),
  } : catalogWorkbenchAnswer
  const catalogSchedulePlanner = buildCatalogSchedulePlanner(user)
  const catalogRoleOptionsHtml = Object.entries(pointOfViewCatalog)
    .map(
      ([roleKey, roleProfile]) => `
        <option value="${roleKey}" ${catalogWorkbenchState.roleKey === roleKey ? 'selected' : ''}>${roleProfile.label}</option>
      `,
    )
    .join('')
  const catalogPromptButtonsHtml = catalogWorkbenchAnswer.suggestedPrompts
    .map(
      (prompt) => `
        <button type="button" class="secondary-button" data-catalog-rag-prompt="${escapeHtml(prompt)}">${prompt}</button>
      `,
    )
    .join('')
  const catalogRagCitationCardsHtml = (hasLiveCatalogResponse ? liveCatalogResults.map((result) => ({
    title: result.docTitle || result.docId || 'Catalog source',
    kind: result.reference || result.sourceLabel || 'Source passage',
    summary: String(result.text || 'No preview returned.').slice(0, 700),
    citation: `${result.docId || 'catalog'} · v${result.version || 'current'}`,
    detail: result.matchedTokens?.length ? `Matched: ${result.matchedTokens.join(', ')}` : 'Retrieved by Query catalog search.',
  })) : catalogWorkbenchAnswer.topDocs)
    .map(
      (doc) => `
        <article class="catalog-card catalog-rag-citation-card">
          <div class="object-card-top">
            <h4>${escapeHtml(doc.title)}</h4>
            <span>${escapeHtml(doc.kind)}</span>
          </div>
          <p>${escapeHtml(doc.summary)}</p>
          <p><strong>Citation</strong> ${escapeHtml(doc.citation)}</p>
          <p>${escapeHtml(doc.detail)}</p>
        </article>
      `,
    )
    .join('') || '<p>No catalog passages matched this question. Try a course code, subject, or topic.</p>'
  const catalogScheduleAttemptsHtml = catalogSchedulePlanner.scheduleOptions
    .map(
      (schedule) => `
        <article class="catalog-card schedule-attempt-card">
          <div class="object-card-top">
            <h4>${schedule.label}</h4>
            <span>${schedule.status}</span>
          </div>
          <p><strong>${schedule.fit}</strong> · ${schedule.risk}</p>
          <p><strong>Fallback order</strong> ${schedule.fallbackOrder}</p>
          <p><strong>Restriction outcome</strong> ${schedule.restrictionOutcome}</p>
          ${schedule.editSummary?.length ? `<p><strong>Student edits</strong></p>${renderPillRow(schedule.editSummary)}` : ''}
          <p><strong>Classes</strong></p>
          ${renderPillRow(schedule.classes)}
          <p><strong>Notes</strong></p>
          <ul class="policy-list compact-policy-list">${renderListItems(schedule.notes)}</ul>
          <p><strong>Next step</strong> ${schedule.downstreamAction}</p>
        </article>
      `,
    )
    .join('')
  const catalogCourses = courseCatalogModel.getCatalogCoursesForUser(user)
  const catalogMarketplaceHtml = renderCatalogMarketplace({
    user,
    courses: courseCatalogModel.catalogCourses,
    state: catalogWorkbenchState,
    escapeHtml,
  })
  const periodPills = renderPillRow(courseCatalogModel.academicPeriods.map((period) => period.label))
  const catalogVersionHtml = courseCatalogModel.catalogVersions
    .map(
      (version) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${version.label}</h4>
            <span>${version.id}</span>
          </div>
          <p>${version.summary}</p>
          <small>${new Date(version.timestamp).toLocaleString([], { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })} · ${version.updatedBy}</small>
        </article>
      `,
    )
    .join('')
  const catalogCardsHtml = catalogCourses
    .map(
      (course) => `
        <article class="catalog-card course-catalog-card">
          <div class="object-card-top">
            <h4>${course.code}</h4>
            <span>${course.status}</span>
          </div>
          <h5>${course.title}</h5>
          <div class="course-catalog-meta">
            <span>${course.subject}</span>
            <span>${course.credits} credits</span>
            <span>${course.format}</span>
          </div>
          <p>${course.notes}</p>
          <div class="course-catalog-detail-grid">
            <div><strong>Instructor</strong><span>${course.instructor}</span></div>
            <div><strong>Schedule</strong><span>${course.schedule}</span></div>
            <div><strong>Seats</strong><span>${course.seats} open</span></div>
            <div><strong>Version</strong><span>${course.version}</span></div>
          </div>
          <div class="course-catalog-tags">
            ${course.tags.map((tag) => `<span>${tag}</span>`).join('')}
          </div>
          <div class="course-catalog-actions">
            <button type="button" class="secondary-button selected">Add</button>
            <button type="button" class="secondary-button">Replace</button>
            <button type="button" class="secondary-button">Different time</button>
          </div>
        </article>
      `,
    )
    .join('')
  const coverageCardsHtml = courseCatalogModel.coverageViews
    .map(
      (view) => `
        <article class="catalog-card">
          <div class="object-card-top">
            <h4>${view.subject}</h4>
            <span>${view.coverage}</span>
          </div>
          <p><strong>${view.enrollment}</strong> section usage</p>
          <p>${view.note}</p>
        </article>
      `,
    )
    .join('')

  return `
    <section class="domain-hero module-hero academics-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="academics-summary-grid">
      ${progressHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel academics-panel-block">
        <h3>Student decision support</h3>
        <ul class="policy-list compact-policy-list">${decisionHtml}</ul>
      </div>
      <div class="panel academics-panel-block">
        <h3>Planning signals</h3>
        ${planningSignalHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'academics-workspace-panel',
      eyebrow: 'Completion design',
      title: 'Configurable planning and progress models',
      contentHtml: `
        <div class="catalog-grid compact-catalog-grid">
          ${completionModelHtml}
        </div>
        <div class="info-grid module-grid">
          <div class="panel academics-panel-block">
            <h3>Progress behavior</h3>
            <ul class="policy-list compact-policy-list">${learnerProgressViewHtml}</ul>
          </div>
          <div class="panel academics-panel-block">
            <h3>Planning rules</h3>
            <ul class="policy-list compact-policy-list">${planningPolicyHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderRulesEngineSection({
      sectionClass: 'academics-workspace-panel',
      blockClass: 'academics-panel-block',
      moduleKey: 'academics',
      title: 'Reusable progress-resolution engine',
      context: 'Resolve student progress using the same ordered-rule approach, but aim it at requirement satisfaction, eligibility, and intervention triggers instead of pricing.',
    })}

    ${catalogMarketplaceHtml}

    <section class="panel academics-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Peer course visibility</p>
          <h3>Students ask: “Which classes are my friends taking?”</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <h3>Student use cases</h3>
          <ul class="policy-list compact-policy-list">${peerQuestionHtml}</ul>
        </div>
        <div class="panel academics-panel-block">
          <h3>Permission model</h3>
          <ul class="policy-list compact-policy-list">${peerTrustHtml}</ul>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${peerShareCardsHtml}
      </div>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <h3>Calendar overlay map</h3>
          <p>Weekly schedule overlays show where your classes and confirmed friend schedules align.</p>
          ${peerCalendarOverlayHtml}
        </div>
        <div class="panel academics-panel-block">
          <h3>Venn overlap map</h3>
          <p>Set overlap makes it easy to see which course combinations are shared before registration.</p>
          ${peerVennOverlayHtml}
        </div>
      </div>
      <div class="panel academics-panel-block peer-assistant-panel">
        <h3>AI answer in conversation</h3>
        ${friendAiHtml}
      </div>
    </section>

    <section class="panel academics-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Course catalog</p>
          <h3>Versioned, time-aware course options for the right student</h3>
        </div>
      </div>
      <div class="course-catalog-toolbar">
        <div class="course-catalog-search">
          <label>Search catalog</label>
          <input type="text" value="${user.academicProfile?.program || 'Nursing'} focus" aria-label="Search catalog" />
        </div>
        <div class="course-catalog-filters">
          ${periodPills}
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <h3>Eligible student list</h3>
          <div class="catalog-grid compact-catalog-grid">
            ${catalogCardsHtml}
          </div>
        </div>
        <div class="panel academics-panel-block">
          <h3>Catalog versioning</h3>
          <div class="catalog-grid compact-catalog-grid">
            ${catalogVersionHtml}
          </div>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <h3>Coverage &amp; capacity</h3>
          <div class="catalog-grid compact-catalog-grid">
            ${coverageCardsHtml}
          </div>
        </div>
        <div class="panel academics-panel-block">
          <h3>Student task patterns</h3>
          <ul class="policy-list compact-policy-list">
            <li>Replace a class at the same time or with a different instructor.</li>
            <li>Drop/add only if the replacement keeps the major sequence valid.</li>
            <li>Use a suggested list instead of exposing the entire catalog.</li>
            <li>Expose whole-catalog views only to deans, provosts, and schedulers.</li>
          </ul>
        </div>
      </div>
    </section>

    <section class="panel academics-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Catalog RAG assistant</p>
          <h3>Ask the catalog in a role and keep the answer grounded</h3>
        </div>
      </div>
      <div class="course-catalog-toolbar ai-catalog-toolbar">
        <div class="course-catalog-search">
          <label>Role lens</label>
          <select data-catalog-rag-role>
            ${catalogRoleOptionsHtml}
          </select>
        </div>
        <div class="course-catalog-search catalog-rag-query-shell">
          <label>Ask the catalog</label>
          <textarea data-catalog-rag-query rows="4" aria-label="Ask the catalog">${escapeHtml(catalogWorkbenchState.queryText)}</textarea>
        </div>
      </div>
      <div class="catalog-rag-prompt-row">
        ${catalogPromptButtonsHtml}
        <button type="button" class="primary-button" data-submit-catalog-query ${catalogQueryState.status === 'loading' ? 'disabled' : ''}>${catalogQueryState.status === 'loading' ? 'Searching Query…' : 'Search Query catalog'}</button>
        <button type="button" class="secondary-button" data-reset-catalog-rag="${user.id}">Reset query</button>
      </div>
      <p class="catalog-query-service-status ${catalogQueryState.status === 'error' ? 'is-error' : ''}" role="status">${escapeHtml(catalogEvidenceStatus)}</p>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <h3>${hasLiveCatalogResponse ? 'Query evidence' : 'Catalog guidance'}</h3>
          <p>${escapeHtml(catalogAnswerView.answer)}</p>
          <p>${escapeHtml(catalogAnswerView.recommendation)}</p>
          <div class="catalog-rag-meta">
            ${renderPillRow([
              catalogWorkbenchAnswer.roleProfile.label,
              hasLiveCatalogResponse ? 'Query REST retrieval' : catalogWorkbenchAnswer.roleProfile.audience,
              `${catalogAnswerView.matchedCourses.length} course match${catalogAnswerView.matchedCourses.length === 1 ? '' : 'es'}`,
              `${catalogAnswerView.ruleMatches.length} ${hasLiveCatalogResponse ? 'terms matched' : 'rules cited'}`,
            ])}
          </div>
          <ul class="policy-list compact-policy-list">${renderListItems(catalogAnswerView.ruleMatches)}</ul>
        </div>
        <div class="panel academics-panel-block">
          <h3>${hasLiveCatalogResponse ? 'Query citations' : 'Demo citations'}</h3>
          <div class="catalog-grid compact-catalog-grid">
            ${catalogRagCitationCardsHtml}
          </div>
        </div>
      </div>
    </section>

    <section class="panel academics-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Schedule planner</p>
          <h3>Generate three attempts against the registration rules</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <h3>Schedule parameters</h3>
          <p>Use the current student schedule preferences as hard constraints, then let the rules engine rank the three attempts.</p>
          ${renderSchedulePreferenceEditor(user)}
        </div>
        <div class="panel academics-panel-block">
          <h3>Draft Schedule B edits</h3>
          <p>Adjust the fallback schedule and re-check how the selection shifts.</p>
          ${renderScheduleBEditEditor(user)}
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <h3>Registration rules in force</h3>
          <ul class="policy-list compact-policy-list">${renderListItems(catalogSchedulePlanner.registrationRules)}</ul>
        </div>
        <div class="panel academics-panel-block">
          <h3>Planner summary</h3>
          <p>${catalogSchedulePlanner.summary}</p>
          ${catalogSchedulePlanner.scheduleDecision ? `<ul class="policy-list compact-policy-list">${renderListItems(catalogSchedulePlanner.scheduleDecision.explanation)}</ul>` : ''}
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${catalogScheduleAttemptsHtml}
      </div>
    </section>

    <section class="panel academics-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Catalog architecture</p>
          <h3>Searchable, expandable, and version-safe course supply</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <h3>Search and section facets</h3>
          ${catalogFacetHtml}
          ${catalogAttributeHtml}
        </div>
        <div class="panel academics-panel-block">
          <h3>Versioning principles</h3>
          <ul class="policy-list compact-policy-list">${versioningHtml}</ul>
        </div>
      </div>
      <div class="panel academics-panel-block">
        <h3>Catalog behavior signals</h3>
        <ul class="policy-list compact-policy-list">${catalogSignalHtml}</ul>
      </div>
    </section>

    <section class="panel academics-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Advising model</p>
          <h3>Advisor-led and self-service planning</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <h3>Advising channels</h3>
          <p>${item.advisingContext.emphasis}</p>
          ${advisingModes}
          ${advisingChannels}
        </div>
        <div class="panel academics-panel-block">
          <h3>Advising queue</h3>
          <ul class="policy-list compact-policy-list">${advisingQueueHtml}</ul>
        </div>
      </div>
      <section class="academics-summary-grid">
        ${advisingWorkflowSummaryHtml}
      </section>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <h3>Advising workflow signals</h3>
          ${advisingWorkflowSignalHtml}
        </div>
        <div class="panel academics-panel-block">
          <h3>Author in plain English</h3>
          <ul class="policy-list compact-policy-list">${advisingAuthoringPromptHtml}</ul>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <h3>What AI should infer</h3>
          <ul class="policy-list compact-policy-list">${advisingAiInferenceHtml}</ul>
        </div>
        <div class="panel academics-panel-block">
          <h3>Branch logic</h3>
          <ul class="policy-list compact-policy-list">${advisingBranchHtml}</ul>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${advisingWorkflowStepHtml}
      </div>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <h3>Session artifacts</h3>
          <ul class="policy-list compact-policy-list">${advisingSessionArtifactHtml}</ul>
        </div>
        <div class="panel academics-panel-block">
          <h3>Follow-up timing</h3>
          <ul class="policy-list compact-policy-list">${advisingFollowupTimerHtml}</ul>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <h3>Execution history preview</h3>
          <div class="catalog-grid compact-catalog-grid">
            ${advisingExecutionHistoryHtml}
          </div>
        </div>
        <div class="panel academics-panel-block">
          <h3>Common workflow outcomes</h3>
          <div class="catalog-grid compact-catalog-grid">
            ${advisingWorkflowScenarioHtml}
          </div>
        </div>
      </div>
    </section>

    <section class="panel academics-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Instructional supply</p>
          <h3>Dynamic schedules, rooms, and section fit</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <p>${item.schedulingContext.emphasis}</p>
          <ul class="policy-list compact-policy-list">${scheduleViewHtml}</ul>
        </div>
        <div class="panel academics-panel-block">
          <h3>Rules engine before seat assignment</h3>
          <ul class="policy-list compact-policy-list">${rulesEngineHtml}</ul>
        </div>
      </div>
      <div class="panel academics-panel-block">
        <h3>Supported class structures</h3>
        <div class="schedule-grid compact-schedule-grid">
          ${classTypeHtml}
        </div>
      </div>
    </section>

    <section class="panel academics-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Educator support</p>
          <h3>Teaching and student communication tools</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel academics-panel-block">
          <h3>Faculty assistance</h3>
          <p>${item.educatorContext.emphasis}</p>
          <ul class="policy-list compact-policy-list">${educatorToolHtml}</ul>
        </div>
        <div class="panel academics-panel-block">
          <h3>AI and self-service</h3>
          ${aiChannels}
          <ul class="policy-list compact-policy-list">${aiInteractionModel.capabilities.map((capability) => `<li>${capability}</li>`).join('')}</ul>
        </div>
      </div>
    </section>

    ${renderModuleProjectSection({
      sectionClass: 'academics-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power the catalog, advising, and classroom experience',
    })}

    <section class="panel academics-workspace-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Points of view</p>
          <h3>Planning and advising questions</h3>
        </div>
      </div>
      <div class="pov-grid compact-pov-grid">
        ${renderPointOfViewCards(item.pointOfViews)}
      </div>
    </section>
  `
}

const renderProgramsWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const summaryHtml = renderMetricCards(programsWorkspaceModel.portfolioSummary, 'programs-summary-card', 'programs-summary-label')
  const templateSummaryHtml = renderMetricCards(programsWorkspaceModel.templateSummary, 'programs-summary-card', 'programs-summary-label')
  const governanceModeHtml = renderPillRow(programsWorkspaceModel.governanceModes)
  const portfolioSignalHtml = renderPillRow(programsWorkspaceModel.portfolioSignals)
  const completionFrameworkHtml = renderPillRow(programsWorkspaceModel.completionFrameworks)
  const queueHtml = renderListItems(programsWorkspaceModel.governanceQueues)
  const completionGovernanceHtml = renderListItems(programsWorkspaceModel.completionGovernance)
  const templateBuildingBlockHtml = programsWorkspaceModel.templateBuildingBlocks
    .map(
      (block) => `
        <article class="catalog-card">
          <h4>${block.label}</h4>
          <p>${block.description}</p>
        </article>
      `,
    )
    .join('')
  const templateRuleSetHtml = renderListItems(programsWorkspaceModel.templateRuleSets)
  const requirementExampleHtml = renderListItems(programsWorkspaceModel.requirementGroupExamples)
  const accreditationHtml = renderListItems(programsWorkspaceModel.accreditationControls)
  const classTypeHtml = renderClassTypeCards()
  const scheduleConstraintHtml = renderListItems(schedulingModel.schedulingConstraints)
  const scheduleViewHtml = renderListItems(courseCatalogModel.scheduleViews)
  const versioningHtml = renderListItems(courseCatalogModel.versioningPrinciples)
  const educatorCapabilityHtml = renderListItems(educatorSupportModel.capabilities)
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'Provost, Academic Advisor',
  })

  return `
    <section class="domain-hero module-hero programs-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="programs-summary-grid">
      ${summaryHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel programs-panel-block">
        <h3>Program governance modes</h3>
        <p>${item.educatorContext.emphasis}</p>
        ${governanceModeHtml}
      </div>
      <div class="panel programs-panel-block">
        <h3>Portfolio and quality signals</h3>
        ${portfolioSignalHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'programs-workspace-panel',
      eyebrow: 'Portfolio governance',
      title: 'Curriculum, accreditation, and intervention queue',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel programs-panel-block">
            <h3>Governance queue</h3>
            <ul class="policy-list compact-policy-list">${queueHtml}</ul>
          </div>
          <div class="panel programs-panel-block">
            <h3>Completion frameworks</h3>
            ${completionFrameworkHtml}
            <ul class="policy-list compact-policy-list">${completionGovernanceHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'programs-workspace-panel',
      eyebrow: 'Program templates',
      title: 'Configure requirement groups, evidence, and completion rules',
      contentHtml: `
        <section class="programs-summary-grid">
          ${templateSummaryHtml}
        </section>
        <div class="catalog-grid compact-catalog-grid">
          ${templateBuildingBlockHtml}
        </div>
        <div class="info-grid module-grid">
          <div class="panel programs-panel-block">
            <h3>Rule behavior</h3>
            <ul class="policy-list compact-policy-list">${templateRuleSetHtml}</ul>
          </div>
          <div class="panel programs-panel-block">
            <h3>Requirement examples</h3>
            <ul class="policy-list compact-policy-list">${requirementExampleHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderRulesEngineSection({
      sectionClass: 'programs-workspace-panel',
      blockClass: 'programs-panel-block',
      moduleKey: 'programs',
      title: 'Reusable template rule engine',
      context: 'Program templates should compile into executable rule sets so records, advising, and registration all resolve the same completion logic from one source.',
    })}

    ${renderWorkspaceSection({
      sectionClass: 'programs-workspace-panel',
      eyebrow: 'Academic structure',
      title: 'Sequencing, scheduling fit, and catalog discipline',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel programs-panel-block">
            <h3>Scheduling constraints</h3>
            <p>${item.schedulingContext.emphasis}</p>
            <ul class="policy-list compact-policy-list">${scheduleConstraintHtml}</ul>
          </div>
          <div class="panel programs-panel-block">
            <h3>Version-safe publishing</h3>
            <ul class="policy-list compact-policy-list">${versioningHtml}</ul>
          </div>
        </div>
        <div class="panel programs-panel-block">
          <h3>Supported class structures</h3>
          <div class="schedule-grid compact-schedule-grid">
            ${classTypeHtml}
          </div>
          <ul class="policy-list compact-policy-list">${scheduleViewHtml}</ul>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'programs-workspace-panel',
      eyebrow: 'Quality and evidence',
      title: 'Accreditation, pedagogy, and learning outcomes',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel programs-panel-block">
            <h3>Accreditation controls</h3>
            <ul class="policy-list compact-policy-list">${accreditationHtml}</ul>
          </div>
          <div class="panel programs-panel-block">
            <h3>Educator support</h3>
            <ul class="policy-list compact-policy-list">${educatorCapabilityHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'programs-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power curriculum, evidence, and program governance',
    })}

    ${renderPointOfViewSection({
      sectionClass: 'programs-workspace-panel',
      title: 'Program owner and advisor questions',
      pointOfViews: item.pointOfViews,
    })}
  `
}

const renderPeopleWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const summaryHtml = renderMetricCards(peopleWorkspaceModel.peopleSummary, 'people-summary-card', 'people-summary-label')
  const adminModeHtml = renderPillRow(peopleWorkspaceModel.adminModes)
  const assignmentSignalHtml = renderPillRow(peopleWorkspaceModel.assignmentSignals)
  const queueHtml = renderListItems(peopleWorkspaceModel.workQueues)
  const controlHtml = renderListItems(peopleWorkspaceModel.controlPoints)
  const roleListHtml = Object.entries(roleProfiles)
    .map(([role, profile]) => `<span class="role-pill role-${role}">${profile.label}</span>`)
    .join('')
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'Academic Advisor, Registrar, Provost',
  })

  return `
    <section class="domain-hero module-hero people-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="people-summary-grid">
      ${summaryHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel people-panel-block">
        <h3>Administrative modes</h3>
        ${adminModeHtml}
      </div>
      <div class="panel people-panel-block">
        <h3>Assignment and governance signals</h3>
        ${assignmentSignalHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'people-workspace-panel',
      eyebrow: 'Role model',
      title: 'Roles, affiliations, and visible identity contexts',
      contentHtml: `
        <div class="panel people-panel-block">
          <div class="award-pill-row">${roleListHtml}</div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'people-workspace-panel',
      eyebrow: 'Organization topology',
      title: 'Person-to-organization relationships and inheritance',
      contentHtml: `
        <p class="topology-summary">${organizationTopology.summary}</p>
        <div class="topology-grid">
          <div class="topology-tree-wrap">
            <ul class="topology-tree">
              ${renderTopologyTree(organizationTopology.hierarchy)}
            </ul>
          </div>
          <div class="relationship-grid compact-relationship-grid">
            ${renderRelationshipModes()}
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'people-workspace-panel',
      eyebrow: 'Administrative queue',
      title: 'Assignments, conflicts, and access reviews',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel people-panel-block">
            <h3>Current work queue</h3>
            <ul class="policy-list compact-policy-list">${queueHtml}</ul>
          </div>
          <div class="panel people-panel-block">
            <h3>Control points</h3>
            <ul class="policy-list compact-policy-list">${controlHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'people-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power role assignment and identity governance',
    })}

    ${renderPointOfViewSection({
      sectionClass: 'people-workspace-panel',
      title: 'Identity and role-governance questions',
      pointOfViews: item.pointOfViews,
    })}
  `
}

const renderOperationsWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)

  const summaryHtml = renderMetricCards(operationsWorkspaceModel.operationsSummary, 'operations-summary-card', 'operations-summary-label')
  const operatingModeHtml = renderPillRow(operationsWorkspaceModel.operatingModes)
  const constraintSignalHtml = renderPillRow(operationsWorkspaceModel.constraintSignals)
  const queueHtml = renderListItems(operationsWorkspaceModel.workQueues)
  const controlHtml = renderListItems(operationsWorkspaceModel.serviceControls)
  const scheduleConstraintHtml = renderListItems(schedulingModel.schedulingConstraints)
  const scheduleLocationHtml = renderPillRow(schedulingModel.locationTypes)
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'Registrar, Resident Advisor',
  })

  return `
    <section class="domain-hero module-hero operations-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="operations-summary-grid">
      ${summaryHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel operations-panel-block">
        <h3>Operating modes</h3>
        <p>${item.operationsContext.emphasis}</p>
        ${operatingModeHtml}
      </div>
      <div class="panel operations-panel-block">
        <h3>Constraint and service signals</h3>
        ${constraintSignalHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'operations-workspace-panel',
      eyebrow: 'Work management',
      title: 'Scheduling, facilities, and service queue',
      contentHtml: `
        <div class="panel operations-panel-block">
          <ul class="policy-list compact-policy-list">${queueHtml}</ul>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'operations-workspace-panel',
      eyebrow: 'Scheduling and space',
      title: 'Space, calendar, and delivery constraints',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel operations-panel-block">
            <h3>Scheduling constraints</h3>
            <ul class="policy-list compact-policy-list">${scheduleConstraintHtml}</ul>
          </div>
          <div class="panel operations-panel-block">
            <h3>Operational footprint</h3>
            ${scheduleLocationHtml}
            <ul class="policy-list compact-policy-list">${schedulingModel.calendarDimensions.map((dimension) => `<li>${dimension}</li>`).join('')}</ul>
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'operations-workspace-panel',
      eyebrow: 'Execution controls',
      title: 'Ownership, escalation, and budget-aware service delivery',
      contentHtml: `
        <div class="panel operations-panel-block">
          <ul class="policy-list compact-policy-list">${controlHtml}</ul>
        </div>
      `,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'operations-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power scheduling, facilities, and operational coordination',
    })}

    ${renderPointOfViewSection({
      sectionClass: 'operations-workspace-panel',
      title: 'Operations and service questions',
      pointOfViews: item.pointOfViews,
    })}
  `
}

const renderSupportWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const summaryHtml = renderMetricCards(supportWorkspaceModel.intakeSummary, 'support-summary-card', 'support-summary-label')
  const modeHtml = renderPillRow(supportWorkspaceModel.intakeModes)
  const signalHtml = renderPillRow(supportWorkspaceModel.routingSignals)
  const queueHtml = renderListItems(supportWorkspaceModel.supportQueues)
  const continuityHtml = renderListItems(supportWorkspaceModel.continuityControls)
  const channelHtml = renderPillRow(advisingModel.channels)
  const aiBehaviorHtml = renderListItems(aiInteractionModel.capabilities)
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'Returning Student, School Nurse, Resident Advisor',
  })

  return `
    <section class="domain-hero module-hero support-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="support-summary-grid">
      ${summaryHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel support-panel-block">
        <h3>Intake and handoff modes</h3>
        <p>${item.advisingContext.emphasis}</p>
        ${modeHtml}
      </div>
      <div class="panel support-panel-block">
        <h3>Routing and continuity signals</h3>
        ${signalHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'support-workspace-panel',
      eyebrow: 'Case flow',
      title: 'Triage, specialist routing, and follow-up queue',
      contentHtml: `
        <div class="panel support-panel-block">
          <ul class="policy-list compact-policy-list">${queueHtml}</ul>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'support-workspace-panel',
      eyebrow: 'Conversation stack',
      title: 'Channel coverage, memory, and guided help',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel support-panel-block">
            <h3>Supported channels</h3>
            ${channelHtml}
          </div>
          <div class="panel support-panel-block">
            <h3>AI behaviors</h3>
            <ul class="policy-list compact-policy-list">${aiBehaviorHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'support-workspace-panel',
      eyebrow: 'Knowledge and continuity',
      title: 'Institutional memory across sessions and teams',
      contentHtml: `
        <div class="panel support-panel-block">
          <ul class="policy-list compact-policy-list">${continuityHtml}</ul>
        </div>
      `,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'support-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power support intake, knowledge, and orchestration',
    })}

    ${renderPointOfViewSection({
      sectionClass: 'support-workspace-panel',
      title: 'Student and care-team questions',
      pointOfViews: item.pointOfViews,
    })}
  `
}

const renderStudentHealthWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const careSummaryHtml = renderMetricCards(studentHealthWorkspaceModel.careSummary, 'health-summary-card', 'health-summary-label')
  const queueHtml = renderListItems(studentHealthWorkspaceModel.careQueues)
  const signalHtml = renderPillRow(studentHealthWorkspaceModel.careSignals)
  const modeHtml = renderPillRow(studentHealthWorkspaceModel.visitModes)
  const privacyHtml = renderListItems(studentHealthWorkspaceModel.privacyControls)
  const frameworkHtml = renderPillRow(privacyComplianceModel.frameworks.map((framework) => framework.label))
  const advisingChannelHtml = renderPillRow(advisingModel.channels)
  const aiBehaviorHtml = renderListItems(aiInteractionModel.capabilities)
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'Returning Student, School Nurse',
  })

  return `
    <section class="domain-hero module-hero health-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="health-summary-grid">
      ${careSummaryHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel health-panel-block">
        <h3>Care delivery modes</h3>
        <p>${item.advisingContext.emphasis}</p>
        ${modeHtml}
      </div>
      <div class="panel health-panel-block">
        <h3>Risk and continuity signals</h3>
        ${signalHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'health-workspace-panel',
      eyebrow: 'Clinical operations',
      title: 'Triage and follow-up queue',
      contentHtml: `
        <div class="panel health-panel-block">
          <p>${item.operationsContext.emphasis}</p>
          <ul class="policy-list compact-policy-list">${queueHtml}</ul>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'health-workspace-panel',
      eyebrow: 'Protected records',
      title: 'HIPAA, FERPA, and privacy handling',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel health-panel-block">
            <h3>Applicable frameworks</h3>
            ${frameworkHtml}
            <p>${privacyComplianceModel.summary}</p>
          </div>
          <div class="panel health-panel-block">
            <h3>Privacy controls</h3>
            <ul class="policy-list compact-policy-list">${privacyHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'health-workspace-panel',
      eyebrow: 'AI and outreach',
      title: 'Guided support without overexposure',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel health-panel-block">
            <h3>Allowed channels</h3>
            ${advisingChannelHtml}
          </div>
          <div class="panel health-panel-block">
            <h3>AI behaviors</h3>
            <ul class="policy-list compact-policy-list">${aiBehaviorHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'health-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power protected outreach and care coordination',
    })}

    ${renderPointOfViewSection({
      sectionClass: 'health-workspace-panel',
      title: 'Student and clinical questions',
      pointOfViews: item.pointOfViews,
    })}
  `
}

const renderSafetyWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const summaryHtml = renderMetricCards(safetyWorkspaceModel.responseSummary, 'safety-summary-card', 'safety-summary-label')
  const queueHtml = renderListItems(safetyWorkspaceModel.incidentQueues)
  const modeHtml = renderPillRow(safetyWorkspaceModel.responseModes)
  const signalHtml = renderPillRow(safetyWorkspaceModel.safetySignals)
  const privacyHtml = renderListItems(safetyWorkspaceModel.privacyControls)
  const frameworkHtml = renderPillRow(privacyComplianceModel.frameworks.map((framework) => framework.label))
  const integrationHtml = renderPillRow(['Badge systems', 'Door access', 'Residence systems', 'Student Health', 'Facilities', 'Mass notifications'])
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'School Nurse, Resident Advisor, Registrar',
  })
  const assistantConversation = [
    { speaker: 'AI assistant', text: 'A suspicious package near the Student Union requires containment and a campus-wide notification check. I’ve already mapped the likely notification audience and dispatch owner.' },
    { speaker: 'Operator', text: 'Confirm the nearby building exits and tell me who needs the alert.' },
    { speaker: 'AI assistant', text: 'Alert the union staff, nearby residence staff, and campus police. Prepare a message for affected students and the building manager, then route to issue review.' },
  ]
  const notificationCards = [
    { label: 'Security alert', detail: 'Hillman Library door access anomaly • Sent to desk staff and patrol', time: '2 min ago' },
    { label: 'Dispatch update', detail: 'Campus police unit 4 assigned to suspicious package • ETA 6 min', time: '3 min ago' },
    { label: 'Comms ready', detail: 'Student union notification draft approved and queued for SMS + browser push', time: '5 min ago' },
  ]
  const issueAssistanceCards = [
    { title: 'Guided issue summary', action: 'Open case', note: 'Answer: what happened, who was notified, how the response is progressing' },
    { title: 'Notification assistance', action: 'Draft alert', note: 'Prepare building, staff, and student-facing messages with the right urgency' },
    { title: 'Disposition review', action: 'Escalate', note: 'Check risk, severity, and whether follow-up or leadership approval is required' },
  ]

  return `
    <section class="domain-hero module-hero safety-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="safety-summary-grid">
      ${summaryHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel safety-panel-block">
        <h3>AI-assisted incident response</h3>
        <div class="safety-assistant-chat">
          ${assistantConversation.map((message) => `
            <div class="safety-assistant-message ${message.speaker === 'AI assistant' ? 'assistant' : 'operator'}">
              <span>${message.speaker}</span>
              <p>${message.text}</p>
            </div>
          `).join('')}
        </div>
      </div>
      <div class="panel safety-panel-block">
        <h3>Transaction-ready notifications</h3>
        <div class="safety-notification-stack">
          ${notificationCards.map((card) => `
            <div class="safety-notification-card">
              <strong>${card.label}</strong>
              <p>${card.detail}</p>
              <small>${card.time}</small>
            </div>
          `).join('')}
        </div>
      </div>
    </section>

    <section class="info-grid module-grid">
      <div class="panel safety-panel-block">
        <h3>Issue assistance</h3>
        <div class="safety-issue-grid">
          ${issueAssistanceCards.map((card) => `
            <article class="safety-issue-card">
              <h4>${card.title}</h4>
              <p>${card.note}</p>
              <button type="button" class="secondary-button selected">${card.action}</button>
            </article>
          `).join('')}
        </div>
      </div>
      <div class="panel safety-panel-block">
        <h3>Response modes</h3>
        <p>${item.operationsContext.emphasis}</p>
        ${modeHtml}
      </div>
    </section>

    <section class="info-grid module-grid">
      <div class="panel safety-panel-block">
        <h3>Response signals</h3>
        ${signalHtml}
        ${workspaceSummaryHtml}
      </div>
      <div class="panel safety-panel-block">
        <h3>Case routing overview</h3>
        <ul class="policy-list compact-policy-list">${queueHtml}</ul>
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'safety-workspace-panel',
      eyebrow: 'Incident response',
      title: 'Dispatch and follow-up queue',
      contentHtml: `
        <div class="panel safety-panel-block">
          <ul class="policy-list compact-policy-list">${queueHtml}</ul>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'safety-workspace-panel',
      eyebrow: 'Controlled information sharing',
      title: 'Privacy and disclosure discipline',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel safety-panel-block">
            <h3>Applicable privacy posture</h3>
            <p>${privacyComplianceModel.summary}</p>
            ${frameworkHtml}
          </div>
          <div class="panel safety-panel-block">
            <h3>Control points</h3>
            <ul class="policy-list compact-policy-list">${privacyHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'safety-workspace-panel',
      eyebrow: 'Platform integrations',
      title: 'Access, facilities, and student support links',
      contentHtml: `
        ${integrationHtml}
        <p class="platform-summary">${integrationModel.summary}</p>
      `,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'safety-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power external safety and response coordination',
    })}

    ${renderPointOfViewSection({
      sectionClass: 'safety-workspace-panel',
      title: 'Safety and response questions',
      pointOfViews: item.pointOfViews,
    })}
  `
}

const renderDormWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const housingMatchStudioHtml = renderHousingMatchStudio({ escapeHtml })
  const housingArrivalStudioHtml = renderHousingArrivalStudio({ escapeHtml })
  const housingNotificationDesignerHtml = renderHousingNotificationDesigner({ escapeHtml })
  const summaryHtml = renderMetricCards(dormWorkspaceModel.housingSummary, 'dorm-summary-card', 'dorm-summary-label')
  const queueHtml = renderListItems(dormWorkspaceModel.housingQueues)
  const signalHtml = renderPillRow(dormWorkspaceModel.housingSignals)
  const modeHtml = renderPillRow(dormWorkspaceModel.housingModes)
  const serviceHtml = renderPillRow(dormWorkspaceModel.connectedServices)
  const advisingChannelHtml = renderPillRow(advisingModel.channels)
  const aiBehaviorHtml = renderListItems(aiInteractionModel.capabilities)
  const housingQuestionCardHtml = dormWorkspaceModel.housingQuestionCards
    .map(
      (card) => `
        <article class="pov-card">
          <div class="pov-card-top">
            <h4>${card.label}</h4>
            <span>${card.audience}</span>
          </div>
          <ul class="pov-list">
            ${card.prompts.map((prompt) => `<li>${prompt}</li>`).join('')}
          </ul>
        </article>
      `,
    )
    .join('')
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'Maintenance, Roommate Pairing, Floor/Neighbor Issues, Security, Lock Outs, Room Selection, Cost, Amenities, Location, Class Mix, Affiliation, Building Age, Reviews, Transportation, Room Size, Room Layout',
  })

  return `
    <section class="domain-hero module-hero dorm-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="dorm-summary-grid">
      ${summaryHtml}
    </section>

    ${housingMatchStudioHtml}

    ${housingArrivalStudioHtml}

    ${housingNotificationDesignerHtml}

    <section class="info-grid module-grid">
      <div class="panel dorm-panel-block">
        <h3>Housing modes</h3>
        <p>${item.advisingContext.emphasis}</p>
        ${modeHtml}
      </div>
      <div class="panel dorm-panel-block">
        <h3>Occupancy and support signals</h3>
        ${signalHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'dorm-workspace-panel',
      eyebrow: 'Housing operations',
      title: 'Assignments and resident queue',
      contentHtml: `
        <div class="panel dorm-panel-block">
          <p>${item.operationsContext.emphasis}</p>
          <ul class="policy-list compact-policy-list">${queueHtml}</ul>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'dorm-workspace-panel',
      eyebrow: 'Connected campus services',
      title: 'Residence life integration points',
      contentHtml: `
        ${serviceHtml}
        <p class="platform-summary">${integrationModel.summary}</p>
      `,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'dorm-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power room, map, and resident support workflows',
    })}

    ${renderWorkspaceSection({
      sectionClass: 'dorm-workspace-panel',
      eyebrow: 'Student and resident support',
      title: 'Self-service and guided follow-up',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel dorm-panel-block">
            <h3>Interaction channels</h3>
            ${advisingChannelHtml}
          </div>
          <div class="panel dorm-panel-block">
            <h3>AI behaviors</h3>
            <ul class="policy-list compact-policy-list">${aiBehaviorHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'dorm-workspace-panel',
      eyebrow: 'Points of view',
      title: 'Housing and residence questions',
      contentHtml: `
        <div class="pov-grid compact-pov-grid">
          ${housingQuestionCardHtml}
        </div>
      `,
    })}
  `
}

const renderFoodPlanWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const diningPlanStudioHtml = renderDiningPlanStudio({ escapeHtml })
  const diningOperationsStudioHtml = renderDiningOperationsStudio({ escapeHtml })
  const summaryHtml = renderMetricCards(foodPlanWorkspaceModel.mealSummary, 'food-summary-card', 'food-summary-label')
  const planHtml = renderPillRow(foodPlanWorkspaceModel.planTypes)
  const signalHtml = renderPillRow(foodPlanWorkspaceModel.serviceSignals)
  const queueHtml = renderListItems(foodPlanWorkspaceModel.serviceQueues)
  const serviceHtml = renderPillRow(foodPlanWorkspaceModel.connectedServices)
  const advisingChannelHtml = renderPillRow(advisingModel.channels)
  const aiBehaviorHtml = renderListItems(aiInteractionModel.capabilities)
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'New Student, Returning Student, Resident Advisor',
  })

  return `
    <section class="domain-hero module-hero food-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="food-summary-grid">
      ${summaryHtml}
    </section>

    ${diningPlanStudioHtml}

    ${diningOperationsStudioHtml}

    <section class="info-grid module-grid">
      <div class="panel food-panel-block">
        <h3>Meal-plan choices</h3>
        <p>${item.advisingContext.emphasis}</p>
        ${planHtml}
      </div>
      <div class="panel food-panel-block">
        <h3>Usage and service signals</h3>
        ${signalHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'food-workspace-panel',
      eyebrow: 'Dining operations',
      title: 'Plan and exception queue',
      contentHtml: `
        <div class="panel food-panel-block">
          <p>${item.operationsContext.emphasis}</p>
          <ul class="policy-list compact-policy-list">${queueHtml}</ul>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'food-workspace-panel',
      eyebrow: 'Connected campus services',
      title: 'Dining integration points',
      contentHtml: `
        ${serviceHtml}
        <p class="platform-summary">${integrationModel.summary}</p>
      `,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'food-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power dining support and campus integrations',
    })}

    ${renderWorkspaceSection({
      sectionClass: 'food-workspace-panel',
      eyebrow: 'Student support',
      title: 'Self-service and guided follow-up',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel food-panel-block">
            <h3>Interaction channels</h3>
            ${advisingChannelHtml}
          </div>
          <div class="panel food-panel-block">
            <h3>AI behaviors</h3>
            <ul class="policy-list compact-policy-list">${aiBehaviorHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderPointOfViewSection({
      sectionClass: 'food-workspace-panel',
      title: 'Dining and meal-plan questions',
      pointOfViews: item.pointOfViews,
    })}
  `
}

const renderStudentIdWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const summaryHtml = renderMetricCards(studentIdWorkspaceModel.identitySummary, 'id-summary-card', 'id-summary-label')
  const credentialHtml = renderPillRow(studentIdWorkspaceModel.credentialTypes)
  const signalHtml = renderPillRow(studentIdWorkspaceModel.entitlementSignals)
  const queueHtml = renderListItems(studentIdWorkspaceModel.supportQueues)
  const serviceHtml = renderPillRow(studentIdWorkspaceModel.connectedServices)
  const frameworkHtml = renderPillRow(privacyComplianceModel.frameworks.map((framework) => framework.label))
  const advisingChannelHtml = renderPillRow(advisingModel.channels)
  const aiBehaviorHtml = renderListItems(aiInteractionModel.capabilities)
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'New Student, Returning Student, Resident Advisor',
  })

  return `
    <section class="domain-hero module-hero id-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="id-summary-grid">
      ${summaryHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel id-panel-block">
        <h3>Credential types</h3>
        <p>${item.advisingContext.emphasis}</p>
        ${credentialHtml}
      </div>
      <div class="panel id-panel-block">
        <h3>Entitlement signals</h3>
        ${signalHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'id-workspace-panel',
      eyebrow: 'Identity operations',
      title: 'Provisioning and replacement queue',
      contentHtml: `
        <div class="panel id-panel-block">
          <p>${item.operationsContext.emphasis}</p>
          <ul class="policy-list compact-policy-list">${queueHtml}</ul>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'id-workspace-panel',
      eyebrow: 'Connected campus services',
      title: 'Identity integration points',
      contentHtml: `
        ${serviceHtml}
        <p class="platform-summary">${integrationModel.summary}</p>
      `,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'id-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power identity and external system coordination',
    })}

    ${renderWorkspaceSection({
      sectionClass: 'id-workspace-panel',
      eyebrow: 'Protected access',
      title: 'Identity, disclosure, and audit discipline',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel id-panel-block">
            <h3>Privacy posture</h3>
            <p>${privacyComplianceModel.summary}</p>
            ${frameworkHtml}
          </div>
          <div class="panel id-panel-block">
            <h3>AI and support channels</h3>
            ${advisingChannelHtml}
            <ul class="policy-list compact-policy-list">${aiBehaviorHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderPointOfViewSection({
      sectionClass: 'id-workspace-panel',
      title: 'Identity and access questions',
      pointOfViews: item.pointOfViews,
    })}
  `
}

const renderParkingWorkspace = (section, item, user) => {
  const activeRoles = getActiveRolesLabel(user)
  const summaryHtml = renderMetricCards(parkingWorkspaceModel.parkingSummary, 'parking-summary-card', 'parking-summary-label')
  const permitHtml = renderPillRow(parkingWorkspaceModel.permitTypes)
  const signalHtml = renderPillRow(parkingWorkspaceModel.parkingSignals)
  const queueHtml = renderListItems(parkingWorkspaceModel.parkingQueues)
  const serviceHtml = renderPillRow(parkingWorkspaceModel.connectedServices)
  const frameworkHtml = renderPillRow(privacyComplianceModel.frameworks.map((framework) => framework.label))
  const advisingChannelHtml = renderPillRow(advisingModel.channels)
  const aiBehaviorHtml = renderListItems(aiInteractionModel.capabilities)
  const workspaceSummaryHtml = renderSummaryList({
    activeRoles,
    surface: item.experience.surface,
    primaryPovs: 'New Student, Returning Student, Resident Advisor',
  })

  return `
    <section class="domain-hero module-hero parking-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${item.experience.intent}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="parking-summary-grid">
      ${summaryHtml}
    </section>

    <section class="info-grid module-grid">
      <div class="panel parking-panel-block">
        <h3>Permit types</h3>
        <p>${item.advisingContext.emphasis}</p>
        ${permitHtml}
      </div>
      <div class="panel parking-panel-block">
        <h3>Capacity and access signals</h3>
        ${signalHtml}
        ${workspaceSummaryHtml}
      </div>
    </section>

    ${renderWorkspaceSection({
      sectionClass: 'parking-workspace-panel',
      eyebrow: 'Parking operations',
      title: 'Permit and citation queue',
      contentHtml: `
        <div class="panel parking-panel-block">
          <p>${item.operationsContext.emphasis}</p>
          <ul class="policy-list compact-policy-list">${queueHtml}</ul>
        </div>
      `,
    })}

    ${renderWorkspaceSection({
      sectionClass: 'parking-workspace-panel',
      eyebrow: 'Connected campus services',
      title: 'Parking integration points',
      contentHtml: `
        ${serviceHtml}
        <p class="platform-summary">${integrationModel.summary}</p>
      `,
    })}

    ${renderModuleProjectSection({
      sectionClass: 'parking-workspace-panel',
      moduleId: item.id,
      title: 'Projects that can power transport, parking, and mobile access',
    })}

    ${renderWorkspaceSection({
      sectionClass: 'parking-workspace-panel',
      eyebrow: 'Protected handling',
      title: 'Identity, billing, and enforcement discipline',
      contentHtml: `
        <div class="info-grid module-grid">
          <div class="panel parking-panel-block">
            <h3>Privacy posture</h3>
            <p>${privacyComplianceModel.summary}</p>
            ${frameworkHtml}
          </div>
          <div class="panel parking-panel-block">
            <h3>AI and support channels</h3>
            ${advisingChannelHtml}
            <ul class="policy-list compact-policy-list">${aiBehaviorHtml}</ul>
          </div>
        </div>
      `,
    })}

    ${renderPointOfViewSection({
      sectionClass: 'parking-workspace-panel',
      title: 'Parking and access questions',
      pointOfViews: item.pointOfViews,
    })}
  `
}

const WORKSPACE_RENDERERS = {
  admissions: renderAdmissionsWorkspace,
  recruiting: renderRecruitingWorkspace,
  enrollment: renderEnrollmentWorkspace,
  registration: renderRegistrationWorkspace,
  finances: renderFinanceWorkspace,
  academics: renderAcademicsWorkspace,
  people: renderPeopleWorkspace,
  programs: renderProgramsWorkspace,
  operations: renderOperationsWorkspace,
  records: renderRecordsWorkspace,
  support: renderSupportWorkspace,
  'student-health': renderStudentHealthWorkspace,
  safety: renderSafetyWorkspace,
  dorms: renderDormWorkspace,
  'food-plans': renderFoodPlanWorkspace,
  'student-id': renderStudentIdWorkspace,
  parking: renderParkingWorkspace,
}

const getFinancialAidWorkPortalState = () => {
  try {
    const rawState = window.localStorage.getItem(STORAGE_KEYS.financialAidWorkPortal)
    if (!rawState) {
      return createIMBaselineInterview({
        studentId: 'stu-123',
        studentName: 'Avery Patel',
      }).saveState()
    }

    return JSON.parse(rawState)
  } catch (error) {
    return createIMBaselineInterview({
      studentId: 'stu-123',
      studentName: 'Avery Patel',
    }).saveState()
  }
}

const saveFinancialAidWorkPortalState = (state) => {
  window.localStorage.setItem(STORAGE_KEYS.financialAidWorkPortal, JSON.stringify(state))
}

const defaultStudentAidDiscoveryProfile = () => ({
  enrollment: 'full_time',
  program: 'engineering',
  gpa: '3.7',
  residency: 'in_state',
  incomeBand: 'low',
  firstGen: true,
  major: 'computer-science',
  campus: 'on_campus',
})

const studentAidOpportunityCatalog = [
  {
    id: 'pitt-foundation-scholarship',
    name: 'Pitt Foundation Scholarship',
    type: 'scholarship',
    value: 2500,
    deadline: '2026-10-31',
    eligibility: ['in_state', 'full_time', '3.0+'],
    requirements: ['Essay', 'Official transcript', 'Financial need statement'],
    criteria: { residency: ['in_state', 'out_of_state'], program: ['computer-science', 'engineering', 'business', 'health-sciences'], gpa: 3.0, incomeBand: ['low', 'moderate'] },
    autoApply: true,
  },
  {
    id: 'future-leaders-grant',
    name: 'Future Leaders Grant',
    type: 'grant',
    value: 4000,
    deadline: '2026-11-15',
    eligibility: ['first_gen', 'community_service'],
    requirements: ['Leadership essay', 'Service verification', 'FAFSA or FAFSA equivalent'],
    criteria: { residency: ['in_state', 'out_of_state'], program: ['engineering', 'business', 'education', 'public-policy'], gpa: 3.2, incomeBand: ['low', 'moderate'], firstGen: true },
    autoApply: false,
  },
  {
    id: 'stem-access-award',
    name: 'STEM Access Award',
    type: 'scholarship',
    value: 3200,
    deadline: '2026-09-30',
    eligibility: ['engineering', 'computer_science', 'gpa'],
    requirements: ['STEM resume', 'Recommendation letter', 'Demonstrated financial need'],
    criteria: { residency: ['in_state', 'out_of_state'], program: ['engineering', 'computer-science', 'data-science'], gpa: 3.4, incomeBand: ['low', 'moderate'] },
    autoApply: true,
  },
  {
    id: 'community-bridge-grant',
    name: 'Community Bridge Grant',
    type: 'grant',
    value: 1800,
    deadline: '2026-10-12',
    eligibility: ['commuter', 'work_student'],
    requirements: ['Role summary', 'Budget sheet', 'Enrollment verification'],
    criteria: { residency: ['in_state', 'regional'], program: ['business', 'education', 'liberal-arts'], gpa: 2.8, incomeBand: ['low', 'moderate', 'high'], campus: ['commuter', 'off_campus'] },
    autoApply: false,
  },
  {
    id: 'veterans-success-scholarship',
    name: 'Veterans Success Scholarship',
    type: 'scholarship',
    value: 6000,
    deadline: '2026-12-01',
    eligibility: ['military_affiliation'],
    requirements: ['Certificate of service', 'Academic progress report'],
    criteria: { residency: ['in_state', 'out_of_state'], program: ['all'], gpa: 2.5, incomeBand: ['low', 'moderate', 'high'] },
    autoApply: true,
  },
  {
    id: 'rural-innovation-bursary',
    name: 'Rural Innovation Bursary',
    type: 'grant',
    value: 2200,
    deadline: '2026-10-20',
    eligibility: ['rural_community'],
    requirements: ['Applicant statement', 'Community service detail', 'Enrollment status'],
    criteria: { residency: ['regional', 'in_state'], program: ['agriculture', 'engineering', 'community-health', 'education'], gpa: 2.9, incomeBand: ['low', 'moderate'], campus: ['on_campus', 'commuter'] },
    autoApply: false,
  },
]

const getStudentAidDiscoveryState = () => {
  try {
    const rawState = window.localStorage.getItem(STORAGE_KEYS.studentAidDiscovery)
    if (!rawState) {
      return {
        profile: defaultStudentAidDiscoveryProfile(),
        appliedIds: [],
      }
    }

    const parsed = JSON.parse(rawState)
    return {
      profile: { ...defaultStudentAidDiscoveryProfile(), ...(parsed.profile || {}) },
      appliedIds: Array.isArray(parsed.appliedIds) ? parsed.appliedIds : [],
    }
  } catch (error) {
    return {
      profile: defaultStudentAidDiscoveryProfile(),
      appliedIds: [],
    }
  }
}

const saveStudentAidDiscoveryState = (state) => {
  window.localStorage.setItem(STORAGE_KEYS.studentAidDiscovery, JSON.stringify(state))
}

const formatCurrency = (value) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(value)

const getStudentAidMatches = (profile) => {
  return studentAidOpportunityCatalog
    .map((opportunity) => {
      const criteria = opportunity.criteria
      const residencyMatch = criteria.residency.includes('all') || criteria.residency.includes(profile.residency)
      const programMatch = criteria.program.includes('all') || criteria.program.includes(profile.program)
      const gpaMatch = Number(profile.gpa) >= Number(criteria.gpa || 0)
      const incomeMatch = criteria.incomeBand ? criteria.incomeBand.includes(profile.incomeBand) : true
      const firstGenMatch = criteria.firstGen === undefined || profile.firstGen === criteria.firstGen
      const campusMatch = criteria.campus ? criteria.campus.includes(profile.campus) : true
      const isMatch = residencyMatch && programMatch && gpaMatch && incomeMatch && firstGenMatch && campusMatch

      const likelihood = Math.max(
        32,
        Math.min(
          97,
          Math.round(
            (Number(profile.gpa) >= 3.5 ? 24 : 12) +
              (profile.incomeBand === 'low' ? 22 : profile.incomeBand === 'moderate' ? 16 : 10) +
              (profile.firstGen ? 14 : 6) +
              (programMatch ? 16 : 0) +
              (residencyMatch ? 10 : 0),
          ),
        ),
      )

      return {
        ...opportunity,
        isMatch,
        likelihood,
        lastDay: opportunity.deadline,
        valueDisplay: formatCurrency(opportunity.value),
      }
    })
    .filter((opportunity) => opportunity.isMatch)
    .sort((a, b) => b.likelihood - a.likelihood)
}

const renderStudentAidDiscoveryPage = () => {
  const state = getStudentAidDiscoveryState()
  const profile = state.profile
  const matches = getStudentAidMatches(profile)
  const totalPotential = matches.reduce((sum, item) => sum + item.value, 0)
  const topMatch = matches[0]

  return `
    <section class="hero-panel aid-discovery-hero">
      <div class="hero-copy">
        <p class="eyebrow accent">Funding fit</p>
        <h3>Grant and scholarship finder</h3>
        <p>The AI interview reviews your current profile and surfaces every relevant scholarship, grant, and campus-supported funding option that matches your criteria.</p>
      </div>
      <div class="hero-stat-grid aid-discovery-stats">
        <div class="stat-box">
          <span>Matches</span>
          <strong>${matches.length}</strong>
        </div>
        <div class="stat-box">
          <span>Potential value</span>
          <strong>${formatCurrency(totalPotential)}</strong>
        </div>
        <div class="stat-box">
          <span>Top fit</span>
          <strong>${topMatch ? `${topMatch.likelihood}%` : '0%'}</strong>
        </div>
      </div>
    </section>

    <section class="info-grid module-grid">
      <form id="student-aid-discovery-form" class="panel aid-discovery-form">
        <div class="section-heading">
          <div>
            <p class="eyebrow">AI interview</p>
            <h3>Tell us about your student profile</h3>
          </div>
        </div>

        <div class="aid-discovery-grid">
          <label>
            <span>Enrollment status</span>
            <select name="enrollment">
              <option value="full_time" ${profile.enrollment === 'full_time' ? 'selected' : ''}>Full-time</option>
              <option value="part_time" ${profile.enrollment === 'part_time' ? 'selected' : ''}>Part-time</option>
            </select>
          </label>

          <label>
            <span>Program</span>
            <select name="program">
              <option value="engineering" ${profile.program === 'engineering' ? 'selected' : ''}>Engineering</option>
              <option value="computer-science" ${profile.program === 'computer-science' ? 'selected' : ''}>Computer science</option>
              <option value="business" ${profile.program === 'business' ? 'selected' : ''}>Business</option>
              <option value="education" ${profile.program === 'education' ? 'selected' : ''}>Education</option>
              <option value="liberal-arts" ${profile.program === 'liberal-arts' ? 'selected' : ''}>Liberal arts</option>
              <option value="health-sciences" ${profile.program === 'health-sciences' ? 'selected' : ''}>Health sciences</option>
            </select>
          </label>

          <label>
            <span>Current GPA</span>
            <select name="gpa">
              <option value="3.9" ${profile.gpa === '3.9' ? 'selected' : ''}>3.9+</option>
              <option value="3.7" ${profile.gpa === '3.7' ? 'selected' : ''}>3.7</option>
              <option value="3.4" ${profile.gpa === '3.4' ? 'selected' : ''}>3.4</option>
              <option value="3.0" ${profile.gpa === '3.0' ? 'selected' : ''}>3.0</option>
              <option value="2.8" ${profile.gpa === '2.8' ? 'selected' : ''}>2.8</option>
            </select>
          </label>

          <label>
            <span>Residency</span>
            <select name="residency">
              <option value="in_state" ${profile.residency === 'in_state' ? 'selected' : ''}>In-state</option>
              <option value="out_of_state" ${profile.residency === 'out_of_state' ? 'selected' : ''}>Out-of-state</option>
              <option value="regional" ${profile.residency === 'regional' ? 'selected' : ''}>Regional</option>
            </select>
          </label>

          <label>
            <span>Financial need</span>
            <select name="incomeBand">
              <option value="low" ${profile.incomeBand === 'low' ? 'selected' : ''}>Low income</option>
              <option value="moderate" ${profile.incomeBand === 'moderate' ? 'selected' : ''}>Moderate income</option>
              <option value="high" ${profile.incomeBand === 'high' ? 'selected' : ''}>Higher income</option>
            </select>
          </label>

          <label>
            <span>Campus living</span>
            <select name="campus">
              <option value="on_campus" ${profile.campus === 'on_campus' ? 'selected' : ''}>On campus</option>
              <option value="commuter" ${profile.campus === 'commuter' ? 'selected' : ''}>Commuter</option>
              <option value="off_campus" ${profile.campus === 'off_campus' ? 'selected' : ''}>Off campus</option>
            </select>
          </label>
        </div>

        <label class="toggle-row">
          <input type="checkbox" name="firstGen" ${profile.firstGen ? 'checked' : ''}>
          <span>I am a first-generation student</span>
        </label>

        <div class="workflow-template-row aid-discovery-actions">
          <button type="submit" class="secondary-button selected">Find funding</button>
          <button type="button" class="secondary-button" data-aid-reset="true">Reset profile</button>
        </div>
      </form>

      <div class="panel aid-discovery-summary">
        <div class="section-heading">
          <div>
            <p class="eyebrow">AI forecast</p>
            <h3>Best next action</h3>
          </div>
        </div>
        <p class="ai-summary-line"><strong>${topMatch ? topMatch.name : 'No exact matches yet'}</strong></p>
        <p>${topMatch ? `This is your strongest funding option with a ${topMatch.likelihood}% fit and a ${topMatch.autoApply ? 'one-click auto-apply path' : 'manual application path'}.` : 'Adjust your profile or answer a few more questions to surface scholarship matches.'}</p>
        <ul class="policy-list compact-policy-list">
          <li>${topMatch ? `Deadline: ${topMatch.deadline}` : 'No match deadline yet'}</li>
          <li>${topMatch ? `Value: ${topMatch.valueDisplay}` : 'No dollar estimate yet'}</li>
          <li>${topMatch ? (topMatch.autoApply ? 'Auto-apply available' : 'Manual follow-up required') : 'Application status pending'}</li>
        </ul>
      </div>
    </section>

    <section class="panel aid-discovery-results-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Search results</p>
          <h3>Available funding matches</h3>
        </div>
      </div>

      ${matches.length
        ? `<div class="aid-discovery-results-grid">
            ${matches
              .map(
                (opportunity) => `
                  <article class="aid-discovery-card">
                    <div class="aid-card-head">
                      <div>
                        <p class="eyebrow">${opportunity.type}</p>
                        <h4>${opportunity.name}</h4>
                      </div>
                      <span class="aid-likelihood">${opportunity.likelihood}% fit</span>
                    </div>
                    <div class="aid-card-values">
                      <strong>${opportunity.valueDisplay}</strong>
                      <span>Apply by ${opportunity.deadline}</span>
                    </div>
                    <p>${opportunity.autoApply ? 'Auto-application available with one click.' : 'Manual application required. Student must submit supporting materials.'}</p>
                    <div class="aid-card-meta">
                      <span>Criteria: ${opportunity.criteria.program.includes('all') ? 'Open to most programs' : opportunity.criteria.program.join(', ')}</span>
                      <span>Residency: ${opportunity.criteria.residency.join(', ')}</span>
                    </div>
                    <ul class="aid-requirements-list">
                      ${opportunity.requirements.map((requirement) => `<li>${requirement}</li>`).join('')}
                    </ul>
                    <button type="button" class="secondary-button ${state.appliedIds.includes(opportunity.id) ? 'selected' : ''}" data-aid-apply="${opportunity.id}" ${opportunity.autoApply ? '' : 'disabled'}>
                      ${state.appliedIds.includes(opportunity.id) ? 'Applied' : opportunity.autoApply ? 'Auto-apply' : 'Apply manually'}
                    </button>
                  </article>
                `,
              )
              .join('')}
          </div>`
        : `<div class="panel secondary-panel"><p>No funding options currently match this profile. Update the interview answers to broaden the search.</p></div>`}
    </section>
  `
}

const renderFinancialAidWorkPortal = () => {
  const interview = resumeIMBaselineInterview(getFinancialAidWorkPortalState())
  const currentStep = interview.steps[interview.currentStepIndex] || interview.steps[0]
  const completedFields = Object.keys(interview.answers)
  const remainingFields = interview.steps.filter((step) => !completedFields.includes(step.field) && !interview.skippedFields.includes(step.field))
  const stepTimeMap = {
    dependency_status: 3,
    household_income: 5,
    household_size: 3,
    residency: 4,
    enrollment_load: 3,
    program_cost: 5,
    estimated_family_contribution: 5,
    special_circumstances: 8,
    verification_status: 4,
    documents_needed: 6,
    aid_tracking_notes: 4,
  }

  const faqChecklist = [
    { label: 'Dependency status', status: completedFields.includes('dependency_status') ? 'done' : 'pending', note: 'Financial aid profile' },
    { label: 'Household income', status: completedFields.includes('household_income') ? 'done' : 'pending', note: 'Current aid year' },
    { label: 'Special circumstances', status: completedFields.includes('special_circumstances') ? 'done' : 'pending', note: 'Review required' },
    { label: 'Verification checklist', status: completedFields.includes('verification_status') ? 'done' : 'pending', note: 'Document routing' },
    { label: 'Signed forms', status: completedFields.includes('documents_needed') ? 'done' : 'pending', note: 'Ready for filing' },
  ]

  const faSteps = interview.steps.map((step, index) => {
    const status = interview.answers[step.field]
      ? 'done'
      : interview.skippedFields.includes(step.field)
        ? 'skipped'
        : index === interview.currentStepIndex
          ? 'current'
          : 'upcoming'

    return {
      ...step,
      status,
      estimateMinutes: stepTimeMap[step.field] || 4,
    }
  })

  const completedStepCount = faSteps.filter((step) => step.status === 'done').length
  const remainingStepCount = faSteps.filter((step) => step.status !== 'done').length

  const user = getActiveUser()
  const systemEmailConfig = getSystemEmailRuntimeConfig()
  const faProviderConfig = getFAProviderRuntimeConfig()
  const seimConfig = getSEIMRuntimeConfig()
  const k8sConfig = getKubernetesRuntimeConfig()
  const k8sSummary = getKubernetesStatusSummary({
    clusterName: k8sConfig.clusterName,
    namespace: k8sConfig.namespace,
    context: k8sConfig.context,
  })
  const portalState = getStudentPortalState(user.id)
  const decisionInbox = readSystemEmailInbox()
  const latestDecision = decisionInbox.length
    ? decisionInbox[0]
    : portalState.inboxMessages[0]
  const decisionSummary = latestDecision?.preview || latestDecision?.subject || 'No decision email processed yet.'
  const seimExport = exportSEIMEvent({
    taskName: 'financial-aid-ops-dashboard',
    status: 'running',
    severity: 'info',
    details: {
      mailbox: systemEmailConfig.mailbox,
      cluster: k8sConfig.clusterName,
      namespace: k8sConfig.namespace,
    },
  })
  const runningTasks = [
    {
      name: 'Federal aid sync',
      state: faProviderConfig.mode === 'live' ? 'Running' : 'Mock mode',
      owner: 'IT operations',
      nextRun: 'Every 60 minutes',
    },
    {
      name: 'System inbox polling',
      state: systemEmailConfig.mode === 'live' ? 'Running' : 'Monitoring disabled',
      owner: 'Institutional aid ops',
      nextRun: `${systemEmailConfig.pollingIntervalMinutes} minutes`,
    },
    {
      name: 'IM intake review',
      state: interview.completion.percent >= 100 ? 'Ready for review' : 'In progress',
      owner: 'Aid desk',
      nextRun: `${Math.max(0, 100 - interview.completion.percent)}% remaining`,
    },
    {
      name: 'Document verification',
      state: completedFields.includes('documents_needed') ? 'Queued for review' : 'Waiting on documents',
      owner: 'Records team',
      nextRun: 'Next check-in 30 min',
    },
    {
      name: 'Outbound SIEM export',
      state: seimExport.mode === 'live' ? 'Streaming' : 'Mock transport',
      owner: 'Security operations',
      nextRun: 'Every 5 minutes',
    },
    {
      name: 'Kubernetes workload status',
      state: `${k8sSummary.readyCount}/${k8sSummary.totalCount} ready`,
      owner: 'Platform engineering',
      nextRun: 'Continuous',
    },
  ]

  return `
    <section class="hero-panel fa-work-hero">
      <div class="hero-copy">
        <p class="eyebrow accent">IT operations</p>
        <h3>Financial aid operations dashboard</h3>
        <p>IT-facing operations view for aid setup, inbox monitoring, system configuration, review queues, and scheduled tasks. This dashboard is built for staff and operational owners rather than the student portal.</p>
      </div>
      <div class="hero-stat-grid fa-hero-stats">
        <div class="stat-box">
          <span>Setup progress</span>
          <strong>${interview.completion.percent}%</strong>
        </div>
        <div class="stat-box">
          <span>Running tasks</span>
          <strong>${runningTasks.length}</strong>
        </div>
        <div class="stat-box">
          <span>Est. time left</span>
          <strong>${remainingFields.reduce((sum, step) => sum + (stepTimeMap[step.field] || 4), 0)} min</strong>
        </div>
      </div>
    </section>

    <section class="info-grid module-grid">
      <div class="panel fa-work-panel">
        <div class="section-heading">
          <div>
            <p class="eyebrow">Current task</p>
            <h3>Institutional Methodology intake</h3>
          </div>
        </div>
        <p><strong>${currentStep ? currentStep.prompt : 'All IM steps are complete.'}</strong></p>
        <p>${currentStep ? currentStep.followUp : 'The baseline interview has been completed and can be reviewed with the campus aid team.'}</p>
        <div class="fa-step-progress">
          <div class="fa-progress-bar">
            <span style="width: ${interview.completion.percent}%"></span>
          </div>
          <small>${completedStepCount} complete · ${remainingStepCount} remaining</small>
        </div>
        <div class="award-pill-row fa-inline-pills">
          <span class="payment-pill">IM baseline</span>
          <span class="payment-pill">Document review</span>
          <span class="payment-pill">Aid packaging</span>
        </div>
      </div>

      <div class="panel fa-work-panel">
        <div class="section-heading">
          <div>
            <p class="eyebrow">Checklist</p>
            <h3>Document tracking</h3>
          </div>
        </div>
        <ul class="fa-checklist">
          ${faqChecklist
            .map(
              (item) => `
                <li class="fa-checklist-item ${item.status === 'done' ? 'is-done' : ''}">
                  <span class="fa-checkmark">${item.status === 'done' ? '✓' : '•'}</span>
                  <div>
                    <strong>${item.label}</strong>
                    <small>${item.note}</small>
                  </div>
                </li>
              `,
            )
            .join('')}
        </ul>
      </div>

      <div class="panel fa-work-panel">
        <div class="section-heading">
          <div>
            <p class="eyebrow">System inbox</p>
            <h3>Decision mailbox</h3>
          </div>
        </div>
        <p><strong>Configured account:</strong> ${systemEmailConfig.mailbox}</p>
        <p><strong>Mode:</strong> ${systemEmailConfig.mode}</p>
        <p>${decisionSummary}</p>
        <div class="workflow-template-row fa-work-actions">
          <button type="button" class="secondary-button selected" data-fa-email-action="process">Process inbox</button>
        </div>
      </div>
    </section>

    <section class="panel fa-work-panel fa-wizard-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Dashboard</p>
          <h3>Running tasks</h3>
        </div>
      </div>

      <div class="fa-step-list">
        ${runningTasks
          .map(
            (task) => `
              <div class="fa-step-row is-current">
                <div class="fa-step-marker">•</div>
                <div class="fa-step-body">
                  <div class="fa-step-head">
                    <strong>${task.name}</strong>
                    <span>${task.state}</span>
                  </div>
                  <p>Owner: ${task.owner}</p>
                  <div class="fa-step-meta">
                    <span>Next run: ${task.nextRun}</span>
                  </div>
                </div>
              </div>
            `,
          )
          .join('')}
      </div>
    </section>

    <section class="info-grid module-grid">
      <div class="panel fa-work-panel">
        <div class="section-heading">
          <div>
            <p class="eyebrow">Configuration</p>
            <h3>System settings</h3>
          </div>
        </div>
        <dl class="summary-list">
          <div>
            <dt>Internal email account</dt>
            <dd>${systemEmailConfig.mailbox}</dd>
          </div>
          <div>
            <dt>Email polling</dt>
            <dd>${systemEmailConfig.pollingIntervalMinutes} minutes</dd>
          </div>
          <div>
            <dt>FA provider endpoint</dt>
            <dd>${faProviderConfig.endpoint || 'Not configured'}</dd>
          </div>
          <div>
            <dt>Provider mode</dt>
            <dd>${faProviderConfig.mode}</dd>
          </div>
          <div>
            <dt>Scheduler cadence</dt>
            <dd>${buildInstitutionalAidSchedulerPlan({ studentId: user.id }).cadence}</dd>
          </div>
          <div>
            <dt>SIEM export</dt>
            <dd>${seimConfig.endpoint}</dd>
          </div>
          <div>
            <dt>Kubernetes cluster</dt>
            <dd>${k8sConfig.kubeConfig}</dd>
          </div>
        </dl>
      </div>

      <div class="panel fa-work-panel">
        <div class="section-heading">
          <div>
            <p class="eyebrow">Operational status</p>
            <h3>Latest task health</h3>
          </div>
        </div>
        <ul class="policy-list compact-policy-list">
          <li>Success path: ${systemEmailConfig.mode === 'live' ? 'Monitoring active' : 'Mocked until configuration is set'}</li>
          <li>Provider feed: ${faProviderConfig.enabled ? 'Enabled and ready' : 'Disabled in configuration'}</li>
          <li>Decision queue: ${decisionInbox.length ? `${decisionInbox.length} messages available` : 'No new decisions yet'}</li>
          <li>IM intake: ${interview.completion.percent >= 100 ? 'Complete and ready for sign-off' : 'Awaiting further input'}</li>
          <li>SIEM export: ${seimExport.exported ? 'Outbound event queued' : 'No outbound export configured'}</li>
          <li>Kubernetes: ${k8sSummary.status === 'stable' ? 'All workloads ready' : 'Watchlist active'} (${k8sSummary.readyCount}/${k8sSummary.totalCount} ready)</li>
        </ul>
      </div>
    </section>

    <section class="panel fa-work-panel fa-wizard-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Wizard steps</p>
          <h3>Progress by step</h3>
        </div>
      </div>

      <div class="fa-step-list">
        ${faSteps
          .map(
            (step, index) => `
              <div class="fa-step-row ${step.status === 'done' ? 'is-done' : step.status === 'current' ? 'is-current' : ''}">
                <div class="fa-step-marker">${step.status === 'done' ? '✓' : step.status === 'current' ? '→' : step.status === 'skipped' ? '–' : index + 1}</div>
                <div class="fa-step-body">
                  <div class="fa-step-head">
                    <strong>${step.field.replace(/_/g, ' ')}</strong>
                    <span>${step.status === 'done' ? 'Completed' : step.status === 'current' ? 'In progress' : step.status === 'skipped' ? 'Skipped' : 'Pending'}</span>
                  </div>
                  <p>${step.prompt}</p>
                  <div class="fa-step-meta">
                    <span>${step.estimateMinutes} min</span>
                    <span>${step.status === 'done' ? 'answered' : step.status === 'skipped' ? 'deferred' : 'next up'}</span>
                  </div>
                </div>
              </div>
            `,
          )
          .join('')}
      </div>

      <div class="workflow-template-row fa-work-actions">
        <button type="button" class="secondary-button" data-fa-work-action="back">Go back</button>
        <button type="button" class="secondary-button" data-fa-work-action="skip">Skip step</button>
        <button type="button" class="secondary-button selected" data-fa-work-action="save">Save & resume</button>
      </div>
    </section>
  `
}

const renderOverview = () => {
  const user = getActiveUser()
  const roadmapHtml = projectRoadmap
    .map(
      (item) => `
        <article class="roadmap-card">
          <div class="roadmap-meta roadmap-${item.status.toLowerCase().replace(/\s+/g, '-')}">${item.status}</div>
          <h3>${item.title}</h3>
          <p>${item.summary}</p>
        </article>
      `,
    )
    .join('')

  const modulePackageHtml = modulePackageRegistry
    .map(
      (modulePackage) => `
        <article class="concept-card">
          <h4>${modulePackage.title}</h4>
          <p><strong>${modulePackage.packageName}</strong></p>
          <p>${modulePackage.summary}</p>
          <p><strong>Scope</strong> ${modulePackage.scope}</p>
          <p><strong>Branding</strong> ${modulePackage.branding}</p>
          <p><strong>Replaceable</strong> ${modulePackage.replaceable ? 'Yes' : 'No'}</p>
          <p><strong>Depends on</strong> ${modulePackage.dependsOn.length ? modulePackage.dependsOn.join(', ') : 'None'}</p>
          <p><strong>Admin scope</strong> ${modulePackage.adminConfig.level}</p>
          <p><strong>Auto brand</strong> ${modulePackage.adminConfig.canAutoBrand ? 'Enabled' : 'Disabled'}</p>
          <p><strong>Reference site</strong> ${modulePackage.adminConfig.canCaptureReferenceSite ? 'Allowed' : 'Blocked'}</p>
          <p><strong>Overrides</strong> theme ${modulePackage.adminConfig.canOverrideTheme ? 'yes' : 'no'}, typography ${modulePackage.adminConfig.canOverrideTypography ? 'yes' : 'no'}, logos ${modulePackage.adminConfig.canOverrideLogos ? 'yes' : 'no'}, colors ${modulePackage.adminConfig.canOverrideColorPalette ? 'yes' : 'no'}, motto ${modulePackage.adminConfig.canOverrideMotto ? 'yes' : 'no'}</p>
        </article>
      `,
    )
    .join('')

  const attachmentProblems = checkAttachments(modulePackageRegistry)
  const attachmentOrder = loadOrder(modulePackageRegistry)
  const attachmentRow = (modulePackage) => `<li><strong>${modulePackage.title}</strong> <span class="award-pill">${attachmentOrder.indexOf(modulePackage.packageName) + 1}</span>${modulePackage.dependsOn.length ? ` needs ${modulePackage.dependsOn.map((name) => name.replace('@highered/', '')).join(', ')}` : ''}</li>`
  const attachmentColumn = (scope, heading) => {
    const rows = modulePackageRegistry.filter((modulePackage) => modulePackage.scope === scope)
    return `<div class="panel"><h3>${heading} (${rows.length})</h3><ul class="policy-list compact-policy-list">${rows.map(attachmentRow).join('')}</ul></div>`
  }
  const attachmentHtml = `
    <section class="panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Nested subprojects</p>
          <h3>Child modules attached under the Student and Institution shells</h3>
        </div>
      </div>
      <p>${attachmentProblems.length ? `${attachmentProblems.length} attachment problem(s): ${attachmentProblems.join('; ')}` : `${modulePackageRegistry.length} modules attach in dependency order. No cross-side dependencies, no cycles. A child that fails to start is isolated and the modules that need it wait.`} The number beside each module is its place in the load order.</p>
      <div class="info-grid module-grid">
        ${attachmentColumn('shared', 'Shared')}
        ${attachmentColumn('student', 'Student')}
        ${attachmentColumn('institution', 'Institution')}
      </div>
    </section>
  `

  const policyHtml = securityPolicies
    .map((policy) => `<li>${policy}</li>`)
    .join('')

  const conceptHtml = sharedUiConcepts
    .map(
      (concept) => `
        <article class="concept-card">
          <h4>${concept.title}</h4>
          <p>${concept.summary}</p>
        </article>
      `,
    )
    .join('')

  const objectHtml = renderObjectCards(['person', 'organization'])
  const serviceHtml = renderServiceModel()
  const awardsHtml = awardTypes.map((award) => `<span class="award-pill">${award}</span>`).join('')
  const fundingHtml = renderFundingCards()
  const paymentMethodHtml = financeModel.paymentMethods
    .map((method) => `<span class="payment-pill">${method}</span>`)
    .join('')
  const classTypeHtml = renderClassTypeCards()
  const constraintHtml = schedulingModel.schedulingConstraints
    .map((constraint) => `<li>${constraint}</li>`)
    .join('')
  const locationHtml = schedulingModel.locationTypes
    .map((location) => `<span class="payment-pill">${location}</span>`)
    .join('')
  const studentPointOfViewHtml = renderPointOfViewCards(['applicant', 'new-student', 'returning-student'])
  const staffPointOfViewHtml = renderPointOfViewCards([
    'academic-advisor',
    'provost',
    'school-nurse',
    'registrar',
    'resident-advisor',
  ])
  const aiCapabilityHtml = renderAiCapabilityCards()
  const aiChannelHtml = aiInteractionModel.channels
    .map((channel) => `<span class="payment-pill">${channel}</span>`)
    .join('')
  const aiPatternHtml = aiInteractionModel.patterns.map((pattern) => `<li>${pattern}</li>`).join('')
  const revenueGoalHtml = renderSimpleCards(institutionalStrategyModel.revenueGoals, 'strategy-card')
  const instructionalGoalHtml = renderSimpleCards(institutionalStrategyModel.instructionalGoals, 'strategy-card')
  const opsDomainHtml = renderSimpleCards(institutionalStrategyModel.operationsDomains, 'strategy-card')
  const advisingChannelHtml = advisingModel.channels.map((channel) => `<span class="payment-pill">${channel}</span>`).join('')
  const advisingModeHtml = advisingModel.modes.map((mode) => `<span class="payment-pill">${mode}</span>`).join('')
  const advisingCapabilityHtml = advisingModel.capabilities.map((capability) => `<li>${capability}</li>`).join('')
  const educatorCapabilityHtml = educatorSupportModel.capabilities.map((capability) => `<li>${capability}</li>`).join('')
  const moduleCatalogHtml = renderModuleCatalog()
  const integrationTypeHtml = integrationModel.integrationTypes.map((type) => `<span class="payment-pill">${type}</span>`).join('')
  const integrationPrincipleHtml = integrationModel.principles.map((principle) => `<li>${principle}</li>`).join('')
  const architectureRequirementHtml = architectureContractModel.coreRequirements.map((requirement) => `<li>${requirement}</li>`).join('')
  const architectureLayerHtml = architectureContractModel.layerStack
    .map(
      (layer) => `
        <article class="catalog-card">
          <h4>${layer.label}</h4>
          <p>${layer.summary}</p>
        </article>
      `,
    )
    .join('')
  const architectureSwapRuleHtml = architectureContractModel.swappabilityRules.map((rule) => `<li>${rule}</li>`).join('')
  const integrationProjectHtml = integrationModel.supportProjects
    .map(
      (project) => `
        <article class="catalog-card">
          <h4>${project.name}</h4>
          <p><strong>${project.role}</strong></p>
          <p>${project.summary}</p>
          <div class="award-pill-row">${project.modules.map((module) => `<span class="payment-pill">${module}</span>`).join('')}</div>
        </article>
      `,
    )
    .join('')
  const globalCapabilityHtml = renderSimpleCards(globalPlatformModel.capabilities, 'strategy-card')
  const globalDimensionHtml = globalPlatformModel.localizationDimensions.map((dimension) => `<span class="payment-pill">${dimension}</span>`).join('')
  const globalScenarioHtml = globalPlatformModel.operatingScenarios.map((scenario) => `<li>${scenario}</li>`).join('')
  const privacyFrameworkHtml = privacyComplianceModel.frameworks
    .map(
      (framework) => `
        <article class="catalog-card">
          <h4>${framework.label}</h4>
          <p>${framework.focus}</p>
        </article>
      `,
    )
    .join('')
  const privacyCapabilityHtml = privacyComplianceModel.capabilities.map((capability) => `<li>${capability}</li>`).join('')
  const privacyRiskHtml = privacyComplianceModel.highRiskAreas.map((area) => `<span class="payment-pill">${area}</span>`).join('')
  const lifecycleChainDashboardHtml = renderLifecycleChainDashboard({ userId: user.id })

  return `
    <section class="hero-panel">
      <div class="hero-copy">
        <p class="eyebrow accent">Student + Institution</p>
        <h3>One shell, many identities</h3>
        <p>
          The opening portal adapts to guest, recruit, enrollee, student, staff, and educator contexts while preserving role boundaries and operational safety.
        </p>
      </div>
      <div class="hero-stat-grid">
        <div class="stat-box">
          <span>Active roles</span>
          <strong>${user.roles.length}</strong>
        </div>
        <div class="stat-box">
          <span>Status</span>
          <strong>${user.status.studyLoad}</strong>
        </div>
        <div class="stat-box">
          <span>Work-study</span>
          <strong>${user.status.workStudy ? 'Yes' : 'No'}</strong>
        </div>
      </div>
    </section>

    <section class="info-grid">
      <div class="panel">
        <h3>Security posture</h3>
        <ul class="policy-list">
          ${policyHtml}
        </ul>
      </div>
      <div class="panel">
        <h3>Current access summary</h3>
        <dl class="summary-list">
          <div>
            <dt>Financial aid</dt>
            <dd>${user.status.financialAid}</dd>
          </div>
          <div>
            <dt>Role overlap</dt>
            <dd>${user.roles.includes('staff') && user.roles.includes('student-part') ? 'Staff + Part-time student' : 'Single primary role'}</dd>
          </div>
          <div>
            <dt>Segregation check</dt>
            <dd>${segregationCheck}</dd>
          </div>
        </dl>
      </div>
    </section>

    <section class="roadmap">
      <div class="section-heading">
        <p class="eyebrow">Roadmap</p>
        <h3>Subproject scaffolding</h3>
      </div>
      <div class="roadmap-grid">
        ${roadmapHtml}
      </div>
    </section>

    ${attachmentHtml}

    <section class="panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Package architecture</p>
          <h3>Student and institution modules as npm workspaces</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel">
          <h3>Shared config</h3>
          <p>The shared personalization package owns theme, density, and accessibility defaults so every module stays consistent.</p>
          <p>Every module can accept an admin reference website and auto-brand suggestion, but the scope of overrides is controlled per package.</p>
        </div>
        <div class="panel">
          <h3>Separation boundary</h3>
          <p>The learner side is isolated from business finance and institution operations so replacing one module does not force a portal rewrite.</p>
          <p>Each workspace package can be versioned, swapped, and tested independently through npm.</p>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${modulePackageHtml}
      </div>
    </section>

    <section class="panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Architecture contract</p>
          <h3>Server ← API layer ← Agents (consumers)</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel">
          <h3>Core requirements</h3>
          <ul class="policy-list compact-policy-list">${architectureRequirementHtml}</ul>
        </div>
        <div class="panel">
          <h3>Swappability rules</h3>
          <ul class="policy-list compact-policy-list">${architectureSwapRuleHtml}</ul>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${architectureLayerHtml}
      </div>
    </section>

    <section class="workspace-principles">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Experience model</p>
          <h3>Shared concepts, local workspaces</h3>
        </div>
      </div>
      <div class="concept-grid">
        ${conceptHtml}
      </div>
      <div class="object-grid">
        ${objectHtml}
      </div>
    </section>

    <section class="panel value-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Service model</p>
          <h3>Provider, customer, employee, outcome</h3>
        </div>
      </div>
      <div class="service-grid">
        ${serviceHtml}
      </div>
      <div class="award-strip">
        <strong>Rule-based outcomes</strong>
        <div class="award-pill-row">${awardsHtml}</div>
      </div>
    </section>

    <section class="panel finance-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Funding model</p>
          <h3>How students pay</h3>
        </div>
      </div>
      <div class="finance-grid">
        ${fundingHtml}
      </div>
      <div class="award-strip">
        <strong>Payment methods</strong>
        <div class="award-pill-row">${paymentMethodHtml}</div>
      </div>
    </section>

    <section class="panel schedule-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Scheduling model</p>
          <h3>How institutions offer classes</h3>
        </div>
      </div>
      <div class="schedule-grid">
        ${classTypeHtml}
      </div>
      <div class="info-grid module-grid">
        <div class="panel schedule-subpanel">
          <h3>Scheduling constraints</h3>
          <ul class="policy-list compact-policy-list">${constraintHtml}</ul>
        </div>
        <div class="panel schedule-subpanel">
          <h3>Locations and calendar</h3>
          <div class="award-pill-row">${locationHtml}</div>
          <ul class="policy-list compact-policy-list">
            ${schedulingModel.calendarDimensions.map((dimension) => `<li>${dimension}</li>`).join('')}
          </ul>
        </div>
      </div>
    </section>

    <section class="panel pov-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Points of view</p>
          <h3>Questions differ by audience</h3>
        </div>
      </div>
      <div class="pov-section">
        <strong>Student and applicant perspectives</strong>
        <div class="pov-grid">${studentPointOfViewHtml}</div>
      </div>
      <div class="pov-section">
        <strong>Employee and operator perspectives</strong>
        <div class="pov-grid">${staffPointOfViewHtml}</div>
      </div>
    </section>

    <section class="panel ai-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">AI interaction model</p>
          <h3>UI-forward, conversational by default</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel ai-subpanel">
          <h3>${aiInteractionModel.studentExperience.label}</h3>
          <p>${aiInteractionModel.studentExperience.summary}</p>
          <div class="award-pill-row">${aiChannelHtml}</div>
        </div>
        <div class="panel ai-subpanel">
          <h3>Interaction patterns</h3>
          <ul class="policy-list compact-policy-list">${aiPatternHtml}</ul>
        </div>
      </div>
      <div class="ai-grid">
        ${aiCapabilityHtml}
      </div>
    </section>

    ${lifecycleChainDashboardHtml}

    <section class="panel strategy-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Institutional objectives</p>
          <h3>Revenue, quality, and service operations</h3>
        </div>
      </div>
      <div class="strategy-section">
        <strong>Enrollment and revenue</strong>
        <div class="strategy-grid">${revenueGoalHtml}</div>
      </div>
      <div class="strategy-section">
        <strong>Instruction and progress</strong>
        <div class="strategy-grid">${instructionalGoalHtml}</div>
      </div>
      <div class="strategy-section">
        <strong>Finance and operations</strong>
        <div class="strategy-grid">${opsDomainHtml}</div>
      </div>
    </section>

    <section class="panel strategy-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Advising model</p>
          <h3>Advisor-led and self-service support</h3>
        </div>
      </div>
      <div class="info-grid module-grid">
        <div class="panel strategy-subpanel">
          <h3>Modes and channels</h3>
          <div class="award-pill-row">${advisingModeHtml}</div>
          <div class="award-pill-row">${advisingChannelHtml}</div>
        </div>
        <div class="panel strategy-subpanel">
          <h3>Session continuity</h3>
          <ul class="policy-list compact-policy-list">${advisingCapabilityHtml}</ul>
        </div>
      </div>
      <div class="panel strategy-subpanel">
        <h3>Educator assistance</h3>
        <ul class="policy-list compact-policy-list">${educatorCapabilityHtml}</ul>
      </div>
    </section>

    <section class="panel platform-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Platform scope</p>
          <h3>Roughly thirty institutional modules</h3>
        </div>
      </div>
      <div class="catalog-grid">
        ${moduleCatalogHtml}
      </div>
    </section>

    <section class="panel platform-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Integration fabric</p>
          <h3>Bespoke application integration is critical</h3>
        </div>
      </div>
      <p class="platform-summary">${integrationModel.summary}</p>
      <div class="award-pill-row">${integrationTypeHtml}</div>
      <ul class="policy-list">${integrationPrincipleHtml}</ul>
      <div class="catalog-grid compact-catalog-grid">
        ${integrationProjectHtml}
      </div>
    </section>

    <section class="panel platform-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Global readiness</p>
          <h3>Worldwide use by design</h3>
        </div>
      </div>
      <p class="platform-summary">${globalPlatformModel.summary}</p>
      <div class="strategy-grid">
        ${globalCapabilityHtml}
      </div>
      <div class="award-pill-row">${globalDimensionHtml}</div>
      <ul class="policy-list">${globalScenarioHtml}</ul>
    </section>

    <section class="panel platform-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Privacy and compliance</p>
          <h3>FERPA, HIPAA, and DPR-ready student systems</h3>
        </div>
      </div>
      <p class="platform-summary">${privacyComplianceModel.summary}</p>
      <div class="catalog-grid compact-catalog-grid">
        ${privacyFrameworkHtml}
      </div>
      <ul class="policy-list">${privacyCapabilityHtml}</ul>
      <div class="award-pill-row">${privacyRiskHtml}</div>
    </section>
  `
}

const renderDomain = (sectionId) => {
  const user = getActiveUser()
  const visibleSections = getVisibleProjectTree(user)
  const section = visibleSections.find((item) => item.id === sectionId)
    || (sectionId === 'student' ? projectTree.find((item) => item.id === 'student') : null)
    || (sectionId === 'institution' ? projectTree.find((item) => item.id === 'institution') : null)

  if (!section) {
    return renderOverview()
  }

  if (section.id === 'student') {
    return renderStudentDomain(section, user)
  }

  if (section.id === 'institution') {
    return renderInstitutionDomain(section, user)
  }

  const itemCards = section.items
    .map(
      (item) => `
        <article class="domain-card">
          <div class="domain-card-top">
            <h4>${item.label}</h4>
            <span>Portal module</span>
          </div>
          <ul class="domain-children">
            ${item.children
              .map(
                (child) => `
                  <li>${child}</li>
                `,
              )
              .join('')}
          </ul>
        </article>
      `,
    )
    .join('')

  return `
    <section class="domain-hero">
      <p class="eyebrow accent">${section.label} portal</p>
      <h3>${section.label}</h3>
      <p>${section.summary}</p>
    </section>

    <section class="domain-grid">
      ${itemCards}
    </section>

    <section class="domain-guards panel">
      <h3>Access guardrails</h3>
      <ul class="policy-list">
        <li>Role and status scoping automatically determine which project modules are visible.</li>
        <li>Institution operations remain isolated from student self-service grade actions.</li>
        <li>Subprojects can be added beneath this domain without changing the outer shell.</li>
      </ul>
    </section>
  `
}

const renderModule = (route) => {
  const user = getActiveUser()
  const section = getSectionByRoute(user, route)
  const item = getItemByRoute(user, route)

  if (!section || !item) {
    return renderOverview()
  }

  const customRenderer = item.workspaceVariant ? WORKSPACE_RENDERERS[item.workspaceVariant] : null
  if (customRenderer) {
    return `${renderModuleScreenMockups({ section, item, user, escapeHtml })}${customRenderer(section, item, user)}`
  }

  const childList = item.children
    .map(
      (child, index) => `
        <article class="module-step">
          <div class="module-step-top">
            <h4>${child}</h4>
            <button type="button" class="inline-link" data-route="${section.id}/${item.id}/${index}">Open</button>
          </div>
          <p>${item.label} workflow surface ready for future subproject implementation.</p>
        </article>
      `,
    )
    .join('')

  const activeRoles = user.roles
    .map((role) => roleProfiles[role].label)
    .join(', ')

  const objectCards = renderObjectCards(item.objects)
  const orgModes = item.objects.includes('organization') ? renderRelationshipModes() : ''
  const awardSummary = awardTypes.slice(0, 4).join(', ')
  const isFinanceModule = item.id === 'finances'
  const isSchedulingModule = SCHEDULING_MODULE_IDS.has(item.id)
  const financeCapabilities = isFinanceModule
    ? financeModel.financeCapabilities.map((capability) => `<li>${capability}</li>`).join('')
    : ''
  const financeFunding = isFinanceModule
    ? renderFundingCards()
    : ''
  const financePayments = isFinanceModule
    ? financeModel.paymentMethods.map((method) => `<span class="payment-pill">${method}</span>`).join('')
    : ''
  const scheduleCards = isSchedulingModule ? renderClassTypeCards() : ''
  const scheduleConstraints = isSchedulingModule
    ? schedulingModel.schedulingConstraints.map((constraint) => `<li>${constraint}</li>`).join('')
    : ''
  const scheduleLocations = isSchedulingModule
    ? renderPillRow(schedulingModel.locationTypes)
    : ''
  const scheduleFacets = isSchedulingModule
    ? renderPillRow(courseCatalogModel.searchFacets)
    : ''
  const scheduleAttributes = isSchedulingModule
    ? renderPillRow(courseCatalogModel.sectionAttributes)
    : ''
  const scheduleRules = isSchedulingModule
    ? courseCatalogModel.rulesEngineChecks.map((check) => `<li>${check}</li>`).join('')
    : ''
  const scheduleDynamics = isSchedulingModule
    ? courseCatalogModel.dynamicEntities.map((entity) => `<li>${entity}</li>`).join('')
    : ''
  const pointOfViewCards = item.pointOfViews?.length ? renderPointOfViewCards(item.pointOfViews) : ''
  const isStudentFacingModule = STUDENT_FACING_MODULE_IDS.has(item.id)
  const aiChannels = isStudentFacingModule
    ? aiInteractionModel.channels.map((channel) => `<span class="payment-pill">${channel}</span>`).join('')
    : ''
  const aiCapabilities = isStudentFacingModule
    ? aiInteractionModel.capabilities.map((capability) => `<li>${capability}</li>`).join('')
    : ''
  const hasStrategyContext = Boolean(item.strategyContext || item.operationsContext || item.educatorContext || item.advisingContext)
  const advisingChannels = item.advisingContext
    ? advisingModel.channels.map((channel) => `<span class="payment-pill">${channel}</span>`).join('')
    : ''
  const advisingModes = item.advisingContext
    ? advisingModel.modes.map((mode) => `<span class="payment-pill">${mode}</span>`).join('')
    : ''
  const educatorCapabilities = item.educatorContext
    ? educatorSupportModel.capabilities.map((capability) => `<li>${capability}</li>`).join('')
    : ''
  const visibleCatalogGroups = DOMAIN_CATALOG_GROUPS[section.id] || []
  const domainCatalog = platformModuleCatalog.filter((group) => visibleCatalogGroups.includes(group.group))
  const domainCatalogHtml = renderCatalogCards(domainCatalog)
  const globalDimensions = globalPlatformModel.localizationDimensions
    .map((dimension) => `<span class="payment-pill">${dimension}</span>`)
    .join('')
  const privacyAreas = privacyComplianceModel.highRiskAreas
    .map((area) => `<span class="payment-pill">${area}</span>`)
    .join('')

  return `
    <section class="domain-hero module-hero">
      <p class="eyebrow accent">${section.label} module</p>
      <h3>${item.label}</h3>
      <p>${section.summary}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    ${renderModuleScreenMockups({ section, item, user, escapeHtml })}

    <section class="info-grid module-grid">
      <div class="panel">
        <h3>Module scope</h3>
        <dl class="summary-list">
          <div>
            <dt>Domain</dt>
            <dd>${section.label}</dd>
          </div>
          <div>
            <dt>Active roles</dt>
            <dd>${activeRoles}</dd>
          </div>
          <div>
            <dt>Subproject count</dt>
            <dd>${item.children.length}</dd>
          </div>
          <div>
            <dt>Workspace pattern</dt>
            <dd>${item.experience.surface}</dd>
          </div>
        </dl>
      </div>
      <div class="panel">
        <h3>Experience blueprint</h3>
        <ul class="policy-list">
          <li>${item.experience.intent}</li>
          <li>${item.experience.interactionModel}</li>
          <li>This module can diverge visually from others while preserving shared shell behavior.</li>
          <li>Institution services ultimately resolve toward rule-based outcomes such as ${awardSummary}.</li>
        </ul>
      </div>
    </section>

    <section class="panel module-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Object model</p>
          <h3>${item.label} key entities</h3>
        </div>
      </div>
      <div class="object-grid compact-object-grid">
        ${objectCards}
      </div>
    </section>

    ${item.objects.includes('organization')
      ? `
        <section class="panel module-panel">
          <div class="section-heading">
            <div>
              <p class="eyebrow">Relationship modes</p>
              <h3>${item.label} organization behaviors</h3>
            </div>
          </div>
          <div class="relationship-grid compact-relationship-grid">
            ${orgModes}
          </div>
        </section>
      `
      : ''}

    ${isFinanceModule
      ? `
        <section class="panel finance-panel">
          <div class="section-heading">
            <div>
              <p class="eyebrow">Student finance</p>
              <h3>Funding and payment rails</h3>
            </div>
          </div>
          <div class="info-grid module-grid">
            <div class="panel finance-subpanel">
              <h3>Funding sources</h3>
              <p>${item.financeContext.fundingModel}</p>
              <div class="finance-grid compact-finance-grid">
                ${financeFunding}
              </div>
            </div>
            <div class="panel finance-subpanel">
              <h3>Payment operations</h3>
              <p>${item.financeContext.paymentModel}</p>
              <div class="award-pill-row">${financePayments}</div>
              <ul class="policy-list compact-policy-list">
                ${financeCapabilities}
              </ul>
            </div>
          </div>
        </section>
      `
      : ''}

    ${isSchedulingModule
      ? `
        <section class="panel schedule-panel">
          <div class="section-heading">
            <div>
              <p class="eyebrow">Instructional supply</p>
              <h3>${item.label} scheduling model</h3>
            </div>
          </div>
          <div class="info-grid module-grid">
            <div class="panel schedule-subpanel">
              <h3>Scheduling lens</h3>
              <p>${item.schedulingContext.emphasis}</p>
              <ul class="policy-list compact-policy-list">
                ${scheduleConstraints}
              </ul>
            </div>
            <div class="panel schedule-subpanel">
              <h3>Delivery footprint</h3>
              ${scheduleLocations}
              <ul class="policy-list compact-policy-list">
                ${schedulingModel.calendarDimensions.map((dimension) => `<li>${dimension}</li>`).join('')}
              </ul>
            </div>
            <div class="panel schedule-subpanel">
              <h3>Catalog search and section metadata</h3>
              ${scheduleFacets}
              ${scheduleAttributes}
            </div>
            <div class="panel schedule-subpanel">
              <h3>Dynamic entities and seat rules</h3>
              <ul class="policy-list compact-policy-list">
                ${scheduleDynamics}
                ${scheduleRules}
              </ul>
            </div>
          </div>
          <div class="schedule-grid compact-schedule-grid">
            ${scheduleCards}
          </div>
        </section>
      `
      : ''}

    ${renderModuleProjectSection({
      sectionClass: 'module-panel',
      moduleId: item.id,
      title: `Projects that can support ${item.label}`,
    })}

    ${item.pointOfViews?.length
      ? `
        <section class="panel pov-panel">
          <div class="section-heading">
            <div>
              <p class="eyebrow">Points of view</p>
              <h3>${item.label} user questions</h3>
            </div>
          </div>
          <div class="pov-grid compact-pov-grid">
            ${pointOfViewCards}
          </div>
        </section>
      `
      : ''}

    ${isStudentFacingModule
      ? `
        <section class="panel ai-panel">
          <div class="section-heading">
            <div>
              <p class="eyebrow">Conversational AI</p>
              <h3>${item.label} interaction channels</h3>
            </div>
          </div>
          <div class="info-grid module-grid">
            <div class="panel ai-subpanel">
              <h3>Supported channels</h3>
              <div class="award-pill-row">${aiChannels}</div>
            </div>
            <div class="panel ai-subpanel">
              <h3>AI behaviors</h3>
              <ul class="policy-list compact-policy-list">${aiCapabilities}</ul>
            </div>
          </div>
        </section>
      `
      : ''}

    ${hasStrategyContext
      ? `
        <section class="panel strategy-panel">
          <div class="section-heading">
            <div>
              <p class="eyebrow">Institutional strategy</p>
              <h3>${item.label} operating model</h3>
            </div>
          </div>
          <div class="info-grid module-grid">
            ${item.strategyContext
              ? `<div class="panel strategy-subpanel">
                  <h3>Revenue and yield</h3>
                  <p>${item.strategyContext.emphasis}</p>
                  <ul class="policy-list compact-policy-list">${institutionalStrategyModel.revenueGoals.map((goal) => `<li>${goal}</li>`).join('')}</ul>
                </div>`
              : ''}
            ${item.operationsContext
              ? `<div class="panel strategy-subpanel">
                  <h3>Operational support</h3>
                  <p>${item.operationsContext.emphasis}</p>
                  <ul class="policy-list compact-policy-list">${institutionalStrategyModel.operationsDomains.map((domain) => `<li>${domain}</li>`).join('')}</ul>
                </div>`
              : ''}
            ${item.educatorContext
              ? `<div class="panel strategy-subpanel">
                  <h3>Educator support</h3>
                  <p>${item.educatorContext.emphasis}</p>
                  <ul class="policy-list compact-policy-list">${educatorCapabilities}</ul>
                </div>`
              : ''}
            ${item.advisingContext
              ? `<div class="panel strategy-subpanel">
                  <h3>Advising experience</h3>
                  <p>${item.advisingContext.emphasis}</p>
                  <div class="award-pill-row">${advisingModes}</div>
                  <div class="award-pill-row">${advisingChannels}</div>
                  <ul class="policy-list compact-policy-list">${advisingModel.capabilities.map((capability) => `<li>${capability}</li>`).join('')}</ul>
                </div>`
              : ''}
          </div>
        </section>
      `
      : ''}

    <section class="panel platform-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Module ecosystem</p>
          <h3>${item.label} related platform modules</h3>
        </div>
      </div>
      <div class="catalog-grid compact-catalog-grid">
        ${domainCatalogHtml}
      </div>
      <div class="panel strategy-subpanel">
        <h3>Integration expectation</h3>
        <p>${integrationModel.summary}</p>
        <div class="award-pill-row">${integrationModel.integrationTypes.map((type) => `<span class="payment-pill">${type}</span>`).join('')}</div>
      </div>
      <div class="panel strategy-subpanel">
        <h3>Global deployment expectation</h3>
        <p>${globalPlatformModel.summary}</p>
        <div class="award-pill-row">${globalDimensions}</div>
      </div>
      <div class="panel strategy-subpanel">
        <h3>Protected-data expectation</h3>
        <p>${privacyComplianceModel.summary}</p>
        <div class="award-pill-row">${privacyAreas}</div>
      </div>
    </section>

    <section class="panel module-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Guardrails</p>
          <h3>${item.label} workspace map</h3>
        </div>
      </div>
      <ul class="policy-list">
        <li>Module visibility is derived from the current scenario’s effective role set.</li>
        <li>Future actions in this area inherit the portal’s separation-of-duties controls.</li>
        <li>Nested work can be implemented beneath this module without changing shell routing.</li>
      </ul>
      <div class="module-step-grid">
        ${childList}
      </div>
    </section>
  `
}

const renderSubproject = (route) => {
  const user = getActiveUser()
  const section = getSectionByRoute(user, route)
  const item = getItemByRoute(user, route)
  const child = getChildByRoute(user, route)
  const { childIndex } = parseRoute(route)

  if (!section || !item || !child) {
    return renderOverview()
  }

  const previousChild = childIndex > 0 ? item.children[childIndex - 1] : null
  const nextChild = childIndex < item.children.length - 1 ? item.children[childIndex + 1] : null

  return `
    <section class="domain-hero module-hero">
      <p class="eyebrow accent">${item.label} subproject</p>
      <h3>${child}</h3>
      <p>${section.label} / ${item.label}</p>
      <div class="object-badge-row">${renderObjectBadges(item.objects)}</div>
    </section>

    <section class="info-grid module-grid">
      <div class="panel">
        <h3>Subproject profile</h3>
        <dl class="summary-list">
          <div>
            <dt>Domain</dt>
            <dd>${section.label}</dd>
          </div>
          <div>
            <dt>Module</dt>
            <dd>${item.label}</dd>
          </div>
          <div>
            <dt>Sequence</dt>
            <dd>${childIndex + 1} of ${item.children.length}</dd>
          </div>
          <div>
            <dt>Workspace pattern</dt>
            <dd>${item.experience.surface}</dd>
          </div>
        </dl>
      </div>
      <div class="panel">
        <h3>Implementation notes</h3>
        <ul class="policy-list">
          <li>This placeholder is ready for a dedicated page, service, or nested frontend flow.</li>
          <li>Access stays inherited from the parent module and current scenario permissions.</li>
          <li>${item.experience.interactionModel}</li>
          <li>Completion logic can culminate in a degree, certification, grade, or other rules-based award type.</li>
        </ul>
      </div>
    </section>

    <section class="panel module-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Object model</p>
          <h3>${child} entity context</h3>
        </div>
      </div>
      <div class="object-grid compact-object-grid">
        ${renderObjectCards(item.objects)}
      </div>
    </section>

    <section class="panel subproject-panel">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Next steps</p>
          <h3>${child} launch pad</h3>
        </div>
      </div>
      <div class="subproject-actions">
        <button type="button" class="action-card" data-route="${section.id}/${item.id}">
          <span class="action-label">Back to module</span>
          <strong>${item.label}</strong>
        </button>
        ${previousChild
          ? `<button type="button" class="action-card" data-route="${section.id}/${item.id}/${childIndex - 1}">
              <span class="action-label">Previous subproject</span>
              <strong>${previousChild}</strong>
            </button>`
          : ''}
        ${nextChild
          ? `<button type="button" class="action-card" data-route="${section.id}/${item.id}/${childIndex + 1}">
              <span class="action-label">Next subproject</span>
              <strong>${nextChild}</strong>
            </button>`
          : ''}
      </div>
    </section>
  `
}

const renderNavigation = (currentRoute) => {
  const user = getActiveUser()
  const visibleSections = getVisibleProjectTree(user)

  return visibleSections
    .map(
      (section) => `
        <section class="nav-group">
          <div class="group-header">
            <span class="group-label">${section.label}</span>
            <small>${section.summary}</small>
          </div>
          <ul class="menu-list">
            <li class="menu-item">
              <button type="button" class="menu-button ${currentRoute === section.id ? 'active' : ''}" data-route="${section.id}">
                <span>${section.label} overview</span>
                <span class="menu-arrow">→</span>
              </button>
            </li>
            ${section.items
              .map(
                (item) => `
                  <li class="menu-item">
                    <button type="button" class="menu-button ${currentRoute === `${section.id}/${item.id}` ? 'active' : ''}" data-route="${section.id}/${item.id}">
                      <span>${item.label}</span>
                      <span class="menu-arrow">→</span>
                    </button>
                    <ul class="nested-menu">
                      ${item.children
                        .map(
                          (child, index) => `
                            <li>
                              <button type="button" class="nested-link ${currentRoute === `${section.id}/${item.id}/${index}` ? 'active' : ''}" data-route="${section.id}/${item.id}/${index}">${child}</button>
                            </li>
                          `,
                        )
                        .join('')}
                    </ul>
                  </li>
                `,
              )
              .join('')}
          </ul>
        </section>
      `,
    )
    .join('')
}

const renderApp = () => {
  const user = getActiveUser()
  const visibleSections = getVisibleProjectTree(user)
  const currentRoute = getCurrentRoute()
  const { sectionId, itemId, childIndex } = parseRoute(currentRoute)
  const friendShareModalHtml = renderFriendShareModal()
  const isWorkPortal = currentRoute === 'work-portal'
  const isStudentAidFinder = currentRoute === 'student-aid-finder'
  const isTeacherPortal = currentRoute === 'teacher-portal'
  const content = currentRoute === 'inbox'
    ? renderIntentInbox({ user, rerender: renderApp })
    : isWorkPortal
    ? renderFinancialAidWorkPortal()
    : isStudentAidFinder
      ? renderStudentAidDiscoveryPage()
      : isTeacherPortal
        ? renderTeacherPortalPage(user)
        : currentRoute === 'overview'
          ? renderOverview()
          : childIndex !== null
            ? renderSubproject(currentRoute)
            : itemId
              ? renderModule(currentRoute)
              : renderDomain(sectionId)
  const roleList = user.roles
    .map((role) => html`<span class="role-pill role-${role}">${roleProfiles[role].label}</span>`)

  // The sub-renderers (content, navigation, demo controls, share modal) still
  // return markup strings that escape their own values; raw() marks that
  // boundary explicitly. Everything written inline in this shell is escaped.
  app.innerHTML = toHtml(html`
    <div class="portal-shell">
      ${raw(renderDemoControls(escapeHtml))}
      <aside class="sidebar">
        <div class="brand-block">
<div class="brand-mark">P</div>
        <div>
            <p class="eyebrow">Opening portal</p>
            <h1>University of Pittsburgh</h1>
          </div>
        </div>

        <div class="user-card">
          <div class="avatar">${user.name
            .split(' ')
            .map((part) => part[0])
            .slice(0, 2)
            .join('')}</div>
          <div>
            <strong>${user.name}</strong>
            <p>${user.persona}</p>
          </div>
        </div>

        <div class="role-strip">${roleList}</div>

        <section class="scenario-card panel">
          <p class="eyebrow">Session scenario</p>
          <label class="scenario-switch" for="scenario-select">
            <span>Current user</span>
            <select id="scenario-select">${scenarioOptions}</select>
          </label>
          <dl class="scenario-summary">
            <div>
              <dt>Access domains</dt>
              <dd>${visibleSections.length}</dd>
            </div>
            <div>
              <dt>Study load</dt>
              <dd>${user.status.studyLoad}</dd>
            </div>
          </dl>
        </section>

        <section class="panel theme-editor-card">
          <p class="eyebrow">Theme editor</p>
          <label class="scenario-switch" for="theme-select">
            <span>Preset</span>
            <select id="theme-select">${themeOptions}</select>
          </label>
          <div class="theme-preset-gallery">
            ${THEME_PRESET_GALLERY.map((preset) => html`
              <button type="button" class="theme-preset-button ${root.getAttribute('data-theme') === preset.id ? 'is-selected' : ''}" data-theme-preset="${preset.id}" title="Apply ${preset.label} theme">
                <span class="theme-preset-label">${preset.label}</span>
                <span class="theme-preset-swatches" data-theme-preview="${preset.value}" aria-hidden="true">
                  <span></span><span></span><span></span><span></span>
                </span>
              </button>
            `)}
          </div>
          <div class="theme-editor-grid">
            <label class="theme-color-field">
              <span>Accent</span>
              <input id="theme-editor-accent" type="color" value="${getCustomThemeState().accent}" />
            </label>
            <label class="theme-color-field">
              <span>Bg</span>
              <input id="theme-editor-bg" type="color" value="${getCustomThemeState().bg}" />
            </label>
            <label class="theme-color-field">
              <span>Panel</span>
              <input id="theme-editor-panel" type="color" value="${getCustomThemeState().panel}" />
            </label>
            <label class="theme-color-field">
              <span>Text</span>
              <input id="theme-editor-text" type="color" value="${getCustomThemeState().text}" />
            </label>
          </div>
          <div class="theme-preview-grid">
            ${THEME_PREVIEW_SECTIONS.map((section) => html`
              <article class="theme-preview-card" data-theme-preview-section="${section.id}">
                <span class="theme-preview-card-label">${section.label}</span>
                <strong>${section.subtitle}</strong>
                <div class="theme-preview-card-body">
                  <span class="preview-pill"></span>
                  <span class="preview-pill muted"></span>
                </div>
              </article>
            `)}
          </div>
          <div class="workflow-template-row theme-editor-actions">
            <button type="button" class="secondary-button" data-theme-action="reset" aria-label="Reset portal theme">Reset</button>
          </div>
        </section>

        <nav class="portal-nav" aria-label="Main navigation">
          <section class="nav-group overview-group">
            <div class="group-header">
              <span class="group-label">Overview</span>
            </div>
            <button type="button" class="menu-button ${currentRoute === 'overview' ? 'active' : ''}" data-route="overview">
              <span>Opening portal</span>
              <span class="menu-arrow">→</span>
            </button>
            ${landingViewFor(user) === 'inbox' ? html`
              <button type="button" class="menu-button ${currentRoute === 'inbox' ? 'active' : ''}" data-route="inbox">
                <span>Inbox</span>
                <span class="menu-arrow">→</span>
              </button>
            ` : ''}
            <button type="button" class="menu-button ${currentRoute === 'work-portal' ? 'active' : ''}" data-route="work-portal">
              <span>Work portal</span>
              <span class="menu-arrow">→</span>
            </button>
            <button type="button" class="menu-button ${currentRoute === 'student-aid-finder' ? 'active' : ''}" data-route="student-aid-finder">
              <span>Funding finder</span>
              <span class="menu-arrow">→</span>
            </button>
            ${user.roles.includes('educator') || user.roles.includes('institution-admin') ? html`
              <button type="button" class="menu-button ${currentRoute === 'teacher-portal' ? 'active' : ''}" data-route="teacher-portal">
                <span>Teacher portal</span>
                <span class="menu-arrow">→</span>
              </button>
            ` : ''}
          </section>
          ${raw(renderNavigation(currentRoute))}
        </nav>
      </aside>

      <main class="content-panel">
        <header class="topbar">
          <div>
            <p class="eyebrow">Role-aware access</p>
            <h2>Pitt academic access portal</h2>
          </div>
        </header>

        ${raw(content)}
        ${raw(friendShareModalHtml)}
      </main>
    </div>
  `)

  const themeSelect = document.querySelector('#theme-select')
  const customAccentInput = document.querySelector('#theme-editor-accent')
  const customBgInput = document.querySelector('#theme-editor-bg')
  const customPanelInput = document.querySelector('#theme-editor-panel')
  const customTextInput = document.querySelector('#theme-editor-text')
  const scenarioSelect = document.querySelector('#scenario-select')

  const applyTheme = (value) => {
    const nextTheme = value || 'midnight'
    root.setAttribute('data-theme', nextTheme)
    window.localStorage.setItem(STORAGE_KEYS.theme, nextTheme)

    // Keep presentation continuity when this flow opens one of the standalone
    // surfaces. Custom palettes belong to this shell, so they deliberately do
    // not leak as an incomplete token contract.
    if (GLOBAL_THEME_IDS.includes(nextTheme)) {
      window.localStorage.setItem(GLOBAL_THEME_STORAGE_KEY, nextTheme)
    } else {
      window.localStorage.removeItem(GLOBAL_THEME_STORAGE_KEY)
    }

    if (nextTheme === 'custom') {
      applyCustomThemePalette(getCustomThemeState())
    } else {
      resetCustomThemePalette()
    }
  }

  const currentTheme = root.getAttribute('data-theme') || window.localStorage.getItem(STORAGE_KEYS.theme) || 'midnight'
  if (themeSelect) {
    themeSelect.value = currentTheme
    themeSelect.addEventListener('change', (event) => applyTheme(event.target.value))
  }

  const syncCustomThemeInputs = () => {
    const customTheme = getCustomThemeState()
    if (customAccentInput) customAccentInput.value = customTheme.accent
    if (customBgInput) customBgInput.value = customTheme.bg
    if (customPanelInput) customPanelInput.value = customTheme.panel
    if (customTextInput) customTextInput.value = customTheme.text
  }

  syncCustomThemeInputs()

  const onCustomThemeInput = (field, value) => {
    const nextTheme = {
      ...getCustomThemeState(),
      [field]: value,
    }
    window.localStorage.setItem(STORAGE_KEYS.customTheme, JSON.stringify(nextTheme))
    applyCustomThemePalette(nextTheme)
    applyTheme('custom')
    if (themeSelect) {
      themeSelect.value = 'custom'
    }
  }

  if (customAccentInput) {
    customAccentInput.addEventListener('input', (event) => onCustomThemeInput('accent', event.target.value))
  }
  if (customBgInput) {
    customBgInput.addEventListener('input', (event) => onCustomThemeInput('bg', event.target.value))
  }
  if (customPanelInput) {
    customPanelInput.addEventListener('input', (event) => onCustomThemeInput('panel', event.target.value))
  }
  if (customTextInput) {
    customTextInput.addEventListener('input', (event) => onCustomThemeInput('text', event.target.value))
  }

  document.querySelectorAll('[data-theme-action="reset"]').forEach((button) => {
    button.addEventListener('click', () => {
      const fallbackTheme = portalThemes.find((theme) => theme.value === 'midnight') || portalThemes[0]
      const nextCustomTheme = { ...defaultCustomTheme }
      window.localStorage.setItem(STORAGE_KEYS.customTheme, JSON.stringify(nextCustomTheme))
      applyTheme(fallbackTheme.value)
      resetCustomThemePalette()
      syncCustomThemeInputs()
      if (themeSelect) {
        themeSelect.value = fallbackTheme.value
      }
    })
  })

  document.querySelectorAll('[data-theme-preset]').forEach((button) => {
    button.addEventListener('click', () => {
      const presetId = button.dataset.themePreset
      const presetTheme = portalThemes.find((theme) => theme.value === presetId)
      if (!presetTheme) {
        return
      }

      applyTheme(presetTheme.value)
      renderApp()
    })
  })

  document.querySelectorAll('[data-friend-share-action]').forEach((button) => {
    button.addEventListener('click', () => {
      const nextState = {
        ...getFriendShareState(),
        isOpen: true,
        target: button.dataset.friendShareTarget,
        name: button.dataset.friendShareName || 'friend group',
        phone: '+1 (412) 555-0142',
        code: '483921',
        status: 'queued',
      }
      logFriendShareStatus('queued', {
        target: button.dataset.friendShareTarget || 'friend group',
        name: button.dataset.friendShareName || 'friend group',
        channel: friendCourseSharingChannelModel.channel,
      })
      saveFriendShareState(nextState)
      renderApp()
    })
  })

  const closeFriendShareModal = () => {
    const state = getFriendShareState()
    if (state.isOpen && state.status !== 'verified') {
      logFriendShareStatus('revoked', {
        target: state.target || state.name || 'friend group',
        name: state.name || 'friend group',
        reason: 'cancelled_by_user',
      })
    }
    saveFriendShareState({})
    renderApp()
  }

  document.querySelectorAll('[data-close-friend-share]').forEach((button) => {
    button.addEventListener('click', closeFriendShareModal)
  })

  document.querySelectorAll('[data-friend-confirm]').forEach((button) => {
    button.addEventListener('click', () => {
      const input = document.querySelector('[data-friend-code-input]')
      const state = getFriendShareState()
      const enteredCode = (input?.value || '').trim()

      if (!enteredCode || enteredCode !== (state.code || '483921')) {
        return
      }

      saveFriendAiState({
        question: 'Which classes are my friends taking?',
        answer: `Confirmed by SMS. Your study circle is now visible: Ava Chen and Riya Patel overlap in NUR-301, while Elena Cruz and Noah Kim share BIO-220 and STAT-200. Those are the best peers to coordinate with before registration.`,
      })
      const nextState = {
        ...getFriendShareState(),
        status: 'verified',
        isOpen: false,
      }
      logFriendShareStatus('verified', {
        target: nextState.target || nextState.name || 'friend group',
        name: nextState.name || 'friend group',
        channel: friendCourseSharingChannelModel.channel,
        codeValidated: true,
      })
      saveFriendShareState(nextState)
      renderApp()
    })
  })

  document.querySelectorAll('[data-friend-ai-submit]').forEach((button) => {
    button.addEventListener('click', () => {
      const input = document.querySelector('[data-friend-ai-question]')
      const question = (input?.value || 'Which classes are my friends taking?').trim() || 'Which classes are my friends taking?'
      const answer = getFriendCourseAnswer({ academicProfile: user.academicProfile })

      saveFriendAiState({ question, answer })
      renderApp()
    })
  })

  document.querySelectorAll('[data-student-portal-control]').forEach((control) => {
    const updateStudentPortalState = (nextValue) => {
      const controlKey = control.dataset.studentPortalControl
      const currentState = getStudentPortalState(user.id)
      const normalizedValue = controlKey === 'autoCalendarPhase' ? Boolean(nextValue) : nextValue
      const nextState = {
        ...currentState,
        [controlKey]: normalizedValue,
        lastUpdatedAt: new Date().toISOString(),
      }

      if (controlKey === 'autoCalendarPhase' && normalizedValue) {
        nextState.calendarPhase = detectAcademicCalendarPhase()
      }

      saveStudentPortalState(user.id, {
        ...nextState,
      })
      renderApp()
    }

    if (control.tagName === 'TEXTAREA' || (control.tagName === 'INPUT' && control.type !== 'checkbox')) {
      control.addEventListener('input', (event) => updateStudentPortalState(event.target.value))
    }

    control.addEventListener('change', (event) => {
      if (event.target.type === 'checkbox') {
        updateStudentPortalState(event.target.checked)
        return
      }

      updateStudentPortalState(event.target.value)
    })
  })

  document.querySelectorAll('[data-student-portal-support]').forEach((checkbox) => {
    checkbox.addEventListener('change', () => {
      const selectedContexts = [...document.querySelectorAll('[data-student-portal-support]:checked')]
        .map((input) => input.value)
      const currentState = getStudentPortalState(user.id)
      saveStudentPortalState(user.id, {
        ...currentState,
        supportContexts: selectedContexts,
        lastUpdatedAt: new Date().toISOString(),
      })
      renderApp()
    })
  })

  document.querySelectorAll('[data-student-portal-action]').forEach((button) => {
    button.addEventListener('click', () => {
      const action = button.dataset.studentPortalAction
      const currentState = getStudentPortalState(user.id)

      if (action === 'seed-question') {
        saveStudentPortalState(user.id, {
          ...currentState,
          activeQuestion: button.dataset.seedQuestion || currentState.activeQuestion,
          lastUpdatedAt: new Date().toISOString(),
        })
        renderApp()
        return
      }

      if (action === 'add-memory') {
        const note = String(currentState.memoryDraft || '').trim()
        if (!note) {
          return
        }

        saveStudentPortalState(user.id, {
          ...currentState,
          memories: [...currentState.memories, note].slice(-6),
          memoryDraft: '',
          lastUpdatedAt: new Date().toISOString(),
        })
        renderApp()
        return
      }

      if (action === 'remove-memory') {
        const index = Number.parseInt(button.dataset.memoryIndex || '', 10)
        if (Number.isNaN(index)) {
          return
        }

        saveStudentPortalState(user.id, {
          ...currentState,
          memories: currentState.memories.filter((_, memoryIndex) => memoryIndex !== index),
          lastUpdatedAt: new Date().toISOString(),
        })
        renderApp()
        return
      }

      if (action === 'clear-memory') {
        saveStudentPortalState(user.id, {
          ...currentState,
          memories: [],
          memoryDraft: '',
          lastUpdatedAt: new Date().toISOString(),
        })
        renderApp()
        return
      }

      if (action === 'queue-escalation') {
        saveStudentPortalState(user.id, {
          ...currentState,
          escalationStatus: 'queued',
          escalationQueuedAt: new Date().toISOString(),
          escalationChannel: currentState.channel || 'in_app',
          lastUpdatedAt: new Date().toISOString(),
        })
        renderApp()
        return
      }

      if (action === 'clear-escalation') {
        saveStudentPortalState(user.id, {
          ...currentState,
          escalationStatus: '',
          escalationQueuedAt: '',
          escalationChannel: '',
          lastUpdatedAt: new Date().toISOString(),
        })
        renderApp()
      }
    })
  })

  if (scenarioSelect) {
    scenarioSelect.value = user.id
    scenarioSelect.addEventListener('change', (event) => {
      activeScenarioId = event.target.value
      window.localStorage.setItem(STORAGE_KEYS.scenario, activeScenarioId)

      const nextUser = getActiveUser()
      const nextRoute = getCurrentRoute()

      if (
        window.location.hash
        && nextRoute !== 'overview'
        && !getSectionByRoute(nextUser, nextRoute)
      ) {
        window.location.hash = 'overview'
        return
      }

      if (
        window.location.hash
        && parseRoute(nextRoute).itemId
        && !getItemByRoute(nextUser, nextRoute)
      ) {
        window.location.hash = 'overview'
        return
      }

      if (
        window.location.hash
        && parseRoute(nextRoute).childIndex !== null
        && !getChildByRoute(nextUser, nextRoute)
      ) {
        window.location.hash = 'overview'
        return
      }

      renderApp()
    })
  }

  document.querySelectorAll('[data-registration-studio-view], [data-registration-studio-plan], [data-registration-studio-action], [data-registration-match-consent], [data-registration-schedule-display]').forEach((button) => {
    button.addEventListener('click', () => {
      if (button.disabled) {
        return
      }
      const baseSchedulePreferences = getBaseSchedulePreferences(user.id)
      const nextSchedulePreferences = {
        ...baseSchedulePreferences,
        ...(user.schedulePreferences || {}),
      }
      if (button.dataset.registrationStudioView) {
        nextSchedulePreferences.registrationStudioView = button.dataset.registrationStudioView
      }
      if (button.dataset.registrationStudioPlan) {
        nextSchedulePreferences.primaryPlanId = button.dataset.registrationStudioPlan
      }
      if (button.dataset.registrationStudioAction) {
        nextSchedulePreferences.registrationStudioExploreAction = button.dataset.registrationStudioAction
      }
      if (button.dataset.registrationMatchConsent) {
        nextSchedulePreferences.registrationMatchConsent = button.dataset.registrationMatchConsent === 'on'
      }
      if (button.dataset.registrationScheduleDisplay) {
        nextSchedulePreferences.registrationScheduleDisplay = button.dataset.registrationScheduleDisplay
      }
      saveSchedulePreferenceOverride(user.id, nextSchedulePreferences)
      renderApp()
    })
  })

  document.querySelectorAll('[data-registration-request-view], [data-registration-course-select]').forEach((button) => {
    button.addEventListener('click', () => {
      const baseSchedulePreferences = getBaseSchedulePreferences(user.id)
      const nextSchedulePreferences = {
        ...baseSchedulePreferences,
        ...(user.schedulePreferences || {}),
      }
      if (button.dataset.registrationRequestView) {
        nextSchedulePreferences.registrationRequestView = button.dataset.registrationRequestView
      }
      if (button.dataset.registrationCourseSelect) {
        nextSchedulePreferences.registrationSelectedCourse = button.dataset.registrationCourseSelect
        nextSchedulePreferences.registrationRequestView = 'request'
      }
      saveSchedulePreferenceOverride(user.id, nextSchedulePreferences)
      renderApp()
    })
  })

  document.querySelectorAll('[data-registration-course-query]').forEach((control) => {
    control.addEventListener('input', (event) => {
      const baseSchedulePreferences = getBaseSchedulePreferences(user.id)
      saveSchedulePreferenceOverride(user.id, {
        ...baseSchedulePreferences,
        ...(user.schedulePreferences || {}),
        registrationCourseQuery: event.target.value,
      })
      renderApp()
    })
  })

  document.querySelectorAll('[data-registration-seat-request]').forEach((button) => {
    button.addEventListener('click', () => {
      selectRegistrationPlan(user.id, user.schedulePreferences?.primaryPlanId || 'plan-a', { name: user.name })
      const baseSchedulePreferences = getBaseSchedulePreferences(user.id)
      saveSchedulePreferenceOverride(user.id, {
        ...baseSchedulePreferences,
        ...(user.schedulePreferences || {}),
        registrationSelectedCourse: button.dataset.registrationSeatRequest,
        registrationSeatRequestCourse: button.dataset.registrationSeatRequest,
        registrationRequestView: 'request',
      })
      renderApp()
    })
  })

  document.querySelectorAll('[data-registration-waitlist-response]').forEach((button) => {
    button.addEventListener('click', () => {
      respondToWaitlistOffer(user.id, button.dataset.registrationWaitlistResponse, { name: user.name })
      renderApp()
    })
  })

  document.querySelectorAll('[data-schedule-pref]').forEach((control) => {
    control.addEventListener('change', (event) => {
      const key = event.target.dataset.schedulePref
      const baseSchedulePreferences = getBaseSchedulePreferences(user.id)
      const currentSchedulePreferences = {
        ...baseSchedulePreferences,
        ...(user.schedulePreferences || {}),
      }

      const nextSchedulePreferences = {
        ...currentSchedulePreferences,
      }

      if (key === 'earliestClassTime' || key === 'latestClassTime') {
        nextSchedulePreferences[key] = event.target.value
      }

      if (key === 'noFridayClasses') {
        const excludedDays = new Set(nextSchedulePreferences.excludedDays || [])

        if (event.target.checked) {
          excludedDays.add('Friday')
        } else {
          excludedDays.delete('Friday')
        }

        nextSchedulePreferences.excludedDays = [...excludedDays]
      }

      if (key === 'protectWorkBlocks') {
        nextSchedulePreferences.workBlocks = event.target.checked
          ? [...(baseSchedulePreferences.workBlocks || [])]
          : []
      }

      if (key === 'preferOnline') {
        nextSchedulePreferences.preferredModalities = event.target.checked
          ? ['Online', 'Hybrid']
          : ['In person']
      }

      saveSchedulePreferenceOverride(user.id, nextSchedulePreferences)
      renderApp()
    })
  })

  document.querySelectorAll('[data-schedule-edit]').forEach((control) => {
    control.addEventListener('change', (event) => {
      const key = event.target.dataset.scheduleEdit
      const nextScheduleBEdits = {
        ...(user.scheduleEdits?.scheduleB || {}),
      }

      if (key === 'bioTime' || key === 'statsMode') {
        nextScheduleBEdits[key] = event.target.value
      }

      if (key === 'addEveningLab') {
        nextScheduleBEdits.addEveningLab = event.target.checked
      }

      saveScheduleEditOverride(user.id, {
        ...(user.scheduleEdits || {}),
        scheduleB: nextScheduleBEdits,
      })
      renderApp()
    })
  })

  document.querySelectorAll('[data-reset-schedule-preferences]').forEach((button) => {
    button.addEventListener('click', () => {
      resetSchedulePreferenceOverride(button.dataset.resetSchedulePreferences)
      renderApp()
    })
  })

  document.querySelectorAll('[data-reset-schedule-edits]').forEach((button) => {
    button.addEventListener('click', () => {
      resetScheduleEditOverride(button.dataset.resetScheduleEdits)
      renderApp()
    })
  })

  document.querySelectorAll('[data-catalog-rag-role]').forEach((select) => {
    select.addEventListener('change', (event) => {
      saveCatalogWorkbenchOverride(user.id, {
        ...getCatalogWorkbenchState(user.id, user),
        roleKey: event.target.value,
      }, user)
      renderApp()
    })
  })

  document.querySelectorAll('[data-catalog-rag-query]').forEach((control) => {
    control.addEventListener('input', (event) => {
      saveCatalogWorkbenchOverride(user.id, {
        ...getCatalogWorkbenchState(user.id, user),
        queryText: event.target.value,
      }, user)
      renderApp()
    })
  })

  document.querySelectorAll('[data-catalog-rag-prompt]').forEach((button) => {
    button.addEventListener('click', () => {
      saveCatalogWorkbenchOverride(user.id, {
        ...getCatalogWorkbenchState(user.id, user),
        queryText: button.dataset.catalogRagPrompt || '',
      }, user)
      renderApp()
    })
  })

  document.querySelectorAll('[data-submit-catalog-query]').forEach((button) => {
    button.addEventListener('click', () => { runCatalogQuery(user) })
  })

  document.querySelectorAll('[data-reset-catalog-rag]').forEach((button) => {
    button.addEventListener('click', () => {
      resetCatalogWorkbenchOverride(button.dataset.resetCatalogRag)
      renderApp()
    })
  })

  document.querySelectorAll('[data-catalog-marketplace-view]').forEach((button) => {
    button.addEventListener('click', () => {
      saveCatalogWorkbenchOverride(user.id, {
        ...getCatalogWorkbenchState(user.id, user),
        catalogView: button.dataset.catalogMarketplaceView,
      }, user)
      renderApp()
    })
  })

  document.querySelectorAll('[data-catalog-interest]').forEach((button) => {
    button.addEventListener('click', () => {
      const current = getCatalogWorkbenchState(user.id, user)
      const interest = button.dataset.catalogInterest
      const interests = current.interests.includes(interest)
        ? current.interests.filter((value) => value !== interest)
        : [...current.interests, interest]
      saveCatalogWorkbenchOverride(user.id, { ...current, interests }, user)
      renderApp()
    })
  })

  document.querySelectorAll('[data-catalog-marketplace-action]').forEach((button) => {
    button.addEventListener('click', () => {
      const action = button.dataset.catalogMarketplaceAction
      const queryText = action === 'scenario'
        ? 'Which additional sections have validated demand, staffing, room, and margin evidence?'
        : action === 'brief'
          ? 'What evidence and approvals are required before publishing a new curriculum?'
          : `Why is ${button.dataset.catalogCourse || 'this option'} in or out of my virtual catalog?`
      saveCatalogWorkbenchOverride(user.id, {
        ...getCatalogWorkbenchState(user.id, user),
        queryText,
      }, user)
      renderApp()
    })
  })

  const saveGradebookStatus = (nextState, message) => {
    saveGradebookState(user.id, {
      ...nextState,
      importStatus: message,
    })
  }

  const gradebookMutatingActions = new Set([
    'save-metadata',
    'load-roster',
    'reset-gradebook',
    'previous-student',
    'save-next',
    'import-sheet',
    'parse-ocr-text',
    'run-ocr-file',
    'start-voice',
    'parse-voice',
    'apply-default',
    'apply-curve',
    'finalize-gradebook',
  ])

  const canEditGradebook = hasGradebookEditAccessController(user)

  document.querySelectorAll('[data-grades-assignment], [data-grades-section], [data-grades-student-search]').forEach((control) => {
    control.addEventListener('input', (event) => {
      const currentState = getGradebookState(user.id)
      if (!canEditGradebook || currentState.finalized) {
        return
      }
      const nextState = {
        ...currentState,
        assignment: control.dataset.gradesAssignment ? event.target.value : currentState.assignment,
        section: control.dataset.gradesSection ? event.target.value : currentState.section,
        studentSearch: control.dataset.gradesStudentSearch ? event.target.value : currentState.studentSearch,
      }
      saveGradebookState(user.id, nextState)
    })
    control.addEventListener('change', (event) => {
      const currentState = getGradebookState(user.id)
      const nextState = {
        ...currentState,
        assignment: control.dataset.gradesAssignment ? event.target.value : currentState.assignment,
        section: control.dataset.gradesSection ? event.target.value : currentState.section,
        studentSearch: control.dataset.gradesStudentSearch ? event.target.value : currentState.studentSearch,
      }
      saveGradebookState(user.id, nextState)
      renderApp()
    })
  })

  document.querySelectorAll('[data-grades-roster]').forEach((textarea) => {
    textarea.addEventListener('input', (event) => {
      const currentState = getGradebookState(user.id)
      if (!canEditGradebook || currentState.finalized) {
        return
      }
      saveGradebookState(user.id, {
        ...currentState,
        rosterText: event.target.value,
      })
    })
  })

  document.querySelectorAll('[data-grades-ocr-text]').forEach((textarea) => {
    textarea.addEventListener('input', (event) => {
      const currentState = getGradebookState(user.id)
      if (!canEditGradebook || currentState.finalized) {
        return
      }
      saveGradebookState(user.id, {
        ...currentState,
        ocrText: event.target.value,
      })
    })
  })

  document.querySelectorAll('[data-grades-voice-text], [data-grades-default-grade], [data-grades-default-comment], [data-grades-default-exceptions], [data-grades-curve-adjustment]').forEach((control) => {
    const persist = (event, shouldRender = false) => {
      const currentState = getGradebookState(user.id)
      if (!canEditGradebook || currentState.finalized) return
      const nextState = {
        ...currentState,
        voiceText: control.dataset.gradesVoiceText ? event.target.value : currentState.voiceText,
        defaultGrade: control.dataset.gradesDefaultGrade ? event.target.value : currentState.defaultGrade,
        defaultComment: control.dataset.gradesDefaultComment ? event.target.value : currentState.defaultComment,
        defaultExceptionsText: control.dataset.gradesDefaultExceptions ? event.target.value : currentState.defaultExceptionsText,
        curveAdjustment: control.dataset.gradesCurveAdjustment ? Number.parseFloat(event.target.value) : currentState.curveAdjustment,
      }
      saveGradebookState(user.id, nextState)
      if (shouldRender) renderApp()
    }
    control.addEventListener('input', (event) => persist(event, false))
    control.addEventListener('change', (event) => persist(event, true))
  })

  document.querySelectorAll('[data-grades-demo-source]').forEach((button) => {
    button.addEventListener('click', () => {
      const currentState = getGradebookState(user.id)
      const sourceId = button.dataset.gradesDemoSource
      const seededRows = buildDemoGradeSourceRows(sourceId)

      saveGradebookStatus(
        {
          ...currentState,
          teacherName: String(document.querySelector('[data-grades-teacher]')?.value || currentState.teacherName || '').trim(),
          className: String(document.querySelector('[data-grades-class]')?.value || currentState.className || '').trim(),
          students: seededRows.map((row, index) => ({
            id: row.id || `student-${index + 1}`,
            name: row.name,
            grade: row.grade,
            comment: row.comment,
            source: row.source,
          })),
          activeIndex: 0,
        },
        `Loaded demo grades from ${normalizeGradebookSourceName(sourceId)}.`,
      )
      renderApp()
    })
  })

  document.querySelectorAll('[data-grades-action]').forEach((button) => {
    button.addEventListener('click', async () => {
      const action = button.dataset.gradesAction
      const currentState = getGradebookState(user.id)
      const teacherInput = document.querySelector('[data-grades-teacher]')
      const classInput = document.querySelector('[data-grades-class]')
      const rosterInput = document.querySelector('[data-grades-roster]')
      const ocrTextarea = document.querySelector('[data-grades-ocr-text]')

      if (action === 'export-csv') {
        const csvContent = serializeGradebookCsvExport(currentState)
        const classSlug = (currentState.className || 'class').toLowerCase().replace(/[^a-z0-9]+/g, '-')
        const fileName = `${classSlug || 'class'}-grades.csv`
        downloadTextFile({
          content: csvContent,
          fileName,
          mimeType: 'text/csv;charset=utf-8',
        })
        saveGradebookStatus(currentState, `Exported ${currentState.students.length} grade rows to CSV.`)
        renderApp()
        return
      }

      if (action === 'unlock-gradebook') {
        if (!canEditGradebook) {
          saveGradebookStatus(currentState, 'Read-only mode: only teacher or registrar personas can unlock grades.')
          renderApp()
          return
        }

        saveGradebookStatus(
          appendGradebookAuditEntryController({
            ...currentState,
            finalized: false,
            finalizedAt: '',
            finalizedBy: '',
          }, {
            action: 'unlock',
            actor: user.name,
            timestamp: new Date().toISOString(),
            note: 'Gradebook reopened for editing.',
          }),
          'Gradebook unlocked for edits.',
        )
        renderApp()
        return
      }

      if (gradebookMutatingActions.has(action) && !canEditGradebook) {
        saveGradebookStatus(currentState, 'Read-only mode: only teacher or registrar personas can edit grades.')
        renderApp()
        return
      }

      if (gradebookMutatingActions.has(action) && currentState.finalized) {
        saveGradebookStatus(currentState, 'Gradebook is finalized. Unlock it before making changes.')
        renderApp()
        return
      }

      if (action === 'start-voice') {
        const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition
        if (!Recognition) {
          saveGradebookStatus(currentState, 'Microphone capture is unavailable in this browser. Paste a reviewed call-and-response transcript instead.')
          renderApp()
          return
        }
        const recognition = new Recognition()
        recognition.lang = 'en-US'
        recognition.interimResults = false
        recognition.maxAlternatives = 1
        recognition.onresult = (event) => {
          const transcript = Array.from(event.results).map((result) => result[0]?.transcript || '').join('\n').trim()
          const latest = getGradebookState(user.id)
          saveGradebookStatus({ ...latest, voiceText: latest.voiceText ? `${latest.voiceText}\n${transcript}` : transcript }, 'Voice captured. Review the transcript before loading grades.')
          renderApp()
        }
        recognition.onerror = () => {
          saveGradebookStatus(getGradebookState(user.id), 'Voice capture did not complete. You can paste or edit the transcript manually.')
          renderApp()
        }
        recognition.start()
        saveGradebookStatus(currentState, 'Listening for one grade-entry response…')
        return
      }

      if (action === 'parse-voice') {
        const voiceTextarea = document.querySelector('[data-grades-voice-text]')
        const voiceText = String(voiceTextarea?.value || currentState.voiceText || '').trim()
        const rows = parseVoiceGradeResponses(voiceText)
        if (!rows.length) {
          saveGradebookStatus(currentState, 'No valid voice transcript rows found. Use: Student Name | Grade | optional comment.')
        } else {
        saveGradebookStatus({ ...currentState, voiceText, students: mergeGradebookRowsController(currentState.students, rows), activeIndex: 0 }, `Loaded ${rows.length} reviewed voice response${rows.length === 1 ? '' : 's'}.`)
        }
        renderApp()
        return
      }

      if (action === 'apply-default') {
        const defaultGrade = document.querySelector('[data-grades-default-grade]')?.value || currentState.defaultGrade
        const defaultComment = document.querySelector('[data-grades-default-comment]')?.value || currentState.defaultComment
        const exceptionsText = document.querySelector('[data-grades-default-exceptions]')?.value || currentState.defaultExceptionsText
        const result = applyDefaultGradeWithExceptions({ students: currentState.students, defaultGrade, defaultComment, exceptionsText })
        if (!currentState.students.length) {
          saveGradebookStatus(currentState, 'Load a roster before applying a default grade.')
        } else if (result.error) {
          saveGradebookStatus(currentState, result.error)
        } else {
          saveGradebookStatus({ ...currentState, defaultGrade, defaultComment, defaultExceptionsText: exceptionsText, students: result.students }, `Applied ${defaultGrade} to ${result.applied} students with ${result.exceptions.length} named exception${result.exceptions.length === 1 ? '' : 's'}.`)
        }
        renderApp()
        return
      }

      if (action === 'apply-curve') {
        const adjustment = Number.parseFloat(document.querySelector('[data-grades-curve-adjustment]')?.value || currentState.curveAdjustment)
        const preview = buildCurvePreview({ students: currentState.students, adjustment })
        const updates = new Map(preview.changes.map((change) => [change.id, change]))
        const students = currentState.students.map((student) => {
          const change = updates.get(student.id)
          return change ? { ...student, grade: change.to, source: 'curve_reviewed' } : student
        })
        saveGradebookStatus({ ...currentState, curveAdjustment: adjustment, students }, `Applied reviewed ${adjustment >= 0 ? '+' : ''}${adjustment.toFixed(1)} curve adjustment to ${preview.changes.length} grade${preview.changes.length === 1 ? '' : 's'}.`)
        renderApp()
        return
      }

      if (action === 'finalize-gradebook') {
        const finalizeValidation = getGradebookFinalizeValidationController(currentState)
        if (!finalizeValidation.canFinalize) {
          if (!currentState.students.length) {
            saveGradebookStatus(currentState, 'Load at least one student before finalizing.')
          } else {
            const missingPreview = finalizeValidation.missingNames.join(', ')
            saveGradebookStatus(
              currentState,
              `Finalize blocked: ${finalizeValidation.missingCount} student(s) missing grades (${missingPreview}${finalizeValidation.hasMoreMissing ? ', ...' : ''}).`,
            )
          }
          renderApp()
          return
        }

        const finalizedBy = String(teacherInput?.value || currentState.teacherName || user.name || '').trim() || user.name
        const finalizedState = appendGradebookAuditEntryController({
          ...currentState,
          finalized: true,
          finalizedAt: new Date().toISOString(),
          finalizedBy,
        }, {
          action: 'finalize',
          actor: finalizedBy,
          timestamp: new Date().toISOString(),
          note: `Finalized ${currentState.students.length} student records.`,
        })
        saveGradebookStatus(finalizedState, 'Gradebook finalized. Export CSV or unlock to continue edits.')
        finalizedState.students.forEach((student) => {
          if (student.name && student.grade) {
            sendGradebookCompletionToStudentPortal({
              studentName: student.name,
              teacherName: finalizedBy,
              className: finalizedState.className || currentState.className || 'Course',
              grade: student.grade,
              source: student.source || 'teacher_prompt',
              comment: student.comment,
            })
          }
        })
        renderApp()
        return
      }

      if (action === 'save-metadata') {
        saveGradebookStatus(
          {
            ...currentState,
            teacherName: String(teacherInput?.value || '').trim(),
            className: String(classInput?.value || '').trim(),
          },
          'Saved teacher and class details.',
        )
        renderApp()
        return
      }

      if (action === 'load-roster') {
        const rosterText = String(rosterInput?.value || currentState.rosterText || '')
        const names = rosterText
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean)
        const existingByName = new Map(currentState.students.map((student) => [student.name.toLowerCase(), student]))
        const students = names.map((name, index) => {
          const existing = existingByName.get(name.toLowerCase())
          return {
            id: existing?.id || `student-${index + 1}`,
            name,
            grade: existing?.grade || '',
            comment: existing?.comment || '',
            source: existing?.source || 'manual',
          }
        })
        saveGradebookStatus(
          {
            ...currentState,
            teacherName: String(teacherInput?.value || currentState.teacherName || '').trim(),
            className: String(classInput?.value || currentState.className || '').trim(),
            rosterText,
            students,
            activeIndex: 0,
          },
          students.length ? `Loaded ${students.length} student roster entries.` : 'No roster rows found.',
        )
        renderApp()
        return
      }

      if (action === 'reset-gradebook') {
        saveGradebookState(user.id, {
          teacherName: String(teacherInput?.value || '').trim(),
          className: String(classInput?.value || '').trim(),
          rosterText: '',
          ocrText: '',
          voiceText: '',
          defaultGrade: 'B',
          defaultComment: '',
          defaultExceptionsText: '',
          curveAdjustment: 0.3,
          finalized: false,
          finalizedAt: '',
          finalizedBy: '',
          lockHistory: [],
          students: [],
          activeIndex: 0,
          importStatus: 'Gradebook reset.',
        })
        renderApp()
        return
      }

      if (action === 'previous-student') {
        saveGradebookStatus(
          {
            ...currentState,
            activeIndex: Math.max(0, currentState.activeIndex - 1),
          },
          'Moved to previous student.',
        )
        renderApp()
        return
      }

      if (action === 'save-next') {
        const gradeInput = document.querySelector('[data-grades-grade]')
        const commentInput = document.querySelector('[data-grades-comment]')
        const index = Number.parseInt(button.dataset.gradesStudentIndex || '', 10)
        const activeIndex = Number.isNaN(index) ? currentState.activeIndex : index

        if (!currentState.students[activeIndex]) {
          saveGradebookStatus(currentState, 'No active student selected for grading.')
          renderApp()
          return
        }

        const grade = String(gradeInput?.value || '').trim().toUpperCase()
        const comment = String(commentInput?.value || '').trim()
        const students = currentState.students.map((student, studentIndex) => {
          if (studentIndex !== activeIndex) {
            return student
          }
          return {
            ...student,
            grade: GRADEBOOK_GRADE_OPTIONS.includes(grade) ? grade : '',
            comment,
            source: student.source || 'teacher_prompt',
          }
        })

        const nextPendingIndex = students.findIndex((student, studentIndex) => studentIndex > activeIndex && !student.grade)
        const nextIndex = nextPendingIndex >= 0
          ? nextPendingIndex
          : Math.min(activeIndex + 1, Math.max(0, students.length - 1))

        const savedStudent = students[activeIndex]
        saveGradebookStatus(
          {
            ...currentState,
            teacherName: String(teacherInput?.value || currentState.teacherName || '').trim(),
            className: String(classInput?.value || currentState.className || '').trim(),
            students,
            activeIndex: nextIndex,
          },
          `Saved grade for ${savedStudent.name}.`,
        )
        if (savedStudent?.name && savedStudent?.grade) {
          sendGradebookCompletionToStudentPortal({
            studentName: savedStudent.name,
            teacherName: String(teacherInput?.value || currentState.teacherName || user.name || '').trim(),
            className: String(classInput?.value || currentState.className || '').trim(),
            grade: savedStudent.grade,
            source: savedStudent.source || 'teacher_prompt',
            comment: savedStudent.comment,
          })
        }
        renderApp()
        return
      }

      if (action === 'import-sheet') {
        const fileInput = document.querySelector('[data-grades-sheet-file]')
        const file = fileInput?.files?.[0]

        if (!file) {
          saveGradebookStatus(currentState, 'Choose a spreadsheet file first.')
          renderApp()
          return
        }

        try {
        const text = await readFileAsTextController(file)
        const rows = parseDelimitedGradeRowsController(text, 'spreadsheet')
          saveGradebookStatus(
            {
              ...currentState,
              teacherName: String(teacherInput?.value || currentState.teacherName || '').trim(),
              className: String(classInput?.value || currentState.className || '').trim(),
              students: rows.map((row, index) => ({
                id: `student-${index + 1}`,
                name: row.name,
                grade: row.grade,
                comment: row.comment,
                source: row.source,
              })),
              activeIndex: 0,
            },
            rows.length ? `Imported ${rows.length} spreadsheet rows.` : 'No grade rows found in spreadsheet.',
          )
        } catch (error) {
          saveGradebookStatus(currentState, error instanceof Error ? error.message : 'Spreadsheet import failed.')
        }

        renderApp()
        return
      }

      if (action === 'parse-ocr-text') {
        const ocrText = String(ocrTextarea?.value || currentState.ocrText || '').trim()
        if (!ocrText) {
          saveGradebookStatus(currentState, 'Paste OCR text before parsing.')
          renderApp()
          return
        }

        const parsed = parseOcrGradeRowsController(ocrText)
        saveGradebookStatus(
          {
            ...currentState,
            teacherName: parsed.teacherName || String(teacherInput?.value || currentState.teacherName || '').trim(),
            className: parsed.className || String(classInput?.value || currentState.className || '').trim(),
            ocrText,
            students: parsed.rows.map((row, index) => ({
              id: `student-${index + 1}`,
              name: row.name,
              grade: row.grade,
              comment: row.comment,
              source: row.source,
            })),
            activeIndex: 0,
          },
          parsed.rows.length ? `Parsed ${parsed.rows.length} OCR grade rows.` : 'No grade rows found in OCR text.',
        )
        renderApp()
        return
      }

      if (action === 'run-ocr-file') {
        const fileInput = document.querySelector('[data-grades-ocr-file]')
        const file = fileInput?.files?.[0]

        if (!file) {
          saveGradebookStatus(currentState, 'Choose an OCR file first.')
          renderApp()
          return
        }

        try {
          saveGradebookStatus(currentState, 'Running OCR import...')
          const ocrText = await runOcrForFileController(file)
          const parsed = parseOcrGradeRowsController(ocrText)
          saveGradebookStatus(
            {
              ...currentState,
              teacherName: parsed.teacherName || String(teacherInput?.value || currentState.teacherName || '').trim(),
              className: parsed.className || String(classInput?.value || currentState.className || '').trim(),
              ocrText,
              students: parsed.rows.map((row, index) => ({
                id: `student-${index + 1}`,
                name: row.name,
                grade: row.grade,
                comment: row.comment,
                source: row.source,
              })),
              activeIndex: 0,
            },
            parsed.rows.length ? `OCR loaded ${parsed.rows.length} students.` : 'OCR completed but found no grade rows.',
          )
        } catch (error) {
          saveGradebookStatus(currentState, error instanceof Error ? error.message : 'OCR import failed.')
        }
        renderApp()
      }
    })
  })

  const updateRecruitingWorkbench = (event) => {
    const key = event.target.dataset.recruitingControl

    if (!key) {
      return
    }

    const currentRecruitingWorkbench = getRecruitingWorkbenchState(user.id)
    const nextValue = event.target.type === 'range'
      ? Number.parseInt(event.target.value, 10)
      : event.target.type === 'checkbox'
      ? event.target.checked
      : event.target.value

    saveRecruitingWorkbenchOverride(user.id, {
      ...currentRecruitingWorkbench,
      [key]: nextValue,
    })
    renderApp()
  }

  document.querySelectorAll('[data-recruiting-control]').forEach((control) => {
    control.addEventListener('change', updateRecruitingWorkbench)

    if (control.type === 'range' || control.tagName === 'TEXTAREA') {
      control.addEventListener('input', updateRecruitingWorkbench)
    }
  })

  document.querySelectorAll('[data-recruiting-template]').forEach((button) => {
    button.addEventListener('click', () => {
      const templateId = button.dataset.recruitingTemplate
      const workflowPrompt = RECRUITING_WORKFLOW_TEMPLATES[templateId]

      if (!workflowPrompt) {
        return
      }

      saveRecruitingWorkbenchOverride(user.id, {
        ...getRecruitingWorkbenchState(user.id),
        workflowPrompt,
      })
      renderApp()
    })
  })

  document.querySelectorAll('[data-recruiting-map-prompt]').forEach((button) => {
    button.addEventListener('click', () => {
      const promptIndex = Number.parseInt(button.dataset.recruitingMapPrompt || '', 10)
      const nextPrompt = recruitingWorkspaceModel.cohortMapPrompts[promptIndex]

      if (!nextPrompt) {
        return
      }

      saveRecruitingWorkbenchOverride(user.id, {
        ...getRecruitingWorkbenchState(user.id),
        mapQuery: nextPrompt,
      })
      renderApp()
    })
  })

  document.querySelectorAll('[data-campus-map-school]').forEach((select) => {
    select.addEventListener('change', (event) => {
      const nextCampusKey = event.target.value
      const nextCampusConfig = CAMPUS_SCHOOL_PRESETS[nextCampusKey] || CAMPUS_SCHOOL_PRESETS.pitt

      saveCampusMapState({
        ...campusMapState,
        campusKey: nextCampusKey,
        queryText: nextCampusConfig.defaultQuery || CAMPUS_MAP_DEFAULTS.queryText,
      })
      renderApp()
    })
  })

  document.querySelectorAll('[data-campus-incident-id]').forEach((button) => {
    button.addEventListener('click', () => {
      const nextIncidentId = button.dataset.campusIncidentId

      if (!nextIncidentId) {
        return
      }

      saveCampusMapState({
        ...campusMapState,
        selectedIncidentId: nextIncidentId,
      })
      renderApp()
    })
  })

  document.querySelectorAll('[data-campus-incident-filter]').forEach((button) => {
    button.addEventListener('click', () => {
      const nextSeverity = button.dataset.campusIncidentFilter || 'all'

      saveCampusMapState({
        ...campusMapState,
        incidentSeverity: nextSeverity,
      })
      renderApp()
    })
  })

  document.querySelectorAll('[data-campus-jira-sync]').forEach((button) => {
    button.addEventListener('click', () => {
      const incidentId = button.dataset.campusJiraSync

      if (!incidentId) {
        return
      }

      const nextSyncMap = {
        ...(campusMapState.lastJiraSyncByIncident || {}),
        [incidentId]: new Date().toISOString(),
      }

      saveCampusMapState({
        ...campusMapState,
        lastJiraSyncByIncident: nextSyncMap,
      })
      renderApp()
    })
  })

  document.querySelectorAll('[data-campus-jira-open]').forEach((button) => {
    button.addEventListener('click', () => {
      const incidentId = button.dataset.campusJiraOpen
      const matchingIncident = (CAMPUS_VISUALIZER_MODEL.incidents || []).find((incident) => incident.id === incidentId)

      if (!matchingIncident) {
        return
      }

      const metadata = buildCampusIncidentJiraMetadata(matchingIncident)
      window.alert(`${metadata.issueKey} • ${metadata.project} • ${metadata.status}`)
    })
  })

  document.querySelectorAll('[data-campus-view]').forEach((button) => {
    button.addEventListener('click', () => {
      const nextView = button.dataset.campusView

      if (!nextView) {
        return
      }

      saveCampusMapState({
        ...campusMapState,
        viewMode: nextView,
      })
      renderApp()
    })
  })

  document.querySelectorAll('[data-campus-query-mode]').forEach((button) => {
    button.addEventListener('click', () => {
      const nextMode = button.dataset.campusQueryMode

      if (!nextMode) {
        return
      }

      saveCampusMapState({
        ...campusMapState,
        queryMode: nextMode,
      })
      renderApp()
    })
  })

  document.querySelectorAll('[data-campus-map-cohort]').forEach((select) => {
    select.addEventListener('change', (event) => {
      saveCampusMapState({
        ...campusMapState,
        cohort: event.target.value,
      })
      renderApp()
    })
  })

  document.querySelectorAll('[data-campus-map-query]').forEach((textarea) => {
    textarea.addEventListener('input', (event) => {
      saveCampusMapState({
        ...campusMapState,
        queryText: event.target.value,
      })
    })
  })

  document.querySelectorAll('[data-campus-map-preset]').forEach((button) => {
    button.addEventListener('click', () => {
      saveCampusMapState({
        ...campusMapState,
        queryText: button.dataset.campusMapPreset,
      })
      renderApp()
    })
  })

  document.querySelectorAll('[data-campus-map-run]').forEach((button) => {
    button.addEventListener('click', () => {
      renderApp()
    })
  })

  document.querySelectorAll('[data-campus-voice-button]').forEach((button) => {
    button.addEventListener('click', () => {
      const SpeechRecognitionConstructor = window.SpeechRecognition || window.webkitSpeechRecognition

      if (!SpeechRecognitionConstructor) {
        saveCampusMapState({
          ...campusMapState,
          queryText: 'Show me all prospects who have offers that haven\'t accepted',
          queryMode: 'voice',
        })
        renderApp()
        return
      }

      const recognition = new SpeechRecognitionConstructor()
      recognition.lang = 'en-US'
      recognition.interimResults = false
      recognition.maxAlternatives = 1
      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript || 'Show me where Joe Smith is on campus'
        saveCampusMapState({
          ...campusMapState,
          queryText: transcript,
          queryMode: 'voice',
        })
        renderApp()
      }
      recognition.start()
    })
  })

  document.querySelectorAll('[data-recruiting-map-tile]').forEach((button) => {
    button.addEventListener('click', () => {
      const selectedMapRegion = button.dataset.recruitingMapTile

      if (!selectedMapRegion) {
        return
      }

      saveRecruitingWorkbenchOverride(user.id, {
        ...getRecruitingWorkbenchState(user.id),
        selectedMapRegion,
      })
      renderApp()
    })
  })

  document.querySelectorAll('[data-recruiting-command-template]').forEach((button) => {
    button.addEventListener('click', () => {
      const templateId = button.dataset.recruitingCommandTemplate
      const campaignCommand = RECRUITING_COMMAND_TEMPLATES[templateId]

      if (!campaignCommand) {
        return
      }

      saveRecruitingWorkbenchOverride(user.id, {
        ...getRecruitingWorkbenchState(user.id),
        campaignCommand,
      })
      renderApp()
    })
  })

  document.querySelectorAll('[data-recruiting-wizard-action]').forEach((button) => {
    button.addEventListener('click', () => {
      const action = button.dataset.recruitingWizardAction
      const currentState = getRecruitingWorkbenchState(user.id)

      if (action === 'start') {
        saveRecruitingWorkbenchOverride(user.id, {
          ...currentState,
          campaignWizardActive: true,
          campaignWizardStep: 0,
          campaignDashboardRequested: false,
        })
        renderApp()
        return
      }

      if (action === 'fill_from_command') {
        const campaignPlan = buildRecruitingCampaignPlanModel(user)
        saveRecruitingWorkbenchOverride(user.id, {
          ...currentState,
          ...buildRecruitingCampaignWizardDefaults(campaignPlan),
        })
        renderApp()
        return
      }

      if (action === 'back') {
        saveRecruitingWorkbenchOverride(user.id, {
          ...currentState,
          campaignWizardActive: true,
          campaignWizardStep: Math.max(0, currentState.campaignWizardStep - 1),
        })
        renderApp()
        return
      }

      if (action === 'next') {
        saveRecruitingWorkbenchOverride(user.id, {
          ...currentState,
          campaignWizardActive: true,
          campaignWizardStep: Math.min(RECRUITING_CAMPAIGN_WIZARD_STEPS.length - 1, currentState.campaignWizardStep + 1),
        })
        renderApp()
        return
      }

      if (action === 'request_dashboard') {
        saveRecruitingWorkbenchOverride(user.id, {
          ...currentState,
          campaignDashboardRequested: true,
          campaignWizardActive: true,
          campaignWizardStep: RECRUITING_CAMPAIGN_WIZARD_STEPS.length - 1,
        })
        renderApp()
        return
      }

      if (action === 'reset') {
        saveRecruitingWorkbenchOverride(user.id, {
          ...currentState,
          ...buildRecruitingCampaignWizardDefaults(buildRecruitingCampaignPlanModel(user)),
          campaignWizardActive: false,
          campaignDashboardRequested: false,
          campaignWizardStep: 0,
        })
        renderApp()
      }
    })
  })

  document.querySelectorAll('[data-reset-recruiting-workbench]').forEach((button) => {
    button.addEventListener('click', () => {
      resetRecruitingWorkbenchOverride(button.dataset.resetRecruitingWorkbench)
      renderApp()
    })
  })

  document.querySelectorAll('[data-download-recruiting-workflow="ready"]').forEach((button) => {
    button.addEventListener('click', () => {
      const exportModel = buildRecruitingWorkflowExportModel(getActiveUser())
      const blob = new Blob([exportModel.preview], { type: 'application/json;charset=utf-8' })
      const downloadUrl = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = downloadUrl
      link.download = exportModel.fileName
      document.body.append(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 0)
    })
  })

  document.querySelectorAll('[data-download-ics="ready"]').forEach((button) => {
    button.addEventListener('click', () => {
      const activeCalendarDownload = buildAIRouterExampleViewModel(getActiveUser()).calendarIcsDownload

      if (!activeCalendarDownload) {
        return
      }

      const blob = new Blob([activeCalendarDownload.content], { type: 'text/calendar;charset=utf-8' })
      const downloadUrl = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = downloadUrl
      link.download = activeCalendarDownload.fileName
      document.body.append(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 0)
    })
  })

  document.querySelectorAll('[data-lifecycle-simulation-action]').forEach((button) => {
    button.addEventListener('click', () => {
      const action = button.dataset.lifecycleSimulationAction
      const journeyKey = button.dataset.lifecycleJourney

      if (!journeyKey) {
        return
      }

      const currentState = getLifecycleSimulationState(user.id, journeyKey)

      if (action === 'run') {
        saveLifecycleSimulationState(user.id, journeyKey, {
          hasSimulated: true,
          promoted: false,
          runCount: currentState.runCount + 1,
          lastRunLabel: SIMULATION_RUN_FORMATTER.format(new Date()),
        })
        renderApp()
        return
      }

      if (action === 'toggle_filter') {
        saveLifecycleSimulationState(user.id, journeyKey, {
          filterMode: currentState.filterMode === 'unresolved' ? 'all' : 'unresolved',
        })
        renderApp()
        return
      }

      if (action === 'promote') {
        saveLifecycleSimulationState(user.id, journeyKey, {
          hasSimulated: true,
          promoted: true,
        })
        renderApp()
        return
      }

      if (action === 'reset') {
        resetLifecycleSimulationState(user.id, journeyKey)
        renderApp()
      }
    })
  })

  document.querySelectorAll('[data-route]').forEach((button) => {
    button.addEventListener('click', () => {
      const route = button.dataset.route
      window.location.hash = route
    })
  })

  document.querySelectorAll('[data-fa-work-action]').forEach((button) => {
    button.addEventListener('click', () => {
      const action = button.dataset.faWorkAction
      const interview = resumeIMBaselineInterview(getFinancialAidWorkPortalState())

      if (action === 'back') {
        interview.goBack(1)
        saveFinancialAidWorkPortalState(interview.saveState())
      }

      if (action === 'skip') {
        interview.skipCurrentStep('Student chose to skip for now.')
        saveFinancialAidWorkPortalState(interview.saveState())
      }

      if (action === 'save') {
        saveFinancialAidWorkPortalState(interview.saveState())
      }

      renderApp()
    })
  })

  document.querySelectorAll('[data-fa-email-action]').forEach((button) => {
    button.addEventListener('click', () => {
      const user = getActiveUser()
      const inbox = readSystemEmailInbox()
      const seededEmail = [
        {
          from: 'aid-decisions@campus.example',
          subject: 'Aid award decision: accepted',
          body: `Student ID: ${user.id}\nAward amount: $12,500.\nCongratulations, your aid package was approved and your financial aid status has been updated.`,
          studentId: user.id,
        },
        {
          from: 'aid-decisions@campus.example',
          subject: 'Aid award decision: denied',
          body: `Student ID: ${user.id}\nWe are unable to award funding this cycle. Additional documentation is required before reconsideration.`,
          studentId: user.id,
        },
      ]
      const nextInbox = inbox.length ? inbox : seededEmail
      const processed = nextInbox
        .map((message) => processIncomingAidDecisionEmail({ studentId: user.id, email: message }))
        .filter((entry) => entry.updated)

      if (processed.length) {
        const latestMessage = processed[processed.length - 1].portalMessage
        const persistedInbox = [...nextInbox, latestMessage]
        writeSystemEmailInbox(persistedInbox)
      }

      renderApp()
    })
  })

  const aidForm = document.querySelector('#student-aid-discovery-form')
  if (aidForm) {
    aidForm.addEventListener('submit', (event) => {
      event.preventDefault()
      const formData = new FormData(aidForm)
      const nextState = getStudentAidDiscoveryState()
      nextState.profile = {
        ...nextState.profile,
        enrollment: formData.get('enrollment') || 'full_time',
        program: formData.get('program') || 'engineering',
        gpa: formData.get('gpa') || '3.7',
        residency: formData.get('residency') || 'in_state',
        incomeBand: formData.get('incomeBand') || 'low',
        campus: formData.get('campus') || 'on_campus',
        firstGen: formData.get('firstGen') === 'on',
      }
      saveStudentAidDiscoveryState(nextState)
      renderApp()
    })
  }

  const aidResetButton = document.querySelector('[data-aid-reset="true"]')
  if (aidResetButton) {
    aidResetButton.addEventListener('click', () => {
      saveStudentAidDiscoveryState({
        profile: defaultStudentAidDiscoveryProfile(),
        appliedIds: [],
      })
      renderApp()
    })
  }

  document.querySelectorAll('[data-aid-apply]').forEach((button) => {
    button.addEventListener('click', () => {
      const opportunityId = button.dataset.aidApply
      const nextState = getStudentAidDiscoveryState()
      const appliedIds = new Set(nextState.appliedIds)
      appliedIds.add(opportunityId)
      nextState.appliedIds = [...appliedIds]
      saveStudentAidDiscoveryState(nextState)
      renderApp()
    })
  })

  bindDemoControls(renderApp)
  bindIntentInbox(renderApp, { getUser: getActiveUser })
  bindModuleScreenMockups(renderApp)
  bindFinanceStudio(renderApp)
  bindRecruitmentFunnel(renderApp)
  bindAcceptanceStudio(renderApp)
  bindRecruitmentGeoStudio(renderApp)
  bindApplicationStatusCohorts(renderApp)
  bindHousingMatchStudio(renderApp)
  bindHousingArrivalStudio(renderApp)
  bindHousingNotificationDesigner(renderApp)
  bindDiningPlanStudio(renderApp)
  bindDiningOperationsStudio(renderApp)
  registrationDecisionStudiosModule?.bindRegistrationDecisionStudios(renderApp)
}

const initialTheme = window.localStorage.getItem(STORAGE_KEYS.theme) || 'midnight'
root.setAttribute('data-theme', initialTheme)
if (GLOBAL_THEME_IDS.includes(initialTheme)) {
  window.localStorage.setItem(GLOBAL_THEME_STORAGE_KEY, initialTheme)
} else {
  window.localStorage.removeItem(GLOBAL_THEME_STORAGE_KEY)
}
window.addEventListener('hashchange', renderApp)
renderApp()

// Re-render when another surface changes shared state, so a student action in
// the portal shows up on the registrar and educator surfaces live.
subscribeDemoState(() => {
  renderApp()
})

// Keep this person's preferences and hand-offs in step with the platform server.
// Off unless a platform address and a token are configured (see startStateSyncIfConfigured).
startStateSyncIfConfigured({
  baseUrl: import.meta.env.VITE_PLATFORM_API_URL,
  devToken: import.meta.env.DEV ? import.meta.env.VITE_PLATFORM_DEV_TOKEN : undefined,
})
