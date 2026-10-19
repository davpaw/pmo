#!/usr/bin/env node
// Check sign-in with the college's identity provider before pointing the platform at it.
//
//   PLATFORM_OIDC_ISSUER=... PLATFORM_OIDC_AUDIENCE=... PLATFORM_OIDC_JWKS_URI=... \
//   PLATFORM_OIDC_ROLE_MAP_FILE=roles.json [PLATFORM_OIDC_ROLE_CLAIM=groups] \
//   node scripts/check-oidc.mjs [--token-file path]
//
// A token is optional: with one, the check says whether it would be accepted, or which single check failed.
// The token is read from the file (or PLATFORM_OIDC_CHECK_TOKEN); it is never printed.
import fs from 'node:fs'
import path from 'node:path'
import { checkOidc } from '../packages/platform-server/src/oidc-check.js'

const env = process.env
const need = ['ISSUER', 'AUDIENCE', 'JWKS_URI', 'ROLE_MAP_FILE'].filter((name) => !env[`PLATFORM_OIDC_${name}`])
if (need.length) {
  console.error(`Set ${need.map((name) => `PLATFORM_OIDC_${name}`).join(', ')}.`)
  process.exit(2)
}
const flag = process.argv.indexOf('--token-file')
const token = (flag > 0 ? fs.readFileSync(path.resolve(process.argv[flag + 1]), 'utf8') : env.PLATFORM_OIDC_CHECK_TOKEN || '').trim()

let roleMap
try {
  roleMap = JSON.parse(fs.readFileSync(path.resolve(env.PLATFORM_OIDC_ROLE_MAP_FILE), 'utf8'))
} catch (error) {
  console.error(`The role map file could not be read as JSON (${error.message}).`)
  process.exit(2)
}

const report = await checkOidc({
  issuer: env.PLATFORM_OIDC_ISSUER, audience: env.PLATFORM_OIDC_AUDIENCE, jwksUri: env.PLATFORM_OIDC_JWKS_URI,
  roleMap, roleClaim: env.PLATFORM_OIDC_ROLE_CLAIM || 'groups', token: token || undefined,
})
for (const check of report.checks) console.log(`${check.ok ? (check.warn ? 'note' : 'ok  ') : 'FAIL'}  ${check.id}: ${check.message}`)
if (!token && report.ok) console.log('note  token: no token given; pass --token-file to check that a real sign-in is accepted.')
process.exit(report.ok ? 0 : 1)
