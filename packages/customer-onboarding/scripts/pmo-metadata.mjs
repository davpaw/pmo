import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { readPmoEntitySources, producePmoEntityMetadata } from '../src/pmo-metadata.js'
import { producePmoPersistenceMetadata } from '../src/pmo-persistence.js'
import { PMO_PERSISTENCE_SOURCES } from '../../../src/contracts/pmo-entities.js'
import { entityEnrichmentDeclarations } from '../src/entity-enrichments.js'
import { dictionaryMetadataText, DICTIONARY_METADATA_PATH } from '../src/dictionary-metadata.js'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const mode = process.argv[2] ?? 'check'
// The dictionary projection is generated from code here, never by the producer, which only reads it as data.
if (mode === 'dictionary') { process.stdout.write(dictionaryMetadataText()); process.exit(0) }
// Artifacts use content identities and null revision: reproducible across commits.
// Runtime callers may pass exact matching source revisions separately.
const { sources } = readPmoEntitySources(root)
const result = producePmoEntityMetadata({ sources })
if (result.metadata.entities.length === 0) throw Error(result.report.errors[0])
// Persistence provenance (6.1.52): a second finite source list, bound to exactly this metadata.
const persistenceSources = readPmoEntitySources(root, Object.values(PMO_PERSISTENCE_SOURCES)).sources
const persisted = producePmoPersistenceMetadata({ sources: { ...sources, ...persistenceSources }, metadata: result.metadata })
if (!persisted.persistence) throw Error(persisted.report.errors[0])
const sha = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
// The persistence lock is semantic: line ranges, content hashes, revisions and the metadata binding are left out, so an
// unrelated edit to a busy platform-server file does not fail this check, while any change to a reviewed fact does (and an
// unreviewed change to a reviewed declaration makes the producer fail closed above). Exact hashes are verified at scan time.
const facts = value => JSON.parse(JSON.stringify(value, (key, item) => ['line', 'endLine', 'sha256', 'revision', 'metadataIdentity'].includes(key) ? undefined : item))
const lock = () => ({ version: 1, metadataSha256: sha(result.metadata), entities: result.metadata.entities.length, sources: result.report.sources,
  persistence: { version: persisted.persistence.version, factsSha256: sha(facts(persisted.persistence)), variants: persisted.report.variants, dependencies: persisted.persistence.dependencies.length, sources: facts(persisted.report.sources) } })
if (mode === 'print') console.log(JSON.stringify(result.metadata, null, 2))
else if (mode === 'report') console.log(JSON.stringify(result.report, null, 2))
else if (mode === 'persistence') console.log(JSON.stringify(persisted.persistence, null, 2))
else if (mode === 'persistence-report') console.log(JSON.stringify(persisted.report, null, 2))
else if (mode === 'declarations') console.log(JSON.stringify(entityEnrichmentDeclarations(result.metadata), null, 2))
else if (mode === 'check') {
  if (readFileSync(new URL(`../../../${DICTIONARY_METADATA_PATH}`, import.meta.url), 'utf8') !== dictionaryMetadataText()) throw Error('The data dictionary changed; regenerate metadata/delivered-dictionary.json with `node scripts/pmo-metadata.mjs dictionary` and review it')
  const actual = JSON.parse(readFileSync(new URL('../metadata/source-lock.json', import.meta.url), 'utf8'))
  const { persistence, ...entities } = lock()
  if (JSON.stringify({ ...actual, persistence: undefined }) !== JSON.stringify({ ...entities, persistence: undefined })) throw Error('Public metadata drift; review source hashes and schema descriptors before updating source-lock.json')
  if (JSON.stringify(actual.persistence) !== JSON.stringify(persistence)) throw Error('Persistence provenance drift; review the storage, serializer and dictionary changes before updating source-lock.json')
  console.log('Public metadata and persistence source hashes, schemas, references and mappings match reviewed artifacts')
} else if (mode === 'lock') console.log(JSON.stringify(lock(), null, 2))
else throw Error('Use check, print, report, persistence, persistence-report, declarations, dictionary or lock')