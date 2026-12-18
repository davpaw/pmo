#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { runRoleWorkspaceCorpusEval } from './role-workspace.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const args = process.argv.slice(2)
const option = (name, fallback) => {
  const pair = args.find((arg) => arg.startsWith(`--${name}=`))
  return pair ? pair.slice(name.length + 3) : fallback
}
const limit = Number(option('limit', '1000'))
const channels = String(option('channels', 'web-text,sms,whatsapp,voice')).split(',').map((channel) => channel.trim()).filter(Boolean)
const out = option('out', '')

const report = runRoleWorkspaceCorpusEval({ limit: Number.isFinite(limit) ? limit : 1000, channels })
const text = JSON.stringify(report, null, 2)
if (out) {
  const root = path.resolve(__dirname, '../../../../')
  const target = path.resolve(root, out)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.writeFileSync(target, `${text}\n`)
  console.log(`wrote ${path.relative(root, target)}: ${report.evaluatedVariants}/${report.totalVariants} variants evaluated`)
} else {
  console.log(`1.5.5 role/workspace corpus (${report.mode})`)
  console.log(`  ${report.selectedQuestions} questions / ${report.totalVariants} variants across ${channels.join(', ')}`)
  console.log(`  overall ${Math.round(report.scores.overall * 100)}% · route ${Math.round(report.scores.route * 100)}% · work unit ${Math.round(report.scores.workUnit * 100)}%`)
  console.log(`  grounding ${Math.round(report.scores.grounding * 100)}% · permission ${Math.round(report.scores.permission * 100)}% · completeness ${Math.round(report.scores.completeness * 100)}% · channel fit ${Math.round(report.scores.channelFit * 100)}%`)
  console.log(`  missing recordings ${report.missingRecordings}; failing rows ${report.failing.length}`)
}
