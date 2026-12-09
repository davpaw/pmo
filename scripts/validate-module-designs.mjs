import { readdir, readFile, access } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import { MODULE_DESIGNS, gapPlanErrors, validateModuleDesigns } from '../src/contracts/module-designs.js'
import { validateFrontDoorPolicies } from '../src/contracts/front-door-policies.js'
import { validateAcademicPolicies } from '../src/contracts/academic-policies.js'
import { validateCompliancePolicies } from '../src/contracts/compliance-policies.js'
import { WIDGET_REGISTRY } from '../packages/student-portal/src/constants.js'

const root = fileURLToPath(new URL('..', import.meta.url))
const exists = (path) => access(path).then(() => true, () => false)

const srcFiles = await readdir(join(root, 'src'))
const knownStudios = srcFiles.filter((name) => name.endsWith('-studio.js')).map((name) => name.replace(/\.js$/, ''))
const packageDirs = (await readdir(join(root, 'packages'), { withFileTypes: true })).filter((entry) => entry.isDirectory())
const knownPilots = packageDirs.map((entry) => entry.name).filter((name) => name.startsWith('ui-'))

const planSteps = new Map()
const collectSteps = (node) => {
  if (Array.isArray(node)) node.forEach(collectSteps)
  else if (node && typeof node === 'object') {
    if (/^\d+\.\d+\.\d+$/.test(node.id || '') && node.status) planSteps.set(node.id, node.status)
    Object.values(node).forEach(collectSteps)
  }
}
collectSteps(JSON.parse(await readFile(join(root, 'packages', 'pmo', 'data', 'plan.json'), 'utf8')))

const errors = [...gapPlanErrors({ steps: planSteps }), ...validateFrontDoorPolicies(), ...validateAcademicPolicies(), ...validateCompliancePolicies(), ...validateModuleDesigns({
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
  // A package can export more than one create...Service (a recruiting cohort builder next to the recruiting service, a dining service next to a food-plans one); the card's service is the one that has its methods.
  const factories = Object.values(await import(entry)).filter((value) => typeof value === 'function' && /^create.*Service$/.test(value.name))
  if (!factories.length) { errors.push(`${card.moduleId}: package exports no create...Service function`); continue }
  const missingOf = (service) => card.service.methods.filter((method) => typeof service[method] !== 'function')
  const best = factories.map((factory) => missingOf(factory())).reduce((fewest, missing) => (missing.length < fewest.length ? missing : fewest))
  for (const method of best) errors.push(`${card.moduleId}: service has no ${method}()`)
}

if (errors.length) throw new Error(`Module design validation failed:\n- ${errors.join('\n- ')}`)
const designed = MODULE_DESIGNS.filter((card) => card.depth === 'designed').length
const open = (card) => ({ planned: card.gapRecords.filter((gap) => gap.step !== undefined), outOfScope: card.gapRecords.filter((gap) => gap.outOfScope !== undefined) })
console.log('Open gaps by module (planned / out of scope):')
for (const card of MODULE_DESIGNS) {
  const { planned, outOfScope } = open(card)
  console.log(`  ${card.moduleId.padEnd(20)} ${planned.length} / ${outOfScope.length}${planned.length ? `   planned: ${planned.map((gap) => gap.step).join(', ')}` : ''}`)
}
console.log(`Module designs validate ${MODULE_DESIGNS.length} modules (${designed} designed, ${MODULE_DESIGNS.length - designed} outlined).`)
