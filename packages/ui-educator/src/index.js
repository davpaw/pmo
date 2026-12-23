import { defineModule, definePart, roleOf, routeAssistant, routeLabel } from '@highered/ui-kernel'
import { requestsPart } from '@highered/ui-requests'
import { EDUCATOR_ERRORS, INSTRUCTOR, NOTE_MAX, TITLE_MAX, classesTaught, rosterOf } from './data.js'
import { COMMENT_MAX, REASON_MAX, REASON_MIN, lockOf, summaryOf, validGrade } from './gradebook.js'
import { confirmable, stageRows } from './intake.js'
import { educatorPlatform } from './api.js'
import { renderClasses, renderGradebook, renderHistory, renderIntakeRoute, renderSetup } from './views.js'

export * from './data.js'
export * from './gradebook.js'
export { educatorApi, educatorPlatform, educatorResources } from './api.js'
export { METHODS, MAX_CHARS, MAX_ROWS, readGrade, matchStudent, stageRows, parseDelimited, confirmable } from './intake.js'

const ROUTES = Object.freeze({
  classes: { id: 'classes', label: routeLabel('educator.route.classes', { 'en-US': 'My classes', 'es-US': 'Mis clases' }), icon: 'C' },
  gradebook: { id: 'gradebook', label: routeLabel('educator.route.gradebook', { 'en-US': 'Gradebook', 'es-US': 'Libro de calificaciones' }), icon: 'G' },
  'grade-intake': { id: 'grade-intake', label: routeLabel('educator.route.grade-intake', { 'en-US': 'Intake', 'es-US': 'Ingreso' }), icon: 'I' },
  'grade-history': { id: 'grade-history', label: routeLabel('educator.route.grade-history', { 'en-US': 'History', 'es-US': 'Historial' }), icon: 'H' },
  'class-setup': { id: 'class-setup', label: routeLabel('educator.route.class-setup', { 'en-US': 'Class setup', 'es-US': 'Configuración de la clase' }), icon: 'S' },
})

const text = (value, max) => String(value ?? '').trim().slice(0, max + 1)


const APPROVER = 'registrar'
/** The registrar's side of a finalize or unlock: what is asked, the numbers it rests on, and why. */
const gradeProposal = ({ id, kind, classId, title, who, why = null, summary, now }) => ({
  id, kind: kind === 'finalize' ? 'grade-finalize' : 'grade-unlock', title: `${kind === 'finalize' ? 'Finalize grades' : 'Unlock grades'}: ${title}`,
  subjectName: title, subjectIsYou: false, requestedAt: now, due: '3d', status: 'pending', approverRole: APPROVER, scopes: [],
  plan: [kind === 'finalize' ? `Make the grades for ${title} the official record. Nothing changes until you approve.` : `Reopen the grades for ${title} so ${who} can change them. They stay final until you approve.`],
  rationale: [kind === 'finalize' ? `${who} has entered a grade for all ${summary.total} students.` : `Reason from ${who}: ${why}`],
  citations: [`Class ${classId}`], impact: { students: summary.total, graded: summary.graded, average: summary.average ?? 'none' },
  trace: [{ rule: 'The class is taught by the requester', outcome: 'pass' }, { rule: 'Every student has a grade', outcome: summary.missing.length === 0 ? 'pass' : 'fail' }],
  decision: null, closedReason: null, timeline: [{ at: now, label: `${who} asked for approval` }],
})


/**
 * Educator part. The instructor's classes and rosters come from the registrar fixture in data.js, scoped to the person
 * asking. Class setup (the names on their own screens) and roster problem notes are the only changes; each one records
 * an audit entry. The roster is never edited here (decision 8.81.1).
 */
