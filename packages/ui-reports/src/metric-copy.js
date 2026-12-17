import { DIMENSIONS } from '@highered/reports'

// Whole messages for the metric proposal wizard, in the two supported locales (G-036). Table and field names are the
// governed catalog's own identifiers and are shown as they are; dimension names have a Spanish name here. Nothing typed
// by the analyst is sent to a translation or model service, and Help me choose explains a question, never answers it (G-037).
const en = {
  title: 'Propose a metric',
  intro: 'A metric reads one table and counts, adds up or rates it. It cannot reach a name, an id or a contact field. A data steward decides it; you cannot approve your own.',
  start: 'Start a proposal', resume: 'Continue your proposal', kept: 'Your answers are kept in this session until you send the proposal.',
  send: 'Send to the data steward',
  review: 'A data steward decides this proposal; you cannot approve your own. Sending it changes nothing in the catalog until they approve it.',
  invalid: 'The proposal broke a rule. Use Edit to change what it says.',
  steps: {
    id: { l: 'Metric id', q: 'What is the metric id?', n: 'domain.name, in lower case, for example housing.accessible_rooms.', h: 'The id is the metric’s permanent name in the catalog: a domain, a dot, then a name, such as housing.occupancy_rate or incidents.open_count. Use lower case. Choose one that says what is counted.' },
    label: { l: 'Label', q: 'What should people see it called?', n: 'For example Accessible rooms or Occupancy rate.', h: 'The label is the plain name shown in reports and in the catalog. Say what it counts in a few words.' },
    measure: { l: 'How to total', q: 'How should it be totalled?', h: 'Count rows counts the matching records. Add up a number field adds one numeric field across them. Rate of rows meeting a condition is the share of rows that meet a second condition. Pick the one that matches the number you need.' },
    table: { l: 'Table', q: 'Which table does it read?', h: 'A metric reads one table. Each table lists the fields it offers and what it can split by under What a metric can read. A table cannot give a name, an id or a contact field.' },
    valueField: { l: 'Number field to add up', q: 'Which number field should be added up?', n: 'Only numeric fields of the chosen table work, such as capacity or beds.', h: 'Adding up needs one numeric field of the table you chose. What a metric can read lists the numeric fields for each table.' },
    whereField: { l: 'Only rows where: field', q: 'Should it count only some rows? Name the field to test.', n: 'Leave blank to count every row. Choose Skip for now if there is no condition.', h: 'A condition keeps only the rows that pass it, such as accessible equal to true. Name one field of the table here; you choose the test and the value next.' },
    whereOp: { l: 'Only rows where: test', q: 'How should the field be tested?', h: 'Is and is not compare to one value. Is one of and is none of compare to a comma-separated list. The greater and less tests compare numbers.' },
    whereValue: { l: 'Only rows where: value', q: 'What value should it be tested against?', n: 'Separate several values with commas for is one of and is none of.', h: 'Type the value the field is compared with. For a list, separate the values with commas. For greater or less than, type a number.' },
    numeratorField: { l: 'Counts toward the rate when: field', q: 'Which field decides what counts toward the rate?', n: 'A rate is the rows that meet this condition out of the rows above.', h: 'A rate divides the rows that meet this second condition by all the rows that pass the first one. Name one field of the table here.' },
    numeratorOp: { l: 'Counts toward the rate when: test', q: 'How should that field be tested?', h: 'Is and is not compare to one value. Is one of and is none of compare to a comma-separated list. The greater and less tests compare numbers.' },
    numeratorValue: { l: 'Counts toward the rate when: value', q: 'What value should it be tested against?', n: 'Separate several values with commas for is one of and is none of.', h: 'Type the value the field is compared with. For a list, separate the values with commas. For greater or less than, type a number.' },
    dimensions: { l: 'Split by', q: 'How can people split it?', n: 'Choose at most two, or none.', h: 'A split breaks the total into groups, such as by building or by term. The table you chose offers only some splits; a split it does not offer is refused when you send the proposal. You can choose none.' },
    synonyms: { l: 'Other words for it', q: 'What other words might people use for it?', n: 'Separate with commas, for example accessible rooms, ADA rooms.', h: 'Other words help the designer find the metric when someone describes a report in their own words. They do not change what it counts.' },
    rationale: { l: 'Why it is needed', q: 'Why is this metric needed?', n: 'A data steward reads this when deciding.', h: 'Say who needs the number and for what. The data steward reads this to decide, so a clear reason helps. Do not include names or ids of people.' },
  },
  ops: { eq: 'is', ne: 'is not', in: 'is one of', not_in: 'is none of', gt: 'is greater than', gte: 'is at least', lt: 'is less than', lte: 'is at most' },
  measures: { count: 'Count rows', sum: 'Add up a number field', ratio: 'Rate of rows meeting a condition' },
  dimensions: {},
}
const es = {
  title: 'Proponer una métrica',
  intro: 'Una métrica lee una tabla y la cuenta, la suma o calcula una tasa. No puede llegar a un nombre, un identificador ni un dato de contacto. Un administrador de datos la decide; usted no puede aprobar la suya.',
  start: 'Empezar una propuesta', resume: 'Continuar su propuesta', kept: 'Sus respuestas se guardan en esta sesión hasta que envíe la propuesta.',
  send: 'Enviar al administrador de datos',
  review: 'Un administrador de datos decide esta propuesta; usted no puede aprobar la suya. Enviarla no cambia nada en el catálogo hasta que la apruebe.',
  invalid: 'La propuesta incumple una regla. Use Editar para cambiar lo que dice.',
  steps: {
    id: { l: 'Id de la métrica', q: '¿Cuál es el id de la métrica?', n: 'dominio.nombre, en minúsculas, por ejemplo housing.accessible_rooms.', h: 'El id es el nombre permanente de la métrica en el catálogo: un dominio, un punto y un nombre, como housing.occupancy_rate o incidents.open_count. Use minúsculas. Elija uno que diga qué se cuenta.' },
    label: { l: 'Etiqueta', q: '¿Cómo debe llamarse para las personas?', n: 'Por ejemplo Habitaciones accesibles o Tasa de ocupación.', h: 'La etiqueta es el nombre sencillo que se muestra en los informes y en el catálogo. Diga en pocas palabras qué cuenta.' },
    measure: { l: 'Cómo totalizar', q: '¿Cómo se debe totalizar?', h: 'Contar filas cuenta los registros que coinciden. Sumar un campo numérico suma un campo numérico de esos registros. Tasa de filas que cumplen una condición es la proporción de filas que cumplen una segunda condición. Elija lo que corresponda a la cifra que necesita.' },
    table: { l: 'Tabla', q: '¿Qué tabla lee?', h: 'Una métrica lee una tabla. En Lo que una métrica puede leer, cada tabla enumera sus campos y por qué se puede dividir. Una tabla no puede dar un nombre, un identificador ni un dato de contacto.' },
    valueField: { l: 'Campo numérico que se suma', q: '¿Qué campo numérico se debe sumar?', n: 'Solo sirven los campos numéricos de la tabla elegida, como capacity o beds.', h: 'Sumar necesita un campo numérico de la tabla que eligió. Lo que una métrica puede leer enumera los campos numéricos de cada tabla.' },
    whereField: { l: 'Solo filas donde: campo', q: '¿Debe contar solo algunas filas? Nombre el campo que se evalúa.', n: 'Déjelo en blanco para contar todas las filas. Elija Omitir por ahora si no hay condición.', h: 'Una condición conserva solo las filas que la cumplen, por ejemplo accessible igual a true. Nombre aquí un campo de la tabla; después elegirá la prueba y el valor.' },
    whereOp: { l: 'Solo filas donde: prueba', q: '¿Cómo se debe evaluar el campo?', h: 'Es y no es comparan con un valor. Es uno de y no es ninguno de comparan con una lista separada por comas. Las pruebas de mayor y menor comparan números.' },
    whereValue: { l: 'Solo filas donde: valor', q: '¿Con qué valor se debe comparar?', n: 'Separe varios valores con comas para es uno de y no es ninguno de.', h: 'Escriba el valor con el que se compara el campo. Para una lista, separe los valores con comas. Para mayor o menor que, escriba un número.' },
    numeratorField: { l: 'Cuenta para la tasa cuando: campo', q: '¿Qué campo decide qué cuenta para la tasa?', n: 'Una tasa son las filas que cumplen esta condición entre las filas anteriores.', h: 'Una tasa divide las filas que cumplen esta segunda condición entre todas las que cumplen la primera. Nombre aquí un campo de la tabla.' },
    numeratorOp: { l: 'Cuenta para la tasa cuando: prueba', q: '¿Cómo se debe evaluar ese campo?', h: 'Es y no es comparan con un valor. Es uno de y no es ninguno de comparan con una lista separada por comas. Las pruebas de mayor y menor comparan números.' },
    numeratorValue: { l: 'Cuenta para la tasa cuando: valor', q: '¿Con qué valor se debe comparar?', n: 'Separe varios valores con comas para es uno de y no es ninguno de.', h: 'Escriba el valor con el que se compara el campo. Para una lista, separe los valores con comas. Para mayor o menor que, escriba un número.' },
    dimensions: { l: 'Dividir por', q: '¿Cómo se puede dividir?', n: 'Elija como máximo dos, o ninguna.', h: 'Dividir separa el total en grupos, por ejemplo por edificio o por periodo. La tabla elegida ofrece solo algunas divisiones; una que no ofrezca se rechaza al enviar la propuesta. Puede no elegir ninguna.' },
    synonyms: { l: 'Otras palabras para nombrarla', q: '¿Qué otras palabras podrían usar las personas?', n: 'Separe con comas, por ejemplo habitaciones accesibles, habitaciones ADA.', h: 'Otras palabras ayudan al diseñador a encontrar la métrica cuando alguien describe un informe con sus propias palabras. No cambian lo que cuenta.' },
    rationale: { l: 'Por qué se necesita', q: '¿Por qué se necesita esta métrica?', n: 'Un administrador de datos lo lee al decidir.', h: 'Diga quién necesita la cifra y para qué. El administrador de datos lo lee para decidir, así que un motivo claro ayuda. No incluya nombres ni identificadores de personas.' },
  },
  ops: { eq: 'es', ne: 'no es', in: 'es uno de', not_in: 'no es ninguno de', gt: 'es mayor que', gte: 'es al menos', lt: 'es menor que', lte: 'es como máximo' },
  measures: { count: 'Contar filas', sum: 'Sumar un campo numérico', ratio: 'Tasa de filas que cumplen una condición' },
}
const DIMENSION_ES = Object.freeze({ term: 'Periodo', outcome: 'Decisión', hold_type: 'Tipo de bloqueo', hold_owner: 'Responsable del bloqueo', building: 'Edificio', room_type: 'Tipo de habitación', plan: 'Plan de comidas', lot: 'Estacionamiento', permit_type: 'Tipo de permiso', severity: 'Gravedad', status: 'Estado', aid_year: 'Año de ayuda', category: 'Categoría', obligation: 'Obligación', regulation: 'Reglamento', exception_type: 'Tipo de excepción' })

export const metricLocaleOf = (state) => (String(state.preferences?.language ?? state.preferences?.locale ?? state.locale ?? 'en').toLowerCase().startsWith('es') ? 'es-US' : 'en-US')
const copyOf = (locale) => (locale === 'es-US' ? es : en)
export const metricText = (locale, key) => copyOf(locale)[key] ?? en[key]
export const metricStepText = (locale, id) => ({ ...en.steps[id], ...copyOf(locale).steps[id] })
export const metricOpLabel = (locale, op) => copyOf(locale).ops[op] ?? en.ops[op] ?? op
export const metricMeasureLabel = (locale, measure) => copyOf(locale).measures[measure] ?? measure
export const metricDimensionLabel = (locale, id) => (locale === 'es-US' ? DIMENSION_ES[id] : null) ?? DIMENSIONS[id]?.label ?? id
