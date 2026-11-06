// Check a GW MCP registry export against the API management contract (step 3.8.1).
//
//   node scripts/validate-gw-mcp-api-management.mjs [registry-export.json]
//
// With no file it checks the contract's own sample export, which proves the contract is consistent. With a file it
// reports every missing and extra item and exits 1 on any problem. A GW MCP step (3.8.2 to 3.8.6) is complete here
// when its pull request is merged in the GW MCP repository and this check passes against that repository's export.
import fs from 'node:fs'
import path from 'node:path'
import { GW_MCP_API_MANAGEMENT_SAMPLE_EXPORT, GW_MCP_API_MANAGEMENT_VERSION, checkRegistryExport } from '../src/contracts/gw-mcp-api-management.js'

const file = process.argv[2]
let registryExport = GW_MCP_API_MANAGEMENT_SAMPLE_EXPORT
if (file) {
  try {
    registryExport = JSON.parse(fs.readFileSync(path.resolve(file), 'utf8'))
  } catch (error) {
    console.error(`The export could not be read as JSON (${error.message}).`)
    process.exit(2)
  }
}
const report = checkRegistryExport(registryExport)
const show = (label, items) => { for (const item of items) console.log(`${label}  ${item}`) }
show('error  ', report.errors)
show('missing', report.missing)
show('extra  ', report.extra)
console.log(`${report.ok ? 'ok' : 'FAIL'}: ${file ? path.basename(file) : 'the contract sample export'} against ${GW_MCP_API_MANAGEMENT_VERSION}: ${report.errors.length} errors, ${report.missing.length} missing, ${report.extra.length} extra.`)
process.exit(report.ok ? 0 : 1)
