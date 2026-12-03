/**
 * Persistence provenance for the delivered entities (step 6.1.52): the persistence extension version 1 document that
 * upstream PMO 4.2.8 reads beside entity metadata v1, produced from finite public sources read as syntax only.
 *
 * What it says, per delivered CSV entity (`highered.<id>.csv`), as separate layers that never vouch for each other:
 *   logical       the data dictionary entity (complete)
 *   import        the CSV import template (complete for that template, not for any other system)
 *   payload       the published rows, serialized as one JSON document per entity under `dataset-<entity>-v1` (partial)
 *   physical-ddl  the platform_kv table that stores those documents (partial: its columns hold no entity field)
 *
 * What it does not say: anything about a deployed database, a customer's schema, a Person entity (HigherEd has none;
 * students and staff are separate entities) or entities that are not in the dictionary. Those stay unknown and are
 * listed in the report's `gaps`. It reads no database, runtime path, store key, setting or value, and runs no source.
 * Any unreviewed change to the reviewed declarations makes the whole document unknown, never partially true.
 */
import { createHash } from 'node:crypto'
import { PMO_ENTITY_SOURCES, PMO_PERSISTENCE_SOURCES, PMO_PERSISTENCE_FORMAT, PMO_PERSISTENCE_LIMITS, PMO_PERSISTENCE_UPSTREAM, publicMetadataText, validatePmoPersistence } from '../../../src/contracts/pmo-entities.js'
import { metadataSyntax, tokenizeMetadata } from './metadata-syntax.js'
import { readDictionaryMetadata } from './pmo-metadata.js'

const hash = value => createHash('sha256').update(value).digest('hex')
/** The identity upstream binds the document to: SHA-256 of the entity metadata's JSON (entity-scan.js contentIdentity). */
export const pmoMetadataIdentity = metadata => hash(JSON.stringify(metadata))

/** The gaps the document cannot close. Fixed text: no source or input text reaches it. */
export const PERSISTENCE_GAPS = Object.freeze([
  'No Person entity exists: students and staff are separate dictionary entities, so Person persistence is unknown.',
  'Deployment is unverified: no database was read, and which store a deployment selects is configuration.',
  'Entities outside the data dictionary have no persistence description; their persistence is unknown.',
  'Customer schemas, exports and student information systems are not described; nothing here proves a field absent there.',
])

const MIGRATION_SQL = /^CREATE TABLE IF NOT EXISTS ([a-z_]{1,63}) \(\n((?: {2}[a-z_]{1,63} (?:text|bigint) NOT NULL(?: DEFAULT \d{1,6})?,\n)+) {2}PRIMARY KEY \(([a-z_]{1,63}(?:, [a-z_]{1,63})*)\)\n\)$/

/** The reviewed source facts. Each is an exact token sequence inside a named top-level declaration. */
const REVIEWED = Object.freeze({
  datasetKey: "(entity) => `dataset-${entity.replaceAll('_', '-')}-v1`",
  importer: 'createEnvelopeStore({ storage, keyFor: datasetKey',
  writer: 'storage.setItem(keyFor(collection), JSON.stringify(stamped))',
  selector: "kind: url ? 'postgres' : 'file'",
  protection: 'applyFieldProtection(storage, { env, host, dictionary: dictionary ?? deliveredDictionary() })',
  wiring: 'createImportStore({ storage: storage.records, audit, now })',
})

/** End token of a top-level declaration: brackets balance and the next token starts another top-level statement. */
const extent = (syntax, name) => {
  const start = syntax.declarations.get(name)
  if (start === undefined) throw Error('Declaration not recorded')
  let depth = 0
  for (let i = start; i < syntax.tokens.length; i++) {
    const raw = syntax.tokens[i].raw
    if (['{', '[', '('].includes(raw)) depth++
    if (['}', ']', ')'].includes(raw)) depth--
    if (depth < 0) throw Error('Unbalanced declaration')
    const next = syntax.tokens[i + 1]?.raw
    if (depth === 0 && (next === undefined || ['export', 'const', 'import', 'class', 'function', ';'].includes(next))) return { start: start - 3, end: i }
  }
  throw Error('Partial declaration')
}
/** The single place `expression` occurs inside declaration `name`, as a token range. Absent or repeated fails closed. */
const occurrence = (syntax, name, expression) => {
  const { start, end } = extent(syntax, name), wanted = tokenizeMetadata(expression).map(token => token.raw)
  const found = []
  for (let i = start; i + wanted.length - 1 <= end; i++) if (wanted.every((raw, k) => syntax.tokens[i + k].raw === raw)) found.push({ start: i, end: i + wanted.length - 1 })
  if (found.length !== 1) throw Error('Reviewed persistence declaration changed')
  return found[0]
}

