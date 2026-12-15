/**
 * Whole messages for the connected recruiter Cohorts screen (step 8.22.11, G-036). It draws what the platform's cohort read
 * returns: the prospects the server holds, not counting duplicate records, by stage. Stage names are the pipeline's
 * (stage.<id>). The platform holds no cohort definitions, so none is listed, and the screen says so. campaign-copy.js merges this in.
 */
export const CONNECTED_COHORTS_MESSAGES = {
  'en-US': {
    'cohortsServer.title': 'Cohorts',
    'cohortsServer.intro': 'The counts on this page come from the recruiting service on the platform: the prospects it holds, not counting duplicate records, by stage.',
    'cohortsServer.loading': 'Loading the cohort counts from the platform.',
    'cohortsServer.none': 'The platform returned no recruiting counts for you.',
    'cohortsServer.unavailable': 'The platform could not provide the recruiting counts. This is not a count of zero.',
    'cohortsServer.total': 'Prospects on the platform',
    'cohortsServer.totalValue': '{count, plural, one {# person} other {# people}}',
    'cohortsServer.totalBand': '{band} people',
    'cohortsServer.byStage': 'People at each stage',
    'cohortsServer.stage': 'Stage',
    'cohortsServer.people': 'People',
    'cohortsServer.notEditable': 'Describing a cohort in words and publishing it is not available in a connected session. The platform does not yet hold cohort definitions to read or save, so no published cohort is listed here.',
    'cohortsServer.pipeline': 'Open the pipeline',
  },
  'es-US': {
    'cohortsServer.title': 'Cohortes',
    'cohortsServer.intro': 'Las cifras de esta página provienen del servicio de reclutamiento de la plataforma: los futuros estudiantes que conserva, sin contar los registros duplicados, por etapa.',
    'cohortsServer.loading': 'Cargando las cifras de cohortes desde la plataforma.',
    'cohortsServer.none': 'La plataforma no devolvió cifras de reclutamiento para usted.',
    'cohortsServer.unavailable': 'La plataforma no pudo proporcionar las cifras de reclutamiento. Esto no significa que la cifra sea cero.',
    'cohortsServer.total': 'Futuros estudiantes en la plataforma',
    'cohortsServer.totalValue': '{count, plural, one {# persona} other {# personas}}',
    'cohortsServer.totalBand': '{band} personas',
    'cohortsServer.byStage': 'Personas en cada etapa',
    'cohortsServer.stage': 'Etapa',
    'cohortsServer.people': 'Personas',
    'cohortsServer.notEditable': 'Describir una cohorte con palabras y publicarla no está disponible en una sesión conectada. La plataforma todavía no conserva definiciones de cohortes que leer o guardar, así que aquí no se muestra ninguna cohorte publicada.',
    'cohortsServer.pipeline': 'Abrir el embudo',
  },
}
