/** A review-required handoff to @highered/file-ingestion-manager. */
export const CATALOG_IMPORT_FORMATS = Object.freeze(['csv', 'tsv', 'json', 'document_package'])

export const CATALOG_IMPORT_FIELDS = Object.freeze([
  { id: 'course_code', required: true, label: 'Course code' },
  { id: 'title', required: true, label: 'Course title' },
  { id: 'credits', required: true, label: 'Credits' },
  { id: 'subject', required: false, label: 'Subject' },
  { id: 'description', required: false, label: 'Description' },
  { id: 'description_format', required: false, label: 'Description format' },
  { id: 'description_language', required: false, label: 'Description language' },
  { id: 'term_code', required: false, label: 'Term' },
  { id: 'program_code', required: false, label: 'Program' },
  { id: 'section_code', required: false, label: 'Section' },
  { id: 'delivery_mode', required: false, label: 'Delivery mode' },
  { id: 'capacity', required: false, label: 'Capacity' },
])

export const createCatalogImportHandoff = ({ sourceName, format, sourceSetup = null, configuredBy = 'Institution administrator', createdAt = new Date().toISOString() } = {}) => {
  const errors = []
  if (!sourceName) errors.push('sourceName is required')
  if (!CATALOG_IMPORT_FORMATS.includes(format)) errors.push('format is invalid')
  if (errors.length) return { handoff: null, errors }
  return {
    handoff: {
      id: `catalog-import-${String(sourceName).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`,
      status: 'draft_mapping_review',
      destination: '@highered/catalog',
      owner: '@highered/file-ingestion-manager',
      source: { name: sourceName, format },
      sourceSetup,
      expectedFields: CATALOG_IMPORT_FIELDS,
      requiredReview: ['source_snapshot', 'header_mapping', 'duplicate_resolution', 'validation_preview', 'catalog_release_approval'],
      configuredBy,
      createdAt,
      policy: 'This handoff stages an immutable source snapshot for review. It does not import, publish, or overwrite a catalog release.',
    },
    errors: [],
  }
}