/** `MIGRATIONS = Object.freeze([{ id: '<id>', sql: `CREATE TABLE ...` }, ...])`, read without evaluation. */
const readMigrations = syntax => {
  const { start, end } = extent(syntax, 'MIGRATIONS'), t = syntax.tokens
  let i = start + 3
  const take = raw => { if (t[i]?.raw !== raw) throw Error('Unsupported migration syntax'); i++ }
  take('Object'); take('.'); take('freeze'); take('('); take('[')
  const migrations = []
  while (t[i]?.raw === '{') {
    const begin = i; take('{'); take('id'); take(':')
    const id = /^'([0-9]{4}-[a-z0-9-]{1,60})'$/.exec(t[i]?.raw ?? '')?.[1]; i++
    take(','); take('sql'); take(':')
    const sql = /^`([^`$\\]*)`$/.exec(t[i]?.raw ?? '')?.[1]; i++
    if (t[i]?.raw === ',') i++
    take('}')
    const ddl = sql === undefined ? null : MIGRATION_SQL.exec(sql)
    if (!id || !ddl) throw Error('Unsupported migration syntax')
    const columns = ddl[2].trim().split(',\n').map(line => line.trim().replace(/,$/, '')).map(line => line.split(' ')[0])
    migrations.push({ id, table: ddl[1], columns, primaryKey: ddl[3].split(', '), node: { start: begin, end: i - 1 } })
    if (t[i]?.raw === ',') i++
  }
  take(']'); take(')')
  if (i - 1 !== end || !migrations.length || migrations.length > PMO_PERSISTENCE_LIMITS.migrations) throw Error('Unsupported migration syntax')
  if (new Set(migrations.map(m => m.id)).size !== migrations.length || migrations.some((m, k) => k && m.id <= migrations[k - 1].id)) throw Error('Unordered migrations')
  return migrations
}

const unknown = errors => ({ persistence: null, report: { version: 1, extension: PMO_PERSISTENCE_FORMAT, upstream: PMO_PERSISTENCE_UPSTREAM, production: 'unverified', status: 'unknown', sources: [], variants: 0, gaps: [...PERSISTENCE_GAPS], errors } })

/**
 * Pure producer. `sources` holds the entity sources and the persistence sources by path; `metadata` is the entity v1
 * metadata the document binds to (the producer's own output, or the same metadata after revisions are stamped).
 * Returns `{ persistence, report }`; on any unsupported input `persistence` is null and the report says unknown.
 */
export const producePmoPersistenceMetadata = ({ sources, metadata, revisions = {} }) => {
  try {
    if (!metadata || !Array.isArray(metadata.entities) || metadata.entities.length === 0) throw Error('Entity metadata unknown')
    const paths = Object.values(PMO_PERSISTENCE_SOURCES)
    let total = 0
    for (const path of [...paths, PMO_ENTITY_SOURCES.dictionary, PMO_ENTITY_SOURCES.templates]) {
      if (typeof sources[path] !== 'string') throw Error('Missing public source')
      if (paths.includes(path)) total += Buffer.byteLength(sources[path])
    }
    if (total > PMO_PERSISTENCE_LIMITS.files * PMO_PERSISTENCE_LIMITS.bytes) throw Error('Public source aggregate limit')
    const syntax = Object.fromEntries(Object.entries(PMO_PERSISTENCE_SOURCES).map(([key, path]) => [key, metadataSyntax(sources[path])]))
    const evidence = (key, node, id, symbol) => ({ id, path: PMO_PERSISTENCE_SOURCES[key], ...syntax[key].range(node), symbol, sha256: hash(sources[PMO_PERSISTENCE_SOURCES[key]]), revision: revisions[PMO_PERSISTENCE_SOURCES[key]] ?? null, schemaVersion: null })

    // Reviewed facts. Any difference fails closed.
    const migrations = readMigrations(syntax.ddl)
    const table = migrations[0].table
    if (migrations.some(m => m.table !== table) || !['store', 'key', 'value'].every(column => migrations[0].columns.includes(column)) || migrations[0].primaryKey.join() !== 'store,key') throw Error('Reviewed persistence declaration changed')
    const keyNode = extent(syntax.importer, 'datasetKey')
    if (tokenizeMetadata(REVIEWED.datasetKey).some((token, k) => syntax.importer.tokens[keyNode.start + 3 + k]?.raw !== token.raw) || keyNode.end !== keyNode.start + 3 + tokenizeMetadata(REVIEWED.datasetKey).length - 1) throw Error('Reviewed persistence declaration changed')
    const importer = occurrence(syntax.importer, 'createImportStore', REVIEWED.importer)
    const writer = occurrence(syntax.envelope, 'createEnvelopeStore', REVIEWED.writer)
    if (syntax.envelope.declaration('ENVELOPE_FORMAT').value !== 1) throw Error('Reviewed persistence declaration changed')
    const selector = occurrence(syntax.selector, 'openPlatformStorage', REVIEWED.selector)
    const protection = occurrence(syntax.selector, 'openPlatformStorage', REVIEWED.protection)
    const wiring = occurrence(syntax.wiring, 'createPlatformApi', REVIEWED.wiring)

    const shared = [
      evidence('ddl', migrations[0].node, 'ddl', `MIGRATIONS.${migrations[0].id}`),
      evidence('importer', keyNode, 'dataset-key', 'datasetKey'),
      evidence('importer', importer, 'importer', 'createImportStore'),
      evidence('envelope', writer, 'envelope', 'createEnvelopeStore'),
      evidence('selector', selector, 'selector', 'openPlatformStorage'),
      evidence('selector', protection, 'protection', 'openPlatformStorage.applyFieldProtection'),
      evidence('wiring', wiring, 'wiring', 'createPlatformApi.createImportStore'),
    ]
    const dictionary = readDictionaryMetadata(sources[PMO_ENTITY_SOURCES.dictionary])
    const columnList = migrations[0].columns.join(', ')
    const variants = [], dependencies = []
    for (const entity of metadata.entities) {
      const match = /^highered\.([a-z][a-z0-9_]*)\.csv$/.exec(entity.id)
      if (!match || entity.coverage !== 'complete') continue
      const defined = dictionary.entities.find(item => item.id === match[1])
      const own = id => entity.evidence.find(ev => ev.id === id)
      if (!defined || !own('dictionary') || !own('template')) throw Error('Variant without dictionary and template evidence')
      const key = `dataset-${defined.id.replaceAll('_', '-')}-v1`
      const fields = []
      for (const field of entity.fields) {
        const attribute = defined.attributes.find(item => item.name === field.name)
        if (!attribute) throw Error('Dictionary and metadata differ')
        fields.push({ fieldId: field.id, layer: 'logical', required: attribute.cardinality === 'one', nullable: null, missing: 'unknown', constraints: [], key: field.key, evidence: ['dictionary'] })
        fields.push({ fieldId: field.id, layer: 'import', required: field.required, nullable: null, missing: 'unknown', constraints: field.constraints, key: field.key, evidence: ['template'] })
        fields.push({ fieldId: field.id, layer: 'payload', required: null, nullable: null, missing: 'unknown', constraints: attribute.protection === 'none' ? [] : [`dictionary protection: ${attribute.protection}`], key: field.key, evidence: ['importer', 'dictionary'] })
      }
      const keys = defined.businessKeys
      variants.push({
        entityId: entity.id,
        owner: '@highered/platform-server',
        steward: entity.steward,
        backend: 'key-value',
        resource: publicMetadataText(`${table} records store, key ${key}`),
        layers: [
          { kind: 'logical', coverage: 'complete', evidence: ['dictionary'], limitations: ['The data dictionary entity: a design, not a deployed schema.'] },
          { kind: 'import', coverage: 'complete', evidence: ['template'], limitations: ['The CSV import template. Absence here is absence in this template only, not in a student information system or a customer schema.'] },
          { kind: 'payload', coverage: 'partial', evidence: ['importer', 'dataset-key', 'envelope', 'wiring'], limitations: [
            `Published rows are one serialized JSON document under key ${key} (rows by business key, with an envelope and version history).`,
            'Rows hold the staged import columns; documents written before validation or by another writer were not inspected.',
            'A column the dictionary marks encrypt is sealed inside the value and mask limits what readers are shown; the field is still stored under its name.',
          ] },
          { kind: 'physical-ddl', coverage: 'partial', evidence: ['ddl', 'selector'], limitations: [
            `Table ${table} (${columnList}), primary key (${migrations[0].primaryKey.join(', ')}): entity fields are inside the serialized value column, so these columns prove no field present or absent.`,
            'PostgreSQL is used when a database URL is configured and a file store otherwise; which one a deployment uses is unverified.',
            'One college per database: the table has no tenant column.',
          ] },
        ],
        fields,
        indexes: keys.length ? [{ id: 'business-key', name: 'rows keyed by business key', columns: [...keys], unique: true, layer: 'payload', evidence: ['envelope'] }] : [],
        migrations: migrations.map((m, k) => ({ id: `migration.${m.id}`, order: k + 1, summary: publicMetadataText(`Creates ${m.table} (${m.columns.join(', ')}), primary key (${m.primaryKey.join(', ')})`), evidence: ['ddl'] })),
        serializers: [
          { id: 'envelope', role: 'serializer', symbol: 'createEnvelopeStore', evidence: ['envelope'] },
          { id: 'importer', role: 'writer', symbol: 'createImportStore', evidence: ['importer', 'wiring'] },
          { id: 'selector', role: 'reader', symbol: 'openPlatformStorage', evidence: ['selector', 'protection'] },
        ],
        evidence: [own('dictionary'), own('template'), ...shared].map(ev => structuredClone(ev)),
      })
      // Dictionary relationships are reviewed design edges with dictionary evidence; they are not observed field use.
      for (const rel of entity.relationships) dependencies.push({ id: `${entity.id}:${rel.id}`, from: entity.id, to: rel.target, kind: 'references', basis: 'reviewed', fieldId: rel.targetField, evidence: ['dictionary'] })
    }
    if (!variants.length) throw Error('No delivered entity')
    const persistence = {
      extension: PMO_PERSISTENCE_FORMAT.extension,
      version: PMO_PERSISTENCE_FORMAT.version,
      base: { metadataIdentity: pmoMetadataIdentity(metadata) },
      variants,
      dependencies,
      assessment: {
        rubricVersion: PMO_PERSISTENCE_UPSTREAM.rules,
        confidence: 'medium',
        assumptions: [
          'Edges are the data dictionary relationships (reviewed design), not observed reads or writes.',
          'Consumer modules listed on an entity are review scope; they are not proof that a module reads a field.',
          'Field order, defaults and examples are not described; no row or value was read.',
        ],
        unknowns: [...PERSISTENCE_GAPS],
      },
    }
    const valid = validatePmoPersistence(persistence, metadata)
    return { persistence: valid, report: { version: 1, extension: PMO_PERSISTENCE_FORMAT, upstream: PMO_PERSISTENCE_UPSTREAM, production: 'unverified', status: 'current', sources: paths.map(path => ({ path, sha256: hash(sources[path]), revision: revisions[path] ?? null, schemaVersion: null, status: 'supported' })), variants: variants.length, gaps: [...PERSISTENCE_GAPS], errors: [] } }
  } catch (error) {
    return unknown([/limit/i.test(error?.message ?? '') ? 'Public source limit exceeded; persistence unknown' : 'Persistence declarations unsupported or changed; persistence unknown'])
  }
}
