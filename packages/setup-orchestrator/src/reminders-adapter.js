/**
 * Due-date reminders (step 8.27.5): how HigherEd tells an admitted student that an offer or onboarding item is due.
 * Text goes through logmap-channels, the owner's SMS and voice project; HigherEd calls it with a proxy token and never holds
 * a provider credential. Email goes through SMTP when a provider is set up, and is otherwise simulated into a local outbox
 * that says so. Setup records the connection's address, vault references for each credential, how each is rotated and the
 * owner's confirmation; it never holds a value, and it does not call either connection configured until the owner confirms it
 * (G-031). A deployment reads the values from its secret store into the environment keys below, in the git-ignored .env.local.
 * These names must match the platform server's reminder-channels.js (a platform-server test reads this file and fails if they
 * differ). The student's text opt-in is the one captured when the offer is accepted; setup adds no other.
 */
import { checkCredentialReference, revocationFindings, revocationPrompts, rotationSummary } from './credential-references.js'

export const REMINDER_ENV = Object.freeze({
  url: 'LOGMAP_CHANNELS_URL', token: 'LOGMAP_CHANNELS_PROXY_TOKEN',
  smtpHost: 'SMTP_HOST', smtpPort: 'SMTP_PORT', smtpUser: 'SMTP_USER', smtpPassword: 'SMTP_PASSWORD',
  utcOffset: 'REMINDER_UTC_OFFSET_MINUTES',
})
export const REMINDER_PROMPTS = Object.freeze({
  enabled: 'reminders_enabled', url: 'reminders_channels_url', token: 'reminders_channels_token_reference', smsConfirmed: 'reminders_sms_confirmed',
  smtpEnabled: 'reminders_smtp_enabled', smtpHost: 'reminders_smtp_host', smtpPort: 'reminders_smtp_port',
  smtpUser: 'reminders_smtp_user_credential_reference', smtpPassword: 'reminders_smtp_password_reference', smtpConfirmed: 'reminders_smtp_confirmed',
  utcOffset: 'reminders_utc_offset_minutes',
})
const HOST = /^[A-Za-z0-9.-]{1,253}$/
const isChannelsUrl = (value) => { try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password && !url.search && !url.hash } catch { return false } }
const offsetOk = (value) => /^-?\d{1,4}$/.test(String(value)) && Math.abs(Number(value)) <= 14 * 60
const smtpOn = (run) => run.answers?.[REMINDER_PROMPTS.smtpEnabled] === 'yes'
const credentials = (run) => (run.answers?.[REMINDER_PROMPTS.enabled] === 'yes'
  ? [{ id: REMINDER_PROMPTS.token, envKey: REMINDER_ENV.token, label: 'logmap-channels proxy token' }]
  : []).concat(smtpOn(run) ? [{ id: REMINDER_PROMPTS.smtpUser, envKey: REMINDER_ENV.smtpUser, label: 'SMTP user' }, { id: REMINDER_PROMPTS.smtpPassword, envKey: REMINDER_ENV.smtpPassword, label: 'SMTP password' }] : [])

export const REMINDER_ROTATION = 'Text: ask the logmap-channels owner for a replacement proxy token, record its new vault reference here, put the new value in .env.local on the platform server, restart it, confirm that a test reminder to a staff phone with an active opt-in is delivered, then have the old token revoked in logmap-channels and answer the revocation prompt. Email: create a replacement SMTP password at the provider, record its vault reference, update .env.local, restart, confirm one email arrives, then revoke the old password at the provider. Until the new values are in place the platform sends nothing by that channel and the in-app notice still shows.'

