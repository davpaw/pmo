import { routeLabel } from '@highered/ui-kernel'

/**
 * What each cut screen used to say in prose (step 8.2.38). About this page returns it for the screen the student is on, in
 * en-US and es-US, so a line left the screen and stayed reachable by asking. It only explains; it adds no authority (G-037).
 * Each text is at most 80 words (the kernel checks). A notice the student must read before acting stays on its screen.
 */
const E = (key, en, es) => routeLabel(`student.explain.${key}`, { 'en-US': en, 'es-US': es })

export const STUDENT_EXPLAIN = Object.freeze({
  home: E('home',
    'Your next move is ranked from your schedule, balance and requests. Your offer shows its answer date and deposit. After you accept, your steps are the deposit, housing preferences, meal plan, student ID, parking, registration and aid. Show Today or Registration opens them here. Ask What can I do? for choices.',
    'Su próximo paso se ordena según su horario, saldo y solicitudes. Su oferta muestra la fecha de respuesta y el depósito. Al aceptar, sus pasos son el depósito, las preferencias de vivienda, el plan de comidas, la identificación, el estacionamiento, la inscripción y la ayuda. Ver Hoy o Inscripción los abre aquí. Pregunte ¿Qué puedo hacer? para ver opciones.'),
  schedule: E('schedule',
    'Your classes and appointments, from the courses you are enrolled in. Times are shown in your time zone; campus times are set in America/New_York. Add to my calendar makes a file of your weekly classes and the dated events on this screen. It is made on this device and nothing is sent anywhere.',
    'Sus clases y citas, según los cursos en los que está inscrito. Las horas se muestran en su zona horaria; las del campus están en America/New_York. Agregar a mi calendario crea un archivo con sus clases semanales y los eventos con fecha de esta pantalla. Se crea en este dispositivo y no se envía nada.'),
  housing: E('housing',
    'Compare the residences, rank up to three and tell us how you like to live. This is a request, not a room assignment. The housing office decides. Availability shows a band, not a number of rooms. Your room appears here once one is assigned, and the housing form opens after you accept your offer.',
    'Compare las residencias, ordene hasta tres y cuéntenos cómo le gusta vivir. Es una solicitud, no una asignación de habitación. La oficina de alojamiento decide. La disponibilidad muestra un nivel, no un número de habitaciones. Su habitación aparece aquí cuando se asigne, y el formulario se abre después de aceptar su oferta.'),
  registration: E('registration',
    'Registration dates, appointments, payment deadlines and decisions that are due, in date order. Each option meets the rules you must meet; your nice-to-have preferences show as met or not met. Compare options puts them side by side. Choosing an option shows what it changes before it is saved.',
    'Fechas de inscripción, citas, fechas de pago y decisiones pendientes, en orden de fecha. Cada opción cumple las reglas que debe cumplir; sus preferencias se muestran como cumplidas o no cumplidas. Comparar opciones las pone lado a lado. Elegir una opción muestra lo que cambia antes de guardarla.'),
  requests: E('requests',
    'Anything that needs a person to approve appears here, with the reason and the effect. A pending request can be withdrawn. Nothing changes until the person who decides has approved it.',
    'Todo lo que necesita la aprobación de una persona aparece aquí, con el motivo y el efecto. Una solicitud pendiente se puede retirar. Nada cambia hasta que la persona que decide la apruebe.'),
  progress: E('progress',
    'Courses you are taking now are not counted yet; they count once you pass them. The finish date is an estimate at your current pace, not an official date. What if my pace changes is unofficial: it changes only the credits each term and does not check that courses are offered. Only your advisor and the registrar can confirm a finish date.',
    'Los cursos que toma ahora aún no se cuentan; se cuentan cuando los aprueba. La fecha de finalización es una estimación con su ritmo actual, no una fecha oficial. ¿Y si cambia mi ritmo? no es oficial: cambia solo los créditos por período y no comprueba que los cursos se ofrezcan. Solo su asesor y el registro pueden confirmar una fecha.'),
  money: E('money',
    'Your bill for the term. Only you and the assistant, if you allow Financial, can see this. The balance is charges minus aid minus payments. A late fee applies after the due date, and a payment plan splits the balance into parts. Bank details and household income are never shown to the assistant.',
    'Su cuenta del período. Solo usted y el asistente, si usted permite Finanzas, pueden verla. El saldo son los cargos menos la ayuda menos los pagos. Se cobra un recargo después de la fecha de pago, y un plan de pagos divide el saldo en partes. Los datos bancarios y los ingresos del hogar nunca se muestran al asistente.'),
  'academic-support': E('support',
    'Choose a kind of support, say what you need and send a request. The office agrees a time with you; no time is booked until then. Advising helps plan courses or change programs. The learning center covers study skills, writing help and test preparation. Peer tutoring is help with one course from a student who took it.',
    'Elija un tipo de apoyo, diga lo que necesita y envíe una solicitud. La oficina acuerda una hora con usted; no se reserva ninguna hasta entonces. Asesoría ayuda a planear cursos o cambiar de programa. El centro de aprendizaje cubre técnicas de estudio, ayuda para escribir y preparación para exámenes. Tutoría es ayuda con un curso de un estudiante que ya lo tomó.'),
  trust: E('trust',
    'You decide what the assistant can use and who can open your record. Changes apply right away. These choices control the assistant only; Show details lists what each one releases and what stays hidden. Staff record access controls your advisor, not the assistant. Offices that must open your record to run enrollment and aid are not affected.',
    'Usted decide qué puede usar el asistente y quién puede abrir su expediente. Los cambios se aplican de inmediato. Estas opciones controlan solo al asistente; Ver detalles muestra lo que libera cada una y lo que queda oculto. El acceso del personal controla a su asesor, no al asistente. Las oficinas que deben abrir su expediente para matrícula y ayuda no se ven afectadas.'),
  map: E('map',
    'The campus map shows the university buildings. A link from your schedule highlights the building and lists it beside the map as text. A name the map does not know shows the whole campus with a note.',
    'El mapa del campus muestra los edificios de la universidad. Un enlace desde su horario resalta el edificio y lo enumera junto al mapa como texto. Un nombre que el mapa no conoce muestra todo el campus con una nota.'),
  profile: E('profile',
    'Choose how you are addressed and who can see each detail. These choices do not change your legal record. Review the saved profile before editing; a newer server version cannot be overwritten by this form. Show where it appears previews where your saved details may be shown, and is not proof that another system has received an update.',
    'Elija cómo le llaman y quién puede ver cada dato. Estas opciones no cambian su registro legal. Revise el perfil guardado antes de editar; este formulario no puede reemplazar una versión más nueva del servidor. Ver dónde aparece muestra dónde pueden mostrarse sus datos guardados, y no prueba que otro sistema haya recibido un cambio.'),
  preferences: E('preferences',
    'Choose how HigherEd looks and reads for you. Changes preview straight away and are kept on this device when you save. Change preferences opens the whole form: appearance, language and region, reading and motion, notifications, and name and pronouns. Reset all preferences returns every choice to its default.',
    'Elija cómo se ve y se lee HigherEd para usted. Los cambios se ven de inmediato y se guardan en este dispositivo al guardar. Cambiar preferencias abre el formulario completo: apariencia, idioma y región, lectura y movimiento, notificaciones, y nombre y pronombres. Restablecer todo devuelve cada opción a su valor predeterminado.'),
})
