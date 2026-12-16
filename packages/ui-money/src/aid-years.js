import { button, createFormatters, createMessages, html, statusPill, toHtml } from '@highered/shared-ui'
import { pausedNote } from '@highered/ui-kernel'
import { aidData } from './data.js'
import { AID_YEARS_MESSAGES } from './aid-years-copy.js'

/** The renewal rate the reviewer models by default, and the bounds of what can be entered. */
export const DEFAULT_RENEWAL_RATE = 100
export const isRenewalRate = (value) => Number.isInteger(value) && value >= 0 && value <= 100

/** The aid year after "2026-27" is "2027-28"; anything not in that shape has no named next year. */
export const nextAidYearName = (name) => {
  const match = /^(\d{4})-(\d{2})$/.exec(String(name || ''))
  if (!match) return null
  const start = Number(match[1]) + 1
  return `${start}-${String((Number(match[2]) + 1) % 100).padStart(2, '0')}`
}

/**
 * Counts and totals only, from the server's aggregate work units: the aid-year totals, the same totals by award type,
 * and the awards the screen leaves out because a student declined them (the Disbursement page counts those too).
 */
export const aidYearsModel = (service = aidData()) => {
  const overview = service.multiYearOverview()
  const awards = service.tables.aidAwards
  const kept = awards.filter((award) => award.status !== 'declined')
  const types = new Map()
  for (const award of kept) {
    const row = types.get(award.type) || {}
    row[award.aidYear] = (row[award.aidYear] || 0) + award.amountCents
    types.set(award.type, row)
  }
  const last = overview.years[overview.years.length - 1]
  return {
    ...overview,
    types: [...types.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([type, byYear]) => ({ type, byYear })),
    counted: kept.length,
    all: service.disbursementOverview().awards,
    declined: awards.length - kept.length,
    nextYear: last ? nextAidYearName(last.aidYear) : null,
  }
}

export const modeledCents = (allRenewsCents, ratePercent) => Math.round(allRenewsCents * ratePercent / 100)

/** Formatters and messages for one person's locale; the numbers are plain text so a message can hold them. */
export const aidYearsText = (state) => {
  const preferences = state?.preferences || {}
  const messages = createMessages(AID_YEARS_MESSAGES, preferences)
  const { locale } = createFormatters(preferences)
  const number = (value, options) => new Intl.NumberFormat(locale, options).format(value)
  return {
    locale,
    t: (id, values) => messages.message(id, values),
    number,
    money: (cents) => new Intl.NumberFormat(locale, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(cents / 100),
    percent: (whole) => new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 }).format(whole / 100),
    change: (value) => new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' }).format(value),
  }
}

export const renderMultiYear = (state) => renderAidYears(state, aidData())

