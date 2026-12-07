/**
 * `pmo archive ...`: move a workstream's complete steps into an archive file and leave stubs, verify every archive, or
 * show one archived step. Writing is allowed only on a plan/<slug> branch (--dry-run anywhere).
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { classifyBranch } from '../isolation.js'
import { isStub } from '../archive-stub.js'
import { validatePlan } from '../schema.js'
import { archiveWorkstream, loadArchivedStep, readArchiveText, sha256, verifyArchive, writeArchiveFile } from './archive.js'
import { currentBranch } from './git.js'

const USAGE = [
  'usage: pmo archive --workstream <id> [--commits <file.json>] [--dry-run]   move complete steps into data/archive/<id>.json and leave stubs',
  '       pmo archive --check                                                    verify every archived step against its archive file',
  '       pmo archive --show <step id>                                           print one archived step',
].join('\n')

// Stubs exist only in the raw plan; `data.plan` has them expanded.
const stubsOf = (plan) => plan.workstreams.flatMap((ws) => ws.epics.flatMap((epic) => epic.steps)).filter(isStub)

export const commandArchive = ({ root, data, args, out, planPath, moduleIds }) => {
  const say = (message) => (out.error ?? out.log).call(out, message)
  const dataDir = join(root, dirname(planPath))
  const { workstream, check, show, commits } = args.flags
  const dryRun = args.flags['dry-run'] === true

  if (check === true) {
    const stubs = stubsOf(data.rawPlan ?? data.plan)
    const problems = stubs.map((stub) => [stub.id, verifyArchive(dataDir, stub)]).filter(([, problem]) => problem)
    for (const [id, problem] of problems) say(`  step ${id}: ${problem}`)
    if (problems.length) { say(`${problems.length} of ${stubs.length} archived step(s) failed verification.`); return 1 }
    out.log(`ok: ${stubs.length} archived step(s) verified`)
    return 0
  }

  if (typeof show === 'string') {
    const stub = stubsOf(data.rawPlan ?? data.plan).find((item) => item.id === show)
    if (!stub) { say(`step ${show} is not archived (it may be in the plan in full)`); return 1 }
    const record = loadArchivedStep(dataDir, stub)
    if (!record) { say(`step ${show}: ${verifyArchive(dataDir, stub)}`); return 1 }
    out.log(JSON.stringify(record, null, 2))
    return 0
  }

  if (typeof workstream !== 'string') { say(USAGE); return 1 }
  if (!dryRun && classifyBranch(currentBranch(root), data.project).kind !== 'plan') {
    say(`archive changes the plan, so it runs on a plan/<slug> branch; this is ${currentBranch(root)}. Use --dry-run to see what would move.`)
    return 1
  }
  let delivered = {}
  if (typeof commits === 'string') {
    try { delivered = JSON.parse(readFileSync(resolve(process.cwd(), commits), 'utf8')) } catch (error) { say(`--commits is not a readable JSON file of step id to commit: ${error.message}`); return 1 }
  }
  const planFile = join(root, planPath)
  const result = archiveWorkstream({ planText: readFileSync(planFile, 'utf8'), workstreamId: workstream, existing: readArchiveText(dataDir, `archive/${workstream}.json`), commits: delivered })
  if (result.problems.length) { for (const problem of result.problems) say(`  ${problem}`); return 1 }
  if (!result.archived.length) { out.log(`nothing to archive in workstream ${workstream}`); return 0 }
  // The new plan must be valid against the archive that is about to be written, before anything is written.
  const inMemory = (stub) => (sha256(result.archive) === stub.archived.sha256 && stub.archived.file === result.file ? null : verifyArchive(dataDir, stub))
  const problems = validatePlan(JSON.parse(result.text), { moduleIds, pathExists: () => true, verifyArchive: inMemory })
  if (problems.length) { for (const problem of problems) say(`  ${problem}`); say(`not archived: ${problems.length} problem(s). Nothing was written.`); return 1 }
  if (dryRun) { out.log(`ok: ${result.archived.length} step(s) of workstream ${workstream} would move to ${result.file}. Nothing was written.`); return 0 }
  writeArchiveFile(dataDir, result.file, result.archive)
  writeFileSync(planFile, result.text)
  out.log(`archived ${result.archived.length} step(s) of workstream ${workstream} to ${result.file}`)
  out.log('next: pmo archive --check, then npm run pmo:validate, then commit as "plan: ..."')
  return 0
}
