// Fixture for the wizard tests: the Housing preferences questions from the approved prototype, as plain data.
const O = (value, en, es) => ({ value, label: { en, es } })
const RES = ['Litchfield Towers', 'Sutherland Hall', 'Forbes Hall', 'Bouquet Gardens', 'Oakland Hall']
const residences = RES.map((r) => O(r, r, r))
export const FIXTURE_STEPS = [
  { id: 'sleep', kind: 'choice', required: true, label: { en: 'Sleep schedule', es: 'Horario de sueño' }, question: { en: 'When do you usually sleep?', es: '¿Cuándo suele dormir?' },
    note: { en: 'This is a request, not a room assignment.', es: 'Esto es una solicitud, no una asignación de habitación.' },
    options: [O('early', 'Early, before 10 PM', 'Temprano, antes de las 10 PM'), O('mid', 'Around midnight', 'Alrededor de medianoche'), O('late', 'Late, after midnight', 'Tarde, después de medianoche')],
    help: { en: 'Pick the time you sleep on class days.', es: 'Elija la hora en que duerme los días de clase.' } },
  { id: 'tidy', kind: 'scale', required: true, label: { en: 'Tidiness', es: 'Orden' }, question: { en: 'How tidy are you?', es: '¿Qué tan ordenado es?' },
    options: [1, 2, 3, 4, 5].map((n) => O(String(n), String(n), String(n))), scaleEnds: [{ en: '1 relaxed', es: '1 relajado' }, { en: '5 very tidy', es: '5 muy ordenado' }] },
  { id: 'accessible', kind: 'check', required: false, label: { en: 'Accessible room', es: 'Habitación accesible' }, question: { en: 'Do you need an accessible room?', es: '¿Necesita una habitación accesible?' },
    options: [O('yes', 'I need an accessible room', 'Necesito una habitación accesible')] },
  { id: 'consent', kind: 'check', required: true, label: { en: 'Consent', es: 'Consentimiento' }, question: { en: 'May the housing office use this to find a suitable room?', es: '¿Puede la oficina de vivienda usar esto para encontrar una habitación adecuada?' },
    options: [O('yes', 'Yes, the housing office may use my answers', 'Sí, la oficina de vivienda puede usar mis respuestas')], help: { en: 'Without consent we cannot match you.', es: 'Sin consentimiento no podemos emparejarlo.' } },
  { id: 'choice1', kind: 'choice', group: 'residence', required: true, label: { en: 'First choice', es: 'Primera opción' }, question: { en: 'First choice of residence', es: 'Primera opción de residencia' }, options: residences },
  { id: 'choice2', kind: 'choice', group: 'residence', required: false, label: { en: 'Second choice', es: 'Segunda opción' }, question: { en: 'Second choice of residence', es: 'Segunda opción de residencia' }, options: residences },
]
export const FIXTURE_ANSWERS = { sleep: 'early', tidy: '3', consent: 'yes', choice1: RES[0] }
