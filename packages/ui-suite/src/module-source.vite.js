import { modulesFromManifests } from './module-manifest.js'

/**
 * The browser's half of module discovery (module-source.node.js is the Node half; package.json "imports" picks one).
 * It uses Vite's own import.meta.glob, so it works under any Vite config, including the demo launcher's and the
 * browser tests', which replace this package's vite.config.js and could not be relied on to add a plugin.
 *
 * The packages are imported statically (eager), not on demand: the installable shell hashes each chunk before Vite
 * rewrites dynamic imports, so a dynamic import in this app breaks the offline service worker's integrity check.
 *
 * Every `ui-*` package with a src/index.js is matched except the ones listed below, which are not role modules (ui-educator
 * is left out until its platform identity binding exists, 8.81.1) and
 * would otherwise be bundled and run for nothing. module-manifest.test.js fails when a package is neither declared
 * in a manifest nor listed here, so a new package is never silently left out or pulled in.
 */
const manifestFiles = import.meta.glob(['../../ui-*/module.json', '../manifests/*.json'], { eager: true, import: 'default' })
const packageModules = import.meta.glob(['../../ui-*/src/index.js', '!../../ui-kernel/**', '!../../ui-educator/**', '!../../ui-health/**', '!../../ui-workflow/**'], { eager: true })

const sourceOf = (key) => key.replace(/^\.\.\/\.\.\//, 'packages/').replace(/^\.\.\/manifests\//, 'packages/ui-suite/manifests/')
const files = Object.entries(manifestFiles).sort(([a], [b]) => a.localeCompare(b)).map(([key, json]) => ({ source: sourceOf(key), json }))

const loadPackage = (name) => {
  const exports = packageModules[`../../${name.replace('@highered/', '')}/src/index.js`]
  if (!exports) throw new Error(`${name} is not among the packages the build includes; check its src/index.js and the exclusions in module-source.vite.js`)
  return exports
}

export const loadSuiteModules = () => modulesFromManifests(files, loadPackage)
