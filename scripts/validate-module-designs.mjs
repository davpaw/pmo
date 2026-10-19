import { readdir, readFile, access } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { MODULE_DESIGNS, validateModuleDesigns } from '../src/contracts/module-designs.js'
import { validateFrontDoorPolicies } from '../src/contracts/front-door-policies.js'
import { validateAcademicPolicies } from '../src/contracts/academic-policies.js'
import { WIDGET_REGISTRY } from '../packages/student-portal/src/constants.js'

const root = fileURLToPath(new URL('..', import.meta.url))
const exists = (path) => access(path).then(() => true, () => false)

const srcFiles = await readdir(join(root, 'src'))
const knownStudios = srcFiles.filter((name) => name.endsWith('-studio.js')).map((name) => name.replace(/\.js$/, ''))
const packageDirs = (await readdir(join(root, 'packages'), { withFileTypes: true })).filter((entry) => entry.isDirectory())
const knownPilots = packageDirs.map((entry) => entry.name).filter((name) => name.startsWith('pilot-'))

const errors = [...validateFrontDoorPolicies(), ...validateAcademicPolicies(), ...validateModuleDesigns({
  knownWidgets: WIDGET_REGISTRY.map((widget) => widget.id),
  knownStudios,
  knownPilots,
})]

// A designed module's service package must exist and export the methods its card lists.
for (const card of MODULE_DESIGNS.filter((item) => item.depth === 'designed')) {
  const directory = card.service.packageName.replace('@highered/', '')
  const entry = join(root, 'packages', directory, 'src', 'index.js')
  if (!(await exists(entry))) { errors.push(`${card.moduleId}: no service package at packages/${directory}`); continue }
  const manifest = JSON.parse(await readFile(join(root, 'packages', directory, 'package.json'), 'utf8'))
  if (manifest.name !== card.service.packageName) errors.push(`${card.moduleId}: package name ${manifest.name} does not match the card`)
  const factory = Object.values(await import(entry)).find((value) => typeof value === 'function' && /^create.*Service$/.test(value.name))
  if (!factory) { errors.push(`${card.moduleId}: package exports no create...Service function`); continue }
  const service = factory()
  for (const method of card.service.methods) if (typeof service[method] !== 'function') errors.push(`${card.moduleId}: service has no ${method}()`)
}

if (errors.length) throw new Error(`Module design validation failed:\n- ${errors.join('\n- ')}`)
const designed = MODULE_DESIGNS.filter((card) => card.depth === 'designed').length
console.log(`Module designs validate ${MODULE_DESIGNS.length} modules (${designed} designed, ${MODULE_DESIGNS.length - designed} outlined).`)
