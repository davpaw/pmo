import './style.css'

const STORAGE_KEY = 'highered-file-ingestion-manager'

const ERROR_MODES = {
  abort: 'abort',
  continue: 'continue',
}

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
      requiredHeaders: ['student_id', 'term_code', 'program_code', 'status'],
      delimiter: ',',
    },
    {
      id: 'aid_disbursement_tsv_v2',
      name: 'Aid disbursement TSV',
      version: '2.1.0',
      requiredHeaders: ['student_id', 'aid_year', 'fund_code', 'amount'],
      delimiter: '\t',
    },
  ],
  integrationDefinitions: [
    {
      id: 'registrar-student-status',
      name: 'Registrar student status import',
      version: '2026.08.1',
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
  ],
}

const app = document.querySelector('#app')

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
    sourceRowsOverride: [],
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
    sourceRowsOverride: Array.isArray(state.sourceRowsOverride) ? state.sourceRowsOverride.slice(0, 5000) : [],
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
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(reader.error || new Error('Unable to read file.'))
    reader.readAsText(file)
  })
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

const runImport = () => {
  const definition = getSelectedDefinition()
  if (!definition) {
    state.status = 'failed'
    state.statusMessage = 'No integration definition selected.'
    return
  }

  const start = Date.now()
  const startedIso = new Date().toISOString()
  const processDate = state.processDate || today()
  const rows = state.sourceRowsOverride.length ? state.sourceRowsOverride : definition.sourceRows
  const existing = state.stagedRecords
  const seen = new Set(existing.map((record) => `${record.integrationId}|${record.externalId}|${record.processDate}`))
  const seenRun = new Set()

  let imported = 0
  let errors = 0
  let duplicates = 0
  let aborted = false

  const created = []

  for (let index = 0; index < rows.length; index += 1) {
    const sourceRow = rows[index]
    const mapped = {}
    const requiredErrors = []

    definition.mapping.forEach((mapItem) => {
      const value = getMappedSourceValue(sourceRow, mapItem.source)
      mapped[mapItem.target] = value
      if (mapItem.required && !value) {
        requiredErrors.push(`${mapItem.target} is required`)
      }
    })

    const externalId = mapped.externalStudentId || mapped.transactionId || `row-${index + 1}`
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

  const elapsed = Math.max(0.01, Number(((Date.now() - start) / 1000).toFixed(2)))
  state.lastRunAt = startedIso
  state.lastProcessSeconds = elapsed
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
      records: rows.length,
    }),
    ...state.archivedFiles,
  ].slice(0, 200)
}

