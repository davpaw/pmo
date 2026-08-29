const deriveExternalId = (mapped = {}, index = 0) => {
  return mapped.externalStudentId
    || mapped.transactionId
    || mapped.applicationId
    || mapped.journalId
    || mapped.documentId
    || mapped.entryId
    || `row-${index + 1}`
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

const normalizeRecord = (record = {}, index = 0) => ({
  id: String(record.id || `staged-${index + 1}`),
  externalId: String(record.externalId || '').trim(),
  integrationId: String(record.integrationId || '').trim(),
  version: String(record.version || '').trim(),
  processDate: String(record.processDate || '').trim(),
  importedAt: String(record.importedAt || '').trim(),
  processed: Boolean(record.processed),
  duplicate: Boolean(record.duplicate),
  status: String(record.status || '').trim() || 'queued',
  message: String(record.message || '').trim(),
})

self.onmessage = (event) => {
  const { type, payload } = event.data || {}
  if (type !== 'start' || !payload) {
    return
  }

  const {
    definition,
    rows,
    processDate,
    startedIso,
    errorMode,
    chunkSize,
    heartbeatMs,
    existingKeys,
  } = payload

  const seen = new Set(existingKeys || [])
  const seenRun = new Set()

  let imported = 0
  let errors = 0
  let duplicates = 0
  let aborted = false
  const created = []
  const startedAt = Date.now()
  let lastHeartbeatAt = startedAt

  const emitHeartbeat = (processedRows) => {
    const now = Date.now()
    if (now - lastHeartbeatAt < heartbeatMs) {
      return
    }

    lastHeartbeatAt = now
    const progressPct = rows.length ? Number(((processedRows / rows.length) * 100).toFixed(1)) : 100
    self.postMessage({
      type: 'heartbeat',
      processedRows,
      progressPct,
      elapsedSeconds: Number(((now - startedAt) / 1000).toFixed(2)),
    })
  }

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

      if (errorMode === 'abort') {
        aborted = true
        break
      }
    } else {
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

    if ((index + 1) % chunkSize === 0 || index === rows.length - 1) {
      emitHeartbeat(index + 1)
    }
  }

  self.postMessage({
    type: 'complete',
    imported,
    errors,
    duplicates,
    aborted,
    created,
  })
}
