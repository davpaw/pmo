import { createFormatters, html, statusPill } from '@highered/shared-ui'
import { mineOf } from '@highered/ui-lifecycle'
import { noticeMessages, plainOf } from './notices-copy.js'
import { groupNotices, noticeKind, noticeSource, smsConsentAt } from './notices-model.js'

const CHANNEL_KEY = { 'in-app': 'channel.inApp', email: 'channel.email', sms: 'channel.sms' }

const languageName = (preferences) => {
  const language = String(preferences.language || 'en-US')
  try { return new Intl.DisplayNames([preferences.locale || language], { type: 'language' }).of(language) || language } catch { return language }
}

/** A channel row: its name, a labelled switch that shows the current state, the address used and its verification. */
const channelRow = (state, m, channel, on) => {
  const key = channel === 'email' ? 'email' : 'sms'
  return html`<li class="consent" data-channel-row="${channel}"><div>
      <strong id="pref-${channel}">${m.message(`${key}.name`)}</strong>
      <p class="muted" id="pref-${channel}-detail">${m.message(`${key}.detail`)}</p>
      <p class="muted" data-address="${channel}">${m.message(`${key}.address`)} ${m.message('address.unknown')}</p>
      <p class="muted" data-verification="${channel}">${statusPill({ label: m.message('verify.unavailable'), tone: 'neutral' })} ${m.message('verify.help')}</p>
    </div>
    <button type="button" class="switch" role="switch" aria-checked="${String(on)}" aria-labelledby="pref-${channel}" aria-describedby="pref-${channel}-detail" data-action="toggle-notice" data-channel="${channel}"><span class="switch-text">${on ? m.message('state.on') : m.message('state.off')}</span></button></li>`
}

const consentBlock = (state, m, f, on) => {
  const at = smsConsentAt(state)
  return html`<section class="card" aria-labelledby="consent-title" data-sms-consent="${on ? 'given' : 'none'}">
    <h3 id="consent-title">${m.message('consent.title')}</h3>
    <p id="consent-wording">${m.message('consent.wording')}</p>
    ${on
    ? html`<p data-consent-date>${at ? m.message('consent.givenOn', { date: plainOf(f.dateTime(at)) }) : m.message('consent.givenNoDate')}</p>
      <button type="button" class="btn" data-action="withdraw-sms-consent" data-channel="sms">${m.message('consent.withdraw')}</button>`
    : html`<p class="muted">${m.message('consent.off')} ${m.message('consent.pending')}</p>
      <button type="button" class="btn btn--primary" aria-describedby="consent-wording" data-action="confirm-sms-consent" data-channel="sms">${m.message('consent.agree')}</button>`}
  </section>`
}

const noticeItem = (state, m, f, notice) => {
  const kind = noticeKind(notice)
  const source = m.message(`source.${noticeSource(notice)}`)
  const channels = notice.channels.map((channel) => plainOf(m.message(CHANNEL_KEY[channel] || 'channel.inApp')))
  return html`<li data-notice="${notice.event}" data-kind="${kind}">
    <div class="row row--between"><strong>${notice.title}</strong><span class="row">${statusPill({ label: m.message(`kind.${kind}`), tone: kind === 'decision' ? 'warn' : kind === 'action' ? 'info' : 'neutral' })}${!notice.read && statusPill({ label: m.message('inbox.new'), tone: 'info' })}</span></div>
    <p>${notice.body}</p>
    <p class="muted" data-at="${notice.at}">${m.message('source.line', { source: plainOf(source), date: plainOf(f.dateTime(notice.at)) })} ${m.message('channels.sent', { channels: plainOf(f.list(channels)) })}${notice.withheld ? html` ${m.message('withheld')}` : ''}</p>
  </li>`
}

export const renderNotices = (state) => {
  const preferences = state.preferences || {}
  const m = noticeMessages(preferences)
  const f = createFormatters(preferences)
  const app = mineOf(state)
  const own = state.notices.filter((notice) => notice.appId === app.id)
  const { unread, earlier } = groupNotices(own)
  const smsOn = Boolean(state.noticePrefs.sms)
  const group = (id, items) => items.length > 0 && html`<h3 id="inbox-${id}" class="inbox-group">${m.message(`inbox.${id}`)}</h3><ol class="log" aria-labelledby="inbox-${id}">${items.map((notice) => noticeItem(state, m, f, notice))}</ol>`
  return html`<div class="stack" data-notices>
    <header><h1>${m.message('title')} <span class="count" aria-label="${plainOf(m.message('unreadLabel', { count: unread.length }))}">${f.number(unread.length)}</span></h1>
      <p class="muted">${m.message('intro')}</p></header>
    <section class="card" aria-labelledby="prefs-title">
      <h2 id="prefs-title">${m.message('channels.title')}</h2>
      <p class="muted">${m.message('channels.help')}</p>
      <ul class="plain consent-list">
        <li class="consent"><div><strong>${m.message('inApp.name')}</strong><p class="muted">${m.message('inApp.detail')}</p></div>${statusPill({ label: m.message('state.always'), tone: 'ok' })}</li>
        ${channelRow(state, m, 'email', Boolean(state.noticePrefs.email))}
        ${channelRow(state, m, 'sms', smsOn)}
      </ul>
      ${consentBlock(state, m, f, smsOn)}
    </section>
    <section class="card" aria-labelledby="locale-title" data-notice-locale>
      <h2 id="locale-title">${m.message('prefs.title')}</h2>
      <p>${m.message('prefs.body', { zone: f.timeZone, language: languageName(preferences) })}</p>
    </section>
    <section class="card" aria-labelledby="inbox-title">
      <div class="row row--between"><h2 id="inbox-title">${m.message('inbox.title')}</h2>${unread.length > 0 && html`<button type="button" class="btn btn--quiet" data-action="read-notices">${m.message('inbox.markAll')}</button>`}</div>
      ${own.length ? html`${group('unread', unread)}${group('earlier', earlier)}` : html`<p class="muted">${m.message('inbox.empty')}</p>`}
    </section>
  </div>`
}
