import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { readPmoEntitySources, producePmoEntityMetadata } from '../src/pmo-metadata.js'
import { entityEnrichmentDeclarations } from '../src/entity-enrichments.js'

const root = fileURLToPath(new URL('../../../', import.meta.url))
// Artifacts use content identities and null revision: reproducible across commits.
// Runtime callers may pass exact matching source revisions separately.
const { sources } = readPmoEntitySources(root)
const result = producePmoEntityMetadata({ sources })
if (result.metadata.entities.length === 0) throw Error(result.report.errors[0])
const mode = process.argv[2] ?? 'check'
if (mode === 'print') console.log(JSON.stringify(result.metadata, null, 2))
else if (mode === 'report') console.log(JSON.stringify(result.report, null, 2))
else if (mode === 'declarations') console.log(JSON.stringify(entityEnrichmentDeclarations(result.metadata), null, 2))
else if (mode === 'check') {
  const actual = JSON.parse(readFileSync(new URL('../metadata/source-lock.json', import.meta.url), 'utf8'))
  const expected = { version: 1, metadataSha256: createHash('sha256').update(JSON.stringify(result.metadata)).digest('hex'), entities: result.metadata.entities.length, sources: result.report.sources }
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw Error('Public metadata drift; review source hashes and schema descriptors before updating source-lock.json')
  console.log('Public metadata source hashes, schemas, references and mappings match reviewed artifacts')
} else if (mode === 'lock') console.log(JSON.stringify({ version: 1, metadataSha256: createHash('sha256').update(JSON.stringify(result.metadata)).digest('hex'), entities: result.metadata.entities.length, sources: result.report.sources }, null, 2))
else throw Error('Use check, print, report, declarations or lock')