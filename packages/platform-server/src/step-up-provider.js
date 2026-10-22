import { createModelGateway, parseBaseUrl, resolveModelConfig } from '@highered/model-gateway'

/**
 * Delivers the one-time code for an SMS or voice decision. It is the `deliver` seam of the step-up in
 * intent-experience: it answers `{ ok: true }` only when the provider accepted the message, and
 * `{ ok: false, reason }` for anything else, so the step-up withdraws the challenge and the decision is denied.
 *
 *   HIGHERED_STEPUP_PROVIDER          airouter | direct. Unset: AIRouter when it is enabled for the models and a key is
 *                                     given, otherwise a directly configured provider when its URL and key are given.
 *   HIGHERED_STEPUP_PROVIDER_URL      The address messages are posted to. Required for direct; for AIRouter it defaults to
 *                                     its base address plus DEFAULT_AIROUTER_PATH.
 *   HIGHERED_STEPUP_PROVIDER_KEY      The provider's credential. Held behind a function; never in status, errors or audit.
 *   HIGHERED_STEPUP_MESSAGE_MODEL     Preferred model to write the notice, chosen for conversation and many languages.
 *                                     Unset: the model gateway's own choice. If no model answers, built-in notices are sent.
 *
 * The notice is written by a model from the channel, the language and the minutes left, with a `{code}` marker.
 * The code, the destination and the person are never sent to a model (G-006); the code is put in afterwards.
 * A model's text is checked and replaced by the built-in notice if it is not a short plain message with the one marker.
 */
export const DEFAULT_AIROUTER_PATH = '/notify/one-time-code'
export const STEP_UP_TIMEOUT_MS = 10_000
const MAX_NOTICE = 200
const DESTINATION = /^\+[1-9]\d{6,14}$/
const LANGUAGE = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/
const MARKER = '{code}'

export class StepUpConfigError extends Error {
  constructor(message) {
    super(message)
    this.name = 'StepUpConfigError'
  }
}

/** Built-in notices, one per language, used with no model or when a model's text cannot be used. */
export const NOTICES = Object.freeze({
  en: (minutes) => `Your HigherEd confirmation code is ${MARKER}. It expires in ${minutes} minutes. If you did not ask for it, ignore this message.`,
  es: (minutes) => `Su código de confirmación de HigherEd es ${MARKER}. Caduca en ${minutes} minutos. Si no lo solicitó, ignore este mensaje.`,
  fr: (minutes) => `Votre code de confirmation HigherEd est ${MARKER}. Il expire dans ${minutes} minutes. Si vous ne l'avez pas demandé, ignorez ce message.`,
  pt: (minutes) => `O seu código de confirmação HigherEd é ${MARKER}. Expira em ${minutes} minutos. Se não o pediu, ignore esta mensagem.`,
  de: (minutes) => `Ihr HigherEd-Bestätigungscode lautet ${MARKER}. Er läuft in ${minutes} Minuten ab. Wenn Sie ihn nicht angefordert haben, ignorieren Sie diese Nachricht.`,
  zh: (minutes) => `您的 HigherEd 确认码是 ${MARKER}，${minutes} 分钟后失效。如非本人操作，请忽略此消息。`,
  vi: (minutes) => `Mã xác nhận HigherEd của bạn là ${MARKER}. Mã hết hạn sau ${minutes} phút. Nếu bạn không yêu cầu, hãy bỏ qua tin nhắn này.`,
})

const baseLanguage = (language) => (typeof language === 'string' && LANGUAGE.test(language) ? language.split('-')[0].toLowerCase() : null)

/** A voice call reads digits one at a time, so they are separated. */
const forChannel = (channel, code) => (channel === 'voice' ? code.split('').join(', ') : code)

const minutesLeft = (expiresAt, now) => {
  const left = Date.parse(expiresAt) - now()
  return Number.isFinite(left) && left > 0 ? Math.max(1, Math.ceil(left / 60_000)) : 5
}

/** Accepts a model's text only if it is one short plain sentence group with the single marker. */
const usableNotice = (text) => {
  if (typeof text !== 'string') return null
  const clean = text.trim().replace(/^["“]|["”]$/g, '').trim()
  if (!clean || clean.length > MAX_NOTICE || /[\r\n]/.test(clean)) return null
  if (clean.split(MARKER).length !== 2) return null
  if (/https?:|www\.|@|\{|\}/i.test(clean.replace(MARKER, ''))) return null
  if (/\d{4,}/.test(clean)) return null
  return clean
}

const messagePrompt = ({ channel, language, minutes }) => ({
  system: [
    'You write one short notice that delivers a one-time confirmation code for a college approval.',
    `Reply with the notice text only, under ${MAX_NOTICE} characters, on one line, with no link and no quotation marks.`,
    `Put the exact marker ${MARKER} where the code goes, once. Mention that it expires in ${minutes} minutes and that the reader can ignore it if they did not ask.`,
    channel === 'voice' ? 'It will be read aloud by a phone call, so keep it natural to speak.' : 'It will be sent as a text message.',
    'Write in the language given in the request, in a plain, courteous tone.',
  ].join(' '),
  user: JSON.stringify({ language: language || 'en', channel, minutes }),
})

