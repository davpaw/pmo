// AI-first prototype (step 8.2.15): wizard logic and the Housing preferences fixture.
// Pure state, no DOM. One question or small group at a time, then Review, then Submit. Nothing is saved anywhere.

export const RESIDENCES = ['Litchfield Towers', 'Sutherland Hall', 'Forbes Hall', 'Bouquet Gardens', 'Oakland Hall']

const O = (value, en, es) => ({ value, label: { en, es } })

/** The student Housing preferences form. kind: choice | scale | check | residence. */
export const HOUSING_STEPS = [
  { id: 'sleep', kind: 'choice', required: true, label: { en: 'Sleep schedule', es: 'Horario de sueño' }, question: { en: 'When do you usually sleep?', es: '¿Cuándo suele dormir?' },
    note: { en: 'This is a request, not a room assignment; you can change it until December 30, 2026.', es: 'Esto es una solicitud, no una asignación de habitación; puede cambiarla hasta el 30 de diciembre de 2026.' },
    options: [O('early', 'Early, before 10 PM', 'Temprano, antes de las 10 PM'), O('mid', 'Around midnight', 'Alrededor de medianoche'), O('late', 'Late, after midnight', 'Tarde, después de medianoche')],
    help: { en: 'Roommates with similar sleep times get along best. If your schedule changes a lot, pick the time you sleep on class days.', es: 'Los compañeros con horarios de sueño parecidos se llevan mejor. Si su horario cambia mucho, elija la hora en que duerme los días de clase.' } },
  { id: 'guests', kind: 'choice', required: true, label: { en: 'Guests', es: 'Visitas' }, question: { en: 'How often do you have guests?', es: '¿Con qué frecuencia tiene visitas?' },
    options: [O('never', 'Rarely', 'Casi nunca'), O('sometimes', 'Sometimes', 'A veces'), O('often', 'Often', 'Con frecuencia')],
    help: { en: 'Guests means visitors in your room, not in common areas. Pick what feels honest; it only helps match you with a compatible roommate.', es: 'Visitas significa personas en su habitación, no en áreas comunes. Elija lo más sincero; solo ayuda a encontrar un compañero compatible.' } },
  { id: 'tidy', kind: 'scale', required: true, label: { en: 'Tidiness', es: 'Orden' }, question: { en: 'How tidy are you?', es: '¿Qué tan ordenado es?' },
    options: [1, 2, 3, 4, 5].map((n) => O(String(n), String(n), String(n))), scaleEnds: [{ en: '1 relaxed', es: '1 relajado' }, { en: '5 very tidy', es: '5 muy ordenado' }],
    help: { en: '1 means things are often out of place. 5 means everything has a spot and stays there. Most people pick 3 or 4.', es: '1 significa que las cosas suelen estar fuera de lugar. 5 significa que todo tiene su sitio. La mayoría elige 3 o 4.' } },
  { id: 'smoke', kind: 'choice', required: true, label: { en: 'Smoking', es: 'Fumar' }, question: { en: 'Do you smoke?', es: '¿Fuma?' },
    options: [O('no', 'No', 'No'), O('yes', 'Yes', 'Sí')],
    help: { en: 'All residences are smoke-free indoors. This only helps avoid pairing you with someone who objects to smoke on clothes or belongings.', es: 'Todas las residencias prohíben fumar en interiores. Esto solo evita emparejarlo con alguien que objete el humo en la ropa o las pertenencias.' } },
  { id: 'accessible', kind: 'check', required: false, label: { en: 'Accessible room', es: 'Habitación accesible' }, question: { en: 'Do you need an accessible room?', es: '¿Necesita una habitación accesible?' },
    options: [O('yes', 'I need an accessible room', 'Necesito una habitación accesible')],
    help: { en: 'Leave this off if you do not need one. If you do, the housing office will follow up; you do not need to explain here.', es: 'Déjelo sin marcar si no la necesita. Si la necesita, la oficina de vivienda dará seguimiento; no tiene que explicar aquí.' } },
  { id: 'consent', kind: 'check', required: true, label: { en: 'Consent', es: 'Consentimiento' }, question: { en: 'May the housing office use this to find a suitable room?', es: '¿Puede la oficina de vivienda usar esto para encontrar una habitación adecuada?' },
    options: [O('yes', 'Yes, the housing office may use my answers', 'Sí, la oficina de vivienda puede usar mis respuestas')],
    help: { en: 'Your answers are used only to suggest a room. Without consent we cannot match you, so this step is required.', es: 'Sus respuestas solo se usan para sugerir una habitación. Sin consentimiento no podemos emparejarlo, por eso este paso es obligatorio.' } },
  { id: 'choice1', kind: 'residence', required: true, label: { en: 'First choice', es: 'Primera opción' }, question: { en: 'First choice of residence', es: 'Primera opción de residencia' },
    options: RESIDENCES.map((r) => O(r, r, r)),
    help: { en: 'Pick the place you would most like. Naming three different residences gives the best chance of a good fit.', es: 'Elija el lugar que más le guste. Nombrar tres residencias distintas da más probabilidad de una buena opción.' } },
  { id: 'choice2', kind: 'residence', required: false, label: { en: 'Second choice', es: 'Segunda opción' }, question: { en: 'Second choice of residence', es: 'Segunda opción de residencia' },
    options: RESIDENCES.map((r) => O(r, r, r)),
    help: { en: 'Optional, but it helps if your first choice is full. It must differ from your first choice.', es: 'Opcional, pero ayuda si su primera opción está llena. Debe ser distinta de la primera.' } },
  { id: 'choice3', kind: 'residence', required: false, label: { en: 'Third choice', es: 'Tercera opción' }, question: { en: 'Third choice of residence', es: 'Tercera opción de residencia' },
    options: RESIDENCES.map((r) => O(r, r, r)),
    help: { en: 'Optional. It must differ from your first and second choices.', es: 'Opcional. Debe ser distinta de la primera y la segunda.' } },
]

