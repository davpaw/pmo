/**
 * Plan archives on disk: deterministic writing, hashing, verification and on-demand loading. The stub shape and its
 * validation are in ../archive-stub.js.
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { ARCHIVE_VERSION, expandPlan, isStub, toStub } from '../archive-stub.js'
import { replaceStep } from '../plan-edit.js'
import { compareIds } from '../schema.js'
import { showAt } from './git.js'

export const sha256 = (text) => createHash('sha256').update(text).digest('hex')

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
/** Keys in sorted order at every level, so the same records always give the same bytes. */
const sorted = (value) => (Array.isArray(value) ? value.map(sorted) : isObject(value) ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])])) : value)
export const archiveText = ({ workstream, steps }) => `${JSON.stringify(sorted({ version: ARCHIVE_VERSION, workstream: String(workstream), steps: [...steps].sort((a, b) => compareIds(a.id, b.id)) }), null, 2)}\n`

/** The file for a stub, and nothing outside the plan's data directory. */
export const archiveFilePath = (dataDir, file) => {
  const root = resolve(dataDir)
  const path = resolve(root, file)
  if (!path.startsWith(root + sep)) throw new Error(`archive file ${file} is outside the plan data directory`)
  return path
}

const readArchiveFile = (dataDir, file) => {
  const path = archiveFilePath(dataDir, file)
  return existsSync(path) ? readFileSync(path, 'utf8') : null
}

/** A problem with the stub's archive (missing, edited, unreadable or not holding the step), or null. Fails closed. */
export const verifyArchive = (dataDir, stub) => {
  let text
  try { text = readArchiveFile(dataDir, stub.archived.file) } catch (error) { return error.message }
  if (text === null) return `archive file ${stub.archived.file} is missing`
  if (sha256(text) !== stub.archived.sha256) return `archive file ${stub.archived.file} does not match its recorded sha256; it was edited or the stub is stale`
  let parsed
  try { parsed = JSON.parse(text) } catch { return `archive file ${stub.archived.file} is not valid JSON` }
  const record = Array.isArray(parsed?.steps) ? parsed.steps.find((step) => step?.id === stub.id) : null
  if (!record) return `archive file ${stub.archived.file} does not hold step ${stub.id}`
  if (record.title !== stub.title) return `archive file ${stub.archived.file} holds a different title for step ${stub.id}`
  return null
}

/** The full record of an archived step, loaded on demand, or null when it cannot be verified. */
export const loadArchivedStep = (dataDir, stub) => {
  if (verifyArchive(dataDir, stub)) return null
  return JSON.parse(readArchiveFile(dataDir, stub.archived.file)).steps.find((step) => step.id === stub.id)
}

const stepsOf = (plan) => plan.workstreams.flatMap((ws) => ws.epics.flatMap((epic) => epic.steps))

/**
 * Archive one workstream's complete steps. Pure with respect to the disk: it returns the new archive text and the new
 * plan text; the caller writes them. `existing` is the archive file's current text (or null); steps already in it stay.
 * `commits` maps a step id to the commit that delivered it, recorded as evidenceCommit when given.
 */
export const archiveWorkstream = ({ planText, workstreamId, existing = null, commits = {} }) => {
  const plan = JSON.parse(planText)
  const workstream = plan.workstreams.find((ws) => String(ws.id) === String(workstreamId))
  if (!workstream) return { problems: [`no workstream ${workstreamId}`] }
  const file = `archive/${workstream.id}.json`
  const kept = existing ? (JSON.parse(existing).steps ?? []) : []
  const keptIds = new Set(kept.map((step) => step.id))
  const toArchive = stepsOf({ workstreams: [workstream] }).filter((step) => !isStub(step) && step.status === 'complete')
  if (!toArchive.length) return { problems: [], file, archived: [], text: planText, archive: existing }
  const records = [...kept, ...toArchive.filter((step) => !keptIds.has(step.id)).map((step) => (commits[step.id] ? { ...step, evidenceCommit: commits[step.id] } : step))]
  const archive = archiveText({ workstream: workstream.id, steps: records })
  const digest = sha256(archive)
  let text = planText
  // Every stub in this workstream, old and new, now names the rewritten file and its hash.
  for (const step of stepsOf({ workstreams: [JSON.parse(text).workstreams.find((ws) => String(ws.id) === String(workstream.id))] })) {
    if (isStub(step)) text = replaceStep(text, step.id, { ...step, archived: { file, sha256: digest } })
    else if (step.status === 'complete') text = replaceStep(text, step.id, toStub(step, file, digest))
  }
  return { problems: [], file, archived: toArchive.map((step) => step.id), text, archive }
}

/** Write an archive file, making its directory. */
export const writeArchiveFile = (dataDir, file, text) => {
  const path = archiveFilePath(dataDir, file)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, text)
}

export const readArchiveText = readArchiveFile

/**
 * The plan with archived steps in full. `readText(file)` returns an archive file's text (file as named by the stub, for
 * example archive/7.json) or null. Each archive is read once, checked against the hash in its stub, and used only if it
 * matches and holds the step; otherwise the stub stays, so an edited or missing archive is never read as history.
 */
export const expandPlanWith = (plan, readText) => {
  const parsed = new Map()
  const recordOf = (stub) => {
    const { file, sha256: digest } = stub.archived
    const key = `${file}:${digest}`
    if (!parsed.has(key)) {
      let archive = null
      try {
        const text = readText(file)
        if (typeof text === 'string' && sha256(text) === digest) archive = JSON.parse(text)
      } catch { archive = null }
      parsed.set(key, archive)
    }
    return parsed.get(key)?.steps?.find((step) => step?.id === stub.id) ?? null
  }
  return expandPlan(plan, recordOf)
}

/** From the data directory on disk. */
export const expandPlanFromDisk = (plan, dataDir) => expandPlanWith(plan, (file) => readArchiveFile(dataDir, file))

/** From a git ref: `directory` is the PMO directory in the repository (for example pmo). */
// showAt drops the one trailing newline; an archive always ends with exactly one, so it is put back before hashing.
export const expandPlanFromRef = (plan, { root, ref, directory }) => expandPlanWith(plan, (file) => {
  const text = showAt(root, ref, `${directory}/data/${file}`)
  return typeof text === 'string' ? `${text}\n` : null
})