export const remindersSetupAdapter = {
  id: 'reminders', title: 'Due-date reminders by text and email',
  detect({ env = {} } = {}) {
    return { detections: { reminderKeysPresent: Object.values(REMINDER_ENV).filter((name) => Boolean(env[name])) }, suggestions: [] }
  },
  getPrompts(run) {
    const a = run.answers || {}
    const prompts = []
    if (!a[REMINDER_PROMPTS.enabled]) prompts.push({ id: REMINDER_PROMPTS.enabled, label: 'Remind admitted students by text and email when an offer or onboarding item is due?', kind: 'choice', required: true, options: [{ value: 'no', label: 'Not yet: students see due dates in HigherEd only; email is simulated' }, { value: 'yes', label: 'Connect reminders' }] })
    if (a[REMINDER_PROMPTS.enabled] !== 'yes') return prompts
    if (!a[REMINDER_PROMPTS.url]) prompts.push({ id: REMINDER_PROMPTS.url, label: 'What is the HTTPS address of your logmap-channels service?', placeholder: 'https://channels.college.edu', kind: 'text', required: true })
    if (!a[REMINDER_PROMPTS.token]) prompts.push({ id: REMINDER_PROMPTS.token, label: 'What vault reference holds the proxy token HigherEd uses to call it?', placeholder: 'vault://college/logmap-channels/proxy-token', kind: 'text', required: true })
    if (!a[REMINDER_PROMPTS.smsConfirmed]) prompts.push({ id: REMINDER_PROMPTS.smsConfirmed, label: 'Do you confirm that logmap-channels may text your students, that it honours STOP, and that HigherEd sends only to students who opted in when accepting their offer?', kind: 'choice', required: true, options: [{ value: 'no', label: 'Not yet' }, { value: 'yes', label: 'Yes, confirmed' }] })
    if (!a[REMINDER_PROMPTS.smtpEnabled]) prompts.push({ id: REMINDER_PROMPTS.smtpEnabled, label: 'Do you have an SMTP provider for reminder email?', kind: 'choice', required: true, options: [{ value: 'no', label: 'No: email is simulated into a local outbox and sends nothing' }, { value: 'yes', label: 'Yes, send through SMTP' }] })
    if (smtpOn(run)) {
      if (!a[REMINDER_PROMPTS.smtpHost]) prompts.push({ id: REMINDER_PROMPTS.smtpHost, label: 'What is the SMTP host?', placeholder: 'smtp.college.edu', kind: 'text', required: true })
      if (!a[REMINDER_PROMPTS.smtpPort]) prompts.push({ id: REMINDER_PROMPTS.smtpPort, label: 'What is the SMTP port? (465 for implicit TLS, or a port that offers STARTTLS)', placeholder: '587', kind: 'text', required: true })
      if (!a[REMINDER_PROMPTS.smtpUser]) prompts.push({ id: REMINDER_PROMPTS.smtpUser, label: 'What vault reference holds the SMTP user?', placeholder: 'vault://college/smtp/user', kind: 'text', required: true })
      if (!a[REMINDER_PROMPTS.smtpPassword]) prompts.push({ id: REMINDER_PROMPTS.smtpPassword, label: 'What vault reference holds the SMTP password?', placeholder: 'vault://college/smtp/password', kind: 'text', required: true })
      if (!a[REMINDER_PROMPTS.smtpConfirmed]) prompts.push({ id: REMINDER_PROMPTS.smtpConfirmed, label: 'Do you confirm this provider may send reminder email for the college?', kind: 'choice', required: true, options: [{ value: 'no', label: 'Not yet' }, { value: 'yes', label: 'Yes, confirmed' }] })
    }
    if (!a[REMINDER_PROMPTS.utcOffset]) prompts.push({ id: REMINDER_PROMPTS.utcOffset, label: 'What is the college\'s offset from UTC in minutes, so quiet hours (9 pm to 8 am) fall at night there?', placeholder: '-300', kind: 'text', required: true })
    return [...prompts, ...revocationPrompts(run, credentials(run))]
  },
  buildConfig(run) {
    const a = run.answers || {}
    return {
      enabled: a[REMINDER_PROMPTS.enabled] === 'yes', channelsUrl: a[REMINDER_PROMPTS.url] || '', tokenReference: a[REMINDER_PROMPTS.token] || '', smsConfirmed: a[REMINDER_PROMPTS.smsConfirmed] === 'yes',
      smtp: smtpOn(run), smtpHost: a[REMINDER_PROMPTS.smtpHost] || '', smtpPort: a[REMINDER_PROMPTS.smtpPort] || '', smtpUserReference: a[REMINDER_PROMPTS.smtpUser] || '', smtpPasswordReference: a[REMINDER_PROMPTS.smtpPassword] || '', smtpConfirmed: a[REMINDER_PROMPTS.smtpConfirmed] === 'yes',
      utcOffsetMinutes: a[REMINDER_PROMPTS.utcOffset] ?? '',
    }
  },
  validate(run) {
    const config = run.moduleConfig?.[this.id] || this.buildConfig(run)
    if (!config.enabled) return []
    const findings = []
    if (!isChannelsUrl(config.channelsUrl)) findings.push('Reminders: an HTTPS address without credentials, query or fragment is required for logmap-channels')
    if (checkCredentialReference(config.tokenReference)) findings.push('Reminders: a vault reference is required for the logmap-channels proxy token')
    if (config.smsConfirmed !== true) findings.push('Reminders: the owner must confirm the text connection before it is marked configured')
    if (config.smtp) {
      if (!HOST.test(config.smtpHost)) findings.push('Reminders: an SMTP host is required')
      if (!/^\d{2,5}$/.test(String(config.smtpPort))) findings.push('Reminders: an SMTP port is required')
      if (checkCredentialReference(config.smtpUserReference)) findings.push('Reminders: a vault reference is required for the SMTP user')
      if (checkCredentialReference(config.smtpPasswordReference)) findings.push('Reminders: a vault reference is required for the SMTP password')
      if (config.smtpConfirmed !== true) findings.push('Reminders: the owner must confirm the email connection before it is marked configured')
    }
    if (!offsetOk(config.utcOffsetMinutes)) findings.push('Reminders: the college\'s offset from UTC, in minutes between -840 and 840, is required for quiet hours')
    return [...findings, ...revocationFindings(run, credentials(run))]
  },
  install(run) {
    const errors = this.validate(run)
    if (errors.length) return { errors }
    const config = run.moduleConfig?.[this.id] || this.buildConfig(run)
    return { resources: {
      remindersState: config.enabled ? 'configured_not_activated' : 'not_connected',
      emailState: config.enabled && config.smtp ? 'configured_not_activated' : 'simulated',
      ...(config.enabled ? {
        channelsUrl: config.channelsUrl, utcOffsetMinutes: Number(config.utcOffsetMinutes), envKeys: Object.values(REMINDER_ENV).filter((name) => config.smtp || !name.startsWith('SMTP_')),
        credentialReferences: { [REMINDER_ENV.token]: config.tokenReference, ...(config.smtp ? { [REMINDER_ENV.smtpUser]: config.smtpUserReference, [REMINDER_ENV.smtpPassword]: config.smtpPasswordReference } : {}) },
        ...(config.smtp ? { smtpHost: config.smtpHost, smtpPort: config.smtpPort } : {}),
      } : {}),
      rotation: rotationSummary(run, credentials(run)), rotationGuide: REMINDER_ROTATION,
      optIn: 'A text goes only to a student whose opt-in was recorded when they accepted their offer, never to one who replied STOP, and not between 9 pm and 8 am. Setup adds no other opt-in.',
      deliveryContract: 'HigherEd POSTs { to, message, channel } to <address>/sms/send with the proxy token and the caller name logmap. A reminder says only that an item is due and to sign in; it is sent at most once per due date and window.',
      failureMode: 'Not configured, refused, unreachable or unconfirmed: nothing is sent, the attempt is retried after a pause up to four times, then logged as failed. The in-app notice still shows. With no SMTP provider email is written to a local outbox marked simulated.',
    } }
  },
}
