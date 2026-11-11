// Check a GW MCP registry export against the API management contract (step 3.8.1).
//
//   node scripts/validate-gw-mcp-api-management.mjs [--profile full|lifecycle] [registry-export.json]
// Lifecycle requires a real export file and checks API metadata only; full remains the default.
//
// With no file it checks the contract's own sample export, which proves the contract is consistent. With a file it
// reports every missing and extra item and exits 1 on any problem. A GW MCP step (3.8.2 to 3.8.6) is complete here
// when its pull request is merged in the GW MCP repository and this check passes against that repository's export.
import fs from 'node:fs'
import path from 'node:path'
import { GW_MCP_API_MANAGEMENT_SAMPLE_EXPORT, GW_MCP_API_MANAGEMENT_VERSION, checkRegistryConformance } from '../src/contracts/gw-mcp-api-management.js'

const args = process.argv.slice(2)
let profile = 'full'
let file
let selected = false
for (let index = 0; index < args.length; index++) {
  const arg = args[index]
  if (arg === '--profile' && !selected) { profile = args[++index]; selected = true }
  else if (!arg.startsWith('-') && !file) file = arg
  else { console.error('Usage: validate-gw-mcp-api-management.mjs [--profile full|lifecycle] [registry-export.json]'); process.exit(2) }
}
if (!['full', 'lifecycle'].includes(profile) || (profile === 'lifecycle' && !file)) {
  console.error('Choose full or lifecycle; lifecycle requires an actual registry export file.'); process.exit(2)
}
let registryExport = GW_MCP_API_MANAGEMENT_SAMPLE_EXPORT
if (file) {
  try {
    registryExport = JSON.parse(fs.readFileSync(path.resolve(file), 'utf8'))
  } catch (error) {
    console.error(`The export could not be read as JSON (${error.message}).`)
    process.exit(2)
  }
}
const report = checkRegistryConformance(registryExport, { profile })
const show = (label, items) => { for (const item of items) console.log(`${label}  ${item}`) }
show('error  ', report.errors)
show('missing', report.missing)
show('extra  ', report.extra)
console.log(`${report.ok ? 'ok' : 'FAIL'} [profile=${report.profile}]: ${file ? path.basename(file) : 'the contract sample export'} against ${GW_MCP_API_MANAGEMENT_VERSION}: ${report.errors.length} errors, ${report.missing.length} missing, ${report.extra.length} extra.`)
process.exit(report.ok ? 0 : 1)
