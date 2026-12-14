#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { issueToken } from '../src/auth.js'
import { credentialHash } from '../src/auth-context.js'
import { createPlatformStorage } from '../src/file-storage.js'
import { createAtlasKeys } from '../src/atlas-keys.js'
import { isLocalMode } from '../src/dev-tokens.js'
import { atlasLocalKeyDays } from '../../../src/contracts/atlas-access.js'
import { GOOGLE_SEED_PEOPLE, GOOGLE_SEED_RECORDS, GOOGLE_EXPECTED_ROLES } from '../src/simulated-google.js'

const args = process.argv.slice(2)
const option = name => { const i = args.indexOf(`--${name}`); return i < 0 ? null : args[i + 1] }
if (!args.includes('--local-demo') || !isLocalMode({ env: process.env, host: process.env.PLATFORM_HOST || '127.0.0.1' })) throw Error('This issuer is only for an explicitly selected local demonstration. Use the institution credential authority elsewhere.')
const dataDir = option('data-dir'), output = option('out')
const ttlDays = atlasLocalKeyDays(args.includes('--ttl-days') ? (option('ttl-days') ?? '') : undefined)
if (!dataDir || !output) throw Error('Use --local-demo --data-dir <running platform data directory> --out <private key file>')
const person = GOOGLE_SEED_PEOPLE.find(row => row.login === 'admin')
const record = GOOGLE_SEED_RECORDS.find(row => row.email === person.email)
if (fs.existsSync(output)) throw Error('Choose a new private output file; existing key material is never overwritten.')
const { token, entry } = issueToken({ id: record.id, roles: GOOGLE_EXPECTED_ROLES.admin, ttlMs: ttlDays * 24 * 60 * 60 * 1000 })
fs.mkdirSync(path.dirname(path.resolve(output)), { recursive: true, mode: 0o700 })
fs.writeFileSync(output, token + '\n', { mode: 0o600, flag: 'wx' })
try {
  const storage = createPlatformStorage({ root: path.resolve(dataDir) })
  createAtlasKeys({ storage: storage.records }).install({ ...entry, localDemo: true, credentialId: credentialHash('bearer', token) })
} catch (error) { fs.unlinkSync(output); throw error }
console.log(`Ian Admin key written to ${path.resolve(output)} (owner-readable only). Its value is not printed. Expires at ${entry.expiresAt} (${ttlDays} days); browser session limits are unchanged. Previous Atlas keys and their Atlas sessions for this person are revoked.`)
