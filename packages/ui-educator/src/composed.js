import { html } from '@highered/shared-ui'
import { educatorText as T, errorText, listOf } from './educator-copy.js'
import { GRADES, summaryOf } from './gradebook.js'
import { METHODS, confirmable, stageRows } from './intake.js'
import { renderClasses, renderGradebook, renderHistory, renderIntakeRoute } from './views.js'
import { ASSIGNMENT_ID, CLASS_ID, COURSE, FINALIZE, GRADE_UNITS, UNLOCK, WRITE_PATHS, classes, grades, gradesPath } from './resources.js'
import { bodyOf, field, lastOutcome, once } from './server-calls.js'

// Step 8.81.11: the Educator screens in the composed suite. The gradebook, intake and history are the module's own screens,
// drawn from what the server returned for the signed-in instructor, so an instructor sees and changes only their own classes,
// and a grade is saved, a class finalized or an import confirmed only through the server's rules (the lock, the roster,
// confirmation). Which class is open is held in the host's view state; every change re-reads the server.
const VIEW_LIMIT = 40000
const isEducator = (state) => Boolean(state.actor?.roles?.includes('educator'))
const edOf = (state) => state.viewState?.educator ?? {}
const taughtOf = (state) => (Array.isArray(bodyOf(state.resources?.[classes.id])?.classes) ? bodyOf(state.resources[classes.id]).classes : [])
const ready = (state) => state.identity?.status === 'loaded' && state.resources?.[classes.id]?.status === 'loaded' && !state.resources[classes.id].stale && state.connection?.online && !state.connection.needsRefresh && !state.connection.uncertain

/** The module-shaped state the Educator screens draw, from the server's answers and the host's view state. */
export const adapt = (state) => {
  const ed = edOf(state)
  const list = taughtOf(state).map((item) => ({ id: item.id, title: item.title, term: item.term, sections: item.sections ?? [], size: item.students ?? 0 }))
  const activeClassId = list.some((item) => item.id === ed.classId) ? ed.classId : null
  const read = bodyOf(state.resources?.[grades.id])
  const loaded = activeClassId && read?.found === true && read.classId === activeClassId ? read : null
  const roster = (loaded?.grades ?? []).map((row) => ({ id: row.studentId, name: row.name, section: row.section }))
  const held = Object.fromEntries((loaded?.grades ?? []).filter((row) => row.grade).map((row) => [row.studentId, { grade: row.grade, comment: row.comment ?? '', source: row.source, via: row.via, at: row.at }]))
  const outcome = lastOutcome(state)
  const failed = outcome && outcome.status >= 400 ? outcome.body?.error?.code ?? 'CLASS_LOCKED' : null
  const records = roster.filter((student) => held[student.id]).map((student) => ({
    kind: held[student.id].source === 'lms' ? 'lms-grade' : 'grade', classId: activeClassId, who: state.actor?.id ?? '', title: student.name, note: held[student.id].grade, via: held[student.id].via ?? '', at: held[student.id].at,
  })).sort((a, b) => String(b.at).localeCompare(String(a.at)))
  const view = {
    ...state, composed: true, person: state.actor?.id ?? '', classes: list, classNames: {}, teacherNames: {}, activeClassId, roster, grades: activeClassId ? { [activeClassId]: held } : {},
    gradeFilter: { section: ed.section ?? '', search: ed.search ?? '' }, activeStudentId: ed.studentId ?? roster[0]?.id ?? null, missingNames: [], problem: ed.problem ?? failed,
    intake: ed.intake?.classId === activeClassId ? ed.intake : null, finalRequests: {}, proposals: [], changes: records, serverLock: activeClassId && loaded ? { [activeClassId]: loaded.lock } : {},
    classProgress: activeClassId && loaded ? { [activeClassId]: { summary: summaryOf(roster, held), lock: loaded.lock } } : {},
    assignments: loaded?.assignments ?? [], assignmentId: loaded?.assignmentId ?? COURSE, lms: ed.lms?.classId === activeClassId ? ed.lms : null, ready: ready(state), loaded: Boolean(loaded),
  }
  return view
}

const outcomeNote = (state) => {
  const response = lastOutcome(state)
  if (!response || response.status >= 400) return ''
  if (typeof response.body?.csv === 'string') return html`<p role="status" data-educator-exported>${T(state, 'api.exported', { rows: response.body.rows })}</p><p><a data-educator-download download="${response.body.filename}" href="data:text/csv;charset=utf-8,${encodeURIComponent(response.body.csv)}">${T(state, 'api.exportDownload', { name: response.body.filename })}</a></p>`
  return response.body?.proposal ? html`<p role="status" data-educator-sent>${T(state, 'api.sent')}</p>` : ''
}

