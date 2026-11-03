/**
 * Builds data/catalog.generated.json from the repository: every package, its
 * kind, version, dependencies, dev command and port, pilot link, design record,
 * work units (capabilities) and owning agent.
 *
 * Deterministic by design: nothing here changes unless the structure of the repo
 * changes, so a test can compare the committed file with a fresh build.
 * Volatile facts (git history, code references) go to live.json instead.
 *
 * This file reads other packages' contracts on purpose; it is listed under
 * isolationExempt in project.json.
 */

import { phaseOf } from '../phase.js'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))
const importFile = (path) => import(pathToFileURL(path).href)

const PILOT_DOMAINS = new Set(['pilot-requests', 'pilot-governance', 'pilot-lifecycle'])
const TOOLING_PACKAGES = new Set(['pmo', 'module-launcher'])
const APP_PACKAGES = new Set(['student-portal', 'campus-life', 'file-ingestion-manager', 'suite-showcase', 'flow-designer', 'student-shell'])

const classify = ({ id, scope }, domainPackages) => {
  if (TOOLING_PACKAGES.has(id)) return 'tooling'
  if (domainPackages.has(id)) return 'domain'
  if (id === 'pilot-kernel') return 'pilot-kernel'
  if (id === 'pilot-suite') return 'pilot-suite'
  if (id === 'pilot-ui') return 'pilot-prototype'
  if (PILOT_DOMAINS.has(id)) return 'pilot-domain'
  if (id.startsWith('pilot-')) return 'pilot-role'
  if (id.startsWith('shared-') || scope === 'shared') return 'shared'
  if (APP_PACKAGES.has(id)) return 'app'
  return 'platform'
}

const viteFacts = (dir) => {
  const path = join(dir, 'vite.config.js')
  if (!existsSync(path)) return null
  const text = readFileSync(path, 'utf8')
  const port = /server:\s*\{[^}]*?port:\s*(\d+)/.exec(text)?.[1] ?? /pilotViteConfig\(\{\s*port:\s*(\d+)/.exec(text)?.[1]
  const preview = /preview:\s*\{[^}]*?port:\s*(\d+)/.exec(text)?.[1]
  const base = /base:\s*'([^']*)'/.exec(text)?.[1]
  return { port: port ? Number(port) : null, previewPort: preview ? Number(preview) : port ? Number(port) - 1000 : null, base: base ?? '/' }
}

const loadManifest = async (dir, name) => {
  const entry = join(dir, 'src', 'index.js')
  if (!existsSync(entry)) return null
  try {
    const mod = await importFile(entry)
    for (const value of [mod.default, ...Object.values(mod)]) {
      if (value && typeof value === 'object' && value.name === name && value.scope) return value
    }
  } catch {
    // Browser-only entry (pilot-ui, suite-showcase): the manifest is simply absent.
  }
  return null
}

