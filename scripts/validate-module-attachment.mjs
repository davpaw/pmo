import { readFile, readdir } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, join, resolve } from 'node:path'
import { modulePackageRegistry } from '../src/portal-data.js'
import { checkAttachments, createModuleShell } from '../src/contracts/module-attachment.js'
import { applyOverlay } from '../src/contracts/module-overlay.js'
import { validateModuleManifest } from '../src/contracts/module-manifest.js'

const root = fileURLToPath(new URL('..', import.meta.url))

/**
 * Check the registry against the real packages: the declared graph is sound, every registered package
 * exists, and each one attaches to the shell, which means its entry point loads, it exports a manifest that
 * satisfies the module contract, and the manifest's scope is the one the registry gives it.
 */
export const checkRegistryAgainstPackages = async (upstream = modulePackageRegistry, { overlay = null, overlayDirectory = root } = {}) => {
  const applied = overlay ? applyOverlay(upstream, overlay) : { registry: upstream, problems: [] }
  const registry = applied.registry
  const replacementEntries = Object.fromEntries((overlay?.replacements || []).map((item) => [item.packageName, resolve(overlayDirectory, item.entry)]))
  const directories = (await readdir(join(root, 'packages'), { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => `@highered/${entry.name}`)
  const problems = [...applied.problems, ...checkAttachments(registry, { knownPackages: new Set([...directories, ...Object.keys(replacementEntries)]) })]
  const mounts = Object.fromEntries(registry.map((item) => [item.packageName, async () => {
    const entry = replacementEntries[item.packageName] || join(root, 'packages', item.packageName.replace('@highered/', ''), 'src', 'index.js')
    const module = await import(pathToFileURL(entry).href)
    const manifest = module.default || Object.values(module).find((value) => value && typeof value === 'object' && value.name)
    if (!manifest) throw new Error('exports no manifest')
    const invalid = validateModuleManifest(manifest, { expectedName: item.packageName })
    if (invalid.length) throw new Error(invalid.join('; '))
    if (manifest.scope !== item.scope) throw new Error(`manifest scope is ${manifest.scope}, registry says ${item.scope}`)
  }]))
  const shell = createModuleShell(registry)
  const snapshot = await shell.attachAll(mounts)
  for (const row of Object.values(snapshot.parents).flat().concat(snapshot.shared)) {
    if (row.state !== 'attached') problems.push(`${row.packageName} is ${row.state}: ${row.reason}`)
  }
  return { problems, snapshot, unregistered: directories.filter((name) => !upstream.some((item) => item.packageName === name)).length }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const overlayAt = process.argv.indexOf('--overlay')
  const overlayPath = overlayAt === -1 ? null : resolve(process.argv[overlayAt + 1])
  const overlay = overlayPath ? JSON.parse(await readFile(overlayPath, 'utf8')) : null
  const { problems, snapshot, unregistered } = await checkRegistryAgainstPackages(modulePackageRegistry, { overlay, overlayDirectory: overlayPath ? dirname(overlayPath) : root })
  const line = (rows) => rows.map((row) => `    ${row.state === 'attached' ? 'ok  ' : 'FAIL'} ${row.packageName}${row.dependsOn.length ? `  (needs ${row.dependsOn.map((name) => name.replace('@highered/', '')).join(', ')})` : ''}`).join('\n')
  console.log(`Shared\n${line(snapshot.shared)}`)
  for (const [parent, rows] of Object.entries(snapshot.parents)) console.log(`${parent[0].toUpperCase()}${parent.slice(1)}\n${line(rows)}`)
  if (problems.length) { console.error(`\n${problems.length} problem(s):\n${problems.map((item) => `  - ${item}`).join('\n')}`); process.exit(1) }
  console.log(`\nModule attachment validates ${Object.values(snapshot.counts).reduce((a, b) => a + b, 0)} registered modules (${unregistered} other packages are not in the registry).`)
}