const disabled = (view) => (view.ready && isEducator(view) ? '' : 'disabled')

const exportForm = (view, active) => html`<form class="stack" data-form="educator-export" data-class="${active.id}">
  <h4>${T(view, 'api.exportTitle')}</h4><p class="small muted">${T(view, 'api.exportWhy')}</p>
  <div class="field" style="min-inline-size:0"><label for="api-export-${active.id}">${T(view, 'api.exportReason')}</label><textarea id="api-export-${active.id}" name="reason" required minlength="10" maxlength="300" style="inline-size:100%;min-inline-size:0"></textarea></div>
  <button type="submit" class="btn" ${disabled(view)}>${T(view, 'api.exportButton', { title: active.title })}</button>
</form>`

const assignmentPanel = (view, active) => html`<section class="card" aria-labelledby="cmp-asg-h" data-gb-assignments>
  <h3 id="cmp-asg-h">${T(view, 'cmp.assignmentTitle')}</h3>
  <form class="stack" data-form="assignment-pick" aria-label="${T(view, 'cmp.assignment')}">
    <div class="field" style="min-inline-size:0"><label for="cmp-asg">${T(view, 'cmp.assignment')}</label><select id="cmp-asg" name="assignment" style="inline-size:100%;min-inline-size:0">${view.assignments.map((item) => html`<option value="${item.id}" ${item.id === view.assignmentId ? 'selected' : ''}>${item.title}</option>`)}</select></div>
    <button type="submit" class="btn">${T(view, 'cmp.assignmentShow')}</button>
  </form>
  <form class="stack" data-form="assignment-add" data-class="${active.id}">
    <div class="field" style="min-inline-size:0"><label for="cmp-asg-new">${T(view, 'cmp.assignmentNew')}</label><input id="cmp-asg-new" name="title" maxlength="80" required style="inline-size:100%;min-inline-size:0" /></div>
    <button type="submit" class="btn" ${disabled(view)}>${T(view, 'cmp.assignmentAdd')}</button>
  </form>
</section>`

const STATUS_TONE = { new: 'ok', changed: 'warn', same: 'info' }
const lmsRows = (view, staged) => staged.rows.map((row) => html`<tr data-lms-row="${row.k}" data-status="${row.s}">
  <th scope="row" style="overflow-wrap:anywhere">${row.n ?? ''}</th><td>${row.g ?? ''}</td><td>${row.c ?? ''}</td><td><span class="ds-pill ds-pill--${STATUS_TONE[row.s] ?? 'warn'}">${T(view, `lms.status.${row.s}`)}</span></td>
  <td>${(staged.kind === 'grades' ? ['new', 'changed'] : ['new']).includes(row.s) ? html`<label><input type="checkbox" name="key" value="${row.k}" /> ${T(view, 'lms.check')}</label>` : ''}</td>
</tr>`)

const lmsPanel = (view, active) => html`<section class="card" aria-labelledby="lms-h" data-gb-lms>
  <h3 id="lms-h">${T(view, 'lms.title')}</h3>
  <p class="small muted">${T(view, 'lms.intro')}</p>
  <form class="stack" data-form="lms-file-stage" data-class="${active.id}">
    <div class="field" style="min-inline-size:0"><label for="lms-kind">${T(view, 'lms.kind')}</label><select id="lms-kind" name="kind" style="inline-size:100%;min-inline-size:0"><option value="grades">${T(view, 'lms.kind.grades')}</option><option value="assignments">${T(view, 'lms.kind.assignments')}</option></select></div>
    <div class="field" style="min-inline-size:0"><label for="lms-csv">${T(view, 'lms.csv')}</label><textarea id="lms-csv" name="csv" rows="5" maxlength="200000" style="inline-size:100%;min-inline-size:0"></textarea></div>
    <div class="row"><button type="submit" class="btn" ${disabled(view)}>${T(view, 'lms.stageFile')}</button><button type="button" class="btn" data-action="lms-api-stage" data-class="${active.id}" ${disabled(view)}>${T(view, 'lms.stageApi')}</button></div>
  </form>
  ${view.lms ? html`<form data-form="lms-confirm" data-class="${active.id}" data-lms-review>
    <h4>${T(view, 'lms.review', { via: T(view, `lms.via.${view.lms.via}`), count: view.lms.rows.length })}</h4>
    <div class="table-wrap" style="overflow-x:auto;inline-size:0;min-inline-size:100%"><table class="table" data-lms-table>
      <caption class="sr-only">${T(view, 'lms.caption')}</caption>
      <thead><tr><th scope="col">${T(view, 'lms.col.row')}</th><th scope="col">${T(view, 'lms.col.grade')}</th><th scope="col">${T(view, 'lms.col.current')}</th><th scope="col">${T(view, 'lms.col.status')}</th><th scope="col">${T(view, 'lms.col.confirm')}</th></tr></thead>
      <tbody>${lmsRows(view, view.lms)}</tbody>
    </table></div>
    <div class="row"><button type="submit" class="btn btn--primary" ${disabled(view)}>${T(view, 'lms.confirm')}</button><button type="button" class="btn" data-action="lms-discard">${T(view, 'lms.discard')}</button></div>
  </form>` : ''}
</section>`

