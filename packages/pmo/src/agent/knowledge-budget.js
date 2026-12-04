import { prStatus } from '../pull-requests.js'

export const KNOWLEDGE_LIMIT = 119_000
const INDEX_LIMIT = 32_000
const PR_LIMIT = 12_000
const notice = '\n[Context compacted; read the source file or run pmo brief/prs sync for details.]'
const exceeds = (part) => { throw new RangeError(`PMO agent knowledge budget exceeded by ${part}; narrow the selected context before asking the agent.`) }

/** Retain all step references; detailed selected steps are never clipped. */
export const planKnowledge = (plan, stepIds = []) => {
  const steps = []
  const lines = []
  for (const w of plan.workstreams || []) {
    lines.push(`## ${w.id} ${w.title}${w.summary ? `: ${w.summary}` : ''}`)
    for (const e of w.epics || []) {
      lines.push(`### ${e.id} ${e.title}`)
      for (const s of e.steps || []) {
        steps.push(s)
        const meta = [s.status, s.effort?.size && `effort ${s.effort.size}`, s.risk?.level && `risk ${s.risk.level}`,
          s.value?.score !== undefined && `value ${s.value.score}`, s.dependsOn?.length && `after ${s.dependsOn.join(', ')}`,
          s.modules?.length && `modules ${s.modules.join(', ')}`].filter(Boolean).join('; ')
        lines.push(`- ${s.id} ${s.title} [${meta}]`)
      }
    }
  }
  let index = lines.join('\n')
  if (index.length > INDEX_LIMIT) {
    index = steps.map(s => `- ${s.id} ${String(s.title).slice(0, 48)} [${s.status}]`).join('\n') + notice
    if (index.length > INDEX_LIMIT) {
      const groups = new Map()
      for (const s of steps) {
        if (!groups.has(s.status)) groups.set(s.status, [])
        groups.get(s.status).push(s.id)
      }
      index = [...groups].map(([status, ids]) => `${status}: ${ids.join(', ')}`).join('\n') + notice
    }
    if (index.length > INDEX_LIMIT) exceeds('the complete step reference index')
  }
  const selected = new Set(stepIds)
  const details = steps.filter(s => selected.has(s.id)).map(s => {
    selected.delete(s.id)
    return `### Selected step ${s.id} ${s.title}\n${['status', 'modules', 'dependsOn', 'requiresPullRequests', 'dismissedPullRequests', 'summary', 'scope', 'acceptance', 'questions', 'env', 'tasks', 'evidence', 'externalDeps', 'onboarding', 'notes']
      .filter(key => s[key] !== undefined).map(key => `${key}: ${JSON.stringify(s[key])}`).join('\n')}`
  })
  for (const id of selected) details.push(`Selected step ${JSON.stringify(id)} unavailable in this plan; run pmo brief.`)
  return [index, ...details].join('\n\n')
}

/** Do not serialize approvedPlan or arbitrary cache fields into model context. */
export const pullRequestKnowledge = (snapshot) => {
  if (!snapshot) return 'Not synced. Run npm run pmo -- prs sync.'
  const all = snapshot.pullRequests || []
  const history = all.filter(pr => pr.state === 'MERGED' && pr.mergeVerified && !pr.discoveryError)
  const historical = new Set(history)
  const active = all.filter(pr => !historical.has(pr))
  const header = `Checked ${snapshot.checkedAt}; sync ${snapshot.ok ? 'available' : 'unavailable'}. Refresh PR tracking before starting; stale or missing facts do not establish eligibility. Pending scope is not approved. Historical verified merges: ${history.length}; historical details omitted. Active or unresolved PRs: ${active.length}.`
  const refs = pr => (pr.blocks || []).map(b => `${b.id}${b.followUps?.length ? ` after ${b.followUps.join(',')}` : ''}`).join(';')
  let rows = active.map(pr => `- #${pr.number} ${JSON.stringify(String(pr.title || '').slice(0, 160))}: ${prStatus(pr, snapshot)}; ${pr.kind}; step ${pr.stepId || 'none'}; affects ${refs(pr)}; ${pr.url || ''}`)
  if ([header, ...rows].join('\n').length > PR_LIMIT) {
    rows = active.map(pr => `#${pr.number} ${pr.state}/${pr.kind}${pr.draft ? '/draft' : ''}${pr.discoveryError ? '/discovery-unavailable' : ''}${pr.mergeVerified ? '/merge-verified' : ''} review ${pr.reviewDecision || 'unknown'} step ${pr.stepId || '-'} affects ${refs(pr)}`)
    rows.push(notice)
  }
  const text = [header, ...rows].join('\n')
  if (text.length > PR_LIMIT) exceeds('active PR and blocker references')
  return text
}

/** Rules, references and selected detail are mandatory; optional context is disclosed when shortened. */
export const budgetKnowledge = (sections) => {
  const required = title => /^(Snapshot|Project rules|Guardrails|Plan of record|PR |PMO contribution|AGENTS\.md$|\.rules\.md$)/.test(title)
  const available = sections.filter(([, body]) => body && String(body).trim()).map(([title, body]) => ({ title, text: `## ${title}\n${body}`, required: required(title) }))
  const mandatory = available.filter(s => s.required).reduce((n, s) => n + s.text.length + 2, 0)
  const optional = available.filter(s => !s.required)
  const minimumOptional = optional.reduce((n, s) => n + `## ${s.title}\n[Context omitted; read the source.]`.length + 2, 0)
  if (mandatory + minimumOptional > KNOWLEDGE_LIMIT) exceeds('authoritative rules, selected steps or required references')
  let room = KNOWLEDGE_LIMIT - mandatory - minimumOptional
  for (const s of optional) {
    const fallback = `## ${s.title}\n[Context omitted; read the source.]`
    const extra = Math.max(0, s.text.length - fallback.length)
    if (extra <= room) { room -= extra; continue }
    const cap = fallback.length + room
    s.text = cap >= `## ${s.title}\n`.length + notice.length ? s.text.slice(0, cap - notice.length) + notice : fallback
    room = 0
  }
  const text = available.map(s => s.text).join('\n\n')
  if (text.length > KNOWLEDGE_LIMIT) exceeds('the assembled snapshot')
  return text
}
