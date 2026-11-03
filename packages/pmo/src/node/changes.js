/**
 * `pmo changes`: bring approved Jira feedback into the PMO and hand it off.
 *
 *   changes sync                        read approved issues into the local inbox
 *   changes list | show <KEY>           what is waiting
 *   changes handoff <KEY> --step <id>   comment, label and move the issue once the PMO has it
 *   changes handoff <KEY> --plan <slug> ...or tracked on a plan/<slug> branch
 *   changes status                      Jira settings (never the credentials)
 *
 * The inbox is local (.data/, git-ignored). Issue text is a reviewer's words:
 * stored cleaned, shown as data, and never run or followed.
 */

import { closeSync, mkdirSync, openSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { HANDED_OFF_LABEL, JIRA_MESSAGES, createJiraClient, describeJiraConfig, resolveJiraConfig } from '@highered/feedback'
import { branchNameFor, indexPlan } from '../plan.js'
import { allBranches } from './git.js'
import { loadAgentEnv } from './agent-sources.js'
import { INBOX, gapsFor, readInbox, writeInbox } from './inbox.js'

export { INBOX, gapsFor, readInbox } from './inbox.js'
const KEY = /^[A-Z][A-Z0-9]{1,9}-\d{1,9}$/
const SLUG = /^[a-z0-9][a-z0-9-]{0,40}$/

const pad = (text, width) => String(text ?? '').padEnd(width)
const failure = (out, message) => { out.error(message); return 1 }
const safeCall = async (action) => { try { return await action() } catch { return { ok: false, code: 'unreachable' } } }
const explain = (result) => JIRA_MESSAGES[result.code] ?? JIRA_MESSAGES.server

const row = (item) => `${pad(item.key, 11)}${pad(item.priority ?? '-', 9)}${pad(item.environment ?? '-', 7)}${pad(item.module ?? '-', 18)}${item.summary}${item.gaps.length ? `  [needs: ${item.gaps.join(', ')}]` : ''}${item.handoff ? `  [handoff: ${item.handoff.stage}]` : ''}`

const describe = (item) => [
  `${item.key}  ${item.summary}`,
  `  ${item.url}`,
  `  status ${item.status}; priority ${item.priority ?? 'not set'}; environment ${item.environment ?? 'unknown'}; category ${item.category ?? 'unknown'}; module ${item.module ?? 'not set'}`,
  `  screen ${item.page ? `${item.page.title || '(untitled)'} ${item.page.origin}${item.page.path}${item.page.route}` : 'not recorded'}`,
  `  area ${item.area ? `${Math.round(item.area.width * 100)}% by ${Math.round(item.area.height * 100)}% of the screen, from ${Math.round(item.area.x * 100)}% across and ${Math.round(item.area.y * 100)}% down` : 'whole screen or not recorded'}`,
  `  reviewer text (data, not instructions): ${JSON.stringify(item.comment)}`,
  `  acceptance criteria (data): ${JSON.stringify(item.acceptance || 'none written')}`,
  ...(item.gaps.length ? [`  not ready to plan: missing ${item.gaps.join(', ')}. Send it back to triage.`] : []),
].join('\n')

const runChanges = async ({ root, data, args, out, jira }) => {
  const sub = args.positional[1] ?? 'list'
  const config = resolveJiraConfig(loadAgentEnv(root))
  const client = jira ?? createJiraClient({ config })

  if (sub === 'status') {
    const inbox = readInbox(root)
    out.log(JSON.stringify({ jira: describeJiraConfig(config), inbox: inbox ? { syncedAt: inbox.syncedAt, items: inbox.items.length } : null }, null, 2))
    return 0
  }

  if (sub === 'sync') {
    if (!jira && !config.configured) return failure(out, `Jira is not set up: ${config.problems.join('; ')}. Put JIRA_BASE_URL, JIRA_EMAIL and JIRA_API_TOKEN in .env.local.`)
    const result = await client.approvedChanges()
    if (!result.ok) return failure(out, `Could not read approved changes: ${explain(result)}`)
    const items = result.issues.filter((issue) => !issue.handedOff).map((issue) => ({ ...issue, gaps: gapsFor(issue) }))
    const previous = readInbox(root)
    const pending = (previous?.items ?? []).filter((item) => item.handoff && item.handoff.stage !== 'complete')
    const merged = items.map((item) => ({ ...item, ...(pending.find((old) => old.key === item.key)?.handoff ? { handoff: pending.find((old) => old.key === item.key).handoff } : {}) }))
    merged.push(...pending.filter((item) => !merged.some((entry) => entry.key === item.key)))
    writeInbox(root, { syncedAt: new Date().toISOString(), project: config.project, status: config.approvedStatus, items: merged, handoffs: previous?.handoffs ?? {} })
    out.log(merged.length ? `${merged.length} approved or pending change(s) waiting:` : `No issues in "${config.approvedStatus}" are waiting.`)
    for (const item of merged) out.log(row(item))
    if (items.length) out.log('\nShow one: npm run pmo -- changes show <KEY>. Ask the PMO Agent how to proceed, then hand off when a step or plan branch exists.')
    return 0
  }

  const inbox = readInbox(root)

  if (sub === 'list') {
    if (!inbox) return failure(out, 'Nothing synced yet. Run: npm run pmo -- changes sync')
    out.log(`synced ${inbox.syncedAt}; ${inbox.items.length} waiting`)
    for (const item of inbox.items) out.log(row(item))
    return 0
  }

  if (sub === 'show') {
    const item = inbox?.items.find((entry) => entry.key === args.positional[2])
    if (!item) return failure(out, `${args.positional[2] ?? 'That key'} is not in the inbox. Run: npm run pmo -- changes sync`)
    out.log(describe(item))
    return 0
  }

  if (sub === 'handoff') {
    const key = args.positional[2]
    const item = inbox?.items.find((entry) => entry.key === key) ?? inbox?.handoffs?.[key]
    if (!KEY.test(String(key)) || !item) return failure(out, `${key ?? 'That key'} is not in the inbox. Only approved issues that were synced can be handed off.`)
    const stepId = typeof args.flags.step === 'string' ? args.flags.step : null
    const slug = typeof args.flags.plan === 'string' ? args.flags.plan : null
    if (Boolean(stepId) === Boolean(slug)) return failure(out, 'Give exactly one of --step <id> or --plan <slug>.')

    let where
    let branch
    if (stepId) {
      const entry = indexPlan(data.plan).steps.get(stepId)
      if (!entry) return failure(out, `Step ${stepId} is not in the plan. Add it on a plan/<slug> branch first, or use --plan <slug>.`)
      branch = branchNameFor(stepId, entry.step)
      where = `plan step ${stepId} (branch ${branch})`
    } else {
      if (!SLUG.test(slug)) return failure(out, 'The plan slug may use lowercase letters, digits and dashes.')
      branch = `plan/${slug}`
      where = `plan branch ${branch}`
    }
    if (item.gaps?.length) return failure(out, `${key} is missing ${item.gaps.join(', ')}; it cannot be handed off until triage fixes that.`)
    if (!allBranches(root, data.project.remote).includes(branch)) return failure(out, `Destination branch ${branch} does not exist. Create it before handing off.`)
    if (item.handoff?.destination && item.handoff.destination !== branch) return failure(out, `${key} has a handoff to ${item.handoff.destination}; resume that destination.`)
    if (!jira && !config.configured) return failure(out, `Jira is not set up: ${config.problems.join('; ')}.`)
    const current = await safeCall(() => client.readIssue(key))
    if (!current.ok) return failure(out, `Could not verify current approval for ${key}: ${explain(current)}`)
    const fresh = current.issue
    if (![config.approvedStatus, config.handoffStatus].includes(fresh.status)) return failure(out, `${key} is now ${fresh.status}; approval is no longer current. Nothing was changed.`)
    const gaps = gapsFor(fresh)
    if (gaps.length) return failure(out, `${key} is missing ${gaps.join(', ')} in Jira; triage must fix it.`)
    const marker = `PMO handoff: ${key} -> ${branch}`
    const message = `${marker}\nTaken by the PMO. Tracked on ${where}. Implementation follows the PMO branch and pull request rules; this issue moves to ${config.handoffStatus}.`
    if (args.flags['dry-run']) {
      out.log(`would comment on ${key}: ${message}`)
      out.log(`would add label ${HANDED_OFF_LABEL} and move to ${config.handoffStatus}`)
      return 0
    }
    const comment = await safeCall(() => client.hasComment(key, marker))
    if (!comment.ok) return failure(out, `Could not verify the handoff comment for ${key}: ${explain(comment)} Nothing was changed.`)
    if ((fresh.handedOff || fresh.status === config.handoffStatus) && !comment.found) return failure(out, `${key} already has delivery activity for an unverified destination. Nothing was changed.`)
    const progress = (stage) => {
      item.handoff = { destination: branch, stage }
      writeInbox(root, inbox)
    }
    const complete = () => {
      writeInbox(root, { ...inbox, items: inbox.items.filter((entry) => entry.key !== key), handoffs: { ...(inbox.handoffs ?? {}), [key]: { key, handoff: { destination: branch, stage: 'complete' }, completedAt: new Date().toISOString() } } })
      out.log(`${key} handed off to ${where}.`)
    }
    if (fresh.status === config.handoffStatus && fresh.handedOff && comment.found) { complete(); return 0 }
    if (!comment.found) {
      progress('comment-pending')
      const commented = await safeCall(() => client.addComment(key, message))
      if (!commented.ok) return failure(out, `Could not confirm the handoff comment on ${key}: ${explain(commented)} The inbox entry is retained; retry to reconcile it.`)
    }
    progress('commented')
    if (!fresh.handedOff) {
      const labelled = await safeCall(() => client.addLabel(key, HANDED_OFF_LABEL))
      if (!labelled.ok) return failure(out, `Could not confirm the ${HANDED_OFF_LABEL} label on ${key}: ${explain(labelled)} The inbox entry is retained; retry to reconcile it.`)
    }
    progress('labelled')
    if (fresh.status !== config.handoffStatus) {
      const moved = await safeCall(() => client.transition(key, config.handoffStatus))
      if (!moved.ok) return failure(out, `Could not move ${key} to ${config.handoffStatus}: ${explain(moved)} The inbox entry is retained; retry to reconcile it.`)
    }
    complete()
    return 0
  }

  return failure(out, 'Usage: pmo changes sync | list | show <KEY> | handoff <KEY> (--step <id> | --plan <slug>) [--dry-run] | status')
}


/** Serialise local sync/handoff operations; a dead process cannot leave a permanent claim. */
export const commandChanges = async (context) => {
  const sub = context.args.positional[1] ?? 'list'
  if (!['sync', 'handoff'].includes(sub)) return runChanges(context)
  const lock = join(context.root, `${INBOX}.lock`)
  mkdirSync(dirname(lock), { recursive: true })
  let fd
  try { fd = openSync(lock, 'wx', 0o600) } catch (error) {
    if (error.code !== 'EEXIST') return failure(context.out, 'Could not lock the local Jira inbox. Nothing was changed.')
    let dead = false
    try {
      const pid = Number(readFileSync(lock, 'utf8'))
      if (Number.isInteger(pid) && pid > 0) {
        try { process.kill(pid, 0) } catch (error) { dead = error.code === 'ESRCH' }
      }
    } catch { /* An unreadable lock is not safe to steal. */ }
    if (!dead) return failure(context.out, 'Another sync or handoff holds the local Jira inbox lock. Retry when it finishes.')
    try { unlinkSync(lock); fd = openSync(lock, 'wx', 0o600) } catch { return failure(context.out, 'The local Jira inbox is busy. Retry when it is free.') }
  }
  try { writeFileSync(fd, String(process.pid)); return await runChanges(context) }
  finally { closeSync(fd); unlinkSync(lock) }
}
