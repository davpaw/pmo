/** Public declarations only. These descriptors never contain rows, defaults, key references or executable discovery. */
export const FIELD_PROTECTIONS = Object.freeze(['none', 'mask', 'encrypt', 'hash', 'unknown'])
export const PHYSICAL_LIMITS = Object.freeze({ bindings: 400, columns: 200, keys: 100, security: 200 })

export const validateEntityPhysical = (physical, security, entities, validators) => {
  const { object, text, id, list, unique, bool, fail } = validators
  const byEntity = new Map(entities.map((entity) => [entity.id, entity]))
  const identifier = (value) => { text(value); if (!/^[A-Za-z_][A-Za-z0-9_.-]{0,119}$/.test(value)) fail() }
  const office = (value) => { if (value === null) return; text(value); if (!/^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,119}$/u.test(value)) fail() }
  const evidence = (refs, entity) => { list(refs, id, 20); unique(refs); if (!refs.length || refs.some((ref) => !entity.evidence.some((ev) => ev.id === ref))) fail() }
  const names = (values, allowed, nonempty = false) => { list(values, identifier, PHYSICAL_LIMITS.columns); unique(values); if ((nonempty && !values.length) || values.some((value) => !allowed.includes(value))) fail() }
  list(physical, (binding) => {
    object(binding, ['id', 'entityId', 'kind', 'name', 'namespace', 'dialect', 'csv', 'columns', 'primaryKey', 'foreignKeys', 'evidence'])
    id(binding.id); id(binding.entityId); identifier(binding.name)
    const entity = byEntity.get(binding.entityId)
    if (!entity || !['table', 'csv'].includes(binding.kind) || !['postgresql', 'csv', null].includes(binding.dialect)) fail()
    if (binding.namespace !== null) identifier(binding.namespace)
    if (!Array.isArray(binding.primaryKey) || !Array.isArray(binding.foreignKeys)) fail()
    if (binding.kind === 'table') { if (binding.csv !== null || binding.dialect === 'csv') fail() }
    else {
      if (binding.namespace !== null || binding.dialect !== 'csv') fail()
      object(binding.csv, ['delimiter', 'quote', 'encoding', 'header', 'lineEnding'])
      if (![',', ';', '\t', '|'].includes(binding.csv.delimiter) || !['"', "'"].includes(binding.csv.quote) || binding.csv.encoding !== 'UTF-8' || typeof binding.csv.header !== 'boolean' || !['LF', 'CRLF'].includes(binding.csv.lineEnding)) fail()
      if (binding.primaryKey.length || binding.foreignKeys.length) fail() // A file layout does not enforce SQL constraints.
    }
    list(binding.columns, (column) => {
      object(column, ['name', 'fieldId', 'type', 'position', 'nullable'])
      identifier(column.name)
      if (column.fieldId !== null && !entity.fields.some((field) => field.id === column.fieldId)) fail()
      if (column.type !== null) { text(column.type); if (!/^[A-Za-z][A-Za-z0-9_ .]*(?:\(\d+(?:,\s*\d+)?\))?(?:\[\])?$/.test(column.type)) fail() }
      if (!Number.isInteger(column.position) || column.position < 1 || column.position > PHYSICAL_LIMITS.columns) fail()
      bool(column.nullable)
    }, PHYSICAL_LIMITS.columns)
    unique(binding.columns.map((column) => column.name)); unique(binding.columns.map((column) => column.position))
    names(binding.primaryKey, binding.columns.map((column) => column.name))
    list(binding.foreignKeys, (key) => {
      object(key, ['id', 'columns', 'target', 'targetColumns'])
      id(key.id); id(key.target); names(key.columns, binding.columns.map((column) => column.name), true)
      list(key.targetColumns, identifier, PHYSICAL_LIMITS.columns); unique(key.targetColumns)
      if (key.columns.length !== key.targetColumns.length) fail()
    }, PHYSICAL_LIMITS.keys)
    unique(binding.foreignKeys.map((key) => key.id)); evidence(binding.evidence, entity)
  }, PHYSICAL_LIMITS.bindings)
  unique(physical.map((binding) => binding.id))
  const byBinding = new Map(physical.map((binding) => [binding.id, binding]))
  for (const binding of physical) for (const key of binding.foreignKeys) {
    const target = byBinding.get(key.target)
    if (binding.kind !== 'table' || target?.kind !== 'table' || key.targetColumns.some((name) => !target.columns.some((column) => column.name === name))) fail()
  }
  list(security, (entry) => {
    object(entry, ['entityId', 'owner', 'steward', 'custodian', 'atRestRequired', 'fields', 'evidence'])
    id(entry.entityId); const entity = byEntity.get(entry.entityId); if (!entity) fail()
    for (const key of ['owner', 'steward', 'custodian']) office(entry[key])
    bool(entry.atRestRequired)
    list(entry.fields, (field) => {
      object(field, ['fieldId', 'protection', 'masked', 'owner'])
      id(field.fieldId); if (!entity.fields.some((item) => item.id === field.fieldId) || !FIELD_PROTECTIONS.includes(field.protection)) fail()
      bool(field.masked); office(field.owner)
    }, 100)
    unique(entry.fields.map((field) => field.fieldId)); evidence(entry.evidence, entity)
  }, PHYSICAL_LIMITS.security)
  unique(security.map((entry) => entry.entityId))
}

