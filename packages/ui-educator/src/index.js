import { defineModule, definePart, routeAssistant } from '@highered/ui-kernel'
import { EDUCATOR_ERRORS, INSTRUCTOR, NOTE_MAX, TITLE_MAX, classesTaught, rosterOf } from './data.js'
import { renderClasses, renderSetup } from './views.js'

export * from './data.js'

const ROUTES = Object.freeze({
  classes: { id: 'classes', label: 'My classes', icon: 'C' },
  'class-setup': { id: 'class-setup', label: 'Class setup', icon: 'S' },
})

const text = (value, max) => String(value ?? '').trim().slice(0, max + 1)

/**
 * Educator part. The instructor's classes and rosters come from the registrar fixture in data.js, scoped to the person
 * asking. Class setup (the names on their own screens) and roster problem notes are the only changes; each one records
 * an audit entry. The roster is never edited here (decision 8.81.1).
 */
export const educatorPart = definePart({
  id: 'educator-classes',
  errors: EDUCATOR_ERRORS,
  state: (ctx) => ({ person: INSTRUCTOR, classes: classesTaught(INSTRUCTOR), activeClassId: null, roster: [], classNames: {}, teacherNames: {}, changes: [], problem: null }),
  onRoleChange: () => ({ problem: null }),
  actions: (ctx) => ({
    selectClass(id) {
      if (!ctx.can('class.view')) return ctx.denied()
      const state = ctx.get()
      const read = rosterOf(state.person, id)
      if (!read.ok) return ctx.fail(read.code, { problem: read.code })
      ctx.set({ activeClassId: id, roster: read.roster, problem: null })
      return { ok: true }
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
    click: { 'select-class': (store, el) => store.selectClass(el.dataset.id) },
    submit: {
      'class-setup': (store, form) => { const data = new FormData(form); return store.saveClassSetup({ id: form.dataset.id, title: data.get('title'), teacher: data.get('teacher') }) },
      'roster-report': (store, form) => store.reportRosterProblem({ id: store.getState().activeClassId, note: new FormData(form).get('note') }),
    },
  },
})

export const educatorModule = defineModule({
  headerLayout: 'rail',
  id: 'educator',
  requires: [educatorPart],
  // Not in the kernel's role directory yet: a pilot role needs a policy-engine profile and a platform identity (8.81.5).
  role: Object.freeze({ id: 'educator', label: 'Educator', person: INSTRUCTOR, title: null, landing: 'classes' }),
  routes: [ROUTES.classes, ROUTES['class-setup']],
  views: { classes: renderClasses, 'class-setup': renderSetup },
  grants: ['class.view', 'class.setup', 'roster.report'],
  assistant: routeAssistant({
    placeholder: 'Ask, e.g. “Show my classes”',
    hint: 'For example: show my classes, open a roster, or set up a class.',
    intents: [
      { id: 'classes', match: /class|roster|student|section|course/, route: 'classes' },
      { id: 'setup', match: /setup|set up|rename|teacher name/, route: 'class-setup' },
    ],
  }),
  tour: [
    'Open one of your classes to see its roster. You see only the classes you teach.',
    'Class setup changes how the class is named on your screens. The roster belongs to the registrar.',
    'If the roster is wrong, send a note to the registrar. Every change is written to the audit trail.',
  ],
})
