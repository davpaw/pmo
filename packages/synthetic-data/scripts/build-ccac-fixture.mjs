#!/usr/bin/env node
import { readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'

const directory = process.argv[2]
if (!directory) throw new Error('Usage: node scripts/build-ccac-fixture.mjs CAPTURE_DIRECTORY')
const bytes = await readFile(join(directory, 'catalog-facts.json'))
const manifest = JSON.parse(await readFile(join(directory, 'manifest.json'), 'utf8'))
const hash = createHash('sha256').update(bytes).digest('hex')
if (manifest.artifacts['catalog-facts.json'] !== hash) throw new Error('Fact artifact hash does not match its manifest')
const facts = JSON.parse(bytes)
// Keep public curriculum and source schedule/price facts; real faculty attribution remains in raw capture only.
const fixture = { ...facts, source: { ...facts.source, factsSha256: hash, manifestSha256: createHash('sha256').update(await readFile(join(directory, 'manifest.json'))).digest('hex'), note: 'Public curriculum facts only. Generated identities, seats, enrollments and charges are separate.' }, offerings: facts.offerings.map(({ id, courseId, courseCode, title, timeZone, academicPeriod, scheduleType, scheduleDisclosure, occurrences, errors, price, source }) => ({ id, courseId, courseCode, title, timeZone, academicPeriod, scheduleType, scheduleDisclosure, occurrences, errors, price, source: { url: source.url, sha256: source.sha256 } })) }
await writeFile(new URL('../data/ccac-catalog-facts.json', import.meta.url), `${JSON.stringify(fixture)}\n`)
console.log(`CCAC fixture: ${fixture.courses.length} courses, ${fixture.offerings.length} offerings; source facts hash ${hash}`)
