/**
 * Archived-step stubs. Pure and browser-safe: no fs, no hashing.
 *
 * A long plan keeps every completed step in plan.json, so the file grows without bound and a completed step's module and
 * evidence checks block merging or removing a package. An archived step leaves a STUB in the plan and its full record in
 * an archive file. The stub keeps what the plan needs to stay whole (id, title, status, completedAt, dependsOn) and names
 * the archive file and the sha256 of its bytes. Validation checks the stub's own fields here; the node side verifies the
 * hash (node/archive.js), so an archive cannot be edited silently.
 */

export const ARCHIVE_VERSION = 1
/** Archive files live in the plan's data directory under archive/, named by workstream. */
export const ARCHIVE_FILE = /^archive\/[A-Za-z0-9][A-Za-z0-9._-]*\.json$/
export const SHA256 = /^[0-9a-f]{64}$/
export const STUB_KEYS = Object.freeze(['id', 'title', 'status', 'completedAt', 'dependsOn', 'archived'])
/** Added to an archived record, never to the plan: the merge commit that delivered the step. */
export const ARCHIVE_ONLY_FIELDS = Object.freeze(['evidenceCommit'])

const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

export const isStub = (step) => isObject(step) && step.archived !== undefined

const withoutArchiveFields = (record) => Object.fromEntries(Object.entries(record).filter(([key]) => !ARCHIVE_ONLY_FIELDS.includes(key)))

/**
 * The plan with each archived stub replaced by its full record (archive-only fields removed). `recordOf(stub)` returns
 * the record, or null when it cannot be had; such a stub stays a stub so a reader never mistakes a missing archive for a
 * step with nothing in it. A plan with no stubs is returned as it is.
 */
export const expandPlan = (plan, recordOf) => {
  if (!Array.isArray(plan?.workstreams)) return plan
  const some = plan.workstreams.some((ws) => (ws.epics ?? []).some((epic) => (epic.steps ?? []).some((step) => isStub(step))))
  if (!some) return plan
  return {
    ...plan,
    workstreams: plan.workstreams.map((ws) => ({
      ...ws,
      epics: (ws.epics ?? []).map((epic) => ({
        ...epic,
        steps: (epic.steps ?? []).map((step) => {
          if (!isStub(step)) return step
          const record = recordOf(step)
          return record ? withoutArchiveFields(record) : step
        }),
      })),
    })),
  }
}

/** Problems with a stub's own fields (the archive file is checked elsewhere). */
export const stubProblems = (step) => {
  const problems = []
  if (!isObject(step.archived)) return ['archived must be an object with file and sha256']
  if (typeof step.archived.file !== 'string' || !ARCHIVE_FILE.test(step.archived.file) || step.archived.file.includes('..')) problems.push('archived.file must look like archive/<name>.json')
  if (typeof step.archived.sha256 !== 'string' || !SHA256.test(step.archived.sha256)) problems.push('archived.sha256 must be 64 lowercase hex characters')
  if (Object.keys(step.archived).some((key) => !['file', 'sha256'].includes(key))) problems.push('archived holds only file and sha256')
  if (typeof step.title !== 'string' || !step.title.trim()) problems.push('title is required')
  if (step.status !== 'complete') problems.push('only a complete step can be archived')
  // A plan may hold completed steps that never had a date; the stub carries exactly what its step had.
  if (step.completedAt !== undefined && (typeof step.completedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(step.completedAt))) problems.push('completedAt must be a date (YYYY-MM-DD) when present')
  if (step.dependsOn !== undefined && !(Array.isArray(step.dependsOn) && step.dependsOn.every((id) => typeof id === 'string' && id.trim()))) problems.push('dependsOn must be a list of step ids')
  const extra = Object.keys(step).filter((key) => !STUB_KEYS.includes(key))
  if (extra.length) problems.push(`a stub holds only ${STUB_KEYS.join(', ')} (found: ${extra.join(', ')})`)
  return problems
}

/** The stub that replaces a complete step. */
export const toStub = (step, file, sha256) => ({
  id: step.id, title: step.title, status: 'complete',
  ...(step.completedAt !== undefined ? { completedAt: step.completedAt } : {}),
  ...(Array.isArray(step.dependsOn) && step.dependsOn.length ? { dependsOn: step.dependsOn } : {}),
  archived: { file, sha256 },
})

const stable = (value) => JSON.stringify(value, (_, inner) => (isObject(inner) ? Object.fromEntries(Object.keys(inner).sort().map((key) => [key, inner[key]])) : inner))

/**
 * Archiving must not rewrite history: every step that was complete on the base and is a stub on the head must have a
 * record in its archive equal to the base record (an archive may add evidenceCommit). `recordOf(stub)` returns that
 * record or null when the archive cannot be read.
 */
export const archiveFidelityProblems = (basePlan, headPlan, recordOf) => {
  const flat = (plan) => new Map((plan?.workstreams ?? []).flatMap((ws) => (ws.epics ?? []).flatMap((epic) => epic.steps ?? [])).map((step) => [step.id, step]))
  const base = flat(basePlan)
  const problems = []
  for (const [id, step] of flat(headPlan)) {
    if (!isStub(step)) continue
    const before = base.get(id)
    if (!before) continue
    if (isStub(before)) continue // already archived on the base: its record is checked when the archive is verified
    if (before.status !== 'complete') { problems.push(`step ${id}: only a complete step can be archived, but it was ${before.status} on the base`); continue }
    const record = recordOf(step)
    if (!record) { problems.push(`step ${id}: its archive record could not be read`); continue }
    const kept = Object.fromEntries(Object.entries(record).filter(([key]) => !ARCHIVE_ONLY_FIELDS.includes(key)))
    if (stable(kept) !== stable(before)) problems.push(`step ${id}: the archived record differs from the step on the base; archiving may not change a step`)
  }
  return problems
}
