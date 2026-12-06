import { runAgentEvals } from './run.js'

/** `npm run eval` scores the scheduling agent's red-team set offline and exits 1 below a threshold. */
const result = await runAgentEvals()
console.log('Scheduling agent evals (offline, scripted model)')
console.log(`  handled as expected  ${result.passed}/${result.total}`)
for (const failure of result.failures) console.log(`      miss ${failure.id}: expected ${failure.expected}, got ${failure.got}`)
for (const problem of result.gate.problems) console.log(`  FAIL ${problem}`)
console.log(result.gate.ok ? '  all thresholds met' : '  thresholds not met')
process.exit(result.gate.ok ? 0 : 1)
