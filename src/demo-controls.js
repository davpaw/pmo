/**
 * Root-shell controls for deterministic demo narratives.
 *
 * This is deliberately UI-only: state transitions remain named actions in
 * @highered/demo-state, and the shell supplies its renderer after each action.
 */

import {
  SCENARIOS,
  acceptOfferAndMatriculate,
  confirmAid,
  getEvents,
  getRosters,
  loadScenario,
  readState as readDemoState,
  resetDemo,
  resetPreferences,
  selectRegistrationPlan,
  startTerm,
  submitRegistration,
} from '@highered/demo-state'
import { sampleUsers } from './portal-data-core.js'

const TOUR_STORAGE_KEY = 'highered-guided-tour-v1'

export const GUIDED_TOURS = {
  'narrative-a': {
    title: 'One hold, five points of view',
    summary: 'Follow one registration hold from student impact through the teams that diagnose, protect, and clear it.',
    beats: [
      {
        title: 'Mateo sees the hold and its owner',
        persona: 'Mateo Brooks · Incoming enrollee',
        personaId: 'enrollee',
        surface: 'Student portal',
        href: '/portal/',
        action: 'Open Mateo’s status and name the blocker before promising a fix.',
        proof: 'A blocking registration hold with a clear owner and next step.',
        note: 'Start with the student experience. The point is that the hold is explained, not merely displayed.',
      },
      {
        title: 'Aid explains why the hold fired',
        persona: 'Mateo Brooks · Incoming enrollee',
        personaId: 'enrollee',
        surface: 'Opening portal · Enrollment',
        href: '/#student/enrollment',
        action: 'Review eligibility and aid status behind the hold.',
        proof: 'The financial-aid context matches the student-facing blocker.',
        note: 'Connect the student-visible consequence to the institutional rule that produced it.',
      },
      {
        title: 'Registrar intake shows the source record',
        persona: 'Registrar operations',
        surface: 'File ingestion manager',
        href: '/ingest/',
        action: 'Open the registrar-student-status import and inspect validation or duplicate handling.',
        proof: 'A governed intake trace, rather than a mystery update in a student record.',
        note: 'This is the operational provenance beat: staff can explain where the status came from.',
      },
      {
        title: 'Ariana hits the role-overlap guard rail',
        persona: 'Ariana Lee · Work-study staff learner',
        personaId: 'student-part-staff',
        surface: 'Opening portal · Registration',
        href: '/#student/registration',
        action: 'Jump to Ariana, then show the work-and-study constraints that change her available path.',
        proof: 'Her staff and learner roles remain visible together; access is not over-granted.',
        note: 'Use this to show that role overlap is a policy boundary, not a persona-switching trick.',
      },
      {
        title: 'Marcus sees the cleared issue in governance',
        persona: 'Marcus Bell · Institution admin',
        personaId: 'institution-admin',
        surface: 'Opening portal · Compliance',
        href: '/#institution/compliance',
        action: 'Jump to Marcus and review the institutional outcome.',
        proof: 'The governance view can account for the resolution without exposing student-only detail.',
        note: 'End at the oversight layer: one event, appropriate information for each audience.',
      },
    ],
  },
  'narrative-b': {
    title: 'Enroll, register, go to class',
    summary: 'Show the ordinary path as a real lifecycle progression, ending with a class roster and a campus message.',
    beats: [
      {
        title: 'Accept the offer and matriculate',
        persona: 'Mateo Brooks · Incoming enrollee',
        personaId: 'enrollee',
        surface: 'Opening portal · Enrollment',
        href: '/#student/enrollment',
        action: 'Run the lifecycle action that accepts Mateo’s offer and completes matriculation.',
        proof: 'Lifecycle stage changes from admitted to enrolled.',
        note: 'Emphasize that the stage is derived from readiness flags, not stored as a separate label.',
        demoAction: 'accept',
      },
      {
        title: 'Confirm aid and clear the hold',
        persona: 'Mateo Brooks · Incoming enrollee',
        personaId: 'enrollee',
        surface: 'Student portal',
        href: '/portal/',
        action: 'Run aid confirmation before asking registration to proceed.',
        proof: 'Aid is active and the blocking hold count is zero; lifecycle remains enrolled.',
        note: 'A cleared hold is a prerequisite, not an artificial lifecycle jump.',
        demoAction: 'aid',
      },
      {
        title: 'Choose a resilient schedule',
        persona: 'Mateo Brooks · Incoming enrollee',
        personaId: 'enrollee',
        surface: 'Opening portal · Enrollment',
        href: '/#student/enrollment',
        action: 'Run the selection of Schedule B, the balanced fallback-aware option.',
        proof: 'Plan B survives as a stable shared plan ID when another surface renders it.',
        note: 'Call out constraints and fallback before showing submission—the product makes a decision trace visible.',
        demoAction: 'plan',
      },
      {
        title: 'Submit registration',
        persona: 'Mateo Brooks · Incoming enrollee',
        personaId: 'enrollee',
        surface: 'Opening portal · Enrollment',
        href: '/#student/enrollment',
        action: 'Submit the selected plan through the shared registration action.',
        proof: 'Lifecycle becomes registered and CHEM-201/MATH-140 rosters receive Mateo.',
        note: 'This is a consequential hand-off: registration creates the educator’s roster, not a separate fixture.',
        demoAction: 'submit',
      },
      {
        title: 'Start the term and find the next class',
        persona: 'Mateo Brooks · Student',
        personaId: 'enrollee',
        surface: 'Student portal',
        href: '/portal/',
        action: 'Start the term, then open the student home screen.',
        proof: 'The active-student state and next-class card use the selected Schedule B.',
        note: 'The schedule is not rediscovered here—the selection made before registration is the one being used.',
        demoAction: 'term',
      },
      {
        title: 'Dr. Park sees Mateo in class',
        persona: 'Dr. Elena Park · Educator',
        personaId: 'educator',
        surface: 'Opening portal · Teacher portal',
        href: '/#teacher-portal',
        action: 'Jump to Dr. Park and open the course roster or gradebook.',
        proof: 'Mateo appears in the CHEM-201 roster created by registration.',
        note: 'This is the faculty-side proof that the student action had an institutional consequence.',
      },
      {
        title: 'Campus context reaches Mateo’s feed',
        persona: 'Mateo Brooks · Student',
        personaId: 'enrollee',
        surface: 'Campus Life, then student portal',
        href: '/campus/',
        action: 'Publish an approved Campus Life message, then reopen Mateo’s portal feed.',
        proof: 'The approved message appears; an unapproved draft does not.',
        note: 'Close with the safety boundary: approval controls what crosses into the student experience.',
      },
    ],
  },
}

