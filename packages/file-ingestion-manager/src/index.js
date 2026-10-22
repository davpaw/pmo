/**
 * Ingestion safety limits.
 *
 * These are a security control, not a UX preference: without them an uploaded
 * archive is decompressed and parsed with no ceiling, so a small file can
 * exhaust the tab's memory (a "zip bomb"). Override per deployment by passing a
 * partial object to resolveIngestionLimits.
 */
export const DEFAULT_INGESTION_LIMITS = {
  /** Largest accepted upload, compressed size as reported by the File object. */
  maxFileBytes: 64 * 1024 * 1024,
  /** Largest accepted archive; lower than maxFileBytes because it expands. */
  maxArchiveBytes: 16 * 1024 * 1024,
  /** Entries permitted inside one archive. */
  maxArchiveEntries: 5000,
  /** Ceiling on a single decompressed entry, which bounds the bomb ratio. */
  maxArchiveEntryBytes: 32 * 1024 * 1024,
  /** Rows accepted from one source file. */
  maxRows: 250000,
  /** Characters accepted from one text file before parsing. */
  maxTextLength: 64 * 1024 * 1024,
}

/**
 * @param {Partial<typeof DEFAULT_INGESTION_LIMITS>} [overrides]
 * @returns {typeof DEFAULT_INGESTION_LIMITS}
 */
export const resolveIngestionLimits = (overrides = {}) => {
  const resolved = { ...DEFAULT_INGESTION_LIMITS }
  for (const [key, value] of Object.entries(overrides || {})) {
    if (key in resolved && Number.isFinite(value) && value > 0) {
      resolved[key] = value
    }
  }
  return resolved
}

export const formatBytes = (bytes = 0) => {
  const units = ['B', 'KB', 'MB', 'GB']
  let value = Number(bytes) || 0
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value % 1 === 0 ? value : value.toFixed(1)}${units[unit]}`
}

export const fileIngestionManagerModule = {
  name: '@highered/file-ingestion-manager',
  scope: 'institution',
  title: 'File ingestion manager',
  summary: 'Infrastructure console for staged file intake, validation, duplicate handling, archive governance, and retry-safe processing.',
  supportedFormats: ['csv', 'tsv', 'tab', 'txt', 'json', 'zip'],
  directoryProfiles: [
    'inbound',
    'stage',
    'errors',
    'archive',
  ],
  processingModes: ['sequential', 'worker'],
  lifecycle: {
    stages: ['receive', 'validate', 'map', 'stage', 'dedupe', 'error_review', 'archive'],
    errorStrategy: 'abort_on_first_error_or_continue',
  },
  supportedIntegrations: [
    'registrar_student_status',
    'aid_disbursement',
    'bank_journal_import',
    'common_app_application_feed',
    'federal_aid_isir_integration',
    'transcript_dip_import',
    'sis_edfi_ods_api',
  ],
  ingestionLimits: DEFAULT_INGESTION_LIMITS,
  policies: [
    'Uploaded files are bounded by ingestionLimits before they are decompressed or parsed, so a malformed or hostile archive cannot exhaust memory.',
    'Each intake template should declare the expected file format, required headers, and required mapping fields before rows are staged.',
    'Duplicate detection, error review, and archive retention should remain separate from downstream campus workflow decisions.',
    'Recovery actions should be explicit and auditable so a failed run can be retried only after the underlying issue is remediated.',
    'The SIS connector runs server-side with credentials named by reference; rejected records are reported by row, column and code, never by content.',
  ],
}

export { EDFI_SETUP, ED_FI_RESOURCES, EdFiError, createEdFiClient, credentialsFromEnv } from './sis-edfi-client.js'
export { EDFI_FIELD_MAP, mapEdFi, termCodeFor } from './sis-edfi-mapping.js'
export { archiveEntry, purgeArchive, stageEntity, stagedKey, syncEdFi } from './sis-sync.js'

export default fileIngestionManagerModule
