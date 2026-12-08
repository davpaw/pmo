import { html, raw, toHtml } from '@highered/shared-ui'
import './style.css'
import { applyGlobalTheme, GLOBAL_THEME_STORAGE_KEY } from '@highered/shared-personalization'
import JSZip from 'jszip'
import { resolveIngestionLimits, formatBytes } from './index.js'
import { resolveHeaders, describeResolution } from './header-mapping.js'

// Enforced before anything is decompressed or parsed. See DEFAULT_INGESTION_LIMITS.
const LIMITS = resolveIngestionLimits()

const STORAGE_KEY = 'highered-file-ingestion-manager'

applyGlobalTheme()
window.addEventListener('storage', (event) => {
  if (event.key === GLOBAL_THEME_STORAGE_KEY) {
    applyGlobalTheme()
  }
})

const ERROR_MODES = {
  abort: 'abort',
  continue: 'continue',
}

const FILE_FORMATS = {
  delimited: 'delimited',
  json: 'json',
  dipZip: 'dip_zip',
}

const SUPPORTED_STRUCTURED_EXTENSIONS = ['.csv', '.tsv', '.tab', '.txt', '.json', '.xml', '.xls', '.xlsx']
const PROCESSING_MODES = {
  sequential: 'sequential',
  worker: 'worker',
}
const DEFAULT_CHUNK_SIZE = 250
const DEFAULT_LARGE_FILE_THRESHOLD = 1000
const DEFAULT_HEARTBEAT_SECONDS = 3

const MODEL = {
  summary: 'Infrastructure ingestion console for file-based staging, validation, duplicate detection, and archive governance.',
  statusOptions: ['queued', 'running', 'completed', 'completed_with_errors', 'aborted', 'failed'],
  directoryProfiles: [
    { label: 'Inbound', path: '/ingest/inbound', purpose: 'Source drop zone' },
    { label: 'Stage', path: '/ingest/stage', purpose: 'Mapped pre-processing rows' },
    { label: 'Errors', path: '/ingest/errors', purpose: 'Persisted row-level failures' },
    { label: 'Archive', path: '/ingest/archive', purpose: 'Immutable source file archive' },
  ],
  schedulerProfiles: [
    { label: 'Hourly', cadence: '0 * * * *', processDateMode: 'runtime_date' },
    { label: 'Nightly', cadence: '0 2 * * *', processDateMode: 'business_date_optional' },
    { label: 'Closeout', cadence: '30 23 * * 1-5', processDateMode: 'business_date_required' },
  ],
  templateCatalog: [
    {
      id: 'student_records_csv_v1',
      name: 'Student records CSV',
      version: '1.0.0',
      fileFormat: FILE_FORMATS.delimited,
      acceptedExtensions: ['.csv'],
      requiredHeaders: ['student_id', 'term_code', 'program_code', 'status'],
      delimiter: ',',
    },
    {
      id: 'aid_disbursement_tsv_v2',
      name: 'Aid disbursement TSV',
      version: '2.1.0',
      fileFormat: FILE_FORMATS.delimited,
      acceptedExtensions: ['.tsv', '.tab', '.txt'],
      requiredHeaders: ['student_id', 'aid_year', 'fund_code', 'amount'],
      delimiter: '\t',
    },
    {
      id: 'bank_journals_csv_v1',
      name: 'Bank journals CSV',
      version: '1.0.0',
      fileFormat: FILE_FORMATS.delimited,
      acceptedExtensions: ['.csv'],
      requiredHeaders: ['journal_id', 'bank_account', 'amount', 'effective_date'],
      delimiter: ',',
    },
    {
      id: 'common_app_tsv_v1',
      name: 'Common App feed TSV',
      version: '1.0.0',
      fileFormat: FILE_FORMATS.delimited,
      acceptedExtensions: ['.tsv', '.tab'],
      requiredHeaders: ['applicant_id', 'entry_term', 'application_status', 'submitted_at'],
      delimiter: '\t',
    },
    {
      id: 'federal_aid_csv_v1',
      name: 'Federal aid feed CSV',
      version: '1.0.0',
      fileFormat: FILE_FORMATS.delimited,
      acceptedExtensions: ['.csv'],
      requiredHeaders: ['student_id', 'aid_year', 'isir_txn', 'efc'],
      delimiter: ',',
    },
    {
      id: 'transcript_dip_zip_v1',
      name: 'Transcript DIP ZIP',
      version: '1.0.0',
      fileFormat: FILE_FORMATS.dipZip,
      acceptedExtensions: ['.zip'],
      requiredHeaders: ['document_id', 'entity_id', 'document_type', 'file_name'],
      delimiter: ',',
    },
    {
      id: 'journal_requests_json_v1',
      name: 'Journal requests JSON',
      version: '1.0.0',
      fileFormat: FILE_FORMATS.json,
      acceptedExtensions: ['.json'],
      requiredHeaders: ['entry_id', 'source_system', 'debit_account', 'credit_account', 'amount'],
      delimiter: ',',
    },
  ],
  integrationDefinitions: [
    {
      id: 'registrar-student-status',
      name: 'Registrar student status import',
      version: '2026.08.1',
      provider: 'Registrar SIS',
      transport: 'Manual upload or SFTP',
      templateId: 'student_records_csv_v1',
      schedulerProfile: 'Nightly',
      mapping: [
        { source: 'student_id', target: 'externalStudentId', required: true },
        { source: 'term_code', target: 'term', required: true },
        { source: 'program_code', target: 'program', required: true },
        { source: 'status', target: 'status', required: true },
      ],
      sourceRows: [
        { student_id: 'S-10001', term_code: '2026FA', program_code: 'NURS-BS', status: 'active' },
        { student_id: 'S-10002', term_code: '2026FA', program_code: 'BIO-BS', status: 'active' },
        { student_id: 'S-10001', term_code: '2026FA', program_code: 'NURS-BS', status: 'active' },
        { student_id: '', term_code: '2026FA', program_code: 'STAT-BS', status: 'active' },
      ],
    },
    {
      id: 'aid-award-import',
      name: 'Aid award import',
      version: '2026.08.3',
      provider: 'Federal Financial Aid',
      transport: 'SFTP feed',
      templateId: 'aid_disbursement_tsv_v2',
      schedulerProfile: 'Closeout',
      mapping: [
        { source: 'student_id', target: 'externalStudentId', required: true },
        { source: 'aid_year', target: 'aidYear', required: true },
        { source: 'fund_code', target: 'fundCode', required: true },
        { source: 'amount', target: 'amount', required: true },
      ],
      sourceRows: [
        { student_id: 'S-21001', aid_year: '2026', fund_code: 'PELL', amount: '3250' },
        { student_id: 'S-21002', aid_year: '2026', fund_code: 'SEOG', amount: '750' },
      ],
    },
    {
      id: 'bank-daily-journals',
      name: 'Bank daily journals',
      version: '2026.08.1',
      provider: 'Bank partners',
      transport: 'SFTP feed',
      templateId: 'bank_journals_csv_v1',
      schedulerProfile: 'Hourly',
      mapping: [
        { source: 'journal_id', target: 'journalId', required: true },
        { source: 'bank_account', target: 'bankAccount', required: true },
        { source: 'amount', target: 'amount', required: true },
        { source: 'effective_date', target: 'effectiveDate', required: true },
      ],
      sourceRows: [
        { journal_id: 'BNK-88001', bank_account: '0011223344', amount: '1925.42', effective_date: '2026-08-26' },
        { journal_id: 'BNK-88002', bank_account: '0011223344', amount: '210.15', effective_date: '2026-08-26' },
      ],
    },
    {
      id: 'common-app-applications',
      name: 'Common App applications',
      version: '2026.08.1',
      provider: 'Common App',
      transport: 'Scheduled file drop',
      templateId: 'common_app_tsv_v1',
      schedulerProfile: 'Nightly',
      mapping: [
        { source: 'applicant_id', target: 'applicationId', required: true },
        { source: 'entry_term', target: 'entryTerm', required: true },
        { source: 'application_status', target: 'applicationStatus', required: true },
        { source: 'submitted_at', target: 'submittedAt', required: true },
      ],
      sourceRows: [
        { applicant_id: 'CA-572201', entry_term: '2027FA', application_status: 'Submitted', submitted_at: '2026-08-26T14:11:00Z' },
        { applicant_id: 'CA-572202', entry_term: '2027FA', application_status: 'In Review', submitted_at: '2026-08-26T14:31:00Z' },
      ],
    },
    {
      id: 'federal-aid-isir',
      name: 'Federal aid ISIR intake',
      version: '2026.08.1',
      provider: 'Federal Financial Aid',
      transport: 'SFTP feed',
      templateId: 'federal_aid_csv_v1',
      schedulerProfile: 'Hourly',
      mapping: [
        { source: 'student_id', target: 'externalStudentId', required: true },
        { source: 'aid_year', target: 'aidYear', required: true },
        { source: 'isir_txn', target: 'isirTransaction', required: true },
        { source: 'efc', target: 'efc', required: true },
      ],
      sourceRows: [
        { student_id: 'S-322001', aid_year: '2027', isir_txn: '01', efc: '0002500' },
        { student_id: 'S-322002', aid_year: '2027', isir_txn: '02', efc: '0001000' },
      ],
    },
    {
      id: 'transcript-requests-dip',
      name: 'Transcript request documents',
      version: '2026.08.1',
      provider: 'Transcript exchanges',
      transport: 'Manual upload or SFTP',
      templateId: 'transcript_dip_zip_v1',
      schedulerProfile: 'Closeout',
      mapping: [
        { source: 'document_id', target: 'documentId', required: true },
        { source: 'entity_id', target: 'externalStudentId', required: true },
        { source: 'document_type', target: 'documentType', required: true },
        { source: 'file_name', target: 'fileName', required: true },
      ],
      sourceRows: [
        { document_id: 'DOC-81001', entity_id: 'S-455001', document_type: 'Transcript', file_name: 'DOC-81001.pdf' },
        { document_id: 'DOC-81002', entity_id: 'S-455002', document_type: 'Transcript', file_name: 'DOC-81002.pdf' },
      ],
    },
    {
      id: 'erp-journal-requests',
      name: 'ERP journal requests',
      version: '2026.08.1',
      provider: 'Finance ERP',
      transport: 'API feed or file drop',
      templateId: 'journal_requests_json_v1',
      schedulerProfile: 'Hourly',
      mapping: [
        { source: 'entry_id', target: 'entryId', required: true },
        { source: 'source_system', target: 'sourceSystem', required: true },
        { source: 'debit_account', target: 'debitAccount', required: true },
        { source: 'credit_account', target: 'creditAccount', required: true },
        { source: 'amount', target: 'amount', required: true },
      ],
      sourceRows: [
        { entry_id: 'JRN-12001', source_system: 'Slate', debit_account: '4010', credit_account: '2100', amount: '1450.00' },
        { entry_id: 'JRN-12002', source_system: 'Slate', debit_account: '4020', credit_account: '2100', amount: '220.00' },
      ],
    },
  ],
}