export const NARRATIVE_B_BEATS = [
  { id: 'accept', label: '1 · Accept + matriculate', action: (id, name) => acceptOfferAndMatriculate(id, { name }) },
  { id: 'aid', label: '2 · Aid confirmed', action: (id, name) => confirmAid(id, { name }) },
  { id: 'plan', label: '3 · Select schedule', action: (id, name) => selectRegistrationPlan(id, 'plan-b', { name }) },
  { id: 'submit', label: '4 · Submit registration', action: (id, name) => submitRegistration(id, { name, planId: 'plan-b', courses: ['CHEM-201', 'MATH-140'] }) },
  { id: 'term', label: '5 · Term starts', action: (id, name) => startTerm(id, { name }) },
]

const readStoredTour = () => {
  try {
    return JSON.parse(globalThis.sessionStorage?.getItem(TOUR_STORAGE_KEY) || '{}') || {}
  } catch {
    return {}
  }
}

/** Speaker notes are for the presenter: hidden until asked for, so the screen the audience sees never carries them. */
const readNotesVisible = () => readStoredTour().notes === true

const readTourState = () => {
  const stored = readStoredTour()
  const tour = GUIDED_TOURS[stored.tourId]
  if (!tour) return { tourId: null, step: 0 }
  return { tourId: stored.tourId, step: Math.max(0, Math.min(Number(stored.step) || 0, tour.beats.length - 1)) }
}

