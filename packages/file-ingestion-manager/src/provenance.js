/**
 * Where a staged record came from, in the terms of the record envelope (step 3.9.4, entity design standard):
 * the source system, the record's id in that system and the load that brought it. The platform writes these into
 * every version it keeps, so a value can be traced back to the SIS pull that supplied it.
 *
 * Pure: it reads a staged record (see `stageEntity` in sis-sync.js) and nothing else. A rejected record has no
 * source id (its `externalId` is a row number), so it has no provenance and nothing to trace.
 */
export const provenanceFor = (record = {}) => {
  if (!record || record.processed !== true || record.status !== 'completed') return null
  const integrationId = String(record.integrationId ?? '').trim()
  const externalId = String(record.externalId ?? '').trim()
  const processDate = String(record.processDate ?? '').trim()
  if (!integrationId || !externalId || !processDate) return null
  return Object.freeze({
    sourceSystem: integrationId,
    sourceRecordId: externalId,
    loadId: `${integrationId}|${processDate}`,
    loadedAt: String(record.importedAt ?? '').trim() || null,
  })
}

/**
 * The `source` text to send with a batch to the platform's stage call. The platform records it as each row's source
 * system, so one SIS pull is one source: `sis-edfi-students@2026-11-08`.
 */
export const platformSource = ({ integrationId, processDate } = {}) => {
  const integration = String(integrationId ?? '').trim()
  const day = String(processDate ?? '').trim()
  if (!integration || !/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('A load source needs the integration and the process date.')
  return `${integration}@${day}`
}
