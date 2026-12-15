import { createFormatters, html, statusPill } from '@highered/shared-ui'
import { pausedNote, personOf } from '@highered/ui-kernel'
import { catalogData, releaseStatus } from './data.js'
import { draftAgainstGate } from './gate-view.js'
import { RELEASES_MESSAGES, releasesMessage } from './releases-copy.js'
import { plainOf } from './gate-copy.js'

const TONE = { draft: 'info', 'awaiting-registrar': 'warn', published: 'ok', declined: 'danger' }
const blockerKey = (blocker) => blocker.startsWith('open-conflicts') ? 'blocker.open-conflicts' : blocker.startsWith('course-drop') ? 'blocker.course-drop' : blocker.startsWith('release-is-') ? 'blocker.release-closed' : 'blocker.other'

/** A conflict with the course it is about: the title and subject come from the catalog records, and are left out when the catalog holds none. */
const conflictRow = (item) => {
  const course = catalogData().prerequisiteExplorer(item.courseId)?.course ?? null
  return { ...item, code: item.courseId, title: course?.title ?? '', subject: (course?.code ?? item.courseId).split(' ')[0] }
}

/** The open conflicts grouped by the field they disagree on, with how far apart the two sources are. Computed from the records; nothing is guessed. */
export const groupConflicts = (rows) => {
  const groups = new Map()
  for (const row of rows) {
    const numbers = row.values.map((value) => Number(value.value))
    const gap = numbers.every(Number.isFinite) ? Math.abs(Math.max(...numbers) - Math.min(...numbers)) : null
    const group = groups.get(row.field) ?? { field: row.field, count: 0, subjects: new Set(), gaps: [] }
    group.count += 1; group.subjects.add(row.subject); if (gap !== null) group.gaps.push(gap)
    groups.set(row.field, group)
  }
  return [...groups.values()].map((group) => ({ ...group, subjects: [...group.subjects], low: Math.min(...group.gaps), high: Math.max(...group.gaps) }))
}

