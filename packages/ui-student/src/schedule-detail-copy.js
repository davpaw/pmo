/**
 * Whole messages for the Schedule screen's added detail (G-036): the term the shown date falls in, an empty day that says
 * which day it is, where each item is, overlaps and back-to-back items, and the time zone the times are shown in. Dates and
 * times are formatted by the view and passed in.
 */
export const SCHEDULE_DETAIL_MESSAGES = {
  'en-US': {
    'schedule.term.spring': 'Spring {year}',
    'schedule.term.summer': 'Summer {year}',
    'schedule.term.fall': 'Fall {year}',
    'schedule.emptyDay': 'Nothing is scheduled on {date}. You have no classes or appointments that day.',
    'schedule.location': 'Location: {place}',
    'schedule.noLocation': 'No location listed',
    'schedule.conflict': 'Overlaps with {title}',
    'schedule.backToBack': 'Starts right after {title} in a different place',
    'schedule.conflictCount': '{count, plural, one {# overlap to sort out} other {# overlaps to sort out}}',
    'schedule.zoneNote': 'Times are shown in your time zone, {zone}. The campus is in {campus}.',
    'schedule.toRegistration': 'See registration dates and options',
    'schedule.server.conflict': 'Overlaps with {title}',
  },
  'es-US': {
    'schedule.term.spring': 'Primavera {year}',
    'schedule.term.summer': 'Verano {year}',
    'schedule.term.fall': 'Otoño {year}',
    'schedule.emptyDay': 'No hay nada programado el {date}. Ese día no tiene clases ni citas.',
    'schedule.location': 'Lugar: {place}',
    'schedule.noLocation': 'Sin lugar indicado',
    'schedule.conflict': 'Se superpone con {title}',
    'schedule.backToBack': 'Empieza justo después de {title}, en otro lugar',
    'schedule.conflictCount': '{count, plural, one {# superposición por resolver} other {# superposiciones por resolver}}',
    'schedule.zoneNote': 'Las horas se muestran en su zona horaria, {zone}. El campus está en {campus}.',
    'schedule.toRegistration': 'Ver fechas y opciones de inscripción',
    'schedule.server.conflict': 'Se superpone con {title}',
  },
}
