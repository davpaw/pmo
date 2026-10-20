#!/usr/bin/env node
/**
 * Stand-alone feedback gateway: POST /api/feedback files a note in Jira.
 * Settings come from the environment or the repo's .env.local:
 *   JIRA_BASE_URL, JIRA_EMAIL, JIRA_API_TOKEN, JIRA_FEEDBACK_PROJECT (HEDFB),
 *   JIRA_FEEDBACK_ISSUE_TYPE (Task), FEEDBACK_TOKENS (label=token,...),
 *   FEEDBACK_ORIGINS (comma list of page origins), FEEDBACK_PORT (8790),
 *   FEEDBACK_HOST (127.0.0.1).
 * Production should mount the handler inside the platform server instead, so
 * identity comes from sign-in rather than a shared token.
 */

import { createServer } from 'node:http'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseEnv } from 'node:util'
import { createBearerAuthorizer, createFeedbackHandler, createJiraClient, describeJiraConfig, resolveJiraConfig } from '../src/index.js'

const root = fileURLToPath(new URL('../../..', import.meta.url))
const file = join(root, '.env.local')
const env = { ...(existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : {}), ...process.env }

const config = resolveJiraConfig(env)
const auth = createBearerAuthorizer(env.FEEDBACK_TOKENS)
const origins = String(env.FEEDBACK_ORIGINS ?? '').split(',').map((item) => item.trim()).filter(Boolean)
const handle = createFeedbackHandler({
  jira: createJiraClient({ config }),
  config,
  authorize: auth.authorize,
  origins,
  onEvent: (event) => console.log(JSON.stringify({ at: new Date().toISOString(), ...event })),
})

const server = createServer(async (req, res) => {
  if (await handle(req, res)) return
  if (req.method === 'GET' && req.url === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ ok: true, jira: describeJiraConfig(config), tokens: auth.count, origins: origins.length }))
    return
  }
  res.writeHead(404, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify({ ok: false, error: 'Not found.' }))
})

const port = Number(env.FEEDBACK_PORT) || 8790
const host = env.FEEDBACK_HOST || '127.0.0.1'
server.listen(port, host, () => {
  console.log(`Feedback gateway on http://${host}:${port}/api/feedback`)
  for (const problem of [...config.problems, ...auth.problems]) console.log(`  setup: ${problem}`)
  if (!auth.count) console.log('  setup: FEEDBACK_TOKENS has no usable entry; every request will be refused')
  if (!origins.length) console.log('  setup: FEEDBACK_ORIGINS is empty; browsers on other origins will be refused')
})
