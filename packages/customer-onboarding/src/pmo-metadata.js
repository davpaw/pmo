import { createHash } from 'node:crypto'
import { readFileSync, lstatSync, realpathSync } from 'node:fs'
import { resolve, relative, sep } from 'node:path'
import { execFileSync } from 'node:child_process'
import { PMO_ENTITY_FORMAT, PMO_ENTITY_SOURCES, PMO_PERSISTENCE_SOURCES, PMO_ENTITY_BOUNDS, PMO_ENTITY_UPSTREAM, publicMetadataText, governPmoEntityDeclarations } from '../../../src/contracts/pmo-entities.js'
import { metadataSyntax, tokenizeMetadata } from './metadata-syntax.js'

const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const sorted = items => [...new Set(items)].sort()
const plain = value => JSON.parse(JSON.stringify(value))
const unknown = () => ({ version: PMO_ENTITY_FORMAT, entities: [], physical: [], security: [], coverage: { unsupported: 1, skipped: 0, unresolved: 0, truncated: false } })
const reviewHelpers = (syntax, expected) => {
  for (const [name, expression] of Object.entries(expected)) {
    const start = syntax.declarations.get(name)
    const tokens = tokenizeMetadata(expression).map(token => token.raw)
    if (start === undefined || tokens.some((raw, index) => syntax.tokens[start + index]?.raw !== raw)) throw Error('Reviewed constructor changed')
    const next = syntax.tokens[start + tokens.length]?.raw
    if (next && !['export', 'const', 'import'].includes(next)) throw Error('Reviewed constructor changed')
  }
}

/** Finite source allowlist. Refuse symlinks (including parent components), foreign
 * roots and oversized files. Git commands inspect revision identities only.
 * `paths` is one of the contract's finite lists (entity sources by default, or the persistence sources).
 */
export const readPmoEntitySources = (root, paths = Object.values(PMO_ENTITY_SOURCES)) => {
  if (![Object.values(PMO_ENTITY_SOURCES), Object.values(PMO_PERSISTENCE_SOURCES)].some(list => JSON.stringify(list) === JSON.stringify(paths))) throw Error('Unsupported public source list')
  const base = realpathSync(root), sources = Object.create(null), revisions = Object.create(null), identities = Object.create(null)
  let total = 0
  let revision = null
  try { revision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: base, encoding: 'utf8', timeout: 3000, stdio: ['ignore', 'pipe', 'ignore'] }).trim() } catch { /* Unversioned sources keep null revision. */ }
  for (const path of paths) {
    let current = base
    for (const component of path.split('/')) { current = resolve(current, component); if (lstatSync(current).isSymbolicLink()) throw Error('Public source symlink refused') }
    const actual = realpathSync(current)
    if (relative(base, actual).startsWith(`..${sep}`) || !lstatSync(actual).isFile() || lstatSync(actual).size > PMO_ENTITY_BOUNDS.fileBytes) throw Error('Public source boundary')
    const bytes = readFileSync(actual); total += bytes.length
    if (total > PMO_ENTITY_BOUNDS.bytes) throw Error('Public source aggregate limit')
    sources[path] = bytes.toString('utf8')
    revisions[path] = null
    identities[path] = 'unverified'
    if (/^[a-f0-9]{40}$/.test(revision || '')) {
      try {
        const committed = execFileSync('git', ['show', `${revision}:${path}`], { cwd: base, timeout: 3000, maxBuffer: PMO_ENTITY_BOUNDS.fileBytes })
        if (hash(committed) === hash(bytes)) { revisions[path] = revision; identities[path] = 'committed' }
        else identities[path] = 'dirty'
      } catch { /* Changed or untracked content has hash identity, not a guessed revision. */ }
    }
  }
  return { sources, revisions, identities }
}

/** Reviewed declarations are supplied explicitly by the host, never discovered
 * in tenant settings/private paths. Base production remains syntax-only.
 */
