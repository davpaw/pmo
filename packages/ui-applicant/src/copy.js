// Text for the My application screen, whole sentences with {placeholders} so a
// translator can reorder them. English is the fallback for any other language.
const messages = {
  en: {
    progress: 'Your progress',
    stepOf: 'Step {n} of {total}: {label}. Current step.',
    stages: ['Apply', 'Review', 'Decision', 'Accept offer', 'Aid', 'Enroll', 'Register'],
    stageHints: ['Send your file.', 'The admissions team reads it.', 'You get a notice with the decision.', 'Accept your seat and pay the deposit.', 'Review the aid offer, if there is one.', 'Finish the enrollment checklist.', 'Choose your first-term classes.'],
    deadline: 'Deadline: {date} ({days} left)',
    deadlineNone: 'Deadline: not available yet. The admissions office has not published one for this application.',
    daysLeft: { one: '{n} day', other: '{n} days' },
    fileTitle: 'Your file', received: 'Received', missing: 'Missing',
    add: { transcript: 'Add transcript', essay: 'Add personal essay', requested: 'Add requested item' },
    submit: 'Submit application',
    submitHint: 'You can submit now and add the rest after.',
    afterSubmit: 'After you submit: the admissions team reviews your file and you get a notice. You can still add missing items, and you cannot change items already received.',
    recTitle: 'Ask a recommender for your letter',
    recIntro: 'Nothing is sent until you review the request on the last step and choose Send request.',
    recName: 'Recommender name', recEmail: 'Recommender email', recLanguage: 'Language of the request', recMessage: 'Message (you can edit it)',
    recSend: 'Send request', recStatusDraft: 'Draft, not sent',
    recStatusUnavailable: 'Sending to a recommender is not available yet, so choosing Send request does not contact anyone.',
    recStatusInvalid: 'Enter a name and an email address, and keep the message.',
    rw: {
      stepOf: 'Step {n} of {total}', back: 'Back', next: 'Next', required: 'Required', helpChoose: 'Help me choose', helpLabel: 'Help with this question', dismiss: 'Dismiss', edit: 'Edit',
      qWho: 'Who will write your letter?', qLanguage: 'Which language should the request be in?', qMessage: 'Check the message. You can edit it.', review: 'Review what will be sent',
      rowName: 'Recommender name', rowEmail: 'Recommender email', rowLanguage: 'Language of the request', rowMessage: 'Message, exactly as it will be sent',
      errName: 'Enter the recommender\'s name to continue.', errEmail: 'Enter a valid email address, such as name@example.org, to continue.', errMessage: 'Keep a message. The request cannot be empty.',
      reviewLead: 'If you choose Send request, this message goes to {name} at {email}. Nothing is sent before that.',
      helpWho: 'Think of someone who knows your work well, such as a teacher, a counselor or a supervisor. I cannot pick the person for you, and I contact no one. The person is contacted only after you review the request and choose Send request.',
      helpLanguage: 'Choose the language your recommender reads most comfortably. The message below is drafted in that language and you can edit it. The choice is yours.',
      helpMessage: 'The draft names your program and term and says the admissions office will send a secure link. Change it so it sounds like you. It is sent exactly as you leave it.',
    },
    recOpen: 'Request recommendation letter',
    recDraft: 'Hello {name},\n\nI am applying to {program} for {term}. Would you be willing to write a recommendation letter for me? The admissions office will send you a secure link. Thank you for your time.\n\n{applicant}',
    languages: { en: 'English', es: 'Español' },
  },
  es: {
    progress: 'Su progreso',
    stepOf: 'Paso {n} de {total}: {label}. Paso actual.',
    stages: ['Solicitar', 'Revisión', 'Decisión', 'Aceptar oferta', 'Ayuda', 'Inscribirse', 'Matricularse'],
    stageHints: ['Envíe su expediente.', 'El equipo de admisiones lo lee.', 'Recibe un aviso con la decisión.', 'Acepte su lugar y pague el depósito.', 'Revise la oferta de ayuda, si hay una.', 'Complete la lista de inscripción.', 'Elija sus clases del primer período.'],
    deadline: 'Fecha límite: {date} (quedan {days})',
    deadlineNone: 'Fecha límite: aún no disponible. La oficina de admisiones no ha publicado una para esta solicitud.',
    daysLeft: { one: '{n} día', other: '{n} días' },
    fileTitle: 'Su expediente', received: 'Recibido', missing: 'Falta',
    add: { transcript: 'Agregar expediente académico', essay: 'Agregar ensayo personal', requested: 'Agregar elemento solicitado' },
    submit: 'Enviar solicitud',
    submitHint: 'Puede enviarla ahora y agregar lo demás después.',
    afterSubmit: 'Después de enviar: el equipo de admisiones revisa su expediente y usted recibe un aviso. Aún puede agregar lo que falte, pero no puede cambiar lo ya recibido.',
    recTitle: 'Pida su carta a un recomendante',
    recIntro: 'No se envía nada hasta que revise la solicitud en el último paso y elija Enviar solicitud.',
    recName: 'Nombre del recomendante', recEmail: 'Correo del recomendante', recLanguage: 'Idioma de la solicitud', recMessage: 'Mensaje (puede editarlo)',
    recSend: 'Enviar solicitud', recStatusDraft: 'Borrador, no enviado',
    recStatusUnavailable: 'Todavía no se puede enviar a un recomendante, así que elegir Enviar solicitud no contacta a nadie.',
    recStatusInvalid: 'Escriba un nombre y un correo, y conserve el mensaje.',
    rw: {
      stepOf: 'Paso {n} de {total}', back: 'Atrás', next: 'Siguiente', required: 'Obligatorio', helpChoose: 'Ayúdeme a elegir', helpLabel: 'Ayuda con esta pregunta', dismiss: 'Cerrar', edit: 'Editar',
      qWho: '¿Quién escribirá su carta?', qLanguage: '¿En qué idioma debe estar la solicitud?', qMessage: 'Revise el mensaje. Puede editarlo.', review: 'Revise lo que se enviará',
      rowName: 'Nombre del recomendante', rowEmail: 'Correo del recomendante', rowLanguage: 'Idioma de la solicitud', rowMessage: 'Mensaje, tal como se enviará',
      errName: 'Escriba el nombre del recomendante para continuar.', errEmail: 'Escriba un correo válido, como nombre@ejemplo.org, para continuar.', errMessage: 'Conserve un mensaje. La solicitud no puede estar vacía.',
      reviewLead: 'Si elige Enviar solicitud, este mensaje irá a {name} en {email}. Antes de eso no se envía nada.',
      helpWho: 'Piense en alguien que conozca bien su trabajo, como un profesor, un consejero o un supervisor. No puedo elegir a la persona por usted y no contacto a nadie. Se le contacta solo después de que revise la solicitud y elija Enviar solicitud.',
      helpLanguage: 'Elija el idioma en el que su recomendante lee con más comodidad. El mensaje se redacta en ese idioma y puede editarlo. La decisión es suya.',
      helpMessage: 'El borrador nombra su programa y período y dice que la oficina de admisiones enviará un enlace seguro. Cámbielo para que suene como usted. Se envía exactamente como lo deje.',
    },
    recOpen: 'Solicitar carta de recomendación',
    recDraft: 'Hola {name}:\n\nEstoy solicitando admisión a {program} para {term}. ¿Estaría dispuesto(a) a escribirme una carta de recomendación? La oficina de admisiones le enviará un enlace seguro. Gracias por su tiempo.\n\n{applicant}',
    languages: { en: 'English', es: 'Español' },
  },
}