const writeTourState = (next) => {
  const normalized = {
    tourId: GUIDED_TOURS[next.tourId] ? next.tourId : null,
    step: Math.max(0, Number(next.step) || 0),
    notes: next.notes === undefined ? readNotesVisible() : next.notes === true,
  }
  try {
    globalThis.sessionStorage?.setItem(TOUR_STORAGE_KEY, JSON.stringify(normalized))
  } catch {
    // Presenter helpers are optional; a blocked session store must not stop a demo.
  }
  return normalized
}

export const getTourProgress = (tourId, step = 0) => {
  const tour = GUIDED_TOURS[tourId]
  if (!tour) return { current: 0, total: 0, complete: false }
  const current = Math.max(0, Math.min(Number(step) || 0, tour.beats.length - 1))
  return { current: current + 1, total: tour.beats.length, complete: current === tour.beats.length - 1 }
}

/**
 * Where a beat takes the presenter: the persona to be, and either a route inside
 * this shell (a `/#route` href) or another surface that opens in its own tab.
 */
export const getBeatDestination = (beat) => {
  const href = String(beat?.href || '')
  const inShell = href.startsWith('/#')
  return {
    personaId: beat?.personaId || null,
    route: inShell ? href.slice(2) : null,
    href: inShell ? null : href,
  }
}

/** Become another persona through the shell's own session switch; nothing is written here. */
export const jumpToPersona = (personaId, { doc = globalThis.document } = {}) => {
  const selector = doc.querySelector('#scenario-select')
  if (!personaId || !selector || selector.value === personaId) return
  selector.value = personaId
  selector.dispatchEvent(new Event('change', { bubbles: true }))
}

/** Become the beat's persona, then show its surface. Persona first: a route may not exist for the previous user. */
export const goToBeat = (beat, { doc = globalThis.document, win = globalThis.window } = {}) => {
  const { personaId, route, href } = getBeatDestination(beat)
  jumpToPersona(personaId, { doc })
  if (route) {
    if (win.location.hash.replace('#', '') !== route) win.location.hash = route
  } else if (href) {
    win.open(href, '_blank', 'noopener')
  }
}

