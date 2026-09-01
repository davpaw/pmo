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
  ],
  policies: [
    'Each intake template should declare the expected file format, required headers, and required mapping fields before rows are staged.',
    'Duplicate detection, error review, and archive retention should remain separate from downstream campus workflow decisions.',
    'Recovery actions should be explicit and auditable so a failed run can be retried only after the underlying issue is remediated.'
  ],
}

export default fileIngestionManagerModule
