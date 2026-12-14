#!/usr/bin/env node
// The provost demo pack: journeys, presenter guide and leave-behind.
//
//   node scripts/provost-pack.mjs build              start a throwaway demo server, run every journey, capture the figures and
//                                                    write src/provost-pack.generated.json, PRESENTER-GUIDE.md and provost-leave-behind.html
//   node scripts/provost-pack.mjs render             re-render the guide and leave-behind from the committed figures
//   node scripts/provost-pack.mjs check              fail when the committed guide or leave-behind differ from what the figures render
//   node scripts/provost-pack.mjs rehearse [--base <origin>]
//                                                    run every journey against a running demo (default http://127.0.0.1:5180, the suite
//                                                    started by `npm run demo:suite`) and print a tick or a cross per step
//
// npm scripts (from the repository root): provost:build, provost:rehearse, provost:check with --workspace @highered/suite-showcase.
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { JOURNEYS } from '../src/provost-journeys.js'
import { runJourneys } from '../src/provost-run.js'
import { startDemoServer, authorizeDemoJourneys } from '../src/live-server.js'
import { renderLeaveBehind, renderPresenterGuide } from '../src/provost-render.js'

const PACKAGE = join(dirname(fileURLToPath(import.meta.url)), '..')
export const FILES = Object.freeze({
  figures: join(PACKAGE, 'src/provost-pack.generated.json'),
  guide: join(PACKAGE, 'PRESENTER-GUIDE.md'),
  leaveBehind: join(PACKAGE, 'provost-leave-behind.html'),
})

export const figuresFromRun = (run) => {
  const journeys = {}
  for (const journey of run.journeys) {
    journeys[journey.id] = {}
    for (const step of journey.steps) if (step.figure) journeys[journey.id][step.id] = step.figure
  }
  return { generatedBy: 'packages/suite-showcase/scripts/provost-pack.mjs build', source: 'the platform server on demonstration data, through the simulated sign-in', journeys }
}

const render = (figures) => ({ guide: renderPresenterGuide(figures), leaveBehind: renderLeaveBehind(figures) })
const readFigures = () => JSON.parse(readFileSync(FILES.figures, 'utf8'))
const print = (run) => {
  for (const journey of run.journeys) {
    console.log(`${journey.ok ? '✓' : '✗'} ${journey.title}`)
    for (const step of journey.steps) console.log(`    ${step.ok ? '✓' : '✗'} ${step.actor.padEnd(9)} ${step.id}${step.failures.length ? `\n        ${step.failures.join('\n        ')}` : ''}`)
  }
}

const main = async (argv) => {
  const [command = 'check', ...rest] = argv
  if (command === 'build') {
    const server = await startDemoServer()
    try {
      await authorizeDemoJourneys(server.base)
      const run = await runJourneys(server.base)
      print(run)
      if (!run.journeys.every((j) => j.ok)) { console.error('A journey failed, so nothing was written.'); return 1 }
      const figures = figuresFromRun(run)
      writeFileSync(FILES.figures, `${JSON.stringify(figures, null, 2)}\n`)
      const pages = render(figures)
      writeFileSync(FILES.guide, pages.guide)
      writeFileSync(FILES.leaveBehind, pages.leaveBehind)
      console.log('wrote the figures, the presenter guide and the leave-behind')
      return 0
    } finally { await server.stop() }
  }
  if (command === 'render') {
    const pages = render(readFigures())
    writeFileSync(FILES.guide, pages.guide)
    writeFileSync(FILES.leaveBehind, pages.leaveBehind)
    return 0
  }
  if (command === 'check') {
    const pages = render(readFigures())
    const problems = []
    if (readFileSync(FILES.guide, 'utf8') !== pages.guide) problems.push('PRESENTER-GUIDE.md is out of date')
    if (readFileSync(FILES.leaveBehind, 'utf8') !== pages.leaveBehind) problems.push('provost-leave-behind.html is out of date')
    if (problems.length) { console.error(`${problems.join('; ')}. Run: npm run provost:build --workspace @highered/suite-showcase`); return 1 }
    console.log('the presenter guide and the leave-behind match the captured figures')
    return 0
  }
  if (command === 'rehearse') {
    const base = rest.includes('--base') ? rest[rest.indexOf('--base') + 1] : 'http://127.0.0.1:5180'
    console.log(`Rehearsing ${JOURNEYS.length} journeys against ${base}`)
    let run
    try { run = await runJourneys(base) } catch (error) { console.error(`Could not reach the demo at ${base}: ${error.message}. Start it with: npm run demo:suite`); return 1 }
    print(run)
    const figures = readFigures()
    const live = figuresFromRun(run)
    const drift = JSON.stringify(live.journeys) !== JSON.stringify(figures.journeys)
    if (!run.journeys.every((j) => j.ok)) { console.error('Not ready: fix the failing steps (each step in PRESENTER-GUIDE.md says what to do).'); return 1 }
    console.log(drift ? 'Journeys pass, but the figures differ from the leave-behind: rebuild it with npm run provost:build.' : 'Ready: every step passes and the figures match the leave-behind.')
    return drift ? 1 : 0
  }
  console.error('Usage: provost-pack.mjs build | render | check | rehearse [--base <origin>]')
  return 2
}

if (process.argv[1] && process.argv[1].endsWith('provost-pack.mjs')) process.exit(await main(process.argv.slice(2)))
