import { readFileSync, realpathSync } from 'node:fs'
import { basename, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const PREFIX = '\0pmo-public-plan:'
const PUBLIC_DATA = /^data\/(?:plan|catalog\.generated|guardrails|project|archive\/[^/]+)\.json$/
const loader = fileURLToPath(new URL('../load-plan-data.js', import.meta.url))
/** Production-only: keep the existing public imports, serve their bytes as hashed JSON assets. */
export function pmoPlanAssetsPlugin({ root }) {
  const boundary = realpathSync(resolve(root)), files = new Map()
  return {
    name: 'pmo-public-plan-assets', apply: 'build', enforce: 'pre',
    async resolveId(source, importer) {
      if (!importer || !source.endsWith('.json')) return null
      const resolved = await this.resolve(source, importer, { skipSelf: true })
      if (!resolved || resolved.external) return null
      let file
      try { file = realpathSync(resolved.id) } catch { return null }
      const path = relative(boundary, file).split(sep).join('/')
      if (!PUBLIC_DATA.test(path)) return null
      const id = `${PREFIX}${encodeURIComponent(file)}.js`
      files.set(id, file)
      return id
    },
    load(id) {
      const path = files.get(id)
      if (!path) return null
      this.addWatchFile(path)
      // Parse before publishing, so invalid source JSON fails the build too.
      const source = JSON.stringify(JSON.parse(readFileSync(path, 'utf8')))
      const reference = this.emitFile({ type: 'asset', name: basename(path), source })
      return `import {loadPlanData} from ${JSON.stringify(loader)};export default await loadPlanData(import.meta.ROLLUP_FILE_URL_${reference});`
    },
  }
}