const REQUEST_LABEL = { 'highered.records.grade-finalization': 'hist.request.finalize', 'highered.records.grade-unlock': 'hist.request.unlock' }
const requestsPanel = (state, view) => {
  const body = bodyOf(state.resources?.['educator-requests'])
  const mine = (Array.isArray(body?.proposals) ? body.proposals : []).filter((item) => (item.workUnitIds || item.steps?.map((step) => step.workUnitId) || []).some((id) => GRADE_UNITS.includes(id)))
  return html`<section class="card" aria-labelledby="hist-req-h" data-hist-requests>
    <h3 id="hist-req-h">${T(view, 'hist.requests')}</h3>
    ${mine.length === 0 ? html`<p class="muted">${T(view, 'api.noRequests')}</p>` : html`<ul class="plain small">${mine.map((item) => html`<li data-proposal="${item.id}">${T(view, REQUEST_LABEL[(item.workUnitIds || [])[0]] ?? 'hist.request.finalize')}: ${item.status}</li>`)}</ul>`}
    <p class="small muted">${T(view, 'hist.note')}</p>
  </section>`
}

const wrap = (state, view, body, extra = '') => html`${outcomeNote(state)}${body}${extra}`
const notReady = (state, view) => (view.ready ? '' : html`<p role="status" class="muted" data-educator-waiting>${T(view, 'cmp.waiting')}</p>`)

/** Sections the host draws for each Educator route. */
export const composedSections = Object.freeze({
  classes: { render: (state) => { const view = adapt(state); return html`${notReady(state, view)}${renderClasses(view)}` } },
  gradebook: {
    render: (state) => {
      const view = adapt(state), active = view.classes.find((item) => item.id === view.activeClassId)
      return wrap(state, view, renderGradebook(view), active && view.loaded ? html`${assignmentPanel(view, active)}<section class="card" data-gb-export>${exportForm(view, active)}</section>` : '')
    },
  },
  'grade-intake': {
    render: (state) => {
      const view = adapt(state), active = view.classes.find((item) => item.id === view.activeClassId)
      return wrap(state, view, renderIntakeRoute(view), active && view.loaded ? lmsPanel(view, active) : '')
    },
  },
  'grade-history': { render: (state) => { const view = adapt(state); return wrap(state, view, renderHistory(view), view.activeClassId ? requestsPanel(state, view) : '') } },
})

// ---- actions ----
const setEd = (store, patch) => store.setViewState({ educator: { ...edOf(store.getState()), ...patch } })
const reload = async (store, patch) => {
  const set = setEd(store, patch)
  if (set?.ok === false) return set
  await store.load()
  return { ok: true }
}
const guard = (store, classId) => {
  const state = store.getState()
  if (!isEducator(state) || !ready(state)) return { ok: false, code: 'NOT_READY' }
  if (!CLASS_ID.test(classId ?? '') || !taughtOf(state).some((item) => item.id === classId)) return { ok: false, code: 'NOT_YOUR_CLASS' }
  return null
}
const refuse = (store, code) => { setEd(store, { problem: code }); return { ok: false, code } }
const compactLms = (body, classId) => ({
  classId, importId: body.importId, via: body.via, kind: body.kind,
  rows: (body.rows ?? []).map((row) => ({ k: row.key, s: row.status, n: row.student ?? row.title ?? row.studentId ?? row.code ?? '', g: row.grade ?? null, c: row.current ?? null })),
})
const withSize = (patch) => JSON.stringify(patch).length < VIEW_LIMIT

