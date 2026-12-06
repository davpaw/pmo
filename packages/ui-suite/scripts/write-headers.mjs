#!/usr/bin/env node
/**
 * Builds the suite's deploy headers from the platform API address (step 7.10.39).
 *
 * THE ONE PLACE THE ADDRESS IS SET: the environment variable VITE_PLATFORM_API_URL, the same variable the browser bundle reads.
 * No other source is consulted (not .env files, not arguments).
 *
 *   VITE_PLATFORM_API_URL=https://api.example.edu npm --workspace @highered/ui-suite run build
 *   VITE_PLATFORM_API_URL=http://localhost:8787   npm --workspace @highered/ui-suite run build:local
 *
 * The committed vercel.json is never modified: it stays strict ('self' only) and is the template. This script reads its
 * Content-Security-Policy, replaces connect-src with 'self' plus exactly one origin, and writes the result to dist/vercel.json
 * (build output, not tracked). With no address set the output equals the template. Vercel reads vercel.json from the project root
 * at deploy time, not from dist, so a deployment against a separate API origin must use dist/vercel.json as its configuration;
 * deploying at all needs the owner's confirmation (G-035). The server must list the same origin in PLATFORM_ORIGINS.
 *
 * The address must be a bare origin: https, no path (not even a trailing slash), query, fragment, credentials or wildcard.
 * Plain http is accepted only for loopback, and only with --local (the build:local script). Anything else exits non-zero.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]'])

/** The origin to allow, or null when no address is set. Throws a clear error for anything but a bare, permitted origin. */
export const platformOrigin = (value, { local = false } = {}) => {
  if (value === undefined || value === null || value === '') return null
  const fail = (why) => { throw new Error(`VITE_PLATFORM_API_URL ${JSON.stringify(value)} is not usable: ${why}. Use a bare https origin such as https://api.example.edu${local ? '' : ' (http://localhost is allowed only by build:local)'}.`) }
  let url
  try { url = new URL(value) } catch { return fail('it is not a URL') }
  if (/[*\s;,'"]/.test(value)) fail('it contains a wildcard, space or policy delimiter')
  if (url.username || url.password) fail('it carries credentials')
  if (url.origin !== value) fail('it is not a bare origin (no path, trailing slash, query, fragment, default port or upper-case host)')
  if (url.protocol === 'https:') return url.origin
  if (url.protocol === 'http:' && local && LOOPBACK.has(url.hostname)) return url.origin
  return fail(url.protocol === 'http:' ? 'plain http is allowed only for loopback in a local build' : 'the scheme must be https')
}

/** A copy of the Vercel config whose Content-Security-Policy has connect-src set to 'self' plus the origin. */
export const withConnectSrc = (config, origin) => {
  const copy = structuredClone(config)
  let found = 0
  for (const rule of copy.headers ?? []) for (const header of rule.headers) {
    if (header.key.toLowerCase() !== 'content-security-policy') continue
    header.value = header.value.split(';').map((part) => {
      const trimmed = part.trim()
      if (trimmed.split(/\s+/)[0] !== 'connect-src') return trimmed
      found += 1
      return origin ? `connect-src 'self' ${origin}` : "connect-src 'self'"
    }).filter(Boolean).join('; ')
  }
  if (found !== 1) throw new Error(`vercel.json must carry exactly one connect-src in its Content-Security-Policy (found ${found})`)
  return copy
}

export const writeHeaders = ({ env = process.env, local = false, outDir = join(root, 'dist') } = {}) => {
  const origin = platformOrigin(env.VITE_PLATFORM_API_URL, { local })
  const config = withConnectSrc(JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8')), origin)
  const file = join(outDir, 'vercel.json')
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, `${JSON.stringify(config, null, 2)}\n`)
  return { file, origin }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const { file, origin } = writeHeaders({ local: process.argv.includes('--local') })
    console.log(`write-headers: connect-src 'self'${origin ? ` ${origin}` : ''} -> ${file}`)
  } catch (error) {
    console.error(`write-headers: ${error.message}`)
    process.exit(1)
  }
}
