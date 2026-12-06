import { checkGatewayEvals } from './run.js'

/** `npm run eval` scores the golden sets offline and exits 1 below a threshold. `-- --live` asks the configured models; never run in CI. */
const live = process.argv.includes('--live')
if (live) { try { process.loadEnvFile?.('.env.local') } catch { /* no local settings: the gateway reports it */ } }
const result = await checkGatewayEvals({ live, env: process.env })
console.log(`Model gateway evals (${result.mode})`)
for (const set of result.sets) {
  console.log(`  ${set.name.padEnd(20)} ${set.passed}/${set.total}  ${(set.score * 100).toFixed(1)}%`)
  for (const failure of set.failures) console.log(`      miss ${failure.id}: expected ${JSON.stringify(failure.expected)}, got ${JSON.stringify(failure.got)}`)
}
for (const gap of result.gaps) console.log(`  known gap ${gap.id}${gap.stillFails ? '' : ' (now passes: remove the mark)'}: ${gap.note}`)
for (const problem of result.gate.problems) console.log(`  FAIL ${problem}`)
console.log(result.gate.ok ? '  all thresholds met' : '  thresholds not met')
process.exit(result.gate.ok ? 0 : 1)