const app = document.querySelector('#app')
let activeRunController = null
let heartbeatLagTimer = null

const today = () => new Date().toISOString().slice(0, 10)

const getDefaultState = () => {
  const defaultDefinition = MODEL.integrationDefinitions[0]
  return {
    selectedIntegrationId: defaultDefinition.id,
    selectedTemplateId: defaultDefinition.templateId,
    schedulerProfile: defaultDefinition.schedulerProfile,
    schedulerEnabled: true,
    processDate: today(),
    errorMode: ERROR_MODES.abort,
    mappingPreviewVisible: true,
    showDuplicatesOnly: false,
    processedFilter: 'all',
    recordSearch: '',
    duplicateSearch: '',
    archiveSearch: '',
    archiveRetentionDays: 365,
    sourceFileName: '',
    sourceFileLoadedAt: '',
    sourceLoadSummary: '',
    sourceRowsOverride: [],
    sourceRowCount: 0,
    sourceChunkCount: 0,
    sourceIsLarge: false,
    processingMode: PROCESSING_MODES.sequential,
    chunkSize: DEFAULT_CHUNK_SIZE,
    largeFileThreshold: DEFAULT_LARGE_FILE_THRESHOLD,
    heartbeatSeconds: DEFAULT_HEARTBEAT_SECONDS,
    isProcessing: false,
    processingProgressPct: 0,
    processedRowsInRun: 0,
    totalRowsInRun: 0,
    lastHeartbeatAt: '',
    heartbeatCount: 0,
    heartbeatLagSeconds: 0,
    currentForensicAnalysis: null,
    status: 'queued',
    statusMessage: 'Ready to ingest.',
    lastRunAt: '',
    lastProcessSeconds: 0,
    stagedRecords: [],
    archivedFiles: [],
  }
}

const normalizeRecord = (record = {}, index = 0) => ({
  id: String(record.id || `staged-${index + 1}`),
  externalId: String(record.externalId || '').trim(),
  integrationId: String(record.integrationId || '').trim(),
  version: String(record.version || '').trim(),
  processDate: String(record.processDate || '').trim() || today(),
  importedAt: String(record.importedAt || '').trim(),
  processed: Boolean(record.processed),
  duplicate: Boolean(record.duplicate),
  status: String(record.status || '').trim() || 'queued',
  message: String(record.message || '').trim(),
})

const normalizeArchive = (entry = {}, index = 0) => ({
  fileName: String(entry.fileName || `archive-${index + 1}.csv`),
  integrationId: String(entry.integrationId || '').trim(),
  version: String(entry.version || '').trim(),
  archivedAt: String(entry.archivedAt || '').trim(),
  processDate: String(entry.processDate || '').trim() || today(),
  status: String(entry.status || '').trim() || 'queued',
  records: Math.max(0, Number.parseInt(entry.records, 10) || 0),
})

