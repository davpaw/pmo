import { personField, PERSON_VOCABULARIES } from '../../../src/contracts/person-profile.js'

// Whole messages; profile values are never sent to a translation/model service.
const en = {
  section: 'Name and pronouns', previewShow: 'Show where it appears', previewHide: 'Hide where it appears', previewLegend: 'A dash means the detail is not shown there.',
  visibilityExamples: 'For example, Staff who need it is your advisor or the registrar when they work on your request. Everyone who can see the surface is anyone who can open that page, such as a classmate looking you up in the campus directory.',
  noticeStale: 'Your profile was changed somewhere else, so nothing was saved. The newer details are shown below. Review them and save again if you still want to change them.',
  noticeSaved: 'Your profile was saved.', noticeFailed: 'Your profile could not be saved. Nothing was changed. Try again later.',
  previewScroll: 'Focus the preview and use the arrow keys, or scroll sideways, to compare all columns.',
  title: 'My profile', intro: 'Choose how you are addressed and who can see each detail. These choices do not change your legal record.',
  legal: 'Legal name on file', chosen: 'Chosen name', pronunciation: 'Name pronunciation', pronunciationHelp: 'Write how to say your name. Leave blank to remove the pronunciation and any saved recording reference.',
  chosenHelp: 'Leave blank to use your legal name. Your legal name still appears on official records.',
  pronouns: 'Pronouns', choice: 'How would you like to provide pronouns?', listed: 'Choose from the list', free: 'Write my own', nameOnly: 'Use my name only', declined: 'Prefer not to say', notAsked: 'Not provided', unknown: 'Unknown',
  sets: 'Listed pronouns (choose one or more)', own: 'Pronouns in your own words', ownHelp: 'Used only when “Write my own” is selected.',
  visibility: 'Who can see these details', chosenVisibility: 'Chosen name visibility', pronounVisibility: 'Pronoun visibility', pronunciationVisibility: 'Pronunciation visibility',
  only: 'Only me', staff: 'Staff who need it', instructors: 'My instructors and staff who need it', everyone: 'Everyone who can see the surface',
  proxy: 'Share these details with my authorized proxy', proxyHelp: 'Off by default. Turning this on shares your chosen name, pronouns and pronunciation with an authorized parent, guardian or sponsor, independently of the other visibility choices.',
  visibilityHelp: 'Each audience includes the narrower audiences. Only me is the default. Visibility does not grant record access or override directory privacy rules.',
  preview: 'Preview changes', savedPreview: 'Where your saved details may appear', previewTitle: 'Review your profile changes', previewHelp: 'This is a preview of the name-use rules, not proof that another system has received an update.',
  wider: 'These changes share your details beyond you. Review the instructors, campus and proxy rows before confirming. An authorized proxy can receive all three details when proxy sharing is on.',
  unchanged: 'Review the preview before saving. Nothing has been changed yet.', confirmWider: 'Confirm sharing and save', save: 'Save changes', cancel: 'Cancel',
  surface: 'Surface and audience', name: 'Name shown', pronounsShown: 'Pronouns shown', pronunciationShown: 'Pronunciation shown', hidden: 'Not shown',
  invalid: 'Check the name, pronunciation and pronoun choices. Choose at least one listed set or provide valid words for your own pronouns.',
  unavailable: 'Your profile is unavailable. Refresh your session and college records before editing. No sample profile is substituted.',
  version: 'Review the current saved profile before editing. A newer server version cannot be overwritten by this form.',
  readOnly: 'Editing is unavailable while offline, refreshing, read only or waiting for another request.',
  demo: 'Prototype only. Changes disappear on reload.',
  demoSaved: 'Profile updated in this local prototype session.',
  access: 'Who accessed my record', accessHelp: 'The access log records who accessed which service, when and why. It is not a field-by-field disclosure receipt or a delivery receipt for an external system.',
  emptyAccess: 'No access entries were returned for your record.', who: 'Who', service: 'Service accessed', when: 'When', why: 'Reason',
  transcript: 'Transcript · official record', diploma: 'Diploma · official record', 'federal-aid': 'Federal aid · authorized staff', 'tax-form': 'Tax forms · authorized staff', immigration: 'Immigration · authorized staff',
  'classroom-roster': 'Class roster · your instructors', 'lms-roster': 'LMS roster · your instructors', email: 'Messages addressed to you', advising: 'Advising · staff who need it', 'id-card': 'ID card · anyone who sees it', directory: 'Directory · permitted viewers', 'proxy-portal': 'Proxy portal · authorized proxy',
  // The profile wizard (8.2.27): one question per step, labels for Review, and help that explains and never chooses.
  wzQChosen: 'What name should we use for you?', wzQPronunciation: 'How is your name pronounced?', wzQSets: 'Which listed pronouns do you use?', wzQOwn: 'What are your pronouns, in your own words?',
  wzQChosenVis: 'Who can see your chosen name?', wzQPronounVis: 'Who can see your pronouns?', wzQPronunciationVis: 'Who can see how your name is pronounced?', wzQProxy: 'Share these details with your authorized proxy?',
  wzLChosen: 'Chosen name', wzLPronunciation: 'Name pronunciation', wzLChoice: 'Pronouns', wzLSets: 'Listed pronouns', wzLOwn: 'Your own pronouns', wzLChosenVis: 'Chosen name seen by', wzLPronounVis: 'Pronouns seen by', wzLPronunciationVis: 'Pronunciation seen by', wzLProxy: 'Share with my proxy',
  wzProxyYes: 'Yes, share with my authorized proxy', wzProxyNo: 'No, do not share',
  wzShared: 'What will be shared, and with whom', wzStart: 'Edit my profile', wzContinue: 'Continue where I left off', wzKept: 'Your unsaved answers are kept for this session only. Nothing has been saved.', wzSummary: 'Your saved choices', wzNone: 'Not provided',
  wzHelpChosen: 'Your chosen name is the name people see instead of your legal name where your visibility choice allows it. Leave it blank to keep using your legal name. Official records always keep your legal name.',
  wzHelpPronunciation: 'This is how to say your name, in your own spelling. It is shown only to the people you choose later. Leaving it blank removes any saved pronunciation and recording reference.',
  wzHelpChoice: 'Choose from the list, write your own words, use your name only, or say you prefer not to share. Every option is valid and none is chosen for you. Prefer not to say and Not provided are different answers.',
  wzHelpSets: 'Choose every set you use. At least one is needed when you choose from the list. You can change this any time.',
  wzHelpOwn: 'Write your pronouns the way you would like them shown. They are used only because you chose to write your own.',
  wzHelpVisibility: 'Each audience includes the narrower ones: Only me, then Staff who need it, then My instructors and staff who need it, then Everyone who can see the surface. Only me is the usual starting point. This does not grant access to your record. The Review step shows who sees what before anything is saved.',
  wzHelpProxy: 'An authorized parent, guardian or sponsor can receive your chosen name, pronouns and pronunciation if you say yes, whatever you chose for the other audiences. You can say no, and you can change it later.',
}
const es = {
  section: 'Nombre y pronombres', previewShow: 'Ver dónde aparece', previewHide: 'Ocultar dónde aparece', previewLegend: 'Un guion significa que el dato no se muestra allí.',
  visibilityExamples: 'Por ejemplo, Personal que lo necesita es tu asesor o el registro académico cuando trabajan en tu solicitud. Todos los que pueden ver la página son cualquiera que pueda abrirla, como un compañero que te busca en el directorio del campus.',
  noticeStale: 'Tu perfil cambió en otro lugar, así que no se guardó nada. Abajo aparecen los datos más recientes. Revísalos y guarda de nuevo si todavía quieres cambiarlos.',
  noticeSaved: 'Se guardó tu perfil.', noticeFailed: 'No se pudo guardar tu perfil. No se cambió nada. Inténtalo más tarde.',
  previewScroll: 'Enfoca la vista previa y usa las flechas, o desplázate horizontalmente, para comparar todas las columnas.',
  title: 'Mi perfil', intro: 'Elige cómo quieres que se dirijan a ti y quién puede ver cada dato. Estas opciones no cambian tu registro legal.',
  legal: 'Nombre legal registrado', chosen: 'Nombre elegido', pronunciation: 'Pronunciación del nombre', pronunciationHelp: 'Escribe cómo se pronuncia tu nombre. Deja el campo vacío para quitar la pronunciación y la referencia a cualquier grabación guardada.', chosenHelp: 'Deja el campo vacío para usar tu nombre legal. Los documentos oficiales siguen usando el nombre legal.',
  pronouns: 'Pronombres', choice: '¿Cómo quieres indicar tus pronombres?', listed: 'Elegir de la lista', free: 'Escribir los míos', nameOnly: 'Usar solo mi nombre', declined: 'Prefiero no responder', notAsked: 'Sin proporcionar', unknown: 'Desconocido', sets: 'Pronombres de la lista (elige uno o más)', own: 'Pronombres con tus propias palabras', ownHelp: 'Se usa solo al seleccionar «Escribir los míos».',
  visibility: 'Quién puede ver estos datos', chosenVisibility: 'Visibilidad del nombre elegido', pronounVisibility: 'Visibilidad de los pronombres', pronunciationVisibility: 'Visibilidad de la pronunciación', only: 'Solo yo', staff: 'Personal que lo necesita', instructors: 'Mis docentes y el personal que lo necesita', everyone: 'Cualquiera que pueda ver la página', proxy: 'Compartir estos datos con mi representante autorizado', proxyHelp: 'Desactivado por defecto. Al activarlo compartes el nombre elegido, los pronombres y la pronunciación con tu representante autorizado, independientemente de las otras opciones de visibilidad.', visibilityHelp: 'Cada público incluye los públicos más limitados. Solo yo es la opción predeterminada. La visibilidad no otorga acceso ni anula las reglas de privacidad del directorio.',
  preview: 'Vista previa de los cambios', savedPreview: 'Dónde pueden aparecer tus datos guardados', previewTitle: 'Revisar los cambios del perfil', previewHelp: 'Esta vista previa aplica las reglas de nombres. No confirma que otro sistema haya recibido la actualización.', wider: 'Estos cambios comparten tus datos con otras personas. Revisa las filas de docentes, campus y representante antes de confirmar. Tu representante autorizado puede recibir los tres datos si activas esa opción.', unchanged: 'Revisa la vista previa antes de guardar. Todavía no se ha cambiado nada.', confirmWider: 'Confirmar datos compartidos y guardar', save: 'Guardar cambios', cancel: 'Cancelar',
  demo: 'Solo prototipo. Los cambios se pierden al recargar.',
  surface: 'Página y público', name: 'Nombre mostrado', pronounsShown: 'Pronombres mostrados', pronunciationShown: 'Pronunciación mostrada', hidden: 'No se muestra', invalid: 'Revisa el nombre, la pronunciación y los pronombres. Elige al menos una opción de la lista o escribe pronombres válidos.', unavailable: 'Tu perfil no está disponible. Actualiza la sesión y los datos antes de editar. No se sustituye por un perfil de ejemplo.', version: 'Revisa el perfil guardado antes de editar. Este formulario no puede sobrescribir una versión más reciente del servidor.', readOnly: 'No se puede editar sin conexión, durante una actualización, en modo de solo lectura o mientras se espera otra solicitud.', demo: 'Solo prototipo local. Los cambios duran esta sesión y desaparecen al recargar.', demoSaved: 'Perfil actualizado en esta sesión del prototipo local.',
  access: 'Quién accedió a mi registro', accessHelp: 'El registro indica quién accedió a qué servicio, cuándo y por qué. No es un recibo de divulgación de cada campo ni de entrega a otro sistema.', emptyAccess: 'No se devolvieron accesos a tu registro.', who: 'Quién', service: 'Servicio consultado', when: 'Cuándo', why: 'Motivo',
  transcript: 'Expediente · registro oficial', diploma: 'Diploma · registro oficial', 'federal-aid': 'Ayuda federal · personal autorizado', 'tax-form': 'Formularios fiscales · personal autorizado', immigration: 'Inmigración · personal autorizado', 'classroom-roster': 'Lista de clase · tus docentes', 'lms-roster': 'Lista del LMS · tus docentes', email: 'Mensajes dirigidos a ti', advising: 'Asesoría · personal que lo necesita', 'id-card': 'Tarjeta de identidad · quien la vea', directory: 'Directorio · público permitido', 'proxy-portal': 'Portal · representante autorizado',
  wzQChosen: '¿Qué nombre debemos usar para ti?', wzQPronunciation: '¿Cómo se pronuncia tu nombre?', wzQSets: '¿Qué pronombres de la lista usas?', wzQOwn: '¿Cuáles son tus pronombres, con tus propias palabras?',
  wzQChosenVis: '¿Quién puede ver tu nombre elegido?', wzQPronounVis: '¿Quién puede ver tus pronombres?', wzQPronunciationVis: '¿Quién puede ver cómo se pronuncia tu nombre?', wzQProxy: '¿Compartir estos datos con tu representante autorizado?',
  wzLChosen: 'Nombre elegido', wzLPronunciation: 'Pronunciación del nombre', wzLChoice: 'Pronombres', wzLSets: 'Pronombres de la lista', wzLOwn: 'Tus propios pronombres', wzLChosenVis: 'Nombre visible para', wzLPronounVis: 'Pronombres visibles para', wzLPronunciationVis: 'Pronunciación visible para', wzLProxy: 'Compartir con mi representante',
  wzProxyYes: 'Sí, compartir con mi representante autorizado', wzProxyNo: 'No, no compartir',
  wzShared: 'Qué se compartirá y con quién', wzStart: 'Editar mi perfil', wzContinue: 'Continuar donde me quedé', wzKept: 'Tus respuestas sin guardar se conservan solo durante esta sesión. No se ha guardado nada.', wzSummary: 'Tus opciones guardadas', wzNone: 'Sin proporcionar',
  wzHelpChosen: 'Tu nombre elegido es el que verán las personas en lugar de tu nombre legal, donde lo permita tu opción de visibilidad. Déjalo vacío para seguir usando tu nombre legal. Los registros oficiales siempre conservan tu nombre legal.',
  wzHelpPronunciation: 'Es cómo se dice tu nombre, con tu propia ortografía. Solo lo verán las personas que elijas después. Si lo dejas vacío, se quita cualquier pronunciación y referencia a una grabación guardada.',
  wzHelpChoice: 'Puedes elegir de la lista, escribir tus propias palabras, usar solo tu nombre o decir que prefieres no compartirlos. Todas las opciones son válidas y ninguna se elige por ti. Prefiero no responder y Sin proporcionar son respuestas distintas.',
  wzHelpSets: 'Elige todos los que uses. Si eliges de la lista, se necesita al menos uno. Puedes cambiarlo cuando quieras.',
  wzHelpOwn: 'Escribe tus pronombres como quieres que se muestren. Se usan solo porque elegiste escribir los tuyos.',
  wzHelpVisibility: 'Cada público incluye los más limitados: Solo yo, luego Personal que lo necesita, luego Mis docentes y el personal que lo necesita, y luego Cualquiera que pueda ver la página. Solo yo es el punto de partida habitual. Esto no da acceso a tu registro. El paso de revisión muestra quién ve qué antes de guardar.',
  wzHelpProxy: 'Un padre, tutor o patrocinador autorizado puede recibir tu nombre elegido, tus pronombres y tu pronunciación si dices que sí, sin importar lo que elegiste para los otros públicos. Puedes decir que no y cambiarlo después.',
}
const fields = { legal: 'names.legal.full', chosen: 'names.chosen', pronunciation: 'names.pronunciation.text', pronouns: 'pronouns', chosenVisibility: 'visibility.chosenName', pronounVisibility: 'visibility.pronouns', pronunciationVisibility: 'visibility.pronunciation', proxy: 'visibility.shareWithProxy' }
const visibility = { only: 'only-me', staff: 'staff-with-need', instructors: 'instructors-of-my-courses', everyone: 'everyone' }
export const profileMessage = (state, key) => {
  if (String(state.preferences?.language || state.locale || 'en').startsWith('es')) return es[key] || en[key]
  if (fields[key]) return personField(fields[key]).label
  if (visibility[key]) return PERSON_VOCABULARIES['visibility-level'].values.find(item => item.id === visibility[key]).label
  return en[key]
}