export const educatorPart = definePart({
  id: 'educator-classes',
  requires: [requestsPart],
  errors: EDUCATOR_ERRORS,
  state: (ctx) => ({ person: INSTRUCTOR, classes: classesTaught(INSTRUCTOR), activeClassId: null, roster: [], classNames: {}, teacherNames: {}, changes: [], problem: null, grades: {}, gradeFilter: { section: '', search: '' }, activeStudentId: null, intake: null, finalRequests: {}, missingNames: [] }),
  onRoleChange: () => ({ problem: null }),
  actions: (ctx) => ({
    togglePrivacyDetails() {
      ctx.set({ privacyDetails: !ctx.get().privacyDetails })
      return { ok: true }
    },
    selectClass(id) {
      if (!ctx.can('class.view')) return ctx.denied()
      const state = ctx.get()
      const read = rosterOf(state.person, id)
      if (!read.ok) return ctx.fail(read.code, { problem: read.code })
      ctx.set({ activeClassId: id, roster: read.roster, problem: null, activeStudentId: read.roster[0]?.id ?? null, missingNames: [], intake: null, gradeFilter: { section: '', search: '' } })
      return { ok: true }
    },
    /** Choose the student the guided entry shows, and narrow the list. A view choice only. */
    filterGrades(filter = {}) {
      if (!ctx.can('class.view')) return ctx.denied()
      ctx.set({ gradeFilter: { section: String(filter.section ?? '').slice(0, 20), search: String(filter.search ?? '').slice(0, 60) } })
      return { ok: true }
    },
    selectStudent(studentId) {
      if (!ctx.can('class.view')) return ctx.denied()
      if (!ctx.get().roster.some((student) => student.id === studentId)) return ctx.fail('STUDENT_NOT_IN_CLASS', { problem: 'STUDENT_NOT_IN_CLASS' })
      ctx.set({ activeStudentId: studentId, problem: null })
      return { ok: true }
    },
    /** Save one student's grade and comment, then (for guided entry) move to the next student. */
    saveGrade({ id, studentId, grade, comment, advance = false } = {}) {
      if (!ctx.can('grades.enter')) return ctx.denied()
      const state = ctx.get()
      const read = rosterOf(state.person, id)
      if (!read.ok) return ctx.fail(read.code, { problem: read.code })
      if (lockOf(state.finalRequests[id], state.proposals).state !== 'open') return ctx.fail('CLASS_LOCKED', { problem: 'CLASS_LOCKED' })
      const student = read.roster.find((item) => item.id === studentId)
      if (!student) return ctx.fail('STUDENT_NOT_IN_CLASS', { problem: 'STUDENT_NOT_IN_CLASS' })
      const note = String(comment ?? '').trim()
      if (!validGrade(grade) || note.length > COMMENT_MAX) return ctx.fail('GRADE_INVALID', { problem: 'GRADE_INVALID' })
      const index = read.roster.findIndex((item) => item.id === studentId)
      const next = advance ? read.roster[Math.min(index + 1, read.roster.length - 1)].id : studentId
      ctx.set({
        grades: { ...state.grades, [id]: { ...state.grades[id], [studentId]: { grade, comment: note } } }, activeStudentId: next, problem: null, missingNames: [],
        changes: [{ kind: 'grade', classId: id, who: state.person, title: student.name, note: grade, at: ctx.nowIso() }, ...state.changes],
        ...ctx.record('educator.grade.saved', id, `Grade saved for ${student.name}`),
      })
      return { ok: true }
    },
    /** Read pasted text into proposed rows. Nothing is saved: every row waits for the teacher's confirmation (G-003). */
    stageIntake({ id, method, text: body, defaultGrade } = {}) {
      if (!ctx.can('grades.enter')) return ctx.denied()
      const state = ctx.get()
      const read = rosterOf(state.person, id)
      if (!read.ok) return ctx.fail(read.code, { problem: read.code })
      if (lockOf(state.finalRequests[id], state.proposals).state !== 'open') return ctx.fail('CLASS_LOCKED', { problem: 'CLASS_LOCKED' })
      const staged = stageRows({ method, text: body, defaultGrade, roster: read.roster, graded: state.grades[id] ?? {} })
      if (!staged.ok) return ctx.fail(staged.code, { problem: staged.code })
      ctx.set({ intake: { classId: id, method, defaultGrade: method === 'default' ? staged.rows.find((row) => row.source === 'default')?.grade ?? String(defaultGrade).trim().toUpperCase() : null, rows: staged.rows }, problem: null })
      return { ok: true, rows: staged.rows.length }
    },
    /** Confirm or unconfirm one proposed row. Unmatched, invalid and duplicate rows cannot be confirmed. */
    toggleIntakeRow(key) {
      if (!ctx.can('grades.enter')) return ctx.denied()
      const intake = ctx.get().intake
      if (!intake) return ctx.fail('NO_INTAKE', { problem: 'NO_INTAKE' })
      const row = intake.rows.find((item) => item.key === key)
      if (!row || !confirmable(row)) return ctx.fail('ROW_NOT_CONFIRMABLE', { problem: 'ROW_NOT_CONFIRMABLE' })
      ctx.set({ intake: { ...intake, rows: intake.rows.map((item) => (item.key === key ? { ...item, confirmed: !item.confirmed } : item)) }, problem: null })
      return { ok: true }
    },
    discardIntake() {
      if (!ctx.can('grades.enter')) return ctx.denied()
      ctx.set({ intake: null, problem: null })
      return { ok: true }
    },
    /** Save the confirmed rows as grades, and write one audit entry that records the method, the count and, for a default, the starting grade and each exception. */
    applyIntake(id) {
      if (!ctx.can('grades.enter')) return ctx.denied()
      const state = ctx.get()
      const read = rosterOf(state.person, id)
      if (!read.ok) return ctx.fail(read.code, { problem: read.code })
      if (lockOf(state.finalRequests[id], state.proposals).state !== 'open') return ctx.fail('CLASS_LOCKED', { problem: 'CLASS_LOCKED' })
      const intake = state.intake
      if (!intake || intake.classId !== id) return ctx.fail('NO_INTAKE', { problem: 'NO_INTAKE' })
      const chosen = intake.rows.filter((row) => row.confirmed && confirmable(row) && read.roster.some((student) => student.id === row.studentId) && validGrade(row.grade))
      if (chosen.length === 0) return ctx.fail('NOTHING_CONFIRMED', { problem: 'NOTHING_CONFIRMED' })
      const now = ctx.nowIso()
      const saved = { ...state.grades[id] }
      for (const row of chosen) saved[row.studentId] = { grade: row.grade, comment: row.comment }
      const exceptions = chosen.filter((row) => row.source === 'exception').map((row) => ({ name: row.name, grade: row.grade }))
      ctx.set({
        grades: { ...state.grades, [id]: saved }, intake: null, problem: null, missingNames: [],
        changes: [
          { kind: 'intake', classId: id, who: state.person, method: intake.method, count: chosen.length, defaultGrade: intake.defaultGrade, exceptions, at: now },
          ...chosen.map((row) => ({ kind: 'grade', classId: id, who: state.person, title: row.name, note: row.grade, at: now })), ...state.changes],
        ...ctx.record('educator.grades.intake-applied', id, `${chosen.length} grades applied from ${intake.method}`),
        ...ctx.flash('Grades saved'),
      })
      return { ok: true, count: chosen.length }
    },
    /** Finalize is a proposal: the registrar decides. It names every student with no grade and refuses while any is missing. */
    finalizeClass(id) {
      if (!ctx.can('grades.finalize')) return ctx.denied()
      const state = ctx.get()
      const read = rosterOf(state.person, id)
      if (!read.ok) return ctx.fail(read.code, { problem: read.code })
      if (lockOf(state.finalRequests[id], state.proposals).state !== 'open') return ctx.fail('CLASS_LOCKED', { problem: 'CLASS_LOCKED' })
      const summary = summaryOf(read.roster, state.grades[id] ?? {})
      if (summary.missing.length > 0) return ctx.fail('GRADES_MISSING', { problem: 'GRADES_MISSING', missingNames: summary.missing })
      const title = state.classNames[id] ?? state.classes.find((item) => item.id === id).title
      const proposal = gradeProposal({ id: ctx.newId('prop'), kind: 'finalize', classId: id, title, who: state.person, summary, now: ctx.nowIso() })
      ctx.set({
        problem: null, missingNames: [], finalRequests: { ...state.finalRequests, [id]: [...(state.finalRequests[id] ?? []), { kind: 'finalize', proposalId: proposal.id }] },
        changes: [{ kind: 'finalize', classId: id, who: state.person, title, at: ctx.nowIso() }, ...state.changes],
        ...ctx.services.requests.propose(proposal),
        ...ctx.record('educator.grades.finalize-requested', id, `Finalize requested for ${title}`),
        ...ctx.flash('Sent to the registrar'),
      })
      return { ok: true, proposalId: proposal.id }
    },
    /** An unlock is its own request and needs a reason; a final gradebook stays locked until the registrar approves it. */
    requestUnlock({ id, reason } = {}) {
      if (!ctx.can('grades.unlock')) return ctx.denied()
      const state = ctx.get()
      const read = rosterOf(state.person, id)
      if (!read.ok) return ctx.fail(read.code, { problem: read.code })
      if (lockOf(state.finalRequests[id], state.proposals).state !== 'final') return ctx.fail('NOT_FINAL', { problem: 'NOT_FINAL' })
      const why = String(reason ?? '').trim()
      if (why.length < REASON_MIN || why.length > REASON_MAX) return ctx.fail('REASON_REQUIRED', { problem: 'REASON_REQUIRED' })
      const title = state.classNames[id] ?? state.classes.find((item) => item.id === id).title
      const proposal = gradeProposal({ id: ctx.newId('prop'), kind: 'unlock', classId: id, title, who: state.person, why, summary: summaryOf(read.roster, state.grades[id] ?? {}), now: ctx.nowIso() })
      ctx.set({
        problem: null, finalRequests: { ...state.finalRequests, [id]: [...(state.finalRequests[id] ?? []), { kind: 'unlock', proposalId: proposal.id }] },
        changes: [{ kind: 'unlock', classId: id, who: state.person, title, note: why, at: ctx.nowIso() }, ...state.changes],
        ...ctx.services.requests.propose(proposal),
        ...ctx.record('educator.grades.unlock-requested', id, `Unlock requested for ${title}: ${why}`),
        ...ctx.flash('Unlock request sent to the registrar'),
      })
      return { ok: true, proposalId: proposal.id }
    },
    saveClassSetup({ id, title, teacher } = {}) {
      if (!ctx.can('class.setup')) return ctx.denied()
      const state = ctx.get()
      const read = rosterOf(state.person, id)
      if (!read.ok) return ctx.fail(read.code, { problem: read.code })
      const name = text(title, TITLE_MAX), who = text(teacher, TITLE_MAX)
      if (!name || name.length > TITLE_MAX || !who || who.length > TITLE_MAX) return ctx.fail('SETUP_INVALID', { problem: 'SETUP_INVALID' })
      ctx.set({
        classNames: { ...state.classNames, [id]: name }, teacherNames: { ...state.teacherNames, [id]: who }, problem: null,
        changes: [{ kind: 'setup', classId: id, who, title: name, at: ctx.nowIso() }, ...state.changes],
        ...ctx.record('educator.class.setup', id, `Class setup saved: ${name}`),
        ...ctx.flash('Class setup saved'),
      })
      return { ok: true }
    },
    reportRosterProblem({ id, note } = {}) {
      if (!ctx.can('roster.report')) return ctx.denied()
      const state = ctx.get()
      const read = rosterOf(state.person, id)
      if (!read.ok) return ctx.fail(read.code, { problem: read.code })
      const said = text(note, NOTE_MAX)
      if (!said || said.length > NOTE_MAX) return ctx.fail('NOTE_INVALID', { problem: 'NOTE_INVALID' })
      ctx.set({
        problem: null, changes: [{ kind: 'report', classId: id, who: state.person, note: said, at: ctx.nowIso() }, ...state.changes],
        ...ctx.record('educator.roster.reported', id, `Roster problem reported: ${said}`),
        ...ctx.flash('Sent to the registrar'),
      })
      return { ok: true }
    },
  }),
  bindings: {
    click: {
      'educator-privacy': store => store.togglePrivacyDetails(),
      'select-class': (store, el) => store.selectClass(el.dataset.id),
      'select-student': (store, el, ui) => { ui?.focusAfter('#gb-grade'); return store.selectStudent(el.dataset.id) },
      'prev-student': (store, el, ui) => { ui?.focusAfter('#gb-grade'); return store.selectStudent(el.dataset.id) },
      'finalize-class': (store, el) => store.finalizeClass(el.dataset.id),
      'intake-row': (store, el) => store.toggleIntakeRow(el.dataset.key),
      'apply-intake': (store, el) => store.applyIntake(el.dataset.id),
      'discard-intake': (store) => store.discardIntake(),
    },
    submit: {
      'grade-entry': (store, form, event, ui) => { ui?.focusAfter('#gb-grade'); const data = new FormData(form); return store.saveGrade({ id: form.dataset.id, studentId: form.dataset.student, grade: data.get('grade'), comment: data.get('comment'), advance: event?.submitter?.value === 'next' }) },
      'intake-stage': (store, form) => { const data = new FormData(form); return store.stageIntake({ id: form.dataset.id, method: data.get('method'), text: data.get('text'), defaultGrade: data.get('defaultGrade') }) },
      'grade-filter': (store, form) => store.filterGrades(Object.fromEntries(new FormData(form))),
      'unlock-request': (store, form) => store.requestUnlock({ id: form.dataset.id, reason: new FormData(form).get('reason') }),
      'class-setup': (store, form) => { const data = new FormData(form); return store.saveClassSetup({ id: form.dataset.id, title: data.get('title'), teacher: data.get('teacher') }) },
      'roster-report': (store, form) => store.reportRosterProblem({ id: store.getState().activeClassId, note: new FormData(form).get('note') }),
    },
  },
})

