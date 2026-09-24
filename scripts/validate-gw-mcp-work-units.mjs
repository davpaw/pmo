import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { validateGatewayMcpWorkUnits } from '../src/contracts/gw-mcp-work-units.js'

const packagesDirectory = fileURLToPath(new URL('../packages', import.meta.url))
const directories = await readdir(packagesDirectory, { withFileTypes: true })
const packageNames = []
for (const directory of directories.filter((entry) => entry.isDirectory())) {
  try {
    const manifest = JSON.parse(await readFile(join(packagesDirectory, directory.name, 'package.json'), 'utf8'))
    if (manifest.name) packageNames.push(manifest.name)
  } catch {
    // A non-package directory does not belong in workspace classification.
  }
}
const errors = validateGatewayMcpWorkUnits({ packageNames })
if (errors.length) throw new Error(`GW MCP work-unit registry validation failed:\n- ${errors.join('\n- ')}`)
console.log(`GW MCP work-unit registry validates ${packageNames.length} workspace packages.`)
