/** The local inbox of approved Jira changes (.data/ is git-ignored). */

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

export const INBOX = '.data/pmo/changes.json'

/** What an approved issue still lacks before the PMO can plan it. */
export const gapsFor = (item) => [
  ...(item.acceptance ? [] : ['acceptance criteria']),
  ...(item.module ? [] : ['module']),
  ...(item.priority ? [] : ['priority']),
  ...(item.environment ? [] : ['environment']),
]

export const readInbox = (root) => {
  const file = join(root, INBOX)
  if (!existsSync(file)) return null
  try {
    const data = JSON.parse(readFileSync(file, 'utf8'))
    return Array.isArray(data?.items) ? data : null
  } catch { return null }
}

export const writeInbox = (root, inbox) => {
  const file = join(root, INBOX)
  mkdirSync(dirname(file), { recursive: true })
  const temporary = `${file}.tmp`
  writeFileSync(temporary, `${JSON.stringify(inbox, null, 2)}\n`)
  renameSync(temporary, file)
}