const isEmpty = (v) => v === undefined || v === null || v === '' || v === false

/**
 * A wizard over a list of steps. Steps are 0..n-1, and index n is the Review step.
 * Errors are codes ('required', 'distinct'); the view turns them into words.
 */
export const createWizard = (steps = HOUSING_STEPS) => {
  const answers = {}
  let index = 0
  let saved = false
  let submitted = false
  const total = steps.length + 1
  const stepAt = (i) => steps[i] ?? null
  const problem = (step) => {
    if (!step) return null
    const v = answers[step.id]
    if (step.required && isEmpty(v)) return 'required'
    if (step.kind === 'residence' && !isEmpty(v)) {
      const earlier = steps.filter((s) => s.kind === 'residence' && s !== step).map((s) => answers[s.id]).filter((x) => !isEmpty(x))
      if (earlier.includes(v)) return 'distinct'
    }
    return null
  }
  const missing = () => steps.filter((s) => problem(s)).map((s) => ({ id: s.id, error: problem(s) }))
  return {
    steps, total,
    get index() { return index },
    get answers() { return { ...answers } },
    get saved() { return saved },
    get submitted() { return submitted },
    isReview: () => index === steps.length,
    current: () => stepAt(index),
    progress: () => ({ n: index + 1, total }),
    answer(id, value) { if (isEmpty(value)) delete answers[id]; else answers[id] = value },
    /** Next validates the current step. On the Review step it does nothing. */
    next() { if (index >= steps.length) return { ok: true }; const error = problem(stepAt(index)); if (error) return { ok: false, error }; index += 1; return { ok: true } },
    back() { if (index > 0) index -= 1; return index },
    /** Skip is only for optional steps; a skipped step stays unanswered. */
    skip() { const step = stepAt(index); if (!step || step.required) return { ok: false, error: 'required' }; delete answers[step.id]; index += 1; return { ok: true } },
    goTo(target) { const i = typeof target === 'number' ? target : steps.findIndex((s) => s.id === target); if (i >= 0 && i <= steps.length) index = i; return index },
    /** One row per question, in order, for the Review step. */
    review: () => steps.map((s) => ({ id: s.id, label: s.label, kind: s.kind, value: answers[s.id], required: s.required, error: problem(s) })),
    missing,
    canSubmit: () => missing().length === 0,
    /** Submit works only from Review with nothing missing. Nothing is stored. */
    submit() { if (index !== steps.length) return { ok: false, error: 'not-review' }; const m = missing(); if (m.length) return { ok: false, error: 'missing', missing: m }; submitted = true; return { ok: true } },
    /** Save and finish later: leave, keeping the answers and place for this session only. */
    saveForLater() { saved = true },
    resume() { saved = false },
    error: () => problem(stepAt(index)),
  }
}
