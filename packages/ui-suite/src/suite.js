import { loadSuiteModules } from '#module-source'

/**
 * The role switcher lists roles in manifest `order`. Each module still runs alone.
 *
 * The list is not written here. Each module is declared in a manifest (`ui-*\/module.json`, or `manifests/*.json`
 * in this package until its own package takes over; see module-manifest.js), so adding a module is one new
 * package with a manifest and nothing in this file changes. `#module-source` is Node's file scan in tests and
 * servers and the build's `virtual:suite-modules` in the browser (package.json "imports").
 */
export const suiteModules = await loadSuiteModules()