const normalizeState = (state = {}) => {
  const defaults = getDefaultState()
  const selectedDefinition = MODEL.integrationDefinitions.find((definition) => definition.id === state.selectedIntegrationId) || MODEL.integrationDefinitions[0]
  const selectedTemplateId = selectedDefinition?.templateId || defaults.selectedTemplateId
  const schedulerProfile = MODEL.schedulerProfiles.some((profile) => profile.label === state.schedulerProfile)
    ? state.schedulerProfile
    : selectedDefinition?.schedulerProfile || defaults.schedulerProfile

  return {
    selectedIntegrationId: selectedDefinition?.id || defaults.selectedIntegrationId,
    selectedTemplateId,
    schedulerProfile,
    schedulerEnabled: state.schedulerEnabled !== false,
    processDate: String(state.processDate || defaults.processDate).trim() || defaults.processDate,
    errorMode: state.errorMode === ERROR_MODES.continue ? ERROR_MODES.continue : ERROR_MODES.abort,
    mappingPreviewVisible: state.mappingPreviewVisible !== false,
    showDuplicatesOnly: Boolean(state.showDuplicatesOnly),
    processedFilter: ['all', 'processed', 'unprocessed'].includes(state.processedFilter) ? state.processedFilter : 'all',
    recordSearch: String(state.recordSearch || '').trim(),
    duplicateSearch: String(state.duplicateSearch || '').trim(),
    archiveSearch: String(state.archiveSearch || '').trim(),
    archiveRetentionDays: Math.min(3650, Math.max(1, Number.parseInt(state.archiveRetentionDays, 10) || defaults.archiveRetentionDays)),
    sourceFileName: String(state.sourceFileName || '').trim(),
    sourceFileLoadedAt: String(state.sourceFileLoadedAt || '').trim(),
    sourceLoadSummary: String(state.sourceLoadSummary || '').trim(),
    sourceRowsOverride: Array.isArray(state.sourceRowsOverride) ? state.sourceRowsOverride.slice(0, 5000) : [],
    sourceRowCount: Math.max(0, Number.parseInt(state.sourceRowCount, 10) || 0),
    sourceChunkCount: Math.max(0, Number.parseInt(state.sourceChunkCount, 10) || 0),
    sourceIsLarge: Boolean(state.sourceIsLarge),
    processingMode: Object.values(PROCESSING_MODES).includes(state.processingMode) ? state.processingMode : PROCESSING_MODES.sequential,
    chunkSize: Math.min(2000, Math.max(10, Number.parseInt(state.chunkSize, 10) || DEFAULT_CHUNK_SIZE)),
    largeFileThreshold: Math.min(50000, Math.max(100, Number.parseInt(state.largeFileThreshold, 10) || DEFAULT_LARGE_FILE_THRESHOLD)),
    heartbeatSeconds: Math.min(30, Math.max(1, Number.parseInt(state.heartbeatSeconds, 10) || DEFAULT_HEARTBEAT_SECONDS)),
    isProcessing: Boolean(state.isProcessing),
    processingProgressPct: Math.min(100, Math.max(0, Number.parseFloat(state.processingProgressPct) || 0)),
    processedRowsInRun: Math.max(0, Number.parseInt(state.processedRowsInRun, 10) || 0),
    totalRowsInRun: Math.max(0, Number.parseInt(state.totalRowsInRun, 10) || 0),
    lastHeartbeatAt: String(state.lastHeartbeatAt || '').trim(),
    heartbeatCount: Math.max(0, Number.parseInt(state.heartbeatCount, 10) || 0),
    heartbeatLagSeconds: Math.max(0, Number.parseFloat(state.heartbeatLagSeconds) || 0),
    currentForensicAnalysis: state.currentForensicAnalysis && typeof state.currentForensicAnalysis === 'object'
      ? {
          generatedAt: String(state.currentForensicAnalysis.generatedAt || '').trim(),
          cause: String(state.currentForensicAnalysis.cause || '').trim(),
          evidence: String(state.currentForensicAnalysis.evidence || '').trim(),
          remediation: String(state.currentForensicAnalysis.remediation || '').trim(),
          addressed: Boolean(state.currentForensicAnalysis.addressed),
        }
      : null,
    status: MODEL.statusOptions.includes(state.status) ? state.status : defaults.status,
    statusMessage: String(state.statusMessage || defaults.statusMessage),
    lastRunAt: String(state.lastRunAt || ''),
    lastProcessSeconds: Math.max(0, Number.parseFloat(state.lastProcessSeconds) || 0),
    stagedRecords: Array.isArray(state.stagedRecords) ? state.stagedRecords.map((record, index) => normalizeRecord(record, index)).slice(0, 1000) : [],
    archivedFiles: Array.isArray(state.archivedFiles) ? state.archivedFiles.map((entry, index) => normalizeArchive(entry, index)).slice(0, 200) : [],
  }
}

const readState = () => {
  const stored = window.localStorage.getItem(STORAGE_KEY)
  if (!stored) {
    return getDefaultState()
  }

  try {
    return normalizeState(JSON.parse(stored))
  } catch {
    return getDefaultState()
  }
}

let state = readState()

const writeState = () => {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalizeState(state)))
}

const getSelectedDefinition = () => {
  return MODEL.integrationDefinitions.find((definition) => definition.id === state.selectedIntegrationId) || MODEL.integrationDefinitions[0]
}

const getSelectedTemplate = () => {
  const selectedDefinition = getSelectedDefinition()
  return MODEL.templateCatalog.find((template) => template.id === selectedDefinition.templateId) || MODEL.templateCatalog[0]
}

const parseSimpleCsvLine = (line = '') => {
  const values = []
  let current = ''
  let inQuotes = false

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index]

    if (char === '"') {
      if (inQuotes && line[index + 1] === '"') {
        current += '"'
        index += 1
      } else {
        inQuotes = !inQuotes
      }
      continue
    }

    if (char === ',' && !inQuotes) {
      values.push(current.trim())
      current = ''
      continue
    }

    current += char
  }

  values.push(current.trim())
  return values
}

const parseDelimitedObjectRows = (rawText = '') => {
  const lines = String(rawText)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

  if (!lines.length) {
    return { headers: [], rows: [], delimiter: ',' }
  }

  const delimiter = lines[0].includes('\t') ? '\t' : ','
  const matrix = lines.map((line) => (delimiter === '\t'
    ? line.split('\t').map((value) => value.trim())
    : parseSimpleCsvLine(line)))

  const headers = (matrix[0] || []).map((header, index) => {
    const cleaned = String(header || '').trim()
    return cleaned || `column_${index + 1}`
  })

  const rows = matrix.slice(1).map((columns) => {
    const row = {}
    headers.forEach((header, index) => {
      row[header] = String(columns[index] ?? '').trim()
    })
    return row
  }).filter((row) => Object.values(row).some((value) => String(value || '').trim()))

  return { headers, rows, delimiter }
}

const readFileAsText = (file) => {
  if (file.size > LIMITS.maxTextLength) {
    return Promise.reject(new Error(`File is ${formatBytes(file.size)}; the text limit is ${formatBytes(LIMITS.maxTextLength)}.`))
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const text = String(reader.result || '')
      if (text.length > LIMITS.maxTextLength) {
        reject(new Error(`File decodes to more than the ${formatBytes(LIMITS.maxTextLength)} text limit.`))
        return
      }
      resolve(text)
    }
    reader.onerror = () => reject(reader.error || new Error('Unable to read file.'))
    reader.readAsText(file)
  })
}

const getFileExtension = (fileName = '') => {
  const lastDot = String(fileName).lastIndexOf('.')
  if (lastDot < 0) {
    return ''
  }
  return String(fileName).slice(lastDot).toLowerCase()
}

const parseJsonObjectRows = (rawText = '') => {
  const parsed = JSON.parse(String(rawText || 'null'))

  if (Array.isArray(parsed)) {
    const rows = parsed.filter((row) => row && typeof row === 'object' && !Array.isArray(row))
    const headers = Array.from(new Set(rows.flatMap((row) => Object.keys(row))))
    return { headers, rows }
  }

  if (parsed && typeof parsed === 'object' && Array.isArray(parsed.rows)) {
    const rows = parsed.rows.filter((row) => row && typeof row === 'object' && !Array.isArray(row))
    const headers = Array.from(new Set(rows.flatMap((row) => Object.keys(row))))
    return { headers, rows }
  }

  throw new Error('JSON must be an array of objects or an object with a rows array.')
}

const parseDipArchive = async (file) => {
  // Compressed size first: loadAsync buffers the whole archive.
  if (file.size > LIMITS.maxArchiveBytes) {
    throw new Error(`Archive is ${formatBytes(file.size)}; the limit is ${formatBytes(LIMITS.maxArchiveBytes)}.`)
  }

  const zip = await JSZip.loadAsync(file)
  const entries = Object.values(zip.files).filter((entry) => !entry.dir)

  if (entries.length > LIMITS.maxArchiveEntries) {
    throw new Error(`Archive holds ${entries.length} entries; the limit is ${LIMITS.maxArchiveEntries}.`)
  }

  const manifestEntry = entries.find((entry) => /(^|\/)(manifest|index)\.(csv|tsv|tab|txt)$/i.test(entry.name))
    || entries.find((entry) => /\.(csv|tsv|tab|txt)$/i.test(entry.name))

  if (!manifestEntry) {
    throw new Error('DIP ZIP requires a delimited manifest file (manifest/index .csv/.tsv/.tab/.txt).')
  }

  // The manifest is the only entry decompressed, so bounding it bounds the
  // compression ratio an attacker can exploit.
  const declaredSize = manifestEntry._data?.uncompressedSize
  if (Number.isFinite(declaredSize) && declaredSize > LIMITS.maxArchiveEntryBytes) {
    throw new Error(`Manifest expands to ${formatBytes(declaredSize)}; the limit is ${formatBytes(LIMITS.maxArchiveEntryBytes)}.`)
  }

  const manifestText = await manifestEntry.async('string')
  if (manifestText.length > LIMITS.maxArchiveEntryBytes) {
    throw new Error(`Manifest expands beyond the ${formatBytes(LIMITS.maxArchiveEntryBytes)} entry limit.`)
  }
  const parsedManifest = parseDelimitedObjectRows(manifestText)
  const normalizedHeaders = parsedManifest.headers.map((header) => header.toLowerCase())
  const fileNameHeader = normalizedHeaders.find((header) => header === 'file_name' || header === 'filename')
  const documentPathSet = new Set(entries
    .filter((entry) => entry.name !== manifestEntry.name)
    .map((entry) => entry.name.split('/').pop()?.toLowerCase())
    .filter(Boolean))

  const missingFileCount = fileNameHeader
    ? parsedManifest.rows.filter((row) => {
      const name = getMappedSourceValue(row, fileNameHeader).toLowerCase()
      return name && !documentPathSet.has(name)
    }).length
    : 0

  return {
    rows: parsedManifest.rows,
    headers: parsedManifest.headers,
    manifestName: manifestEntry.name,
    packageEntries: entries.length,
    missingFileCount,
  }
}