export const entityPhysicalBindings = (snapshot, entityId) => (snapshot?.physical || []).filter((binding) => binding.entityId === entityId)
export const entityFieldSecurity = (snapshot, entityId, fieldId) => snapshot?.security?.find((entry) => entry.entityId === entityId)?.fields.find((field) => field.fieldId === fieldId) || null

/** Bounded graph projection. All columns remain available in the equivalent accessible inspector. */
export const physicalEntityGraph = (snapshot, visible, kind = 'table', showSecurity = false) => {
  const entities = new Map(visible.map((entity) => [entity.id, entity]))
  const bindings = (snapshot?.physical || []).filter((binding) => binding.kind === kind && entities.has(binding.entityId))
  let top = 0, rowHeight = 0
  const nodes = bindings.map((binding, index) => {
    if (index % 3 === 0 && index > 0) { top += rowHeight + 70; rowHeight = 0 }
    const entity = entities.get(binding.entityId)
    const height = 90 + Math.min(binding.columns.length, 12) * (showSecurity ? 40 : 24)
    rowHeight = Math.max(rowHeight, height)
    const foreign = new Set(binding.foreignKeys.flatMap((key) => key.columns))
    return { id: `physical:${binding.id}`, position: { x: (index % 3) * 500, y: top }, sourcePosition: 'right', targetPosition: 'left', data: {
      entityId: entity.id, name: binding.namespace ? `${binding.namespace}.${binding.name}` : binding.name, kind,
      stale: Boolean(snapshot.stale || snapshot.coverage.truncated || entity.stale || entity.conflict),
      columns: binding.columns.slice(0, 12).map((column) => ({ ...column, primary: binding.primaryKey.includes(column.name), foreign: foreign.has(column.name), security: showSecurity ? entityFieldSecurity(snapshot, entity.id, column.fieldId) : null })),
      remaining: Math.max(0, binding.columns.length - 12),
    } }
  })
  const ids = new Set(bindings.map((binding) => binding.id))
  let hiddenForeignKeys = 0
  const edges = bindings.flatMap((binding) => binding.foreignKeys.flatMap((key) => {
    if (!ids.has(key.target)) { hiddenForeignKeys++; return [] }
    return [{ id: `${binding.id}:${key.id}`, source: `physical:${binding.id}`, target: `physical:${key.target}`, label: `FK: ${key.id.length > 26 ? key.id.slice(0, 23) + '…' : key.id}`, ariaLabel: `Declared foreign key: ${key.columns.join(', ')} to ${key.targetColumns.join(', ')}`, data: { columns: key.columns, targetColumns: key.targetColumns } }]
  }))
  return { nodes, edges, hiddenForeignKeys }
}