export const educatorModule = defineModule({
  headerLayout: 'rail',
  id: 'educator',
  platform: educatorPlatform,
  requires: [educatorPart],
  role: roleOf('educator', 'classes'),
  routes: [ROUTES.classes, ROUTES.gradebook, ROUTES['grade-intake'], ROUTES['grade-history'], ROUTES['class-setup']],
  views: { classes: renderClasses, gradebook: renderGradebook, 'grade-intake': renderIntakeRoute, 'grade-history': renderHistory, 'class-setup': renderSetup },
  asks: [{
    id: 'classes', route: 'classes', grant: 'class.view',
    title: routeLabel('educator.ask.load', { 'en-US': 'Teaching load', 'es-US': 'Carga docente' }),
    example: routeLabel('educator.ask.classes', { 'en-US': 'Show classes', 'es-US': 'Ver clases' }),
    box: {
      relevant: state => Array.isArray(state.classes) && !state.identity && !state.actor,
      values: state => {
        const f = new Intl.NumberFormat(state.preferences.locale)
        const es = state.preferences.language === 'es-US'
        return [{ label: es ? 'Clases' : 'Classes', value: f.format(state.classes.length) },
          { label: es ? 'Plazas ocupadas' : 'Roster seats', value: f.format(state.classes.reduce((n, item) => n + item.size, 0)) }]
      },
    },
  }],
  grants: ['class.view', 'class.setup', 'roster.report', 'grades.enter', 'grades.finalize', 'grades.unlock'],
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “Show my classes”',
    hint: 'For example: show my classes, open the gradebook, or set up a class.',
    intents: [
      { id: 'intake', match: /import|upload|spreadsheet|csv|scan|ocr|voice|transcript|paste/, route: 'grade-intake' },
      { id: 'history', match: /history|audit|trail|log/, route: 'grade-history' },
      { id: 'gradebook', match: /grade|gradebook|finalize|unlock|score/, route: 'gradebook' },
      { id: 'classes', match: /class|clase|roster|student|section|course|curso/, route: 'classes' },
      { id: 'setup', match: /setup|set up|rename|teacher name/, route: 'class-setup' },
    ],
  }),
  tour: [
    'Open one of your classes to see its roster. You see only the classes you teach.',
    'Class setup changes how the class is named on your screens. The roster belongs to the registrar.',
    'In the gradebook, enter each grade and comment, then finalize. The registrar approves the grades; an unlock needs a reason.',
    'Intake reads a spreadsheet, a scan or a transcript into proposed rows; nothing is saved until you confirm each row. History lists every change.',
    'If the roster is wrong, send a note to the registrar. Every change is written to the audit trail.',
  ],
})