const getAcceptedExtensions = (definition) => {
  const template = MODEL.templateCatalog.find((item) => item.id === definition?.templateId)
  if (!template?.acceptedExtensions?.length) {
    return ['.csv', '.tsv']
  }
  return template.acceptedExtensions
}

const sleep = (milliseconds = 0) => new Promise((resolve) => {
  window.setTimeout(resolve, milliseconds)
})

const getRunRows = (definition) => {
  return state.sourceRowsOverride.length ? state.sourceRowsOverride : definition.sourceRows
}

const buildChunks = (rows = [], chunkSize = DEFAULT_CHUNK_SIZE) => {
  const chunks = []
  for (let index = 0; index < rows.length; index += chunkSize) {
    chunks.push(rows.slice(index, index + chunkSize))
  }
  return chunks
}

const deriveExternalId = (mapped = {}, index = 0) => {
  return mapped.externalStudentId
    || mapped.transactionId
    || mapped.applicationId
    || mapped.journalId
    || mapped.documentId
    || mapped.entryId
    || `row-${index + 1}`
}

const updateHeartbeat = () => {
  const nowIso = new Date().toISOString()
  state.lastHeartbeatAt = nowIso
  state.heartbeatCount += 1
  state.heartbeatLagSeconds = 0
}

const startHeartbeatLagTimer = () => {
  if (heartbeatLagTimer) {
    window.clearInterval(heartbeatLagTimer)
  }

  heartbeatLagTimer = window.setInterval(() => {
    if (!state.isProcessing) {
      return
    }

    if (!state.lastHeartbeatAt) {
      state.heartbeatLagSeconds = 0
    } else {
      const elapsedSeconds = Math.max(0, (Date.now() - Date.parse(state.lastHeartbeatAt)) / 1000)
      state.heartbeatLagSeconds = Number(elapsedSeconds.toFixed(1))
    }

    render()
  }, 1000)
}

const stopHeartbeatLagTimer = () => {
  if (!heartbeatLagTimer) {
    return
  }

  window.clearInterval(heartbeatLagTimer)
  heartbeatLagTimer = null
}

const getRecentFailedRecords = () => {
  if (!state.lastRunAt) {
    return []
  }
  return state.stagedRecords.filter((record) => record.importedAt === state.lastRunAt && record.status === 'failed')
}

const runForensicAnalysis = () => {
  const failures = getRecentFailedRecords()
  if (!failures.length) {
    state.currentForensicAnalysis = {
      generatedAt: new Date().toISOString(),
      cause: 'No failed records detected in the last run.',
      evidence: 'The latest run has no row-level failures to analyze.',
      remediation: 'No remediation required. You can retry if upstream data was updated.',
      addressed: true,
    }
    state.statusMessage = 'Forensic analysis complete: no failed records in latest run.'
    return
  }

  const requiredFailures = failures.filter((record) => record.message.includes('is required')).length
  const duplicateFailures = failures.filter((record) => record.duplicate || record.message.toLowerCase().includes('duplicate')).length
  const otherFailures = failures.length - requiredFailures - duplicateFailures

  const dominant = [
    { label: 'missing required fields', count: requiredFailures },
    { label: 'duplicate keys', count: duplicateFailures },
    { label: 'other validation faults', count: otherFailures },
  ].sort((a, b) => b.count - a.count)[0]

  state.currentForensicAnalysis = {
    generatedAt: new Date().toISOString(),
    cause: `Primary cause appears to be ${dominant.label}.`,
    evidence: `Failed rows: ${failures.length}; required-field faults: ${requiredFailures}; duplicates: ${duplicateFailures}; other: ${otherFailures}.`,
    remediation: dominant.label === 'missing required fields'
      ? 'Fix missing required source columns/values, then reload and retry.'
      : dominant.label === 'duplicate keys'
      ? 'Remove duplicate natural keys or change process date, then retry.'
      : 'Review failed row messages and update mappings/source formatting before retry.',
    addressed: false,
  }

  state.statusMessage = 'Forensic analysis complete. Address the identified cause before retrying.'
}

const getMappedSourceValue = (sourceRow = {}, sourceKey = '') => {
  const direct = sourceRow[sourceKey]
  if (direct !== undefined && direct !== null) {
    return String(direct).trim()
  }

  const normalizedKey = String(sourceKey || '').trim().toLowerCase()
  const caseInsensitiveKey = Object.keys(sourceRow).find((key) => key.toLowerCase() === normalizedKey)
  return caseInsensitiveKey ? String(sourceRow[caseInsensitiveKey] ?? '').trim() : ''
}

const escapeCsvField = (value = '') => {
  const text = String(value)
  if (/[",\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`
  }
  return text
}

const downloadTextFile = ({ content, fileName, mimeType = 'text/plain;charset=utf-8' }) => {
  const blob = new Blob([content], { type: mimeType })
  const downloadUrl = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = downloadUrl
  link.download = fileName
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 0)
}

const buildReportCsv = (records = []) => {
  const header = ['id', 'externalId', 'integrationId', 'version', 'processDate', 'importedAt', 'processed', 'duplicate', 'status', 'message']
  const rows = records.map((record) => [
    record.id,
    record.externalId,
    record.integrationId,
    record.version,
    record.processDate,
    record.importedAt,
    record.processed ? 'true' : 'false',
    record.duplicate ? 'true' : 'false',
    record.status,
    record.message,
  ])

  return [header.join(','), ...rows.map((row) => row.map((value) => escapeCsvField(value)).join(','))].join('\n')
}

const getFilteredRecords = () => {
  const search = state.recordSearch.toLowerCase()
  const duplicateSearch = state.duplicateSearch.toLowerCase()

  return state.stagedRecords.filter((record) => {
    if (state.processedFilter === 'processed' && !record.processed) {
      return false
    }
    if (state.processedFilter === 'unprocessed' && record.processed) {
      return false
    }
    if (state.showDuplicatesOnly && !record.duplicate) {
      return false
    }

    if (search) {
      const haystack = [record.id, record.externalId, record.integrationId, record.processDate, record.message].join(' ').toLowerCase()
      if (!haystack.includes(search)) {
        return false
      }
    }

    if (duplicateSearch) {
      const duplicateHaystack = `${record.externalId} ${record.message}`.toLowerCase()
      if (!duplicateHaystack.includes(duplicateSearch)) {
        return false
      }
    }

    return true
  })
}

const getFilteredArchive = () => {
  const search = state.archiveSearch.toLowerCase()
  if (!search) {
    return state.archivedFiles
  }

  return state.archivedFiles.filter((entry) => {
    const haystack = [entry.fileName, entry.integrationId, entry.version, entry.processDate, entry.status].join(' ').toLowerCase()
    return haystack.includes(search)
  })
}

const purgeArchive = () => {
  const retentionMs = state.archiveRetentionDays * 24 * 60 * 60 * 1000
  const cutoff = Date.now() - retentionMs
  const before = state.archivedFiles.length
  state.archivedFiles = state.archivedFiles.filter((entry) => {
    const archivedTime = Date.parse(entry.archivedAt)
    if (Number.isNaN(archivedTime)) {
      return true
    }
    return archivedTime >= cutoff
  })
  const removed = before - state.archivedFiles.length
  state.statusMessage = removed
    ? `Purged ${removed} archived file(s) older than ${state.archiveRetentionDays} day(s).`
    : `No archived files older than ${state.archiveRetentionDays} day(s).`
}

