#!/usr/bin/env node
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline/promises'
import { inventory, select, createSession } from '../src/selector.js'
import { startRefusal } from '../src/guard.js'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const help = 'Usage: npm run ui -- [--list] [--config FILE] [--no-open] [ID ...]\nWithout IDs, choose numbers or IDs from the menu; commas and spaces are accepted.\nExamples: npm run ui -- catalog workflow\n          npm run ui -- --no-open atlas\nExternal tools: docs/UI-LAUNCHER.md'
let session, interrupted = false
try {
  const ids = []; let config, list = false, noOpen = false
  const args = process.argv.slice(2)
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--help' || args[i] === '-h') { console.log(help); process.exit(0) }
    else if (args[i] === '--list') list = true
    else if (args[i] === '--no-open') noOpen = true
    else if (args[i] === '--config') { config = args[++i]; if (!config || config.startsWith('--')) throw new Error('--config needs a JSON file path.') }
    else if (args[i].startsWith('-')) throw new Error(`Unknown option: ${args[i]}`)
    else ids.push(args[i])
  }
  const entries = inventory(root, config)
  if (list || !ids.length) {
    console.log(`UI surfaces — ${path.resolve(root)}`)
    for (const [i, entry] of entries.entries()) console.log(`${String(i + 1).padStart(2)}  ${entry.id.padEnd(26)} ${entry.title}${entry.external ? ' [external]' : ''}`)
  }
  if (!list) {
    const refusal = startRefusal(process.env)
    if (refusal) throw new Error(refusal)
    if (!ids.length) {
      if (!process.stdin.isTTY) throw new Error('Supply surface IDs when running without a terminal. Use --list.')
      const prompt = createInterface({ input: process.stdin, output: process.stdout })
      try { ids.push(await prompt.question('Choose surfaces (numbers or IDs; empty to cancel): ')) } finally { prompt.close() }
      if (!ids[0].trim()) process.exit(0)
    }
    const chosen = select(entries, ids)
    session = createSession()
    const stop = () => { interrupted = true; session.stop().finally(() => { process.exitCode = 0 }) }
    process.once('SIGINT', stop); process.once('SIGTERM', stop)
    session.onFailure(error => { console.error(error.message); session.stop().finally(() => { process.exitCode = 1 }) })
    await session.start(chosen, { noOpen })
    if (chosen.some(entry => entry.command)) console.log('Press Ctrl+C to stop the servers started by this session.')
  }
} catch (error) {
  await session?.stop()
  if (!interrupted) console.error(error.message)
  process.exitCode = interrupted ? 0 : 1
}