export const REQUEST_LANGUAGES = Object.freeze(Object.keys(messages))
export const copyFor = (state) => messages[String(state?.preferences?.language || 'en').split('-')[0]] || messages.en
export const messagesFor = (language) => messages[language] || messages.en
export const fill = (template, values = {}) => String(template).replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? ''))

export const daysUntil = (deadline, now) => Math.ceil((Date.parse(deadline) - now.getTime()) / 86_400_000)

/** A deadline line from the server field, or the stated not-available note. */
export const deadlineLine = (t, app, state, now = new Date()) => {
  const value = app.deadline
  if (typeof value !== 'string' || !Number.isFinite(Date.parse(value))) return t.deadlineNone
  const locale = state?.preferences?.locale || state?.preferences?.language || 'en'
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(value))
  const n = Math.max(0, daysUntil(value, now))
  const plural = new Intl.PluralRules(locale).select(n) === 'one' ? 'one' : 'other'
  return fill(t.deadline, { date, days: fill(t.daysLeft[plural], { n: new Intl.NumberFormat(locale).format(n) }) })
}

/** The drafted request. The applicant edits it; nothing leaves until they confirm. */
export const draftRequest = ({ language = 'en', name = '', program, term, applicant }) =>
  fill(messagesFor(language).recDraft, { name: name || '…', program, term, applicant })

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+$/
export const validEmail = (email) => EMAIL_PATTERN.test(String(email || '').trim())
export const validateRequest = ({ name, email, message }) =>
  Boolean(String(name || '').trim()) && validEmail(email) && Boolean(String(message || '').trim())
