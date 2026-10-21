/**
 * `pmo agent ...`: set up and inspect the PMO Agent's model connection.
 * Prompts are injectable so tests never touch a terminal.
 */

import { createInterface } from 'node:readline'
import { Writable } from 'node:stream'
import { describeAgentConfig, DEFAULT_BASE_URL, parseBaseUrl, resolveAgentConfig } from '../agent/config.js'
import { CHARTER_VERSION } from '../agent/instructions.js'
import { ENV_FILE, loadAgentEnv, loadKnowledge, writeAgentEnv } from './agent-sources.js'
import { createAgentService, verifyKey } from '../agent/service.js'

/** Asks on the terminal. A secret answer is not echoed. */
export const terminalPrompt = (question, { secret = false } = {}) => new Promise((resolve) => {
  let muted = false
  const output = new Writable({ write(chunk, encoding, done) { if (!muted) process.stdout.write(chunk, encoding); done() } })
  const rl = createInterface({ input: process.stdin, output, terminal: Boolean(process.stdin.isTTY) })
  rl.question(question, (answer) => {
    muted = false
    if (secret) process.stdout.write('\n')
    rl.close()
    resolve(answer.trim())
  })
  muted = secret
})

const verdicts = {
  ready: 'ready (the model accepted the key)',
  rejected: 'not ready (the model rejected the key)',
  not_found: 'not ready (the model or address was not found)',
  unverified: 'not verified (the model could not be checked just now)',
}

const show = async (out, root, fetchImpl) => {
  const config = resolveAgentConfig(loadAgentEnv(root))
  const info = describeAgentConfig(config)
  let check = null
  if (info.configured) check = await verifyKey({ config, fetchImpl })
  out.log(`agent: ${check ? verdicts[check.state] : 'not ready (settings incomplete)'}`)
  out.log(`  settings from: ${info.source}`)
  out.log(`  model: ${info.model || '(not set)'}`)
  out.log(`  host: ${info.host || '(not set)'}`)
  out.log(`  key: ${info.keySet ? 'set (hidden)' : 'not set'}`)
  for (const issue of info.issues) out.log(`  problem: ${issue}`)
  if (check?.message) out.log(`  problem: ${check.message}`)
  out.log(`  charter: version ${CHARTER_VERSION}, fixed in packages/pmo/src/agent/instructions.js`)
  return info
}

export const commandAgent = async ({ root, args, out, prompt = terminalPrompt, fetchImpl }) => {
  const sub = args.positional[1] ?? 'status'

  if (sub === 'status') {
    await show(out, root, fetchImpl)
    return 0
  }

  if (sub === 'prompt') {
    const service = createAgentService({ getConfig: () => resolveAgentConfig({}), loadKnowledge: () => loadKnowledge(root) })
    out.log(service.previewPrompt())
    return 0
  }

  if (sub === 'setup') {
    const current = loadAgentEnv(root)
    const flag = (name) => (typeof args.flags[name] === 'string' ? args.flags[name].trim() : undefined)
    const model = (flag('model') ?? (await prompt(`Model id${current.PMO_AGENT_MODEL ? ` [${current.PMO_AGENT_MODEL}]` : ''}: `))) || current.PMO_AGENT_MODEL || ''
    const baseUrl = (flag('base-url') ?? (await prompt(`Base URL [${current.PMO_AGENT_BASE_URL || DEFAULT_BASE_URL}]: `))) || current.PMO_AGENT_BASE_URL || DEFAULT_BASE_URL
    const key = await prompt(`API key${current.PMO_AGENT_API_KEY ? ' [keep the saved key: press Enter]' : ''}: `, { secret: true }) || current.PMO_AGENT_API_KEY || ''

    const problems = []
    if (!model) problems.push('A model id is required.')
    if (!key) problems.push('An API key is required.')
    const parsed = parseBaseUrl(baseUrl)
    if (parsed.error) problems.push(`The base URL ${parsed.error}.`)
    if (problems.length) {
      for (const problem of problems) out.error(problem)
      out.error('Nothing was saved.')
      return 1
    }
    const file = writeAgentEnv(root, { PMO_AGENT_API_KEY: key, PMO_AGENT_MODEL: model, PMO_AGENT_BASE_URL: parsed.url })
    out.log(`Saved to ${ENV_FILE} (${file}), readable only by you. That file is ignored by git; never commit a key.`)
    await show(out, root, fetchImpl)
    out.log('The running PMO app picks this up on the next question. Open it with: npm run dev:pmo')
    return 0
  }

  out.error('Usage: pmo agent [status | setup [--model id] [--base-url url] | prompt]')
  return 1
}