export const produceGovernedPmoEntityMetadata = ({ sources, revisions = {}, identities = {}, declarations = [], overlay = null, generatedAt = null, mode = 'local' }) => {
  const result = producePmoEntityMetadata({ sources, revisions })
  const bindings = result.report.sources.map(source => ({
    ...source, lines: sources[source.path].split('\n').length, identity: identities[source.path] ?? 'unverified',
    declarations: result.metadata.entities.flatMap(entity => entity.evidence.filter(ev => ev.path === source.path).map(ev => ({ symbol: ev.symbol, line: ev.line, endLine: ev.endLine, fields: entity.fields.filter(field => field.evidence.includes(ev.id)).map(field => field.name) }))),
  }))
  const governed = governPmoEntityDeclarations({ metadata: result.metadata, bindings, declarations, overlay, generatedAt, mode })
  return { ...governed, report: result.report }
}

/** Pure syntax-to-descriptor producer. Errors contain no source text. A failed
 * extraction is unknown, never a partial complete-schema/absence assertion.
 * The sidecar retains source coverage and consumer unit/package roles not
 * expressible in the upstream closed manifest. No row-bearing code runs.
 */
export const producePmoEntityMetadata = ({ sources, revisions = {} }) => {
  const report = { version: 1, upstream: PMO_ENTITY_UPSTREAM, production: 'unverified', sourceSchemaVersion: null, sources: [], mappings: [], errors: [] }
  try {
    let total = 0
    for (const path of Object.values(PMO_ENTITY_SOURCES)) {
      if (typeof sources[path] !== 'string') throw Error('Missing public source')
      total += Buffer.byteLength(sources[path])
      if (total > PMO_ENTITY_BOUNDS.bytes) throw Error('Public source aggregate limit')
      if (path !== PMO_ENTITY_SOURCES.dictionary) tokenizeMetadata(sources[path])
      report.sources.push({ path, sha256: hash(sources[path]), revision: revisions[path] ?? null, schemaVersion: null, status: 'supported' })
    }
    const dictionaryText = sources[PMO_ENTITY_SOURCES.dictionary], dictionary = readDictionaryMetadata(dictionaryText)
    const cat = metadataSyntax(sources[PMO_ENTITY_SOURCES.catalog])
    const catalog = cat.declaration('CATALOG_IMPORT_FIELDS')
    const template = metadataSyntax(sources[PMO_ENTITY_SOURCES.templates], { catalogFields: catalog.value })
    reviewHelpers(template, {
      col: "(id, type = 'string', required = false, limits = {}) => ({ id, type, required, ...limits })",
      ref: '(column, entity, targetColumn = column) => ({ column, entity, targetColumn })',
    })
    const supplySyntax = metadataSyntax(sources[PMO_ENTITY_SOURCES.supply])
    reviewHelpers(supplySyntax, {
      supply: '(kind, source, owner, extra = {}) => ({ kind, source, owner, ...extra })',
      U: '(module, key) => `highered.${module}.${key}`',
      needs: '(module, table) => Object.fromEntries(Object.entries(table).map(([key, entities]) => [U(module, key), Object.freeze(entities)]))',
    })
    const registrySyntax = metadataSyntax(sources[PMO_ENTITY_SOURCES.registry])
    reviewHelpers(registrySyntax, { MODULE: '(id, workspaceId, apiNamespace, packageName = null) => ({ id, workspaceId, apiNamespace, packageName })' })
    const templates = template.declaration('ENTITIES'), references = template.declaration('REFERENCES')
    const supply = supplySyntax.declaration('ENTITY_SUPPLY'), needs = supplySyntax.declaration('BETA_UNIT_NEEDS')
    const modules = registrySyntax.declaration('GW_MCP_DOMAIN_MODULES')
    if (Object.keys(templates.value).length !== 24 || Object.keys(supply.value).length > PMO_ENTITY_BOUNDS.entities) throw Error('Import coverage changed; review allowlist')
    const evidence = (path, syntax, node, id, symbol) => ({ id, path, ...syntax.range(node), symbol, sha256: hash(sources[path]), revision: revisions[path] ?? null, schemaVersion: null })
    const entry = (object, key) => object.entries.find(item => item.key === key)
    const base = (id, name, variant, evidenceClass, coverage) => ({ id, name: publicMetadataText(name), aliases: [], variant, evidenceClass, schemaOwner: null, steward: null, consumers: [], workspaces: [], supply: null, sourceSystem: null, privacy: 'unknown', coverage, evidence: [], fields: [], relationships: [], override: null })
    const metadata = { version: PMO_ENTITY_FORMAT, entities: [], physical: [], security: [], coverage: { unsupported: 0, skipped: 0, unresolved: 0, truncated: false } }
    const dictionaryEvidence = id => {
      const line = dictionaryText.split('\n').findIndex(text => text.startsWith(`{"id":${JSON.stringify(id)},`)) + 1
      return { id: 'dictionary', path: PMO_ENTITY_SOURCES.dictionary, line, endLine: line, symbol: `dictionary.${id}`, sha256: hash(dictionaryText), revision: revisions[PMO_ENTITY_SOURCES.dictionary] ?? null, schemaVersion: null }
    }
    for (const defined of dictionary.entities) if (!(defined.id in supply.value) || !(defined.id in templates.value)) throw Error('Dictionary entity without import supply')
    report.dictionaryGaps = Object.keys(supply.value).filter(id => !dictionary.entities.some(defined => defined.id === id)).sort()
    for (const [id, how] of Object.entries(supply.value).sort(([a], [b]) => a.localeCompare(b))) {
      if (Object.keys(how).some(key => !['kind', 'source', 'owner', 'step'].includes(key)) || !['import', 'derived', 'authored', 'later'].includes(how.kind)) throw Error('Unsupported supply metadata')
      // The data dictionary is the authority for entities, fields, owners, classes and edges (6.1.59). An entity
      // other sources know of and the dictionary does not stays a not-recorded gap with no fields or edges.
      const defined = dictionary.entities.find(item => item.id === id)
      const definition = defined ? templates.value[id] : undefined, node = entry(templates, id)
      const entity = base(`highered.${id}.${defined ? 'csv' : 'logical'}`, defined?.title ?? id.replaceAll('_', ' '), defined ? 'HigherEd data dictionary entity' : 'Not in the HigherEd data dictionary (coverage gap)', defined ? 'import' : 'logical', defined ? 'complete' : 'not-recorded')
      entity.schemaOwner = defined ? '@highered/customer-onboarding' : null
      publicMetadataText(how.owner); entity.steward = publicMetadataText(defined?.owner ?? how.owner); entity.supply = how.kind; entity.sourceSystem = publicMetadataText(how.source)
      if (defined) { entity.privacy = defined.privacy; entity.evidence.push(dictionaryEvidence(id)) }
      entity.evidence.push(evidence(PMO_ENTITY_SOURCES.supply, supplySyntax, entry(supply, id), 'supply', `ENTITY_SUPPLY.${id}`))
      entity.evidence.push(evidence(PMO_ENTITY_SOURCES.supply, supplySyntax, supplySyntax.declaration('SOURCES'), 'sourceSystems', 'SOURCES'))
      entity.evidence.push(evidence(PMO_ENTITY_SOURCES.supply, supplySyntax, needs, 'needs', 'BETA_UNIT_NEEDS'))
      entity.evidence.push(evidence(PMO_ENTITY_SOURCES.registry, registrySyntax, modules, 'registry', 'GW_MCP_DOMAIN_MODULES'))
      const units = Object.entries(needs.value).filter(([, ids]) => ids.includes(id)).map(([unit]) => unit).sort()
      for (const unit of units) {
        const namespace = unit.split('.')[1], module = modules.value.find(item => item.apiNamespace === namespace)
        if (!module) metadata.coverage.unresolved++
        report.mappings.push({ entityId: entity.id, unit, module: module?.id ?? null, package: module?.packageName ?? null, workspace: module?.workspaceId ?? null, schemaOwner: entity.schemaOwner, steward: entity.steward, evidence: ['needs', 'registry'] })
        if (module) { entity.consumers.push(publicMetadataText(module.id)); entity.workspaces.push(publicMetadataText(module.workspaceId)) }
      }
      entity.consumers = sorted(entity.consumers); entity.workspaces = sorted(entity.workspaces)
      if (definition) {
        if (Object.keys(definition).some(key => !['wave', 'key', 'via', 'title', 'columns'].includes(key)) || definition.via !== 'csv' || !Number.isInteger(definition.wave) || !Array.isArray(definition.key)) throw Error('Unsupported template metadata')
        entity.evidence.push(evidence(PMO_ENTITY_SOURCES.templates, template, node, 'template', `ENTITIES.${id}`))
        const columnsNode = entry(node, 'columns')
        if (definition.columns.length !== defined.attributes.length || defined.attributes.some(attribute => !definition.columns.some(column => column.id === attribute.name))) throw Error('Dictionary and import template differ')
        for (const [index, column] of definition.columns.entries()) {
          if (Object.keys(column).some(key => !['id', 'type', 'required', 'min', 'oneOf'].includes(key)) || !['string', 'date', 'number', 'email'].includes(column.type) || typeof column.required !== 'boolean') throw Error('Unsupported column metadata')
          const evId = `field.${column.id}`
          entity.evidence.push(evidence(PMO_ENTITY_SOURCES.templates, template, columnsNode.derived ? columnsNode : columnsNode.entries[index], evId, `ENTITIES.${id}.columns.${column.id}`))
          const refs = ['dictionary', evId, 'template']
          if (columnsNode.derived) {
            const catIndex = catalog.value.findIndex(field => field.id === column.id)
            const catId = `catalog.${column.id}`
            entity.evidence.push(evidence(PMO_ENTITY_SOURCES.catalog, cat, catalog.entries[catIndex], catId, `CATALOG_IMPORT_FIELDS.${column.id}`)); refs.push(catId)
          }
          const constraints = []
          if (column.min !== undefined) { if (!Number.isFinite(column.min)) throw Error('Unsupported constraint'); constraints.push(`min: ${column.min}`) }
          if (column.oneOf !== undefined) { if (!Array.isArray(column.oneOf)) throw Error('Unsupported constraint'); constraints.push(`oneOf: ${column.oneOf.map(publicMetadataText).join(', ')}`) }
          if (!columnsNode.derived) {
            const limits = columnsNode.entries[index].args?.[3]
            const enumNode = limits?.entries?.find(item => item.key === 'oneOf')
            const enumName = enumNode && template.tokens[enumNode.start + 2]?.raw
            if (enumName && template.declarations.has(enumName)) {
              const enumId = `constraint.${enumName}`
              if (!entity.evidence.some(ev => ev.id === enumId)) entity.evidence.push(evidence(PMO_ENTITY_SOURCES.templates, template, template.declaration(enumName), enumId, enumName))
              refs.push(enumId)
            }
          }
          const attribute = defined.attributes.find(item => item.name === column.id)
          entity.fields.push({ id: publicMetadataText(column.id), name: column.id, type: publicMetadataText(attribute.type), required: attribute.cardinality === 'one', nullable: null, constraints: constraints.map(publicMetadataText), key: defined.businessKeys.includes(column.id), privacy: attribute.privacy, evidence: refs })
        }
        // Template references are kept as a reference only; the edges are the dictionary's relationships.
        for (const ref of references.value[id] ?? []) if (Object.keys(ref).some(key => !['column', 'entity', 'targetColumn'].includes(key))) throw Error('Unsupported reference metadata')
        if (references.value[id]?.length) entity.evidence.push(evidence(PMO_ENTITY_SOURCES.templates, template, entry(references, id), 'references', `REFERENCES.${id}`))
        for (const relationship of defined.relationships) {
          const [key] = relationship.keys
          entity.relationships.push({ id: `relationship.${relationship.name}`, target: `highered.${relationship.to}.csv`, field: key.attribute, targetField: key.targetAttribute, cardinality: 'many-to-one', evidence: ['dictionary'] })
        }
        if (entity.evidence.length > PMO_ENTITY_BOUNDS.evidence) {
          // The upstream limit is per entity. Real containing template
          // declarations are valid ranges; never fabricate field-specific lines.
          entity.evidence = entity.evidence.filter(ev => !ev.id.startsWith('field.'))
          entity.fields.forEach(field => { field.evidence = ['dictionary', 'template', ...field.evidence.filter(ref => ref.startsWith('catalog.') || ref.startsWith('constraint.'))] })
        }
      }
      metadata.entities.push(entity)
    }
    for (const [unit, ids] of Object.entries(needs.value)) {
      if (!/^highered\.[\w-]+\.[\w-]+$/.test(unit) || !Array.isArray(ids) || ids.some(id => !(id in supply.value))) throw Error('Unresolved logical entity')
    }
    for (const id of Object.keys(templates.value)) if (!(id in supply.value)) throw Error('Missing import supply')
    for (const id of Object.keys(references.value)) if (!(id in templates.value)) throw Error('Unresolved reference entity')

    // Reviewed auxiliary evidence is explicitly NOT an entity field schema.
    for (const [key, symbol, name] of [['lifecycle', 'STUDENT_LIFECYCLE_STATES', 'Student lifecycle'], ['designs', 'MODULE_DESIGN_VERSION', 'Module design capabilities']]) {
      const path = PMO_ENTITY_SOURCES[key], syntax = metadataSyntax(sources[path]), node = syntax.declaration(symbol)
      const entity = base(`highered.${key}.logical`, name, 'Scoped non-field declaration', 'logical', 'not-recorded')
      entity.evidence.push(evidence(path, syntax, node, 'declaration', symbol)); metadata.entities.push(entity)
      report.sources.find(item => item.path === path).status = 'scoped-non-field'
    }
    // Object member NAMES only. Expressions, nested shapes and spreads are not
    // evaluated; dynamic/conditional values cannot certify a complete demo type.
    const demoPath = PMO_ENTITY_SOURCES.demo, demoSyntax = metadataSyntax(sources[demoPath])
    const t = demoSyntax.tokens
    const start = t.findIndex((token, i) => token.raw === 'students' && t[i + 1]?.raw === '.' && t[i + 2]?.raw === 'push' && t[i + 3]?.raw === '(' && t[i + 4]?.raw === '{')
    if (start < 0) throw Error('Demo declaration not recorded')
    const demo = base('highered.students.demo', 'Students', 'Synthetic student object member names only', 'demo', 'partial')
    demo.schemaOwner = '@highered/synthetic-data'
    let nesting = 1, end = start + 5, memberStart = true
    const names = []
    for (; end < t.length && nesting; end++) {
      const raw = t[end].raw
      if (nesting === 1 && memberStart && raw !== '}') { if (!/^[A-Za-z_$][\w$]*$/.test(raw)) throw Error('Unsupported demo member'); names.push({ name: raw, index: end }); memberStart = false }
      if (['{', '[', '('].includes(raw)) nesting++
      if (['}', ']', ')'].includes(raw)) nesting--
      if (nesting === 1 && raw === ',') memberStart = true
    }
    if (nesting || t[end]?.raw !== ')') throw Error('Partial demo declaration')
    demo.evidence.push(evidence(demoPath, demoSyntax, { start: start + 4, end: end - 1 }, 'shape', 'generatePeople.students.push'))
    for (const { name } of names) demo.fields.push({ id: name, name, type: null, required: null, nullable: null, constraints: [], key: null, privacy: 'unknown', evidence: ['shape'] })
    metadata.entities.push(demo)
    report.sources.find(item => item.path === demoPath).status = 'partial-member-names'
    metadata.coverage.unsupported = 1
    report.errors.push('Synthetic nested and expression-derived field schemas unsupported; production schema not inspected')
    metadata.physical = dictionary.entities.flatMap(entity => entity.physical ?? [])
    metadata.security = dictionary.entities.flatMap(entity => entity.security ? [entity.security] : [])
    validateProducedMetadata(metadata)
    return { metadata: plain(metadata), report: plain(report) }
  } catch (error) {
    const truncated = /limit/i.test(error.message)
    const metadata = unknown(); metadata.coverage.truncated = truncated
    report.sources.forEach(source => { source.status = 'unknown' })
    report.mappings = []; report.errors = [truncated ? 'Public source limit exceeded; field coverage unknown' : 'Public declaration extraction unsupported or invalid; field coverage unknown']
    return { metadata, report }
  }
}