export const buildCatalog = async ({ root, modulesFile }) => {
  const packagesDir = join(root, 'packages')
  const rootScripts = readJson(join(root, 'package.json')).scripts ?? {}
  const overrides = modulesFile ?? readJson(join(root, 'packages/pmo/data/modules.json'))

  const gw = await importFile(join(root, 'src/contracts/gw-mcp-work-units.js'))
  const designsMod = await importFile(join(root, 'src/contracts/module-designs.js'))
  const agentMod = await importFile(join(root, 'src/contracts/agent.js'))
  const agentDefsMod = await importFile(join(root, 'packages/agent-runtime/src/agents/index.js'))

  const stripScope = (name) => name.replace('@highered/', '')
  const domainByPackage = new Map(gw.GW_MCP_DOMAIN_MODULES.map((m) => [stripScope(m.packageName), m]))
  const domainPackages = new Set(domainByPackage.keys())
  const excluded = new Map(gw.GW_MCP_EXCLUDED_PACKAGES.map((e) => [stripScope(e.packageName), e]))
  const designByDomain = new Map(designsMod.MODULE_DESIGNS.map((d) => [d.moduleId, d]))
  const definedAgents = new Set(agentDefsMod.DEMO_AGENTS.map((a) => a.id))

  const ids = readdirSync(packagesDir, { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(join(packagesDir, d.name, 'package.json'))).map((d) => d.name).sort()

  const raw = []
  for (const id of ids) {
    const dir = join(packagesDir, id)
    const pkg = readJson(join(dir, 'package.json'))
    const manifest = await loadManifest(dir, pkg.name)
    const vite = viteFacts(dir)
    const rootAlias = Object.entries(rootScripts).find(([, cmd]) => cmd.includes(`--workspace ${pkg.name} run dev`) || cmd.includes(`--workspace=${pkg.name} run dev`))?.[0]
    raw.push({ id, pkg, manifest, vite, rootAlias })
  }

  const dependsOnById = new Map(raw.map(({ id, pkg }) => [id, Object.keys(pkg.dependencies ?? {}).filter((d) => d.startsWith('@highered/')).map(stripScope).sort()]))
  const dependents = new Map(ids.map((id) => [id, []]))
  for (const [id, deps] of dependsOnById) for (const dep of deps) dependents.get(dep)?.push(id)

  const modules = raw.map(({ id, pkg, manifest, vite, rootAlias }) => {
    const domain = domainByPackage.get(id)
    const design = domain ? designByDomain.get(domain.id) : null
    const kind = classify({ id, scope: manifest?.scope }, domainPackages)
    const override = overrides.modules[id] ?? (id.startsWith('pilot-') ? overrides.pilotDefaults : {})
    const pilotId = design?.assets?.pilot ?? (domain && ids.includes(`pilot-${id.replace(/^student-/, '')}`) ? `pilot-${id.replace(/^student-/, '')}` : null)
    const hasDev = Boolean(pkg.scripts?.dev)
    return {
      id,
      name: pkg.name,
      title: manifest?.title ?? pkg.description?.split('.')[0] ?? id,
      summary: manifest?.summary ?? pkg.description ?? '',
      kind,
      scope: manifest?.scope ?? null,
      version: pkg.version,
      maturity: override.maturity ?? 'prototype',
      tags: [...(override.tags ?? [])].sort(),
      phase: phaseOf(override),
      path: `packages/${id}`,
      hasTests: Boolean(pkg.scripts?.test),
      dev: hasDev ? { command: rootAlias ? `npm run ${rootAlias}` : `npm --workspace ${pkg.name} run dev`, port: vite?.port ?? null, previewPort: vite?.previewPort ?? null, base: vite?.base ?? '/' } : null,
      dependsOn: dependsOnById.get(id),
      dependents: dependents.get(id).sort(),
      policies: manifest?.policies ?? [],
      excluded: excluded.get(id) ? { classification: excluded.get(id).classification, reason: excluded.get(id).reason ?? null } : null,
      gateway: domain ? { domainId: domain.id, workspaceId: domain.workspaceId, apiNamespace: domain.apiNamespace } : null,
      design: design ? { family: design.family, depth: design.depth, wave: design.wave, headline: design.headline, primaryPersona: design.persona?.primary, agent: design.agent ?? null, gaps: design.gaps ?? [], gapRecords: design.gapRecords ?? [] } : null,
      pilotPackage: pilotId && ids.includes(pilotId) ? pilotId : null,
    }
  })

  // Resolve pilot links to dev commands now that every module is known.
  for (const [id, virtual] of Object.entries(overrides.virtualModules ?? {})) {
    modules.push({
      id, name: virtual.name, title: virtual.title, summary: virtual.summary, kind: virtual.kind, scope: null,
      version: readJson(join(root, 'package.json')).version, maturity: virtual.maturity, phase: phaseOf(virtual), tags: [...virtual.tags].sort(),
      path: virtual.path, owns: virtual.owns, hasTests: virtual.hasTests, testCommand: virtual.testCommand,
      dev: virtual.dev, dependsOn: [], dependents: [], policies: [], excluded: null, gateway: null, design: null, pilotPackage: null,
    })
  }
  modules.sort((a, b) => a.id.localeCompare(b.id))
  const byId = Object.fromEntries(modules.map((m) => [m.id, m]))
  for (const m of modules) {
    m.pilot = m.pilotPackage ? { package: m.pilotPackage, dev: byId[m.pilotPackage]?.dev ?? null, version: byId[m.pilotPackage]?.version ?? null } : null
    delete m.pilotPackage
  }
  for (const m of modules) {
    const owners = modules.filter((other) => other.pilot?.package === m.id).map((other) => other.id)
    if (owners.length > 0) m.pilotFor = owners
  }

  const domainOwner = new Map(agentMod.AGENT_REGISTRY.flatMap((a) => a.ownsModules.map((moduleId) => [moduleId, a.id])))
  const agents = agentMod.AGENT_REGISTRY.map((a) => ({
    id: a.id,
    label: a.label,
    ownsDomains: [...a.ownsModules].sort(),
    ownsPackages: a.ownsModules.map((d) => stripScope(gw.GW_MCP_DOMAIN_MODULES.find((m) => m.id === d)?.packageName ?? d)).sort(),
    coordinator: Boolean(a.coordinator),
    canExecute: Boolean(a.canExecute),
    handoffs: [...a.handoffs].sort(),
    defined: definedAgents.has(a.id),
  })).sort((a, b) => a.id.localeCompare(b.id))

  const capabilities = gw.GW_MCP_WORK_UNIT_REGISTRY.map((unit) => {
    const domain = gw.GW_MCP_DOMAIN_MODULES.find((m) => m.id === unit.moduleId)
    const agentId = domainOwner.get(unit.moduleId) ?? null
    return {
      id: unit.id,
      module: domain ? stripScope(domain.packageName) : unit.moduleId,
      phase: modules.find((m) => m.id === (domain ? stripScope(domain.packageName) : unit.moduleId))?.phase ?? 'unclassified',
      label: unit.label,
      effect: unit.effect,
      registryStatus: unit.api.status,
      method: unit.api.method,
      path: unit.api.path,
      proposalPath: unit.api.proposalPath ?? null,
      agent: agentId,
      agentDefined: agentId ? definedAgents.has(agentId) : false,
    }
  }).sort((a, b) => a.id.localeCompare(b.id))

  const counts = {
    modules: modules.length,
    byKind: Object.fromEntries([...new Set(modules.map((m) => m.kind))].sort().map((k) => [k, modules.filter((m) => m.kind === k).length])),
    capabilities: capabilities.length,
    read: capabilities.filter((c) => c.effect === 'read').length,
    propose: capabilities.filter((c) => c.effect === 'propose').length,
    agents: agents.length,
    agentsDefined: agents.filter((a) => a.defined).length,
    designs: designsMod.MODULE_DESIGNS.length,
  }

  const ports = modules.filter((m) => m.dev?.port).map((m) => ({ module: m.id, dev: m.dev.port, preview: m.dev.previewPort })).sort((a, b) => a.dev - b.dev)

  return {
    note: 'Generated by `npm run pmo -- build`. Do not edit. Static facts only; live git facts are in public/data/live.json.',
    sources: { workUnitRegistry: gw.GW_MCP_WORK_UNIT_REGISTRY_VERSION },
    counts,
    modules,
    capabilities,
    agents,
    ports,
  }
}
