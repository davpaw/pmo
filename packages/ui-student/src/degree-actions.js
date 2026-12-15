import { ACTION_PATHS } from './connected-actions.js'
import { PACES, degreeOf, emptyDegreeUi } from './degree-model.js'
import { degreeUiOf } from './degree-view.js'

/**
 * The Degree progress actions. The what-if and the draft only change what is shown. Sending a plan is a governed request the
 * student reviews here and confirms again under Your requests; in the demonstration nothing is sent.
 */
const keep = (store, ui) => (store.getState().remote ? store.setViewState({ degreeUi: ui }) : store.setDegreeUi(ui))
const GOAL = 'Plan my next term'

export const degreeBindings = {
  submit: {
    'degree-whatif': (store, form) => {
      const pace = Number(new FormData(form).get('pace'))
      if (!PACES.includes(pace)) return { ok: false, code: 'PACE_INVALID' }
      return keep(store, { ...degreeUiOf(store.getState()), pace })
    },
    'degree-plan': (store, form) => {
      const state = store.getState(), model = degreeOf(state), known = new Set(model?.remaining.map((course) => course.id) ?? [])
      const picked = new FormData(form).getAll('course').map(String).filter((id) => known.has(id))
      const ui = degreeUiOf(state)
      return keep(store, picked.length ? { ...ui, plan: picked, confirm: true, error: false, notice: null } : { ...ui, plan: [], confirm: false, error: true })
    },
  },
  click: {
    'degree-plan-open': (store) => keep(store, { ...degreeUiOf(store.getState()), plan: [], confirm: false, error: false, notice: null }),
    'degree-plan-close': (store) => keep(store, { ...degreeUiOf(store.getState()), plan: null, confirm: false, error: false }),
    'degree-plan-back': (store) => keep(store, { ...degreeUiOf(store.getState()), confirm: false }),
    'degree-plan-send': async (store) => {
      const state = store.getState(), ui = degreeUiOf(state), model = degreeOf(state)
      const known = new Set(model?.remaining.map((course) => course.id) ?? [])
      const courses = (ui.plan ?? []).filter((id) => known.has(id))
      if (!ui.confirm || courses.length === 0) return { ok: false, code: 'NOT_CONFIRMED' }
      if (!state.remote) return store.addDegreePlan(courses)
      const response = await store.change(ACTION_PATHS.academicPlan, { payload: { courses }, goal: GOAL })
      const sent = response?.status === 202, code = response?.body?.error?.code ?? response?.code ?? 'other'
      keep(store, sent ? { ...emptyDegreeUi(), notice: { kind: 'sent' } } : { ...ui, confirm: false, notice: { kind: 'refused', code } })
      return sent ? { ok: true } : { ok: false, code }
    },
  },
}
