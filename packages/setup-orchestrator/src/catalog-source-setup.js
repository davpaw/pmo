/** Source-configuration prompts shared by the setup UI and Catalog installer. */
export const CATALOG_SOURCE_TRANSPORTS = Object.freeze([
  { value: 'file', label: 'File upload or export' },
  { value: 'rest', label: 'Registrar or SIS REST API' },
  { value: 'query', label: 'Existing Query knowledge source' },
])

export const CATALOG_SOURCE_PROFILES = Object.freeze([
  { value: 'preprocessed_catalog_json', label: 'Pre-processed catalog JSON' },
  { value: 'registrar_delimited', label: 'Registrar CSV or TSV export' },
  { value: 'sis_api', label: 'SIS API course feed' },
  { value: 'catalog_document_package', label: 'Catalog document package' },
])

export const CATALOG_REFRESH_CADENCES = Object.freeze([
  { value: 'one_time', label: 'One-time historical import' },
  { value: 'termly', label: 'Before each catalog term (recommended)' },
  { value: 'scheduled', label: 'Scheduled source refresh' },
])

const text = (value) => String(value || '').trim()
const optionPrompt = (id, label, options) => ({ id, label, kind: 'choice', required: true, options })

/** Return only the next source decision needed for an existing-catalog import. */
export const getCatalogSourceSetupPrompts = (answers = {}) => {
  if (!text(answers.catalog_source_transport)) return [optionPrompt('catalog_source_transport', 'How will HigherEd receive this catalog source?', CATALOG_SOURCE_TRANSPORTS)]
  if (!text(answers.catalog_source_reference)) return [{
    id: 'catalog_source_reference', label: 'Where should this source be read from?', kind: 'text', required: true,
    placeholder: answers.catalog_source_transport === 'file' ? 'e.g. Registrar Fall 2026 export folder' : 'e.g. https://sis.example.edu/catalog',
  }]
  if (!text(answers.catalog_source_profile)) return [optionPrompt('catalog_source_profile', 'Which source profile is closest to this data?', CATALOG_SOURCE_PROFILES)]
  if (!text(answers.catalog_refresh_cadence)) return [optionPrompt('catalog_refresh_cadence', 'How often should Catalog stage a new source snapshot?', CATALOG_REFRESH_CADENCES)]
  if (!text(answers.catalog_query_indexing)) return [optionPrompt('catalog_query_indexing', 'Should each approved release be indexed for cited Query catalog search?', [
    { value: 'yes', label: 'Yes, index approved releases' },
    { value: 'no', label: 'No, catalog only' },
  ])]
  return []
}

/** A safe setup descriptor: source location metadata only, never credentials or source data. */
export const createCatalogSourceSetup = (answers = {}) => {
  const errors = []
  const transport = text(answers.catalog_source_transport)
  const reference = text(answers.catalog_source_reference)
  const profile = text(answers.catalog_source_profile)
  const refreshCadence = text(answers.catalog_refresh_cadence)
  const queryIndexing = text(answers.catalog_query_indexing) === 'yes'
  if (!CATALOG_SOURCE_TRANSPORTS.some((option) => option.value === transport)) errors.push('catalog source transport is required')
  if (!reference) errors.push('catalog source reference is required')
  if (!CATALOG_SOURCE_PROFILES.some((option) => option.value === profile)) errors.push('catalog source profile is required')
  if (!CATALOG_REFRESH_CADENCES.some((option) => option.value === refreshCadence)) errors.push('catalog refresh cadence is required')
  if (!['yes', 'no'].includes(text(answers.catalog_query_indexing))) errors.push('Query indexing decision is required')
  return {
    sourceSetup: errors.length ? null : {
      transport,
      reference,
      profile,
      refreshCadence,
      queryIndexing,
      publicationPolicy: 'stage_review_publish',
      versioningPolicy: 'immutable_source_snapshot',
    },
    errors,
  }
}
