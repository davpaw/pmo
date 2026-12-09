/**
 * Inbound text replies (step 8.27.8). logmap-channels (or its provider webhook) calls the platform with the sender's number and the
 * words of a reply. A STOP from a number that carries a student's recorded opt-in ends texts to that student at once: the reminder
 * service refuses every later text whatever the stored consent says. The caller is authenticated with the same proxy token HigherEd
 * uses to call logmap-channels. An authentic call is always answered the same way, so the answer never says whether a number is on
 * file, and neither the number nor the words go into a response or a log.
 */
import { createHash, timingSafeEqual } from 'node:crypto'

const STOP_WORDS = new Set(['stop', 'stopall', 'unsubscribe', 'cancel', 'end', 'quit'])
const digest = (value) => createHash('sha256').update(String(value)).digest()
/** True for a reply whose whole text is a stop word, ignoring case, spaces and closing punctuation. */
export const isStopReply = (text) => typeof text === 'string' && text.length <= 64 && STOP_WORDS.has(text.trim().replace(/[.!\s]+$/u, '').toLowerCase())
/** A number reduced to digits, with the + a provider may drop; two numbers are the same when these match. */
export const numberKey = (value) => {
  if (typeof value !== 'string' || value.length > 32) return null
  const digits = value.replace(/[\s().-]/gu, '').replace(/^\+/u, '')
  return /^[1-9]\d{7,14}$/u.test(digits) ? digits : null
}

export const createInboundSms = ({ token, offers, stop, log = () => {} }) => {
  const expected = digest(token || '')
  /** Constant-time check of the caller's token; an unset token authenticates nobody. */
  const authentic = (presented) => Boolean(token) && typeof presented === 'string' && presented.length <= 512 && timingSafeEqual(digest(presented), expected)
  /** Records the opt-out when the reply is a stop word from a number on file. Returns nothing the caller can learn from. */
  const handle = ({ from, text } = {}) => {
    if (!isStopReply(text)) return
    const key = numberKey(from)
    if (!key) return
    const students = new Set()
    for (const offer of offers()) if (offer?.studentId && offer.smsConsent?.number && numberKey(offer.smsConsent.number) === key) students.add(offer.studentId)
    for (const student of students) stop(student)
    log('reminder.inbound_stop', { matched: students.size })
  }
  return Object.freeze({ authentic, handle })
}