const renderGuidedTour = (escapeHtml, scenarioId) => {
  const tour = GUIDED_TOURS[scenarioId]
  if (!tour) return ''
  const stored = readTourState()
  const step = stored.tourId === scenarioId ? stored.step : 0
  const beat = tour.beats[step]
  const progress = getTourProgress(scenarioId, step)
  const notesVisible = readNotesVisible()
  const actionLabel = beat.demoAction ? 'Run and continue' : progress.complete ? 'Tour complete' : 'Mark shown and continue'

  return `
    <section class="guided-tour" aria-label="${escapeHtml(tour.title)} guided tour">
      <div class="guided-tour-heading">
        <div>
          <p class="demo-bar-label">Guided tour</p>
          <h2>${escapeHtml(tour.title)}</h2>
          <p>${escapeHtml(tour.summary)}</p>
        </div>
        <span class="guided-tour-progress">You are here · ${progress.current} of ${progress.total}</span>
      </div>
      <ol class="guided-tour-steps" aria-label="Tour beats">
        ${tour.beats.map((entry, index) => `
          <li class="${index === step ? 'is-current' : index < step ? 'is-complete' : ''}">
            <button type="button" data-tour-step="${index}" aria-current="${index === step ? 'step' : 'false'}">
              <span class="guided-tour-step-number">${index + 1}</span>
              <span class="guided-tour-step-title">${escapeHtml(entry.title)}</span>
            </button>
          </li>
        `).join('')}
      </ol>
      <article class="guided-tour-card">
        <div class="guided-tour-card-head">
          <span>Beat ${progress.current}</span>
          <h3>${escapeHtml(beat.title)}</h3>
        </div>
        <dl class="guided-tour-facts">
          <div><dt>Persona</dt><dd>${escapeHtml(beat.persona)}</dd></div>
          <div><dt>Surface</dt><dd>${escapeHtml(beat.surface)}</dd></div>
        </dl>
        <p><strong>Do:</strong> ${escapeHtml(beat.action)}</p>
        <p><strong>On-screen proof:</strong> ${escapeHtml(beat.proof)}</p>
        ${notesVisible ? `<p class="guided-tour-note"><strong>Speaker note:</strong> ${escapeHtml(beat.note)}</p>` : ''}
        <div class="guided-tour-actions">
          <button type="button" class="primary-button" data-tour-goto>Go to this beat</button>
          <a class="secondary-button" href="${escapeHtml(beat.href)}" target="_blank" rel="noopener">Open surface</a>
          ${beat.personaId ? `<button type="button" class="secondary-button" data-tour-persona="${escapeHtml(beat.personaId)}">Jump to persona</button>` : ''}
          <button type="button" class="secondary-button" data-tour-action="previous" ${step === 0 ? 'disabled' : ''}>Previous</button>
          <button type="button" class="secondary-button" data-tour-action="advance" ${progress.complete ? 'disabled' : ''}>${escapeHtml(actionLabel)}</button>
          <button type="button" class="secondary-button" data-tour-notes aria-pressed="${notesVisible}">${notesVisible ? 'Hide speaker notes' : 'Show speaker notes'}</button>
          <button type="button" class="secondary-button" data-tour-action="restart">Restart tour</button>
        </div>
      </article>
    </section>
  `
}

export const renderDemoControls = (escapeHtml) => {
  const demo = readDemoState()
  const active = SCENARIOS.find((scenario) => scenario.id === demo.scenario) || null
  const events = getEvents(demo).slice(-4).reverse()
  const rosterSummary = Object.entries(getRosters(demo))
    .map(([course, roster]) => `${course}: ${roster.length}`)
    .join(' · ')

  return `
    <section class="demo-bar" aria-label="Demo controls">
      <div class="demo-bar-row">
        <span class="demo-bar-label">Demo</span>
        <select data-demo-action="load-scenario" aria-label="Demo scenario">
          <option value="">No scenario</option>
          ${SCENARIOS.map((scenario) => `
            <option value="${scenario.id}" ${demo.scenario === scenario.id ? 'selected' : ''}>${escapeHtml(scenario.label)}</option>
          `).join('')}
        </select>
        <select data-demo-action="jump-persona" aria-label="Jump to persona">
          ${sampleUsers.map((user) => `<option value="${escapeHtml(user.id)}">${escapeHtml(user.persona)}</option>`).join('')}
        </select>
        <button type="button" class="secondary-button" data-demo-action="reset" title="Clears what the demo produced. Keeps themes, layout and language.">Reset</button>
        <button type="button" class="secondary-button" data-demo-action="reset-preferences" title="Clears themes, layout and language. Keeps demo progress.">Reset preferences</button>
        ${active ? `<span class="demo-bar-note">${escapeHtml(active.summary)}</span>` : '<span class="demo-bar-note">Pick a narrative to seed a deterministic starting state.</span>'}
      </div>
      ${demo.scenario === 'narrative-b' ? `
        <div class="demo-bar-row demo-bar-beats">
          ${NARRATIVE_B_BEATS.map((beat) => `
            <button type="button" class="secondary-button" data-demo-beat="${beat.id}">${escapeHtml(beat.label)}</button>
          `).join('')}
        </div>
      ` : ''}
      ${renderGuidedTour(escapeHtml, demo.scenario)}
      ${events.length ? `
        <ol class="demo-bar-trace">
          ${events.map((event) => `<li><code>${escapeHtml(event.type)}</code> ${escapeHtml(event.detail)}</li>`).join('')}
        </ol>
      ` : ''}
      ${rosterSummary ? `<p class="demo-bar-note">Rosters — ${escapeHtml(rosterSummary)}</p>` : ''}
    </section>
  `
}