const DICTIONARY_PRIVACY = ['public-metadata', 'sensitive-schema']
const DICTIONARY_NAME = /^[a-z][a-z0-9_-]{0,63}$/
/** The generated dictionary projection (dictionary-metadata.js), read as data with a closed shape: never run. */
export const readDictionaryMetadata = text => {
  const closed = (value, keys) => { if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !keys.includes(key))) throw Error('Unsupported dictionary metadata') }
  const name = value => { if (typeof value !== 'string' || !DICTIONARY_NAME.test(value)) throw Error('Unsupported dictionary metadata'); return value }
  const parsed = JSON.parse(text)
  closed(parsed, ['version', 'entities'])
  if (![1, 2].includes(parsed.version) || !Array.isArray(parsed.entities) || parsed.entities.length > PMO_ENTITY_BOUNDS.entities) throw Error('Unsupported dictionary metadata')
  for (const entity of parsed.entities) {
    closed(entity, ['id', 'title', 'owner', 'module', 'workspace', 'privacy', 'businessKeys', 'attributes', 'relationships', ...(parsed.version === 2 ? ['physical', 'security'] : [])])
    name(entity.id); name(entity.module); name(entity.workspace); publicMetadataText(entity.title); publicMetadataText(entity.owner)
    if (!DICTIONARY_PRIVACY.includes(entity.privacy) || !Array.isArray(entity.businessKeys) || !Array.isArray(entity.attributes) || !Array.isArray(entity.relationships) || entity.attributes.length > PMO_ENTITY_BOUNDS.fields) throw Error('Unsupported dictionary metadata')
    for (const attribute of entity.attributes) {
      closed(attribute, ['name', 'type', 'cardinality', 'classification', 'privacy', 'protection'])
      name(attribute.name); name(attribute.type); name(attribute.classification); name(attribute.protection)
      if (!['one', 'optional'].includes(attribute.cardinality) || !DICTIONARY_PRIVACY.includes(attribute.privacy)) throw Error('Unsupported dictionary metadata')
    }
    entity.businessKeys.forEach(key => { if (!entity.attributes.some(attribute => attribute.name === name(key))) throw Error('Unsupported dictionary metadata') })
    for (const relationship of entity.relationships) {
      closed(relationship, ['name', 'to', 'cardinality', 'keys'])
      name(relationship.name); name(relationship.to)
      if (!['one', 'optional'].includes(relationship.cardinality) || !Array.isArray(relationship.keys) || relationship.keys.length !== 1) throw Error('Unsupported dictionary metadata')
      closed(relationship.keys[0], ['attribute', 'targetAttribute'])
      const target = parsed.entities.find(item => item.id === relationship.to)
      if (!entity.attributes.some(attribute => attribute.name === relationship.keys[0].attribute) || !target?.attributes.some(attribute => attribute.name === relationship.keys[0].targetAttribute)) throw Error('Unresolved dictionary relationship')
    }
  }
  if (parsed.version === 2) validateDictionaryPhysical(parsed.entities)
  if (new Set(parsed.entities.map(entity => entity.id)).size !== parsed.entities.length) throw Error('Unsupported dictionary metadata')
  return parsed
}

