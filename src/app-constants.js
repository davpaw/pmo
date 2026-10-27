

export const app = document.querySelector('#app')
export const root = document.documentElement
export const STORAGE_KEYS = {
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
export const TIME_WINDOW_OPTIONS = ['8:00 AM', '9:00 AM', '9:30 AM', '10:00 AM', '10:30 AM', '11:00 AM', '12:00 PM', '1:30 PM', '5:30 PM', '6:00 PM', '6:30 PM', '8:00 PM']
export const GRADEBOOK_GRADE_OPTIONS = ['A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-', 'D+', 'D', 'D-', 'F', 'P', 'NP', 'I']
export const GRADEBOOK_POINTS = {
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
export const STUDENT_PORTAL_LANGUAGE_OPTIONS = [
  { value: 'en', label: 'English' },
  { value: 'es', label: 'Espanol' },
  { value: 'zh', label: 'Mandarin' },
  { value: 'ar', label: 'Arabic' },
]
export const STUDENT_PORTAL_CHANNEL_OPTIONS = [
  { value: 'in_app', label: 'In-app chat' },
  { value: 'sms', label: 'SMS follow-up' },
  { value: 'voice', label: 'Voice assistant' },
]
export const STUDENT_PORTAL_TIME_CONTEXT_OPTIONS = [
  { value: 'class_transition', label: 'Between classes' },
  { value: 'workday', label: 'Workday commute' },
  { value: 'late_night', label: 'Late night planning' },
]
export const STUDENT_PORTAL_CALENDAR_PHASE_OPTIONS = [
  { value: 'add_drop', label: 'Add/drop window' },
  { value: 'midterm', label: 'Midterm checkpoint' },
  { value: 'finals', label: 'Finals period' },
  { value: 'break', label: 'Break and prep' },
]
export const STUDENT_PORTAL_SUPPORT_CONTEXT_OPTIONS = [
  { value: 'first_gen', label: 'First-generation learner' },
  { value: 'working_student', label: 'Working student' },
  { value: 'international', label: 'International student' },
  { value: 'caregiver', label: 'Caregiver responsibilities' },
  { value: 'commuter', label: 'Daily commuter' },
]
export const STUDENT_PORTAL_LANGUAGE_COPY = {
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

export const STUDENT_PORTAL_QUESTION_ACTION_TRANSLATIONS = {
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

export const replaceTemplateTokens = (template, tokens = {}) => {
  return Object.entries(tokens).reduce((result, [key, value]) => {
    return result.replaceAll(`{{${key}}}`, String(value))
  }, template)
}

export const getLocalizedStudentActionCopy = (language) => {
  const copy = getStudentPortalLanguageCopy(language)
  return copy.actions || STUDENT_PORTAL_LANGUAGE_COPY.en.actions
}

export const getLocalizedCommonQuestionAction = (question, language) => {
  const map = STUDENT_PORTAL_QUESTION_ACTION_TRANSLATIONS[language]
  return map?.[question.label] || question.action
}

export const getStudentPortalLanguageCopy = (language) => {
  return STUDENT_PORTAL_LANGUAGE_COPY[language] || STUDENT_PORTAL_LANGUAGE_COPY.en
}

export const formatIntentLabel = (value = '') => {
  return value
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

export const escapeHtml = (value = '') => {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}
