/**
 * Builds public/data/live.json: facts that change with every commit, so they are
 * generated locally and git-ignored rather than committed.
 */

import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { classifyBranch } from '../isolation.js'
import { allBranches, baseRef, claimsFor, commitCountFor, currentBranch, git, isClean, lastCommitFor, tagsFor } from './git.js'

const walk = (dir, out = []) => {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist') continue
    const full = join(dir, name)
    if (statSync(full).isDirectory()) walk(full, out)
    else out.push(full)
  }
  return out
}

export const buildLive = ({ root, catalog, project }) => {
  const modules = {}
  const testFiles = {}
  const refs = new Map()
  const idPattern = /highered\.[a-z-]+\.[a-z0-9-]+/g
  const known = new Set(catalog.capabilities.map((c) => c.id))
  const ownerOf = Object.fromEntries(catalog.capabilities.map((c) => [c.id, c.module]))

  for (const m of catalog.modules) {
    modules[m.id] = { last: lastCommitFor(root, m.path), commits: commitCountFor(root, m.path), tags: tagsFor(root, `${m.id}@`) }
    const src = join(root, m.path, 'src')
    if (!existsSync(src)) continue
    const files = walk(src).filter((f) => f.endsWith('.js'))
    testFiles[m.id] = files.filter((f) => f.endsWith('.test.js')).length
    for (const file of files.filter((f) => !f.endsWith('.test.js'))) {
      for (const match of readFileSync(file, 'utf8').matchAll(idPattern)) {
        if (known.has(match[0]) && ownerOf[match[0]] !== m.id) {
          if (!refs.has(match[0])) refs.set(match[0], new Set())
          refs.get(match[0]).add(m.id)
        }
      }
    }
  }

  const branches = allBranches(root, project.remote).map((name) => ({ name, ...classifyBranch(name, project) })).map(({ name, kind, stepId }) => ({ name, kind, stepId: stepId ?? null, active: kind === 'step' && claimsFor(root, project.remote, stepId, { base: baseRef(root, project) }).includes(name) }))
  return {
    generatedAt: new Date().toISOString(),
    branch: currentBranch(root),
    head: git(root, ['rev-parse', '--short', 'HEAD']),
    clean: isClean(root),
    totalCommits: Number.parseInt(git(root, ['rev-list', '--count', 'HEAD']), 10),
    branches,
    modules,
    testFiles,
    referencedBy: Object.fromEntries([...refs].sort(([a], [b]) => a.localeCompare(b)).map(([id, set]) => [id, [...set].sort()])),
    note: 'referencedBy is a code-reference heuristic: packages whose source mentions the work-unit id.',
  }
}
