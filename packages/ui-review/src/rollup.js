import { SCOPE_ATTRIBUTES } from '../../../src/contracts/review-workspace.js'
import { ROLLUP_LIMIT } from '@highered/review-workspace'
import { button, createFormatters, html, statusPill } from '@highered/shared-ui'
import { messagesFor, plainOf } from './copy.js'

/**
 * The roll-up screen: term, school, campus, major, docket, case. The domain's roll-up decides what exists and which
 * counts are masked; this file only turns that answer into a breadcrumb and rows. A refusal is shown as the general
 * "nothing here" message, so a scope the person lacks looks the same as one that does not exist.
 */
const LEVELS = [...SCOPE_ATTRIBUTES, 'docket']

/** The roll-up answer as plain data: a breadcrumb (each crumb carries the path it returns to) and rows, with cells kept as the domain gave them. */
export const rollupModel = (result) => {
  if (!result || !result.ok) return { ok: false, code: result?.code === 'NO_SCOPE' || result?.code === 'PATH_INVALID' ? result.code : 'NOT_FOUND' }
  const crumbs = [{ level: 'all', path: [] }, ...result.path.map((value, index) => ({ level: SCOPE_ATTRIBUTES[index], value, path: result.path.slice(0, index + 1) }))]
  const base = { ok: true, level: result.level, path: result.path, crumbs, total: result.total }
  if (result.level === 'case') return { ...base, docket: result.docket, stages: result.stages, cases: result.cases }
  return {
    ...base,
    groups: result.groups.map((group) => ({ ...group, path: [...result.path, group.value] })),
    dockets: result.dockets,
    empty: result.groups.length === 0 && result.dockets.length === 0,
  }
}

export const renderRollup = (model, preferences = {}) => {
  const messages = messagesFor(preferences)
  const formats = createFormatters(preferences)
  const say = (id, values) => messages.message(id, values)
  const plain = (id, values) => plainOf(messages.message(id, values))
  const limit = plainOf(formats.number(ROLLUP_LIMIT))
  const cell = (value, one, few) => (value.withheld ? plain('rollup.withheld') : value.few ? plain(few, { limit }) : plain(one, { count: value.value }))
  const cases = (value) => cell(value, 'rollup.cases', 'rollup.few')
  const dockets = (value) => cell(value, 'rollup.dockets', 'rollup.docketsFew')
  if (!model.ok) return html`<section class="card" data-review-rollup role="status"><h2>${say('rollup.title')}</h2><p>${say(model.code === 'NO_SCOPE' || model.code === 'PATH_INVALID' ? `error.${model.code}` : 'rollup.empty')}</p></section>`

  const crumb = (item, last) => {
    const label = item.level === 'all' ? plain('rollup.all') : item.value
    return html`<li${last ? html` aria-current="location"` : ''}>${last ? label : button({ label, data: { action: 'review-rollup-go', path: JSON.stringify(item.path) } })}</li>`
  }
  const nav = html`<nav aria-label="${plain('rollup.nav')}"><ol class="plain row" data-rollup-crumbs>${model.crumbs.map((item, index) => crumb(item, index === model.crumbs.length - 1 && model.level !== 'case'))}</ol></nav>`
  const up = model.path.length > 0 ? button({ label: plain('rollup.up'), data: { action: 'review-rollup-go', path: JSON.stringify(model.path.slice(0, -1)) } }) : ''
  const stageList = (stages) => html`<ul class="plain row">${stages.map((item) => html`<li>${plain('docket.stageCount', { stage: plain(`stage.${item.stage}`), count: item.cell.withheld ? plain('rollup.withheld') : item.cell.few ? plain('rollup.few', { limit }) : plainOf(formats.number(item.cell.value)) })}</li>`)}</ul>`

  if (model.level === 'case') {
    return html`<section class="stack" data-review-rollup data-rollup-level="case" aria-labelledby="review-rollup-title">
      <h2 id="review-rollup-title">${model.docket.title}</h2>
      ${nav}${up}
      <p>${say('rollup.total', { cases: cases(model.total) })}</p>
      ${stageList(model.stages)}
      <h3>${say('rollup.casesList')}</h3>
      ${model.cases.length === 0 ? html`<p>${say('rollup.noCases')}</p>` : html`<ul class="plain">${model.cases.map((item) => html`<li class="card" data-case="${item.id}">${say('rollup.caseRow', { id: item.id, stage: plain(`stage.${item.stage}`) })}
        ${button({ label: plain('case.title'), kind: 'primary', data: { action: 'review-open-case', case: item.id } })}</li>`)}</ul>`}
    </section>`
  }

  const heading = plain(`rollup.level.${LEVELS.includes(model.level) ? model.level : 'docket'}`)
  return html`<section class="stack" data-review-rollup data-rollup-level="${model.level}" aria-labelledby="review-rollup-title">
    <h2 id="review-rollup-title">${say('rollup.title')}</h2>
    ${nav}${up}
    <p>${say('rollup.total', { cases: cases(model.total) })}</p>
    ${model.empty ? html`<p>${say('rollup.empty')}</p>` : ''}
    ${model.groups.length ? html`<h3>${heading}</h3><ul class="plain">${model.groups.map((group) => html`<li class="card" data-group="${group.value}">
      <h4>${group.value}</h4>
      <p>${cases(group.cases)} · ${dockets(group.dockets)}</p>
      ${button({ label: plain('rollup.drill', { name: group.value }), kind: 'primary', data: { action: 'review-rollup-go', path: JSON.stringify(group.path) } })}
    </li>`)}</ul>` : ''}
    ${model.dockets.length ? html`<h3>${say('rollup.directDockets')}</h3><ul class="plain">${model.dockets.map((row) => html`<li class="card" data-docket="${row.id}">
      <h4>${row.title}</h4>
      <p>${cases(row.cases)}</p>
      ${stageList(row.stages)}
      ${button({ label: plain('rollup.drill', { name: row.title }), kind: 'primary', data: { action: 'review-rollup-docket', path: JSON.stringify(model.path), docket: row.id } })}
    </li>`)}</ul>` : ''}
  </section>`
}
