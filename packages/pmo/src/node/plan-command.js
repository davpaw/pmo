/**
 * `pmo plan template` and `pmo plan add`: capture a step in the plan without
 * hand-editing plan.json. The writing is in ../plan-edit.js; this reads the
 * input, checks the branch and touches the file.
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { classifyBranch } from '../isolation.js'
import { STEP_TEMPLATE, TEMPLATE_HINTS, insertStep, prepareStep } from '../plan-edit.js'
import { currentBranch } from './git.js'

const readDraft = (args) => {
  const { file, json } = args.flags
  if ((file === undefined) === (json === undefined)) throw new Error('give the step with --file <step.json> or --json \'{...}\', not both and not neither')
  if (file === true || json === true) throw new Error(`--${file === true ? 'file' : 'json'} needs a value`)
  const source = file === undefined ? json : readFileSync(resolve(process.cwd(), file), 'utf8')
  try {
    return JSON.parse(source)
  } catch (error) {
    throw new Error(`the step is not valid JSON: ${error.message}`)
  }
}

const commandTemplate = ({ out }) => {
  out.log(JSON.stringify(STEP_TEMPLATE, null, 2))
  for (const hint of TEMPLATE_HINTS) (out.error ?? out.log).call(out, `# ${hint}`)
  return 0
}

const commandAdd = ({ root, data, args, out, moduleIds, planPath }) => {
  const fail = (message) => {
    ;(out.error ?? out.log).call(out, message)
    return 1
  }
  const dryRun = args.flags['dry-run'] === true
  const branchName = currentBranch(root)
  const branch = classifyBranch(branchName, data.project)
  if (!dryRun && branch.kind !== 'plan') {
    return fail(`plan add changes the plan, so it runs on a plan/<slug> branch; this is ${branchName}. Use --dry-run to check a step without writing.`)
  }

  let draft
  try {
    draft = readDraft(args)
  } catch (error) {
    return fail(error.message)
  }
  const epicId = typeof args.flags.epic === 'string' ? args.flags.epic : String(draft?.id ?? '').split('.').slice(0, 2).join('.')
  if (!epicId) return fail('name the epic with --epic <id> (for example 4.4), or give the step an id')

  const { step, problems } = prepareStep(data.plan, epicId, draft, { moduleIds, pathExists: (path) => existsSync(join(root, path)) })
  if (!step) {
    for (const problem of problems) (out.error ?? out.log).call(out, `  ${problem}`)
    return fail(`not added: ${problems.length} problem(s). Nothing was written.`)
  }

  if (dryRun) {
    out.log(`ok: ${step.id} would be added to epic ${epicId}. Nothing was written.`)
    return 0
  }
  const file = join(root, planPath)
  try {
    writeFileSync(file, insertStep(readFileSync(file, 'utf8'), epicId, step))
  } catch (error) {
    return fail(error.message)
  }
  out.log(`added ${step.id}: ${step.title}`)
  out.log('next: npm run pmo:validate, then npm run pmo:build if modules changed, then commit as "plan: ..."')
  return 0
}

export const commandPlan = (ctx) => {
  const sub = ctx.args.positional[1]
  if (sub === 'template') return commandTemplate(ctx)
  if (sub === 'add') return commandAdd(ctx)
  ctx.out.log('usage: pmo plan template | pmo plan add (--epic <id>) (--file <step.json> | --json \'{...}\') [--dry-run]')
  return sub ? 1 : 0
}