const completeRun = ({
  startedIso,
  rowsCount,
  imported,
  errors,
  duplicates,
  aborted,
  created,
  processDate,
  definition,
  elapsed,
}) => {
  state.lastRunAt = startedIso
  state.lastProcessSeconds = elapsed
  state.isProcessing = false
  state.processingProgressPct = 100
  state.processedRowsInRun = rowsCount
  state.totalRowsInRun = rowsCount
  state.status = aborted ? 'aborted' : errors > 0 ? 'completed_with_errors' : 'completed'
  state.statusMessage = aborted
    ? `Run aborted on first error. Imported ${imported}, errors ${errors}.`
    : `Run complete. Imported ${imported}, errors ${errors}, duplicates ${duplicates}.`
  state.stagedRecords = [...created, ...state.stagedRecords].slice(0, 1000)

  const stamp = startedIso.replace(/[:.]/g, '-').slice(0, 19)
  state.archivedFiles = [
    normalizeArchive({
      fileName: state.sourceFileName || `${definition.id}_${processDate}_${stamp}.csv`,
      integrationId: definition.id,
      version: definition.version,
      archivedAt: startedIso,
      processDate,
      status: state.status,
      records: rowsCount,
    }),
    ...state.archivedFiles,
  ].slice(0, 200)

  stopHeartbeatLagTimer()

  writeState()
  render()
}

const runImportSequential = async ({ definition, rows, processDate, startedIso, start, runId }) => {
  const existing = state.stagedRecords
  const seen = new Set(existing.map((record) => html`${record.integrationId}|${record.externalId}|${record.processDate}`))
  const seenRun = new Set()

  let imported = 0
  let errors = 0
  let duplicates = 0
  let aborted = false
  const created = []

  const chunks = buildChunks(rows, state.chunkSize)
  for (let chunkIndex = 0; chunkIndex < chunks.length; chunkIndex += 1) {
    if (!activeRunController || activeRunController.runId !== runId) {
      return
    }

    const chunk = chunks[chunkIndex]
    const baseIndex = chunkIndex * state.chunkSize

    for (let offset = 0; offset < chunk.length; offset += 1) {
      const index = baseIndex + offset
      const sourceRow = chunk[offset]
      const mapped = {}
      const requiredErrors = []

      definition.mapping.forEach((mapItem) => {
        const value = getMappedSourceValue(sourceRow, mapItem.source)
        mapped[mapItem.target] = value
        if (mapItem.required && !value) {
          requiredErrors.push(`${mapItem.target} is required`)
        }
      })

      const externalId = deriveExternalId(mapped, index)
      const recordKey = `${definition.id}|${externalId}|${processDate}`
      const duplicate = seen.has(recordKey) || seenRun.has(recordKey)

      if (duplicate) {
        duplicates += 1
      }

      if (requiredErrors.length || duplicate) {
        errors += 1
        created.push(normalizeRecord({
          id: `${definition.id}-${Date.now()}-${index + 1}`,
          externalId,
          integrationId: definition.id,
          version: definition.version,
          processDate,
          importedAt: startedIso,
          processed: false,
          duplicate,
          status: 'failed',
          message: requiredErrors.length ? requiredErrors.join('; ') : 'Duplicate external identifier.',
        }))

        if (state.errorMode === ERROR_MODES.abort) {
          aborted = true
          break
        }

        continue
      }

      imported += 1
      created.push(normalizeRecord({
        id: `${definition.id}-${Date.now()}-${index + 1}`,
        externalId,
        integrationId: definition.id,
        version: definition.version,
        processDate,
        importedAt: startedIso,
        processed: true,
        duplicate: false,
        status: 'completed',
        message: 'Mapped and staged for downstream processing.',
      }))

      seen.add(recordKey)
      seenRun.add(recordKey)
    }

    state.processedRowsInRun = Math.min(rows.length, (chunkIndex + 1) * state.chunkSize)
    state.processingProgressPct = rows.length ? Number(((state.processedRowsInRun / rows.length) * 100).toFixed(1)) : 100
    updateHeartbeat()
    writeState()
    render()

    if (aborted) {
      break
    }

    await sleep(0)
  }

  const elapsed = Math.max(0.01, Number(((Date.now() - start) / 1000).toFixed(2)))
  completeRun({
    startedIso,
    rowsCount: rows.length,
    imported,
    errors,
    duplicates,
    aborted,
    created,
    processDate,
    definition,
    elapsed,
  })
}

const runImportWorker = async ({ definition, rows, processDate, startedIso, start, runId }) => {
  const existingKeys = state.stagedRecords.map((record) => html`${record.integrationId}|${record.externalId}|${record.processDate}`)
  const heartbeatMs = state.heartbeatSeconds * 1000

  await new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./import-worker.js', import.meta.url), { type: 'module' })
    if (!activeRunController || activeRunController.runId !== runId) {
      worker.terminate()
      resolve()
      return
    }
    activeRunController.worker = worker
    activeRunController.finish = resolve

    worker.onmessage = (event) => {
      const payload = event.data || {}
      if (payload.type === 'heartbeat') {
        updateHeartbeat()
        state.processedRowsInRun = payload.processedRows || state.processedRowsInRun
        state.processingProgressPct = payload.progressPct || state.processingProgressPct
        writeState()
        render()
        return
      }

      if (payload.type === 'complete') {
        worker.terminate()
        if (!activeRunController || activeRunController.runId !== runId) {
          resolve()
          return
        }
        completeRun({
          startedIso,
          rowsCount: rows.length,
          imported: payload.imported || 0,
          errors: payload.errors || 0,
          duplicates: payload.duplicates || 0,
          aborted: Boolean(payload.aborted),
          created: Array.isArray(payload.created) ? payload.created : [],
          processDate,
          definition,
          elapsed: Math.max(0.01, Number(((Date.now() - start) / 1000).toFixed(2))),
        })
        resolve()
      }
    }

    worker.onerror = (error) => {
      worker.terminate()
      reject(error)
    }

    worker.postMessage({
      type: 'start',
      payload: {
        definition,
        rows,
        processDate,
        startedIso,
        errorMode: state.errorMode,
        chunkSize: state.chunkSize,
        heartbeatMs,
        existingKeys,
      },
    })
  })
}

const cancelActiveRun = () => {
  if (!activeRunController) {
    return
  }

  if (activeRunController.worker) {
    activeRunController.worker.terminate()
  }

  if (typeof activeRunController.finish === 'function') {
    activeRunController.finish()
  }

  activeRunController = null
  state.isProcessing = false
  state.status = 'aborted'
  state.statusMessage = 'Run was cancelled by operator.'
  stopHeartbeatLagTimer()
  writeState()
  render()
}

const runImport = async () => {
  if (state.isProcessing) {
    state.statusMessage = 'A run is already in progress.'
    writeState()
    render()
    return
  }

  const definition = getSelectedDefinition()
  if (!definition) {
    state.status = 'failed'
    state.statusMessage = 'No integration definition selected.'
    writeState()
    render()
    return
  }

  const start = Date.now()
  const startedIso = new Date().toISOString()
  const processDate = state.processDate || today()
  const rows = getRunRows(definition)

  if (!rows.length) {
    state.status = 'failed'
    state.statusMessage = 'No source rows are available to process.'
    writeState()
    render()
    return
  }

  const runId = `${definition.id}-${Date.now()}`
  const chunkCount = Math.ceil(rows.length / state.chunkSize)
  activeRunController = { runId, worker: null }
  state.isProcessing = true
  state.processingProgressPct = 0
  state.processedRowsInRun = 0
  state.totalRowsInRun = rows.length
  state.heartbeatCount = 0
  state.heartbeatLagSeconds = 0
  state.currentForensicAnalysis = null
  updateHeartbeat()
  state.status = 'running'
  state.statusMessage = `Running ${rows.length} rows across ${chunkCount} chunk(s) in ${state.processingMode} mode.`
  startHeartbeatLagTimer()
  writeState()
  render()

  try {
    if (state.processingMode === PROCESSING_MODES.worker && typeof Worker !== 'undefined') {
      await runImportWorker({ definition, rows, processDate, startedIso, start, runId })
    } else {
      if (state.processingMode === PROCESSING_MODES.worker && typeof Worker === 'undefined') {
        state.statusMessage = 'Worker threads unavailable in this browser context; falling back to sequential mode.'
      }
      await runImportSequential({ definition, rows, processDate, startedIso, start, runId })
    }
  } catch (error) {
    state.isProcessing = false
    state.status = 'failed'
    state.statusMessage = error instanceof Error ? error.message : 'Unexpected processing failure.'
    state.currentForensicAnalysis = {
      generatedAt: new Date().toISOString(),
      cause: 'Processing engine error.',
      evidence: error instanceof Error ? error.stack || error.message : 'No stack details available.',
      remediation: 'Review the error details, fix input/mapping/runtime constraints, then mark addressed and retry.',
      addressed: false,
    }
    stopHeartbeatLagTimer()
    writeState()
    render()
  } finally {
    activeRunController = null
  }
}

