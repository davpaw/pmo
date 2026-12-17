#!/usr/bin/env node
import { writeFile } from 'node:fs/promises'
import { generateContinuingEducationScenario } from '../src/continuing-education.js'

const args = process.argv.slice(2)
let output; let seed = 2026
for (let i = 0; i < args.length; i += 2) {
  if (args[i] === '--out') output = args[i + 1]
  else if (args[i] === '--seed') seed = Number(args[i + 1])
  else throw new Error('Usage: --out NEW_FILE [--seed NONNEGATIVE_INTEGER]')
}
if (!output || !Number.isSafeInteger(seed) || seed < 0) throw new Error('A new output file and nonnegative integer seed are required')
const scenario = generateContinuingEducationScenario({ seed })
await writeFile(output, `${JSON.stringify(scenario, null, 2)}\n`, { flag: 'wx' })
console.log(JSON.stringify({ output, seed, counts: Object.fromEntries(Object.entries(scenario.tables).map(([table, rows]) => [table, rows.length])) }))