export const renderReleases = (state) => {
  const m = (id, values) => releasesMessage(state, id, values)
  const format = createFormatters(state.preferences)
  const n = (value) => plainOf(format.number(value))
  const pct = (value) => plainOf(format.number(value / 100, { style: 'percent', maximumFractionDigits: 1 }))
  const english = RELEASES_MESSAGES['en-US']
  const named = (prefix, value) => (`${prefix}.${value}` in english ? plainOf(m(`${prefix}.${value}`)) : value)
  const mine = state.role === 'catalog-manager'
  const releases = catalogData().releases()
  const rows = catalogData().conflicts({ status: 'review-required' }).map(conflictRow)
  const rules = state.publicationRules
  const drafts = releases.filter((release) => releaseStatus(state, release) === 'draft').map((release) => draftAgainstGate(state, release))
  const groups = groupConflicts(rows)
  const published = releases.find((release) => release.status === 'published')
  const when = (iso) => plainOf(format.date(iso))
  const history = releases.map((release) => {
    const request = state.requests.find((item) => item.releaseId === release.id)
    const proposal = request && state.proposals.find((item) => item.id === request.proposalId)
    if (!proposal) return html`<li data-history="${release.id}">${m('history.none', { id: release.id })}</li>`
    const asked = html`<li data-history="${release.id}">${m('history.asked', { id: release.id, date: when(proposal.requestedAt), person: personOf('catalog-manager') })}</li>`
    if (!proposal.decision) return html`${asked}<li data-history="${release.id}">${m('history.pending', { id: release.id })}</li>`
    return html`${asked}<li data-history="${release.id}">${m('history.decided', { id: release.id, decision: plainOf(m(`history.${proposal.decision.decision}`)), date: when(proposal.decision.at), person: proposal.decision.by })}</li>`
  })
  return html`<section aria-labelledby="releases-h" data-releases>
    <h1 id="releases-h">${m('title')}</h1>
    ${pausedNote(state)}
    <div class="card">
      <ul class="plain" aria-label="${plainOf(m('list.label'))}">
        ${releases.map((release) => {
          const status = releaseStatus(state, release)
          const gate = catalogData().publicationGate(release.id, rules)
          return html`<li class="row row--between" data-release="${release.id}">
            <span><strong>${release.id}</strong><br /><span class="small muted">${m('release.detail', { source: release.source, count: release.courseCount })}</span></span>
            ${statusPill({ label: m(`status.${status}`), tone: TONE[status] })}
            ${status === 'draft' && !gate.allowed && html`<span class="small muted">${m(blockerKey(gate.blockers[0]))}</span>`}
            ${status === 'awaiting-registrar' && html`<span class="small muted">${m('send.waiting')}</span>`}
          </li>`
        })}
      </ul>
    </div>
    ${drafts.map((item) => {
      const reasons = item.gate.blockers.map((blocker) => plainOf(m(blockerKey(blocker))))
      const fixed = item.gate.allowed
      return html`<section class="card" data-gate="${item.release.id}" aria-labelledby="send-h-${item.release.id}">
        <h3 id="send-h-${item.release.id}">${m('send.heading', { id: item.release.id })}</h3>
        <p role="status" data-gate-line>${m(item.conflictsOk ? 'gate.met' : 'gate.notMet', { found: item.gate.openConflicts, allowed: n(rules.maxOpenConflicts) })}</p>
        <p class="small muted">${item.published ? m('gate.drop', { lost: n(item.lost), total: n(item.total), pct: pct(item.dropPct), allowed: pct(rules.maxCourseDropPct) }) : m('gate.noPublished')}</p>
        ${!mine ? html`<p class="small muted">${m('send.viewOnly')}</p>`
          : fixed ? html`<form data-form="request-publication" data-id="${item.release.id}">
            <p class="small muted">${m('send.help')}</p>
            <label><input type="checkbox" name="confirm" value="yes" required /> ${m('send.confirm')}</label>
            <button type="submit" class="btn btn--primary" data-action="request-publication" data-id="${item.release.id}">${m('send.action')}</button>
          </form>`
          : html`<p class="small muted" id="send-reason-${item.release.id}">${m('send.reason', { reason: reasons.join(' ') })}</p>
            <button type="button" class="btn btn--primary" disabled aria-describedby="send-reason-${item.release.id}" data-action="request-publication-unavailable">${m('send.unavailable')}</button>`}
      </section>`
    })}
    <div class="card" data-diff>
      <h3>${m('diff.heading')}</h3>
      ${drafts.length === 0 || !published ? html`<p class="small muted">${m('diff.none')}</p>` : drafts.map((item) => {
        const delta = item.release.courseCount - published.courseCount
        return html`<div data-diff-for="${item.release.id}">
          <p>${m('diff.counts', { draft: item.release.id, published: published.id, count: item.release.courseCount, before: published.courseCount })}
          ${m(delta === 0 ? 'diff.same' : delta > 0 ? 'diff.more' : 'diff.fewer', { count: Math.abs(delta) })}</p>
          <p>${m('diff.conflicted', { count: rows.length })}</p>
        </div>`
      })}
      <p class="small muted">${m('diff.limit')}</p>
    </div>
    <div class="card" data-conflicts>
      <h3>${m('conflicts.heading')}</h3>
      ${rows.length === 0 ? html`<p class="small muted">${m('conflicts.none')}</p>` : html`<p data-conflict-count>${m('conflicts.count', { count: rows.length })}</p>
        <ul class="plain">${rows.map((item) => {
          const course = item.title ? `${item.code} ${item.title}` : item.code
          const values = item.values.map((value) => plainOf(m('conflict.value', { source: named('source', value.source), value: n(value.value) }))).join('; ')
          return html`<li data-conflict="${item.id}">
            <strong>${item.code}</strong>${item.title && html` · ${item.title}`}<br />
            <span>${m('conflict.values', { field: named('field', item.field), values })}</span><br />
            <span class="small muted">${m('conflict.winner')}</span><br />
            <button type="button" class="btn" data-action="review-conflict" data-id="${item.id}" aria-label="${plainOf(m('conflict.openFor', { course }))}">${m('conflict.open')}</button>
          </li>`
        })}</ul>`}
    </div>
    ${rows.length > 0 && html`<div class="card" data-assistant-draft aria-labelledby="assist-h">
      <h3 id="assist-h">${m('assist.heading')}</h3>
      <p class="small muted">${m('assist.draft')}</p>
      <p>${m('assist.why', { found: rows.length, allowed: n(rules.maxOpenConflicts) })}</p>
      <ul class="plain">${groups.map((group) => html`<li>${group.gaps.length === 0 || group.low === group.high
        ? m('assist.same', { field: named('field', group.field), count: group.count, subjects: group.subjects.join(', '), difference: n(group.gaps.length ? group.low : 0) })
        : m('assist.range', { field: named('field', group.field), count: group.count, subjects: group.subjects.join(', '), low: n(group.low), high: n(group.high) })}</li>`)}</ul>
      <p>${m('assist.next')}</p>
    </div>`}
    <div class="card" data-history>
      <h3>${m('history.heading')}</h3>
      <ul class="plain">${history}</ul>
    </div>
  </section>`
}
