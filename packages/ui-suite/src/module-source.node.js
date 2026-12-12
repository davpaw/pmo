import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { modulesFromManifests } from './module-manifest.js'

/**
 * Where the suite finds its modules under Node: tests, servers and the build. The browser gets the same answer from
 * module-source.vite.js, which package.json "imports" selects. Both export loadSuiteModules().
 */

const PACKAGES = fileURLToPath(new URL('../../', import.meta.url))
const SUITE_MANIFESTS = fileURLToPath(new URL('../manifests/', import.meta.url))

/** Every manifest file: `ui-*\/module.json` in each package, then the suite's own `manifests/*.json`. */
export const scanManifestFiles = ({ packagesDir = PACKAGES, suiteDir = SUITE_MANIFESTS } = {}) => {
  const files = []
  const read = (path, source) => {
    try { files.push({ source, path, json: JSON.parse(readFileSync(path, 'utf8')) }) } catch (error) { files.push({ source, path, error: error.message }) }
  }
  for (const name of readdirSync(packagesDir).filter((entry) => /^ui-[a-z0-9-]+$/.test(entry)).sort()) {
    const path = join(packagesDir, name, 'module.json')
    if (existsSync(path)) read(path, `packages/${name}/module.json`)
  }
  if (existsSync(suiteDir)) for (const name of readdirSync(suiteDir).filter((entry) => entry.endsWith('.json')).sort()) read(join(suiteDir, name), `packages/ui-suite/manifests/${name}`)
  return files
}

/** Import a package by name. This file is the one place the isolation guard lets the suite do that. */
export const importPackage = (name) => import(name)

export const loadSuiteModules = (options) => modulesFromManifests(scanManifestFiles(options), importPackage)
