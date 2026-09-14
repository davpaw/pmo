import { runDegreeAuditFixturePack, runDegreeAuditFixturePacks } from './degree-audit-fixtures.js'

const id = process.argv[2]
const results = id ? [runDegreeAuditFixturePack(id)] : runDegreeAuditFixturePacks()
process.stdout.write(`${JSON.stringify(results, null, 2)}\n`)
process.exitCode = results.every((result) => result.passed) ? 0 : 1
