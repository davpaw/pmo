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

import { HANDED_OFF_LABEL, JIRA_MESSAGES, createJiraClient, describeJiraConfig, resolveJiraConfig } from '@highered/feedback'
import { branchNameFor, indexPlan } from '../plan.js'
import { loadAgentEnv } from './agent-sources.js'
import { gapsFor, readInbox, writeInbox } from './inbox.js'

export { INBOX, gapsFor, readInbox } from './inbox.js'
const KEY = /^[A-Z][A-Z0-9]{1,9}-\d{1,9}$/
const SLUG = /^[a-z0-9][a-z0-9-]{0,40}$/

const pad = (text, width) => String(text ?? '').padEnd(width)
const failure = (out, message) => { out.error(message); return 1 }
const explain = (result) => JIRA_MESSAGES[result.code] ?? JIRA_MESSAGES.server

const row = (item) => `${pad(item.key, 11)}${pad(item.priority ?? '-', 9)}${pad(item.environment ?? '-', 7)}${pad(item.module ?? '-', 18)}${item.summary}${item.gaps.length ? `  [needs: ${item.gaps.join(', ')}]` : ''}`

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

export const commandChanges = async ({ root, data, args, out, jira }) => {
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
    writeInbox(root, { syncedAt: new Date().toISOString(), project: config.project, status: config.approvedStatus, items })
    out.log(items.length ? `${items.length} approved change(s) waiting:` : `No issues in "${config.approvedStatus}" are waiting.`)
    for (const item of items) out.log(row(item))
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
    const item = inbox?.items.find((entry) => entry.key === key)
    if (!KEY.test(String(key)) || !item) return failure(out, `${key ?? 'That key'} is not in the inbox. Only approved issues that were synced can be handed off.`)
    const stepId = typeof args.flags.step === 'string' ? args.flags.step : null
    const slug = typeof args.flags.plan === 'string' ? args.flags.plan : null
    if (Boolean(stepId) === Boolean(slug)) return failure(out, 'Give exactly one of --step <id> or --plan <slug>.')

    let where
    if (stepId) {
      const entry = indexPlan(data.plan).steps.get(stepId)
      if (!entry) return failure(out, `Step ${stepId} is not in the plan. Add it on a plan/<slug> branch first, or use --plan <slug>.`)
      where = `plan step ${stepId} (branch ${branchNameFor(stepId, entry.step)})`
    } else {
      if (!SLUG.test(slug)) return failure(out, 'The plan slug may use lowercase letters, digits and dashes.')
      where = `plan branch plan/${slug}`
    }
    if (item.gaps.length) return failure(out, `${key} is missing ${item.gaps.join(', ')}; it cannot be handed off until triage fixes that.`)

    const message = `Taken by the PMO. Tracked on ${where}. Implementation follows the PMO branch and pull request rules; this issue moves to ${config.handoffStatus}.`
    if (args.flags['dry-run']) {
      out.log(`would comment on ${key}: ${message}`)
      out.log(`would add label ${HANDED_OFF_LABEL} and move to ${config.handoffStatus}`)
      return 0
    }
    if (!jira && !config.configured) return failure(out, `Jira is not set up: ${config.problems.join('; ')}.`)
    const commented = await client.addComment(key, message)
    if (!commented.ok) return failure(out, `Could not comment on ${key}: ${explain(commented)} Nothing was changed.`)
    const labelled = await client.addLabel(key, HANDED_OFF_LABEL)
    if (!labelled.ok) return failure(out, `Commented on ${key} but could not add the ${HANDED_OFF_LABEL} label: ${explain(labelled)} Add it by hand so the issue is not picked up again.`)
    const moved = await client.transition(key, config.handoffStatus)
    writeInbox(root, { ...inbox, items: inbox.items.filter((entry) => entry.key !== key) })
    out.log(`${key} handed off to ${where}.`)
    if (!moved.ok) out.log(`Could not move it to ${config.handoffStatus}: ${explain(moved)} Move it by hand.`)
    return 0
  }

  return failure(out, 'Usage: pmo changes sync | list | show <KEY> | handoff <KEY> (--step <id> | --plan <slug>) [--dry-run] | status')
}