const renderMetrics = () => {
  const processed = state.stagedRecords.filter((record) => record.processed).length
  const unprocessed = state.stagedRecords.length - processed
  const duplicates = state.stagedRecords.filter((record) => record.duplicate).length

  return `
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

  app.innerHTML = `
    <div class="shell">
      <header class="hero">
        <small>Infrastructure tool</small>
        <h1>File Ingestion Manager</h1>
        <p>${MODEL.summary}</p>
      </header>

      ${renderMetrics()}

      <section class="grid">
        <article class="card">
          <h2>Run configuration</h2>
          <label>
            Integration definition
            <select data-control="selectedIntegrationId">
              ${MODEL.integrationDefinitions.map((item) => `<option value="${item.id}" ${item.id === state.selectedIntegrationId ? 'selected' : ''}>${item.name} · v${item.version}</option>`).join('')}
            </select>
          </label>
          <label>
            Template
            <select data-control="selectedTemplateId">
              ${MODEL.templateCatalog.map((item) => `<option value="${item.id}" ${item.id === state.selectedTemplateId ? 'selected' : ''}>${item.name} · v${item.version}</option>`).join('')}
            </select>
          </label>
          <label>
            Scheduler profile
            <select data-control="schedulerProfile">
              ${MODEL.schedulerProfiles.map((item) => `<option value="${item.label}" ${item.label === state.schedulerProfile ? 'selected' : ''}>${item.label} (${item.cadence})</option>`).join('')}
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
            Source file (CSV/TSV)
            <input data-source-file type="file" accept=".csv,.tsv,text/csv,text/tab-separated-values,text/plain" />
          </label>
          <div class="actions">
            <button data-action="load-source-file" type="button">Load source</button>
            <button data-action="run-now" type="button">Run now</button>
            <button data-action="toggle-preview" type="button">${state.mappingPreviewVisible ? 'Hide mapping preview' : 'Show mapping preview'}</button>
            <button data-action="toggle-duplicates" type="button">${state.showDuplicatesOnly ? 'Show all rows' : 'Show duplicates only'}</button>
          </div>
          <p class="muted">Status: ${state.status}</p>
          <p class="muted">${state.statusMessage}</p>
          <p class="muted">Last run: ${state.lastRunAt ? `${new Date(state.lastRunAt).toLocaleString()} (${state.lastProcessSeconds.toFixed(2)}s)` : 'none'}</p>
          <p class="muted">Loaded file: ${state.sourceFileName || 'none'} ${state.sourceRowsOverride.length ? `(${state.sourceRowsOverride.length} rows)` : ''}</p>
        </article>

        <article class="card">
          <h2>Directory, scheduler, and template metadata</h2>
          <table class="table">
            <thead>
              <tr><th>Directory</th><th>Path</th><th>Purpose</th></tr>
            </thead>
            <tbody>
              ${MODEL.directoryProfiles.map((item) => `<tr><td>${item.label}</td><td>${item.path}</td><td>${item.purpose}</td></tr>`).join('')}
            </tbody>
          </table>
          <div class="chips">
            ${template.requiredHeaders.map((header) => `<span class="chip">${header}</span>`).join('')}
          </div>
          <p class="muted">Template delimiter: ${template.delimiter === '\t' ? 'tab' : 'comma'} | Scheduler cadence: ${state.schedulerProfile}</p>
          <div class="actions">
            <button data-action="download-error-report" type="button">Download error report</button>
            <button data-action="download-duplicate-report" type="button">Download duplicate report</button>
          </div>
        </article>
      </section>

      ${state.mappingPreviewVisible ? `
        <section class="card">
          <h2>Mapping preview</h2>
          <table class="table">
            <thead>
              <tr><th>Source</th><th>Target</th><th>Required</th></tr>
            </thead>
            <tbody>
              ${mappingRows.map((item) => `<tr><td>${item.source}</td><td>${item.target}</td><td>${item.required ? 'yes' : 'no'}</td></tr>`).join('')}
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
              ${filteredRecords.map((record) => `
                <tr>
                  <td>${record.externalId || 'missing-id'}</td>
                  <td>${record.integrationId} v${record.version}</td>
                  <td>${record.processDate}</td>
                  <td>
                    <span class="flag ${record.processed ? 'ok' : 'warn'}">${record.processed ? 'processed' : 'unprocessed'}</span>
                    ${record.duplicate ? '<span class="flag err">duplicate</span>' : ''}
                  </td>
                  <td>${record.message}</td>
                </tr>
              `).join('') || '<tr><td colspan="5">No records found.</td></tr>'}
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
              ${filteredArchive.map((entry) => `
                <tr>
                  <td>${entry.fileName}</td>
                  <td>${entry.integrationId} v${entry.version}</td>
                  <td>${entry.archivedAt ? new Date(entry.archivedAt).toLocaleString() : 'n/a'}</td>
                  <td>${entry.status}</td>
                  <td>${entry.records}</td>
                </tr>
              `).join('') || '<tr><td colspan="5">No archive entries found.</td></tr>'}
            </tbody>
          </table>
        </article>
      </section>
    </div>
  `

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

        if (!file) {
          state.statusMessage = 'Select a CSV or TSV file before loading.'
          writeState()
          render()
          return
        }

        try {
          const text = await readFileAsText(file)
          const parsed = parseDelimitedObjectRows(text)
          const definition = getSelectedDefinition()
          const expectedHeaders = definition.mapping.map((row) => row.source.toLowerCase())
          const actualHeaders = parsed.headers.map((header) => header.toLowerCase())
          const missing = expectedHeaders.filter((header) => !actualHeaders.includes(header))

          state = normalizeState({
            ...state,
            sourceFileName: file.name,
            sourceFileLoadedAt: new Date().toISOString(),
            sourceRowsOverride: parsed.rows,
            statusMessage: missing.length
              ? `Loaded ${parsed.rows.length} rows. Missing headers: ${missing.join(', ')}`
              : `Loaded ${parsed.rows.length} rows from ${file.name}.`,
          })
        } catch (error) {
          state.statusMessage = error instanceof Error ? error.message : 'Failed to load source file.'
        }

        writeState()
        render()
        return
      }

      if (action === 'run-now') {
        state.status = 'running'
        state.statusMessage = 'Running ingestion...'
        runImport()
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