/** The same screen drawn from any student-aid service, so a test can hold several aid years. */
export const renderAidYears = (state, service) => {
  const model = aidYearsModel(service)
  const { t, number, money, percent, change } = aidYearsText(state)
  const rate = isRenewalRate(state.aidRenewalRate) ? state.aidRenewalRate : DEFAULT_RENEWAL_RATE
  const years = model.years
  const trend = (year, index) => {
    const before = years[index - 1]
    if (!before) return t('years.first')
    return before.totalCents > 0 ? change((year.totalCents - before.totalCents) / before.totalCents) : '—'
  }
  return html`<section aria-labelledby="years-h" data-aid-years>
    <h1 id="years-h">${t('title')}</h1>
    ${pausedNote(state)}
    <p>${t('intro')}</p>
    <p class="small muted" data-years-source>${t('source')}</p>
    <div class="card" data-years-card="years">
      <h2>${t('years.title')}</h2>
      ${years.length === 0 ? html`<p>${t('types.none')}</p>` : html`<div class="table-wrap"><table><caption>${t('years.caption')}</caption><thead><tr><th scope="col">${t('years.year')}</th><th scope="col">${t('years.awards')}</th><th scope="col">${t('years.total')}</th><th scope="col">${t('years.change')}</th></tr></thead><tbody>${years.map((year, index) => html`<tr data-year="${year.aidYear}"><th scope="row">${year.aidYear}</th><td>${number(year.awards)}</td><td>${money(year.totalCents)}</td><td>${trend(year, index)}</td></tr>`)}</tbody></table></div>`}
      <p class="small muted" data-years-count>${years.length === 1 ? t('years.one', { year: years[0].aidYear }) : t('years.many', { count: years.length })}</p>
    </div>
    <div class="card" data-years-card="types">
      <h2>${t('types.title')}</h2>
      ${model.types.length === 0 ? html`<p>${t('types.none')}</p>` : html`<div class="table-wrap"><table><caption>${t('types.caption')}</caption><thead><tr><th scope="col">${t('types.type')}</th>${years.map((year) => html`<th scope="col">${year.aidYear}</th>`)}</tr></thead><tbody>${model.types.map((row) => html`<tr data-type="${row.type}"><th scope="row">${row.type}</th>${years.map((year) => html`<td>${money(row.byYear[year.aidYear] || 0)}</td>`)}</tr>`)}</tbody></table></div>`}
    </div>
    <div class="card" data-years-card="reconciliation">
      <h2>${t('recon.title')}</h2>
      <p data-years-recon>${t('recon.body', { counted: number(model.counted), all: number(model.all), declined: model.declined })}</p>
    </div>
    <div class="card" data-years-card="borrowing">
      <h2>${t('loans.title')}</h2>
      <dl class="impact">
        <div><dt>${t('loans.students')}</dt><dd>${number(model.students)}</dd></div>
        <div><dt>${t('loans.total')}</dt><dd>${money(model.loanToDateCents)}</dd></div>
      </dl>
      <p class="small muted">${t('loans.help')}</p>
    </div>
    <form class="card" data-years-card="model" data-form="renewal-rate" aria-live="polite">
      <div class="row row--between"><h2>${t('model.title')}</h2><span data-modeled>${statusPill({ label: t('model.modeled'), tone: 'info' })}</span></div>
      <dl class="impact">
        <div><dt>${t('model.renewable')}</dt><dd>${number(model.withOutlook)}</dd></div>
        <div><dt>${model.nextYear ? t('model.allRenewsYear', { year: model.nextYear }) : t('model.allRenews')}</dt><dd>${money(model.ifRenewedCents)}</dd></div>
      </dl>
      <div class="field"><label for="renewal-rate">${t('model.label')}</label>
        <input id="renewal-rate" name="rate" type="number" inputmode="numeric" min="0" max="100" step="1" value="${rate}" aria-describedby="renewal-rate-hint" /></div>
      <p class="small muted" id="renewal-rate-hint">${t('model.hint')}</p>
      ${state.aidRenewalError && html`<div class="notice notice--warn" role="alert" data-renewal-error>${t('model.error')}</div>`}
      ${button({ label: t('model.apply'), kind: 'primary', type: 'submit' })}
      <p data-model-result>${t('model.result', { rate: percent(rate), amount: money(modeledCents(model.ifRenewedCents, rate)) })}</p>
      <p class="small muted" data-model-range>${t('model.range', { low: money(0), high: money(model.ifRenewedCents) })}</p>
      <p class="small muted">${t('model.caution')}</p>
    </form>
  </section>`
}

/**
 * The assistant's modeled drafts for this screen. They explain; they do not set the rate, change an award or decide
 * anything. The reviewer sets the rate on the screen.
 */
export const aidYearsAnswer = (ctx, utterance) => {
  const text = String(utterance || '')
  const { t: message, money, percent, number } = aidYearsText(ctx.get?.())
  // The answer is stored and drawn as plain text, which the shell escapes; these messages hold no markup characters.
  const t = (id, values) => toHtml(message(id, values))
  const model = aidYearsModel()
  const match = /(\d{1,3})\s*%|(\d{1,3})\s*(?:percent|por ciento)/i.exec(text)
  const rate = match ? Number(match[1] ?? match[2]) : null
  const lines = []
  let title = t('ask.recon.title')
  if (rate !== null && isRenewalRate(rate)) {
    title = t('ask.title', { rate: percent(rate) })
    lines.push(t('ask.line.model', { rate: percent(rate), amount: money(modeledCents(model.ifRenewedCents, rate)), high: money(model.ifRenewedCents) }))
  }
  lines.push(t('ask.line.recon', { counted: number(model.counted), all: number(model.all), declined: model.declined }))
  lines.push(t('ask.line.keep'))
  return { kind: 'info', basis: 'modeled', title, lines, action: { label: t('ask.open'), route: 'aid-multi-year' } }
}