export const composedBindings = Object.freeze({
  click: {
    'select-class': (store, el) => { const bad = guard(store, el.dataset.id); return bad ?? reload(store, { classId: el.dataset.id, studentId: null, assignmentId: COURSE, section: '', search: '', intake: null, lms: null, problem: null }) },
    'select-student': (store, el, ui) => { ui?.focusAfter('#gb-grade'); return setEd(store, { studentId: el.dataset.id, problem: null }) },
    'prev-student': (store, el, ui) => { ui?.focusAfter('#gb-grade'); return setEd(store, { studentId: el.dataset.id, problem: null }) },
    'finalize-class': (store, el) => {
      const bad = guard(store, el.dataset.id); if (bad) return bad
      const view = adapt(store.getState())
      if (view.activeClassId !== el.dataset.id || !view.loaded) return { ok: false, code: 'NOT_READY' }
      if (summaryOf(view.roster, view.grades[el.dataset.id] ?? {}).missing.length > 0) return refuse(store, 'GRADES_MISSING')
      return once(store, FINALIZE, { rationale: T(view, 'cmp.finalizeReason', { title: view.classes.find((item) => item.id === el.dataset.id).title }), payload: { classId: el.dataset.id } })
    },
    'intake-row': (store, el) => {
      const intake = edOf(store.getState()).intake
      const row = intake?.rows.find((item) => item.key === el.dataset.key)
      if (!row || !confirmable(row)) return refuse(store, 'ROW_NOT_CONFIRMABLE')
      return setEd(store, { intake: { ...intake, rows: intake.rows.map((item) => (item.key === row.key ? { ...item, confirmed: !item.confirmed } : item)) }, problem: null })
    },
    'discard-intake': (store) => setEd(store, { intake: null, problem: null }),
    'apply-intake': async (store, el) => {
      const bad = guard(store, el.dataset.id); if (bad) return bad
      const state = store.getState(), intake = edOf(state).intake
      if (!intake || intake.classId !== el.dataset.id) return refuse(store, 'NO_INTAKE')
      const view = adapt(state), known = new Set(view.roster.map((student) => student.id))
      const chosen = intake.rows.filter((row) => row.confirmed && confirmable(row) && known.has(row.studentId) && GRADES.includes(row.grade))
      if (chosen.length === 0) return refuse(store, 'NOTHING_CONFIRMED')
      const response = await once(store, WRITE_PATHS.grades(el.dataset.id), { assignmentId: view.assignmentId, entries: chosen.map((row) => ({ studentId: row.studentId, grade: row.grade, comment: row.comment ?? '', confirmed: true })) }, 'PUT')
      if (response?.status === 200) setEd(store, { intake: null, problem: null })
      return response
    },
    'lms-api-stage': async (store, el) => {
      const bad = guard(store, el.dataset.class); if (bad) return bad
      const response = await once(store, WRITE_PATHS.lmsApi(el.dataset.class), {})
      if (response?.status === 200) { const lms = compactLms(response.body, el.dataset.class); if (withSize({ lms })) setEd(store, { lms, problem: null }); else return refuse(store, 'INTAKE_TOO_LARGE') }
      return response
    },
    'lms-discard': (store) => setEd(store, { lms: null, problem: null }),
  },
  submit: {
    'grade-entry': async (store, form, event, ui) => {
      ui?.focusAfter('#gb-grade')
      const classId = form.dataset.id, bad = guard(store, classId); if (bad) return bad
      const view = adapt(store.getState()), data = new FormData(form)
      const grade = String(data.get('grade') ?? ''), comment = String(data.get('comment') ?? '').trim()
      if (!GRADES.includes(grade) || comment.length > 200) return refuse(store, 'GRADE_INVALID')
      if (!view.roster.some((student) => student.id === form.dataset.student)) return refuse(store, 'STUDENT_NOT_IN_CLASS')
      const response = await once(store, WRITE_PATHS.grades(classId), { assignmentId: view.assignmentId, entries: [{ studentId: form.dataset.student, grade, comment, confirmed: true }] }, 'PUT')
      if (response?.status === 200) {
        const filter = view.gradeFilter, search = filter.search.trim().toLowerCase()
        const shown = view.roster.filter((student) => (!filter.section || student.section === filter.section) && (!search || student.name.toLowerCase().includes(search)))
        const index = shown.findIndex((student) => student.id === form.dataset.student)
        setEd(store, { studentId: event?.submitter?.value === 'next' ? shown[Math.min(index + 1, shown.length - 1)]?.id ?? form.dataset.student : form.dataset.student, problem: null })
      }
      return response
    },
    'grade-filter': (store, form) => { const data = new FormData(form); return setEd(store, { section: String(data.get('section') ?? '').slice(0, 20), search: String(data.get('search') ?? '').slice(0, 60), problem: null }) },
    'assignment-pick': (store, form) => {
      const id = String(new FormData(form).get('assignment') ?? COURSE)
      return ASSIGNMENT_ID.test(id) ? reload(store, { assignmentId: id, studentId: null, problem: null }) : { ok: false, code: 'GRADE_INVALID' }
    },
    'assignment-add': async (store, form) => {
      const classId = form.dataset.class, bad = guard(store, classId); if (bad) return bad
      const title = field(form, 'title')
      if (!title || title.length > 80) return refuse(store, 'ASSIGNMENT_INVALID')
      const response = await once(store, WRITE_PATHS.assignments(classId), { title })
      if (response?.status === 201) setEd(store, { problem: null })
      return response
    },
    'unlock-request': (store, form) => {
      const classId = form.dataset.id, bad = guard(store, classId); if (bad) return bad
      const reason = field(form, 'reason')
      if (reason.length < 3 || reason.length > 300) return refuse(store, 'REASON_REQUIRED')
      return once(store, UNLOCK, { rationale: reason, payload: { classId } })
    },
    'intake-stage': (store, form) => {
      const classId = form.dataset.id, bad = guard(store, classId); if (bad) return bad
      const view = adapt(store.getState()), data = new FormData(form)
      if ((view.serverLock[classId] ?? 'open') !== 'open') return refuse(store, 'CLASS_LOCKED')
      const staged = stageRows({ method: data.get('method'), text: data.get('text'), defaultGrade: data.get('defaultGrade'), roster: view.roster, graded: view.grades[classId] ?? {} })
      if (!staged.ok) return refuse(store, staged.code)
      const intake = { classId, method: String(data.get('method')), defaultGrade: data.get('method') === 'default' ? String(data.get('defaultGrade') ?? '').trim().toUpperCase() : null, rows: staged.rows }
      return withSize({ intake }) ? setEd(store, { intake, problem: null }) : refuse(store, 'INTAKE_TOO_LARGE')
    },
    'lms-file-stage': async (store, form) => {
      const classId = form.dataset.class, bad = guard(store, classId); if (bad) return bad
      const csv = String(new FormData(form).get('csv') ?? ''), kind = String(new FormData(form).get('kind') ?? 'grades')
      if (!csv.trim()) return refuse(store, 'INTAKE_EMPTY')
      const response = await once(store, WRITE_PATHS.lmsFile(classId), { kind, csv })
      if (response?.status === 200) { const lms = compactLms(response.body, classId); if (withSize({ lms })) setEd(store, { lms, problem: null }); else return refuse(store, 'INTAKE_TOO_LARGE') }
      return response
    },
    'lms-confirm': async (store, form) => {
      const classId = form.dataset.class, bad = guard(store, classId); if (bad) return bad
      const lms = edOf(store.getState()).lms
      const keys = new FormData(form).getAll('key').map(String)
      if (!lms || lms.classId !== classId) return refuse(store, 'NO_INTAKE')
      if (keys.length === 0) return refuse(store, 'NOTHING_CONFIRMED')
      const response = await once(store, WRITE_PATHS.lmsConfirm(classId), { importId: lms.importId, confirm: keys })
      if (response?.status === 200) setEd(store, { lms: null, problem: null })
      return response
    },
    'educator-export': (store, form) => {
      const classId = form.dataset.class, bad = guard(store, classId); if (bad) return bad
      const reason = field(form, 'reason')
      if (reason.length < 10 || reason.length > 300) return refuse(store, 'REASON_REQUIRED')
      return once(store, WRITE_PATHS.export(classId), { reason, assignmentId: adapt(store.getState()).assignmentId })
    },
  },
})

export const composedReadPath = (item, state) => {
  if (item.id !== grades.id) return undefined
  const ed = edOf(state)
  // The classes read is reset while a load starts, so ownership is not checked here: the server answers for another instructor's class as for none.
  if (!ed.classId || !CLASS_ID.test(ed.classId)) return undefined
  return gradesPath(ed.classId, ASSIGNMENT_ID.test(ed.assignmentId ?? '') ? ed.assignmentId : COURSE)
}