const readConfig = (env) => {
  const read = (name) => (typeof env[name] === 'string' ? env[name].trim() : '')
  const requested = read('HIGHERED_STEPUP_PROVIDER').toLowerCase()
  const url = read('HIGHERED_STEPUP_PROVIDER_URL')
  const key = read('HIGHERED_STEPUP_PROVIDER_KEY')
  const messageModel = read('HIGHERED_STEPUP_MESSAGE_MODEL')
  const airouterOn = read('HIGHERED_AI_AIROUTER_ENABLED') === 'true'

  if (requested && !['airouter', 'direct'].includes(requested)) {
    throw new StepUpConfigError('HIGHERED_STEPUP_PROVIDER must be airouter or direct.')
  }
  if (!requested && !url && !key) return { mode: 'off' }
  const mode = requested || (airouterOn && !url ? 'airouter' : 'direct')
  if (!key) throw new StepUpConfigError('Step-up delivery is half set up: HIGHERED_STEPUP_PROVIDER_KEY is required.')

  let target = url
  let scheme = 'Bearer'
  if (mode === 'airouter') {
    if (!airouterOn) throw new StepUpConfigError('HIGHERED_STEPUP_PROVIDER=airouter needs HIGHERED_AI_AIROUTER_ENABLED=true.')
    const base = read('HIGHERED_AI_AIROUTER_BASE_URL')
    if (!url && !base) throw new StepUpConfigError('AIRouter delivery needs HIGHERED_AI_AIROUTER_BASE_URL or HIGHERED_STEPUP_PROVIDER_URL.')
    target = url || `${base.replace(/\/+$/, '')}${DEFAULT_AIROUTER_PATH}`
    scheme = read('HIGHERED_AI_AIROUTER_AUTH_SCHEME') || 'Bearer'
    if (!/^[A-Za-z]{1,20}$/.test(scheme)) throw new StepUpConfigError('HIGHERED_AI_AIROUTER_AUTH_SCHEME is not a word.')
  } else if (!url) {
    throw new StepUpConfigError('Step-up delivery is half set up: HIGHERED_STEPUP_PROVIDER_URL is required.')
  }
  const parsed = parseBaseUrl(target)
  if (parsed.error) throw new StepUpConfigError(`The step-up provider address ${parsed.error}.`)
  return { mode, url: parsed.url, key, scheme, messageModel }
}

/**
 * @param {{ env?: object, fetchImpl?: typeof fetch, gateway?: object, now?: () => number }} options
 *   `gateway` writes the notice; it defaults to one built from the same environment's model settings.
 * @returns {{ mode: 'off'|'airouter'|'direct', deliver: Function, describe: () => object }}
 *   With `mode` off there is no provider, so `deliver` fails closed.
 */
export const stepUpProviderFromEnvironment = ({
  env = process.env,
  fetchImpl = globalThis.fetch,
  gateway = null,
  now = Date.now,
  timeoutMs = STEP_UP_TIMEOUT_MS,
} = {}) => {
  const config = readConfig(env)
  if (config.mode === 'off') {
    return {
      mode: 'off',
      deliver: async () => ({ ok: false, reason: 'provider_not_configured' }),
      describe: () => ({ mode: 'off', host: null, messageModel: null, keyConfigured: false }),
    }
  }
  const secret = () => config.key
  const models = gateway ?? createModelGateway({ config: resolveModelConfig(env), fetch: fetchImpl })

  const compose = async ({ channel, language, minutes }) => {
    const lang = baseLanguage(language)
    const builtIn = (NOTICES[lang] || NOTICES.en)(minutes)
    try {
      const done = await models.complete({ ...messagePrompt({ channel, language: lang, minutes }), task: 'conversation', ...(config.messageModel ? { preferredModel: config.messageModel } : {}) })
      const text = done?.ok ? usableNotice(done.data?.text) : null
      return text || builtIn
    } catch {
      return builtIn
    }
  }

  const deliver = async ({ actorId, channel, code, challengeId, expiresAt, destination, language } = {}) => {
    if (channel !== 'sms' && channel !== 'voice') return { ok: false, reason: 'unsupported_channel' }
    if (typeof code !== 'string' || !/^\d{4,10}$/.test(code)) return { ok: false, reason: 'bad_code' }
    if (typeof destination !== 'string' || !DESTINATION.test(destination)) return { ok: false, reason: 'bad_destination' }

    const notice = await compose({ channel, language, minutes: minutesLeft(expiresAt, now) })
    const body = notice.replace(MARKER, () => forChannel(channel, code))

    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const response = await fetchImpl(config.url, {
        method: 'POST',
        redirect: 'error',
        signal: controller.signal,
        headers: { 'content-type': 'application/json', authorization: `${config.scheme} ${secret()}` },
        body: JSON.stringify({
          kind: 'one_time_code',
          channel,
          to: destination,
          language: baseLanguage(language) || 'en',
          body,
          expiresAt,
          reference: String(challengeId ?? '').slice(0, 80),
          ...(actorId ? { subject: String(actorId).slice(0, 80) } : {}),
        }),
      })
      if (!response.ok) return { ok: false, reason: response.status === 401 || response.status === 403 ? 'provider_auth' : 'provider_rejected' }
      const answer = await response.json().catch(() => null)
      if (answer && (answer.ok === false || answer.accepted === false)) return { ok: false, reason: 'provider_rejected' }
      return { ok: true }
    } catch (error) {
      return { ok: false, reason: error?.name === 'AbortError' ? 'provider_timeout' : 'provider_unreachable' }
    } finally {
      clearTimeout(timer)
    }
  }

  return {
    mode: config.mode,
    deliver,
    /** What an operator may see: where messages go and which model is preferred. Never the key. */
    describe: () => ({ mode: config.mode, host: new URL(config.url).host, messageModel: config.messageModel || null, keyConfigured: secret() !== '' }),
  }
}