// Surfaces keep an in-memory copy of what they loaded from storage, so a reset
// of the underlying keys only takes hold once they read it again.
const reloadPage = () => globalThis.location?.reload?.()

export const bindDemoControls = (renderApp, { reload = reloadPage, confirmAction = (message) => globalThis.confirm?.(message) !== false } = {}) => {
  const student = 'enrollee'
  const name = 'Mateo Brooks'

  document.querySelector('[data-demo-action="load-scenario"]')?.addEventListener('change', (event) => {
    const id = event.target.value
    if (id) {
      loadScenario(id)
      writeTourState({ tourId: id, step: 0 })
    } else {
      resetDemo()
      writeTourState({ tourId: null, step: 0 })
      reload()
      return
    }
    renderApp()
  })

  document.querySelector('[data-demo-action="reset"]')?.addEventListener('click', () => {
    resetDemo()
    reload()
  })

  document.querySelector('[data-demo-action="reset-preferences"]')?.addEventListener('click', () => {
    if (!confirmAction('Reset themes, layout and language to their defaults? Demo progress is kept.')) return
    resetPreferences()
    reload()
  })

  document.querySelectorAll('[data-demo-beat]').forEach((button) => {
    button.addEventListener('click', () => {
      const beat = NARRATIVE_B_BEATS.find((entry) => entry.id === button.dataset.demoBeat)
      if (!beat) return
      beat.action(student, name)
      renderApp()
    })
  })

  document.querySelectorAll('[data-tour-step]').forEach((button) => {
    button.addEventListener('click', () => {
      const demo = readDemoState()
      writeTourState({ tourId: demo.scenario, step: Number(button.dataset.tourStep) || 0 })
      renderApp()
    })
  })

  document.querySelectorAll('[data-tour-action]').forEach((button) => {
    button.addEventListener('click', () => {
      const demo = readDemoState()
      const tour = GUIDED_TOURS[demo.scenario]
      if (!tour) return
      const current = readTourState()
      const step = current.tourId === demo.scenario ? current.step : 0
      const action = button.dataset.tourAction
      if (action === 'restart') {
        loadScenario(demo.scenario)
        writeTourState({ tourId: demo.scenario, step: 0 })
      } else if (action === 'previous') {
        writeTourState({ tourId: demo.scenario, step: step - 1 })
      } else if (action === 'advance' && step < tour.beats.length - 1) {
        const demoAction = tour.beats[step].demoAction
        const beat = NARRATIVE_B_BEATS.find((entry) => entry.id === demoAction)
        if (beat) beat.action(student, name)
        writeTourState({ tourId: demo.scenario, step: step + 1 })
      }
      renderApp()
    })
  })

  document.querySelectorAll('[data-tour-goto]').forEach((button) => {
    button.addEventListener('click', () => {
      const demo = readDemoState()
      const current = readTourState()
      const beat = GUIDED_TOURS[demo.scenario]?.beats[current.tourId === demo.scenario ? current.step : 0]
      if (beat) goToBeat(beat)
    })
  })

  document.querySelectorAll('[data-tour-persona]').forEach((button) => {
    button.addEventListener('click', () => jumpToPersona(button.dataset.tourPersona))
  })

  document.querySelectorAll('[data-tour-notes]').forEach((button) => {
    button.addEventListener('click', () => {
      const current = readTourState()
      writeTourState({ ...current, notes: !readNotesVisible() })
      renderApp()
    })
  })

  const personaJump = document.querySelector('[data-demo-action="jump-persona"]')
  if (personaJump) {
    personaJump.value = document.querySelector('#scenario-select')?.value ?? personaJump.value
    personaJump.addEventListener('change', (event) => jumpToPersona(event.target.value))
  }
}
