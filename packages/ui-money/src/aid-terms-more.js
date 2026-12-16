import { button, createFormatters, createMessages, html, toHtml } from '@highered/shared-ui'
import { SMALL_COUNT } from '@highered/aid-eligibility'
import { AID_TERMS_MESSAGES } from './aid-terms-copy.js'
import { AID_TERMS, eligibilityData } from './data.js'

export const TERMS_REQUEST_TOPICS = Object.freeze(['timeframe', 'requirements', 'renewal'])
export const TERMS_REQUEST_REASON_MAX = 500
/** A student is "close" once they have attempted this share of the maximum timeframe. */
export const NEAR_LIMIT_PERCENT = 90

/** The request a reviewer drafted, or null if the topic or reason is not allowed. The reason is text from the person, escaped when drawn. */
export const cleanTermsRequest = ({ topic, reason } = {}) => {
  const text = String(reason ?? '').trim()
  if (!TERMS_REQUEST_TOPICS.includes(topic) || text.length > TERMS_REQUEST_REASON_MAX) return null
  return { topic, reason: text }
}

export const termsText = (state) => {
  const preferences = state?.preferences || {}
  const messages = createMessages(AID_TERMS_MESSAGES, preferences)
  const { locale, timeZone } = createFormatters(preferences)
  const number = (value, options) => new Intl.NumberFormat(locale, options).format(value)
  const when = (value) => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(new Date(value))
  return { locale, t: (id, values) => messages.message(id, values), number, when }
}

/** Students who have attempted at least the near-limit share of the timeframe, counted only; read from the eligibility records. */
export const studentsNearLimit = (limit, service = eligibilityData()) => {
  const floor = limit * NEAR_LIMIT_PERCENT / 100
  return service.tables.students.filter((student) => (service.eligibilityFor(student.id)?.standing?.attempted ?? 0) >= floor).length
}

const two = { minimumFractionDigits: 2, maximumFractionDigits: 2 }

/** The effective rule in plain words, with examples taken from the values passed in. */
export const plainRuleCard = (state, terms) => {
  const { t, number, locale } = termsText(state)
  const { timeframe, requirements, renewalTerms } = terms
  const rule = terms.rule ?? AID_TERMS.rule
  const award = Object.entries(renewalTerms)[0]
  return html`<div class="card" data-terms-plain>
    <h2>${t('plain.title')}</h2>
    <p data-plain="rule">${t('plain.rule', { gpa: number(rule.minGpa, two), pace: number(rule.minPace) })}</p>
    <p data-plain="timeframe">${timeframe ? t('plain.timeframe.set', { credits: number(timeframe.maxAttemptedCredits), within: number(timeframe.maxAttemptedCredits), over: number(timeframe.maxAttemptedCredits + 1) }) : t('plain.timeframe.unset')}</p>
    ${requirements.length > 0 && html`<p data-plain="requirements">${t('plain.requirements', { count: requirements.length, names: new Intl.ListFormat(locale, { style: 'long', type: 'conjunction' }).format(requirements.map((item) => item.label || item.id)) })}</p>`}
    <p data-plain="renewal">${award
      ? t('plain.renewal.example', { award: award[0], gpa: number(award[1].minGpa ?? rule.minGpa, two), pace: number(award[1].minPace ?? rule.minPace) })
      : t('plain.renewal.none')}</p>
    <p class="small muted">${t('plain.measured')} ${button({ label: t('plain.link'), data: { action: 'navigate', route: 'eligibility' } })}</p>
    <p class="small muted">${t('plain.source')}</p>
  </div>`
}

/** How many students are close to the maximum timeframe, shown only when one is set; a small count is a floor. */
export const nearLimitCard = (state, terms, service) => {
  const { t, number } = termsText(state)
  const limit = terms.timeframe?.maxAttemptedCredits
  if (!limit) return html`<div class="card" data-terms-near><h2>${t('near.title')}</h2><p>${t('near.unset')}</p></div>`
  const count = studentsNearLimit(limit, service)
  const values = { count, pct: number(NEAR_LIMIT_PERCENT), credits: number(limit), min: number(SMALL_COUNT) }
  return html`<div class="card" data-terms-near><h2>${t('near.title')}</h2><p data-near-count>${count > 0 && count < SMALL_COUNT ? t('near.floor', values) : t('near.count', values)}</p></div>`
}

