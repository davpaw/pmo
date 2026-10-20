/**
 * Who may file feedback. Pilots and demos use a shared reviewer token per
 * audience; production must use the platform's own identity (see the plan).
 * A token only ever allows filing a note, never reading or changing one.
 */

import { createHash, timingSafeEqual } from 'node:crypto'

const MIN_TOKEN = 16
const digest = (value) => createHash('sha256').update(String(value)).digest()

/**
 * @param {string} spec  "label=token,label=token" (from FEEDBACK_TOKENS)
 * @returns {{ authorize: (req) => Promise<{id: string, role: string} | null>, count: number, problems: string[] }}
 */
export const createBearerAuthorizer = (spec = '') => {
  const problems = []
  const entries = []
  for (const part of String(spec).split(',').map((item) => item.trim()).filter(Boolean)) {
    const at = part.indexOf('=')
    const label = part.slice(0, at).trim()
    const token = part.slice(at + 1).trim()
    if (at < 1 || !/^[A-Za-z0-9._-]{1,40}$/.test(label)) problems.push(`token entry "${part.slice(0, 12)}" needs a label=token form`)
    else if (token.length < MIN_TOKEN) problems.push(`token for ${label} needs at least ${MIN_TOKEN} characters`)
    else entries.push({ label, hash: digest(token) })
  }
  const authorize = async (req) => {
    const match = /^Bearer\s+(\S+)$/.exec(String(req.headers?.authorization ?? ''))
    if (!match) return null
    const presented = digest(match[1])
    let found = null
    for (const entry of entries) if (timingSafeEqual(presented, entry.hash)) found = entry
    return found ? { id: found.label, role: 'reviewer' } : null
  }
  return { authorize, count: entries.length, problems }
}