const renderMetrics = () => {
  const processed = state.stagedRecords.filter((record) => record.processed).length
  const unprocessed = state.stagedRecords.length - processed
  const duplicates = state.stagedRecords.filter((record) => record.duplicate).length

  return html`
    <section class="metrics">
      <article class="metric">
        <strong>${state.stagedRecords.length}</strong>
        <span>staged records</span>
      </article>
      <article class="metric">
        <strong>${processed}</strong>
        <span>processed</span>
      </article>
      <article class="metric">
        <strong>${unprocessed}</strong>
        <span>unprocessed</span>
      </article>
      <article class="metric">
        <strong>${duplicates}</strong>
        <span>duplicate candidates</span>
      </article>
    </section>
  `
}

const render = () => {
  const definition = getSelectedDefinition()
  const template = getSelectedTemplate()
  const mappingRows = definition?.mapping || []
  const filteredRecords = getFilteredRecords()
  const filteredArchive = getFilteredArchive()
  const acceptedExtensions = getAcceptedExtensions(definition)
  const selectedScheduler = MODEL.schedulerProfiles.find((profile) => profile.label === state.schedulerProfile)
  const acceptedStructuredFormats = SUPPORTED_STRUCTURED_EXTENSIONS.join(', ')
  const runRows = getRunRows(definition)
  const previewChunkCount = Math.max(1, Math.ceil(runRows.length / state.chunkSize))
  const canRetry = Boolean(state.currentForensicAnalysis?.addressed) && !state.isProcessing

  app.innerHTML = toHtml(html`
    <div class="shell">
      <header class="hero">
        <small>Infrastructure tool</small>
        <h1>File Ingestion Manager</h1>
        <p>${MODEL.summary}</p>
      </header>

      <main class="shell-main">
      ${renderMetrics()}

      <section class="grid">
        <article class="card">
          <h2>Run configuration</h2>
          <label>
            Integration definition
            <select data-control="selectedIntegrationId">
              ${MODEL.integrationDefinitions.map((item) => html`<option value="${item.id}" ${item.id === state.selectedIntegrationId ? 'selected' : ''}>${item.name} · v${item.version}</option>`)}
            </select>
          </label>
          <label>
            Template
            <select data-control="selectedTemplateId">
              ${MODEL.templateCatalog.map((item) => html`<option value="${item.id}" ${item.id === state.selectedTemplateId ? 'selected' : ''}>${item.name} · v${item.version}</option>`)}
            </select>
          </label>
          <label>
            Scheduler profile
            <select data-control="schedulerProfile">
              ${MODEL.schedulerProfiles.map((item) => html`<option value="${item.label}" ${item.label === state.schedulerProfile ? 'selected' : ''}>${item.label} (${item.cadence})</option>`)}
            </select>
          </label>
          <label>
            Process date
            <input data-control="processDate" type="date" value="${state.processDate}" />
          </label>
          <label>
            Error mode
            <select data-control="errorMode">
              <option value="abort" ${state.errorMode === 'abort' ? 'selected' : ''}>Abort on error</option>
              <option value="continue" ${state.errorMode === 'continue' ? 'selected' : ''}>Save errors and continue</option>
            </select>
          </label>
          <label>
            <input data-control="schedulerEnabled" type="checkbox" ${state.schedulerEnabled ? 'checked' : ''} />
            Scheduler enabled
          </label>
          <label>
            Processing mode
            <select data-control="processingMode">
              <option value="sequential" ${state.processingMode === PROCESSING_MODES.sequential ? 'selected' : ''}>Sequential chunks (main thread)</option>
              <option value="worker" ${state.processingMode === PROCESSING_MODES.worker ? 'selected' : ''}>Background worker thread</option>
            </select>
          </label>
          <label>
            Chunk size (rows per chunk)
            <input data-control="chunkSize" type="number" min="10" max="2000" value="${state.chunkSize}" />
          </label>
          <label>
            Large file threshold (rows)
            <input data-control="largeFileThreshold" type="number" min="100" max="50000" value="${state.largeFileThreshold}" />
          </label>
          <label>
            Heartbeat interval (seconds)
            <input data-control="heartbeatSeconds" type="number" min="1" max="30" value="${state.heartbeatSeconds}" />
          </label>
          <label>
            Source file (${acceptedExtensions.join(', ')})
            <input data-source-file type="file" accept="${acceptedExtensions.join(',')}" />
          </label>
          <div class="actions">
            <button data-action="load-source-file" type="button" ${state.isProcessing ? 'disabled' : ''}>Load source</button>
            <button data-action="run-now" type="button" ${state.isProcessing ? 'disabled' : ''}>Run now</button>
            <button data-action="cancel-run" type="button" ${state.isProcessing ? '' : 'disabled'}>Cancel run</button>
            <button data-action="toggle-preview" type="button">${state.mappingPreviewVisible ? 'Hide mapping preview' : 'Show mapping preview'}</button>
            <button data-action="toggle-duplicates" type="button">${state.showDuplicatesOnly ? 'Show all rows' : 'Show duplicates only'}</button>
          </div>
          <p class="muted">Status: ${state.status}</p>
          <p class="muted">${state.statusMessage}</p>
          <p class="muted">Progress: ${state.processingProgressPct.toFixed(1)}% (${state.processedRowsInRun}/${state.totalRowsInRun || runRows.length})</p>
          <p class="muted">Heartbeat: ${state.heartbeatCount} ping(s); last ${state.lastHeartbeatAt ? new Date(state.lastHeartbeatAt).toLocaleTimeString() : 'n/a'}; lag ${state.heartbeatLagSeconds.toFixed(1)}s</p>
          <p class="muted">Last run: ${state.lastRunAt ? `${new Date(state.lastRunAt).toLocaleString()} (${state.lastProcessSeconds.toFixed(2)}s)` : 'none'}</p>
          <p class="muted">Loaded file: ${state.sourceFileName || 'none'} ${state.sourceRowsOverride.length ? `(${state.sourceRowsOverride.length} rows)` : ''}</p>
          <p class="muted">Run plan: ${runRows.length} row(s), ${previewChunkCount} chunk(s), large-file mode ${runRows.length >= state.largeFileThreshold ? 'on' : 'off'}.</p>
          ${state.sourceLoadSummary ? html`<p class="muted">Load details: ${state.sourceLoadSummary}</p>` : ''}
        </article>

        <article class="card">
          <h2>Directory, scheduler, template, and provider metadata</h2>
          <table class="table">
            <thead>
              <tr><th>Directory</th><th>Path</th><th>Purpose</th></tr>
            </thead>
            <tbody>
              ${MODEL.directoryProfiles.map((item) => html`<tr><td>${item.label}</td><td>${item.path}</td><td>${item.purpose}</td></tr>`)}
            </tbody>
          </table>
          <div class="chips">
            ${template.requiredHeaders.map((header) => html`<span class="chip">${header}</span>`)}
          </div>
          <p class="muted">Provider: ${definition.provider || 'n/a'} | Transport: ${definition.transport || 'n/a'}</p>
          <p class="muted">Template format: ${template.fileFormat} | Delimiter: ${template.delimiter === '\t' ? 'tab' : 'comma'}</p>
          <p class="muted">Accepted structured extensions: ${acceptedStructuredFormats} | DIP package: .zip (manifest + docs)</p>
          <p class="muted">Scheduler cadence: ${selectedScheduler ? `${selectedScheduler.label} (${selectedScheduler.cadence})` : state.schedulerProfile}</p>
          <div class="actions">
            <button data-action="download-error-report" type="button">Download error report</button>
            <button data-action="download-duplicate-report" type="button">Download duplicate report</button>
          </div>
        </article>
      </section>

      <section class="card">
        <h2>Forensic analysis and recovery</h2>
        <p class="muted">Use forensic analysis after failed/aborted/error-heavy runs, then mark cause addressed before retry.</p>
        <div class="actions">
          <button data-action="analyze-failure" type="button" ${state.isProcessing ? 'disabled' : ''}>Run forensic analysis</button>
          <button data-action="mark-addressed" type="button" ${state.currentForensicAnalysis ? '' : 'disabled'}>${state.currentForensicAnalysis?.addressed ? 'Cause addressed' : 'Mark cause addressed'}</button>
          <button data-action="retry-run" type="button" ${canRetry ? '' : 'disabled'}>Retry last run</button>
          <button data-action="reset-run-state" type="button" ${state.isProcessing ? 'disabled' : ''}>Reset run state</button>
        </div>
        ${state.currentForensicAnalysis ? html`
          <p class="muted">Generated: ${state.currentForensicAnalysis.generatedAt ? new Date(state.currentForensicAnalysis.generatedAt).toLocaleString() : 'n/a'}</p>
          <p class="muted">Cause: ${state.currentForensicAnalysis.cause}</p>
          <p class="muted">Evidence: ${state.currentForensicAnalysis.evidence}</p>
          <p class="muted">Remediation: ${state.currentForensicAnalysis.remediation}</p>
          <p class="muted">Addressed: ${state.currentForensicAnalysis.addressed ? 'yes' : 'no'}</p>
        ` : raw('<p class="muted">No forensic report yet.</p>')}
      </section>

      <section class="card">
        <h2>Provider ingestion matrix</h2>
        <table class="table">
          <thead>
            <tr><th>Integration</th><th>Provider</th><th>Transport</th><th>Schedule</th><th>Format</th><th>Accepted extensions</th></tr>
          </thead>
          <tbody>
            ${MODEL.integrationDefinitions.map((item) => {
              const itemTemplate = MODEL.templateCatalog.find((templateItem) => templateItem.id === item.templateId)
              const itemScheduler = MODEL.schedulerProfiles.find((profile) => profile.label === item.schedulerProfile)
              return html`<tr>
                <td>${item.name} v${item.version}</td>
                <td>${item.provider || 'n/a'}</td>
                <td>${item.transport || 'n/a'}</td>
                <td>${itemScheduler ? `${itemScheduler.label} (${itemScheduler.cadence})` : item.schedulerProfile}</td>
                <td>${itemTemplate?.fileFormat || 'delimited'}</td>
                <td>${(itemTemplate?.acceptedExtensions || []).join(', ')}</td>
              </tr>`
            })}
          </tbody>
        </table>
      </section>

      ${state.mappingPreviewVisible ? html`
        <section class="card">
          <h2>Mapping preview</h2>
          <table class="table">
            <thead>
              <tr><th>Source</th><th>Target</th><th>Required</th></tr>
            </thead>
            <tbody>
              ${mappingRows.map((item) => html`<tr><td>${item.source}</td><td>${item.target}</td><td>${item.required ? 'yes' : 'no'}</td></tr>`)}
            </tbody>
          </table>
        </section>
      ` : ''}

      <section class="grid">
        <article class="card">
          <h2>Staged records</h2>
          <label>
            Search records
            <input data-control="recordSearch" type="text" value="${state.recordSearch}" placeholder="id, external id, date, message" />
          </label>
          <label>
            Search duplicates
            <input data-control="duplicateSearch" type="text" value="${state.duplicateSearch}" placeholder="duplicate match terms" />
          </label>
          <label>
            Processed flag
            <select data-control="processedFilter">
              <option value="all" ${state.processedFilter === 'all' ? 'selected' : ''}>all</option>
              <option value="processed" ${state.processedFilter === 'processed' ? 'selected' : ''}>processed</option>
              <option value="unprocessed" ${state.processedFilter === 'unprocessed' ? 'selected' : ''}>unprocessed</option>
            </select>
          </label>
          <p class="muted">Showing ${filteredRecords.length} of ${state.stagedRecords.length} rows</p>
          <table class="table">
            <thead>
              <tr><th>External id</th><th>Integration</th><th>Process date</th><th>Flags</th><th>Message</th></tr>
            </thead>
            <tbody>
              ${filteredRecords.map((record) => html`
                <tr>
                  <td>${record.externalId || 'missing-id'}</td>
                  <td>${record.integrationId} v${record.version}</td>
                  <td>${record.processDate}</td>
                  <td>
                    <span class="flag ${record.processed ? 'ok' : 'warn'}">${record.processed ? 'processed' : 'unprocessed'}</span>
                    ${record.duplicate ? raw('<span class="flag err">duplicate</span>') : ''}
                  </td>
                  <td>${record.message}</td>
                </tr>
              `)}
              ${filteredRecords.length ? '' : raw('<tr><td colspan="5">No records found.</td></tr>')}
            </tbody>
          </table>
        </article>

        <article class="card">
          <h2>Archive governance</h2>
          <label>
            Archive search
            <input data-control="archiveSearch" type="text" value="${state.archiveSearch}" placeholder="file, integration, status" />
          </label>
          <label>
            Retention days
            <input data-control="archiveRetentionDays" type="number" min="1" max="3650" value="${state.archiveRetentionDays}" />
          </label>
          <div class="actions">
            <button data-action="purge-archive" type="button">Purge by retention</button>
          </div>
          <p class="muted">Showing ${filteredArchive.length} of ${state.archivedFiles.length} archived files</p>
          <table class="table">
            <thead>
              <tr><th>File</th><th>Integration</th><th>Archived at</th><th>Status</th><th>Records</th></tr>
            </thead>
            <tbody>
              ${filteredArchive.map((entry) => html`
                <tr>
                  <td>${entry.fileName}</td>
                  <td>${entry.integrationId} v${entry.version}</td>
                  <td>${entry.archivedAt ? new Date(entry.archivedAt).toLocaleString() : 'n/a'}</td>
                  <td>${entry.status}</td>
                  <td>${entry.records}</td>
                </tr>
              `)}
              ${filteredArchive.length ? '' : raw('<tr><td colspan="5">No archive entries found.</td></tr>')}
            </tbody>
          </table>
        </article>
      </section>
      </main>
    </div>
  `)

  bindEvents()
}