// The label is a fixed message with no markup characters, so it can be a plain value inside the sentence.
const topicLabel = (t, topic) => toHtml(t(`request.topic.${topic}`))
const bodyOf = (t, item) => item.reason ? t('request.body.reason', { topic: topicLabel(t, item.topic), reason: item.reason }) : t('request.body.none', { topic: topicLabel(t, item.topic) })

/** Who changes the terms, and for a reviewer the draft-then-confirm request to the aid director; the director sees what was sent. */
export const whoCard = (state) => {
  const { t, when } = termsText(state)
  const reviewer = state.role === 'aid-reviewer'
  const director = state.role === 'aid-director'
  const draft = state.termsRequestDraft
  const requests = state.termsRequests || []
  return html`<div class="card" data-terms-who>
    <h2>${t('who.title')}</h2>
    <p data-who>${reviewer ? t('who.reviewer') : director ? t('who.director') : t('who.other')}</p>
  </div>
  ${reviewer && html`<div class="card" data-terms-request>
    <h2>${t('request.title')}</h2>
    <p class="small muted">${t('request.intro')}</p>
    ${state.termsRequestError && html`<div class="notice notice--warn" role="alert" data-request-error>${t('request.error', { max: TERMS_REQUEST_REASON_MAX })}</div>`}
    <form data-form="terms-request">
      <div class="fields">
        <div class="field"><label for="terms-topic">${t('request.topic')}</label>
          <select id="terms-topic" name="topic">${TERMS_REQUEST_TOPICS.map((topic) => html`<option value="${topic}" ${draft?.topic === topic ? 'selected' : ''}>${t(`request.topic.${topic}`)}</option>`)}</select></div>
        <div class="field"><label for="terms-reason">${t('request.reason', { max: TERMS_REQUEST_REASON_MAX })}</label>
          <textarea id="terms-reason" name="reason" rows="3" maxlength="${TERMS_REQUEST_REASON_MAX}">${draft?.reason ?? ''}</textarea></div>
      </div>
      ${button({ label: t('request.draft'), type: 'submit' })}
    </form>
    ${draft && html`<div data-request-draft>
      <h3>${t('request.preview')}</h3>
      <blockquote data-request-text>${bodyOf(t, draft)}</blockquote>
      ${state.termsRequestStage === 'confirm'
        ? html`<p role="alert" data-request-confirm>${t('request.confirm')}</p>
          <div class="row">${button({ label: t('request.yes'), kind: 'primary', data: { action: 'terms-request-send' } })}${button({ label: t('request.cancel'), data: { action: 'terms-request-cancel' } })}</div>`
        : button({ label: t('request.send'), kind: 'primary', data: { action: 'terms-request-ask' } })}
    </div>`}
    ${requests.length > 0 && html`<p class="small muted" role="status" data-request-sent>${t('request.sent')}</p>`}
  </div>`}
  ${(reviewer || director) && html`<div class="card" data-terms-requests>
    <h2>${t('requests.title')}</h2>
    ${requests.length === 0 ? html`<p class="small muted">${t('requests.none')}</p>` : html`<ul class="plain">${requests.map((item) => html`<li data-request="${item.id}"><span class="small muted">${t('requests.from', { who: item.by, when: when(item.at) })}</span><p>${bodyOf(t, item)}</p></li>`)}</ul>`}
  </div>`}`
}

/** The assistant's plain-words explanation of the terms in force. It explains; the request is drafted and sent on the screen after confirmation. */
export const termsAnswer = (ctx, terms) => {
  const state = ctx.get?.()
  const { t: message, number } = termsText(state)
  const t = (id, values) => toHtml(message(id, values))
  const { timeframe, renewalTerms } = terms
  const rule = terms.rule ?? AID_TERMS.rule
  const lines = [t('plain.rule', { gpa: number(rule.minGpa, two), pace: number(rule.minPace) })]
  lines.push(timeframe ? t('plain.timeframe.set', { credits: number(timeframe.maxAttemptedCredits), within: number(timeframe.maxAttemptedCredits), over: number(timeframe.maxAttemptedCredits + 1) }) : t('plain.timeframe.unset'))
  const award = Object.entries(renewalTerms)[0]
  lines.push(award ? t('plain.renewal.example', { award: award[0], gpa: number(award[1].minGpa ?? rule.minGpa, two), pace: number(award[1].minPace ?? rule.minPace) }) : t('plain.renewal.none'))
  if (state?.role === 'aid-reviewer') lines.push(t('who.reviewer'))
  return { title: t('title'), lines, action: { label: t('request.title'), route: 'aid-terms' } }
}