/** Host dictionary boundary: accept only the generated public storage/security projection.
 * The PMO reader independently validates the upstream v2 contract and provenance.
 */
const validateDictionaryPhysical = entities => {
  const fail = () => { throw Error('Unsupported dictionary physical metadata') }
  const shape = (value, keys) => { if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== keys.length || keys.some(key => !Object.hasOwn(value, key))) fail() }
  const list = (value, check, max = 200) => { if (!Array.isArray(value) || value.length > max) fail(); value.forEach(check) }
  const identifier = value => { publicMetadataText(value); if (!/^[A-Za-z_][A-Za-z0-9_.-]{0,119}$/.test(value)) fail() }
  const office = value => { if (value !== null) { publicMetadataText(value); if (!/^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,119}$/u.test(value)) fail() } }
  const boolean = value => { if (value !== null && typeof value !== 'boolean') fail() }
  const unique = values => { if (new Set(values).size !== values.length) fail() }
  const evidence = value => { if (JSON.stringify(value) !== '["dictionary"]') fail() }
  const bindings = []
  for (const entity of entities) {
    const entityId = `highered.${entity.id}.csv`, fields = entity.attributes.map(attribute => attribute.name)
    list(entity.physical, binding => {
      shape(binding, ['id', 'entityId', 'kind', 'name', 'namespace', 'dialect', 'csv', 'columns', 'primaryKey', 'foreignKeys', 'evidence'])
      identifier(binding.id); identifier(binding.name); if (binding.entityId !== entityId) fail()
      if (binding.namespace !== null) identifier(binding.namespace)
      if (binding.kind === 'table') { if (binding.dialect !== 'postgresql' || binding.csv !== null) fail() }
      else if (binding.kind === 'csv') {
        if (binding.namespace !== null || binding.dialect !== 'csv') fail()
        shape(binding.csv, ['delimiter', 'quote', 'encoding', 'header', 'lineEnding'])
        if (![',', ';', '\t', '|'].includes(binding.csv.delimiter) || !['"', "'"].includes(binding.csv.quote) || binding.csv.encoding !== 'UTF-8' || typeof binding.csv.header !== 'boolean' || !['LF', 'CRLF'].includes(binding.csv.lineEnding)) fail()
        if (binding.primaryKey.length || binding.foreignKeys.length) fail()
      } else fail()
      list(binding.columns, column => {
        shape(column, ['name', 'fieldId', 'type', 'position', 'nullable']); identifier(column.name)
        if (column.fieldId !== null && !fields.includes(column.fieldId)) fail()
        if (column.type !== null) { publicMetadataText(column.type); if (!/^[A-Za-z][A-Za-z0-9_ .]*(?:\(\d+(?:,\s*\d+)?\))?(?:\[\])?$/.test(column.type)) fail() }
        if (!Number.isInteger(column.position) || column.position < 1 || column.position > 200) fail()
        boolean(column.nullable)
      })
      const columns = binding.columns.map(column => column.name)
      unique(columns); unique(binding.columns.map(column => column.position))
      list(binding.primaryKey, name => { identifier(name); if (!columns.includes(name)) fail() }); unique(binding.primaryKey)
      list(binding.foreignKeys, key => {
        shape(key, ['id', 'columns', 'target', 'targetColumns']); identifier(key.id); identifier(key.target)
        list(key.columns, name => { identifier(name); if (!columns.includes(name)) fail() }); unique(key.columns)
        list(key.targetColumns, identifier); unique(key.targetColumns)
        if (!key.columns.length || key.columns.length !== key.targetColumns.length) fail()
      }, 100)
      unique(binding.foreignKeys.map(key => key.id)); evidence(binding.evidence); bindings.push(binding)
    }, 20)
    const entry = entity.security
    shape(entry, ['entityId', 'owner', 'steward', 'custodian', 'atRestRequired', 'fields', 'evidence'])
    if (entry.entityId !== entityId) fail()
    for (const key of ['owner', 'steward', 'custodian']) office(entry[key])
    boolean(entry.atRestRequired); evidence(entry.evidence)
    list(entry.fields, field => {
      shape(field, ['fieldId', 'protection', 'masked', 'owner'])
      if (!fields.includes(field.fieldId) || !['none', 'mask', 'encrypt', 'hash', 'unknown'].includes(field.protection)) fail()
      boolean(field.masked); office(field.owner)
    }, 100)
    unique(entry.fields.map(field => field.fieldId))
  }
  unique(bindings.map(binding => binding.id))
  for (const binding of bindings) for (const key of binding.foreignKeys) {
    const target = bindings.find(item => item.id === key.target)
    if (target?.kind !== 'table' || key.targetColumns.some(name => !target.columns.some(column => column.name === name))) fail()
  }
}