const bindEvents = () => {
  document.querySelectorAll('[data-control]').forEach((control) => {
    const update = (event) => {
      const key = event.target.dataset.control
      if (!key) {
        return
      }

      const nextValue = event.target.type === 'checkbox'
        ? event.target.checked
        : event.target.type === 'number'
        ? Number.parseInt(event.target.value, 10)
        : event.target.value

      state = normalizeState({
        ...state,
        [key]: nextValue,
      })

      if (key === 'selectedIntegrationId') {
        const definition = getSelectedDefinition()
        if (definition) {
          state.selectedTemplateId = definition.templateId
          state.schedulerProfile = definition.schedulerProfile
        }
        state.sourceRowsOverride = []
        state.sourceFileName = ''
        state.sourceFileLoadedAt = ''
        state.sourceLoadSummary = ''
        state.sourceRowCount = 0
        state.sourceChunkCount = 0
        state.sourceIsLarge = false
        state.currentForensicAnalysis = null
        state.statusMessage = 'Integration switched. Load a matching source file before running.'
      }

      writeState()
      render()
    }

    control.addEventListener('change', update)
    if (control.tagName === 'INPUT' && (control.type === 'text' || control.type === 'number')) {
      control.addEventListener('input', update)
    }
  })

  document.querySelectorAll('[data-action]').forEach((button) => {
    button.addEventListener('click', async () => {
      const action = button.dataset.action

      if (action === 'load-source-file') {
        const fileInput = document.querySelector('[data-source-file]')
        const file = fileInput?.files?.[0]
        const definition = getSelectedDefinition()
        if (state.isProcessing) {
          state.statusMessage = 'A run is already in progress.'
          writeState()
          render()
          return
        }

        const template = getSelectedTemplate()
        const acceptedExtensions = getAcceptedExtensions(definition)

        if (!file) {
          state.statusMessage = 'Select a source file before loading.'
          writeState()
          render()
          return
        }

        if (file.size > LIMITS.maxFileBytes) {
          state.statusMessage = `File is ${formatBytes(file.size)}; the limit is ${formatBytes(LIMITS.maxFileBytes)}.`
          writeState()
          render()
          return
        }

        const extension = getFileExtension(file.name)
        if (!acceptedExtensions.includes(extension)) {
          state.statusMessage = `File extension ${extension || '(none)'} is not valid for ${definition.name}. Allowed: ${acceptedExtensions.join(', ')}`
          writeState()
          render()
          return
        }

        try {
          let parsedRows = []
          let parsedHeaders = []
          let loadSummary = ''

          if (template.fileFormat === FILE_FORMATS.dipZip) {
            const dip = await parseDipArchive(file)
            parsedRows = dip.rows
            parsedHeaders = dip.headers
            loadSummary = `DIP manifest: ${dip.manifestName}; package entries: ${dip.packageEntries}; missing docs referenced by manifest: ${dip.missingFileCount}`
          } else if (template.fileFormat === FILE_FORMATS.json) {
            const text = await readFileAsText(file)
            const parsed = parseJsonObjectRows(text)
            parsedRows = parsed.rows
            parsedHeaders = parsed.headers
            loadSummary = `JSON rows: ${parsed.rows.length}`
          } else {
            const text = await readFileAsText(file)
            const parsed = parseDelimitedObjectRows(text)
            parsedRows = parsed.rows
            parsedHeaders = parsed.headers
            loadSummary = `Delimited rows: ${parsed.rows.length}; delimiter: ${parsed.delimiter === '\t' ? 'tab' : 'comma'}`
          }

          if (parsedRows.length > LIMITS.maxRows) {
            throw new Error(`Source holds ${parsedRows.length} rows; the limit is ${LIMITS.maxRows}.`)
          }

          // Resolve what can be resolved: the same column arrives as
          // `student_id`, `Student ID` or `Student Number` depending on the
          // provider. Only a column that genuinely is not in the file stops
          // the load, and the run log records every automatic match.
          const expectedHeaders = definition.mapping.map((row) => row.source)
          const resolution = resolveHeaders(expectedHeaders, parsedHeaders)
          const missing = resolution.missing
          const resolutionNote = describeResolution(resolution)
          if (resolutionNote) {
            loadSummary = loadSummary ? `${loadSummary}; ${resolutionNote}` : resolutionNote
          }
          // rewrite each row onto the template's own header names so every
          // downstream mapping step sees the canonical shape
          const autoMatched = [...resolution.normalized, ...resolution.aliased]
          if (autoMatched.length) {
            parsedRows = parsedRows.map((row) => {
              const next = { ...row }
              for (const { expected, actual } of autoMatched) {
                if (next[expected] === undefined) {
                  next[expected] = row[actual]
                }
              }
              return next
            })
            parsedHeaders = expectedHeaders.filter((header) => resolution.resolved[header] !== undefined)
              .concat(resolution.unused)
          }
          const chunkCount = Math.max(1, Math.ceil(parsedRows.length / state.chunkSize))
          const isLarge = parsedRows.length >= state.largeFileThreshold

          state = normalizeState({
            ...state,
            sourceFileName: file.name,
            sourceFileLoadedAt: new Date().toISOString(),
            sourceRowsOverride: parsedRows,
            sourceLoadSummary: loadSummary,
            sourceRowCount: parsedRows.length,
            sourceChunkCount: chunkCount,
            sourceIsLarge: isLarge,
            statusMessage: missing.length
              ? `Loaded ${parsedRows.length} rows. Columns not present in the file: ${missing.join(', ')}`
              : isLarge
              ? `Loaded ${parsedRows.length} rows from ${file.name}. Large file detected; split into ${chunkCount} chunks.`
              : `Loaded ${parsedRows.length} rows from ${file.name}.`,
          })
        } catch (error) {
          state = normalizeState({
            ...state,
            sourceLoadSummary: '',
            sourceRowCount: 0,
            sourceChunkCount: 0,
            sourceIsLarge: false,
            statusMessage: error instanceof Error ? error.message : 'Failed to load source file.',
          })
        }

        writeState()
        render()
        return
      }

      if (action === 'run-now') {
        await runImport()
        return
      }

      if (action === 'cancel-run') {
        cancelActiveRun()
        return
      }

      if (action === 'analyze-failure') {
        runForensicAnalysis()
        writeState()
        render()
        return
      }

      if (action === 'mark-addressed') {
        if (!state.currentForensicAnalysis) {
          state.statusMessage = 'Run forensic analysis before marking addressed.'
          writeState()
          render()
          return
        }

        state.currentForensicAnalysis = {
          ...state.currentForensicAnalysis,
          addressed: true,
        }
        state.statusMessage = 'Forensic cause marked as addressed. Retry is now enabled.'
        writeState()
        render()
        return
      }

      if (action === 'retry-run') {
        if (!state.currentForensicAnalysis?.addressed) {
          state.statusMessage = 'Retry requires an addressed forensic analysis.'
          writeState()
          render()
          return
        }

        await runImport()
        return
      }

      if (action === 'reset-run-state') {
        state = normalizeState({
          ...state,
          isProcessing: false,
          processingProgressPct: 0,
          processedRowsInRun: 0,
          totalRowsInRun: 0,
          heartbeatCount: 0,
          heartbeatLagSeconds: 0,
          lastHeartbeatAt: '',
          currentForensicAnalysis: null,
          sourceFileName: '',
          sourceFileLoadedAt: '',
          sourceLoadSummary: '',
          sourceRowsOverride: [],
          sourceRowCount: 0,
          sourceChunkCount: 0,
          sourceIsLarge: false,
          status: 'queued',
          statusMessage: 'Run state reset. Load a source and run again.',
        })
        stopHeartbeatLagTimer()
        writeState()
        render()
        return
      }

      if (action === 'toggle-preview') {
        state.mappingPreviewVisible = !state.mappingPreviewVisible
        writeState()
        render()
        return
      }

      if (action === 'toggle-duplicates') {
        state.showDuplicatesOnly = !state.showDuplicatesOnly
        writeState()
        render()
        return
      }

      if (action === 'download-error-report') {
        const errors = state.stagedRecords.filter((record) => record.status === 'failed' || !record.processed)
        if (!errors.length) {
          state.statusMessage = 'No error records available for export.'
          writeState()
          render()
          return
        }

        downloadTextFile({
          content: buildReportCsv(errors),
          fileName: `ingestion-errors-${today()}.csv`,
          mimeType: 'text/csv;charset=utf-8',
        })
        state.statusMessage = `Downloaded error report (${errors.length} rows).`
        writeState()
        render()
        return
      }

      if (action === 'download-duplicate-report') {
        const duplicates = state.stagedRecords.filter((record) => record.duplicate)
        if (!duplicates.length) {
          state.statusMessage = 'No duplicate records available for export.'
          writeState()
          render()
          return
        }

        downloadTextFile({
          content: buildReportCsv(duplicates),
          fileName: `ingestion-duplicates-${today()}.csv`,
          mimeType: 'text/csv;charset=utf-8',
        })
        state.statusMessage = `Downloaded duplicate report (${duplicates.length} rows).`
        writeState()
        render()
        return
      }

      if (action === 'purge-archive') {
        purgeArchive()
        writeState()
        render()
      }
    })
  })
}

state = normalizeState(state)
writeState()
render()