/** Host invariants complement (do not replace) upstream closed-schema validation. */
export const validateProducedMetadata = metadata => {
  if (metadata.entities.length > PMO_ENTITY_BOUNDS.entities || Buffer.byteLength(JSON.stringify(metadata)) > PMO_ENTITY_BOUNDS.fileBytes) throw Error('Metadata limit')
  const ids = new Set()
  for (const entity of metadata.entities) {
    if (ids.has(entity.id)) throw Error('Conflicting variant'); ids.add(entity.id)
    publicMetadataText(entity.id); publicMetadataText(entity.name)
    if (entity.fields.length > PMO_ENTITY_BOUNDS.fields || entity.evidence.length > PMO_ENTITY_BOUNDS.evidence || new Set(entity.fields.map(field => field.id)).size !== entity.fields.length) throw Error('Conflicting or bounded fields')
    for (const ev of entity.evidence) if (!Object.values(PMO_ENTITY_SOURCES).includes(ev.path) || !/^[a-f0-9]{64}$/.test(ev.sha256) || (ev.revision !== null && !/^[a-f0-9]{40}$/.test(ev.revision))) throw Error('Invalid provenance')
    for (const rel of entity.relationships) {
      const target = metadata.entities.find(item => item.id === rel.target)
      if (!entity.fields.some(field => field.id === rel.field) || !target?.fields.some(field => field.id === rel.targetField)) throw Error('Unresolved reference endpoint')
    }
  }
  return metadata
}