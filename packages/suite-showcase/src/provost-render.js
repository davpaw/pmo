import { escapeHtml } from '@highered/shared-ui/escape'
import { DEMO_LOGINS, JOURNEYS } from './provost-journeys.js'

/**
 * The presenter guide (Markdown) and the leave-behind (one HTML page), both rendered from the journey data and the figures
 * captured from a live demo server (provost-pack.generated.json). Because the figures are captured, not typed, the pages
 * show the numbers the buyer sees live; a test re-captures and fails when they differ.
 */

const number = (value) => (Number.isFinite(value) ? new Intl.NumberFormat('en-US').format(value) : '—')
const pct = (value) => (Number.isFinite(value) ? `${value}%` : '—')

const figureOf = (figures, journeyId, stepId) => figures?.journeys?.[journeyId]?.[stepId]

const trendLine = (figure) => {
  const terms = figure?.terms || []
  if (!terms.length) return ''
  const latest = terms[terms.length - 1]
  const first = terms[0]
  return `${terms.length} terms, ${first.term} (${number(first.headcount)}, ${first.basis}) to ${latest.term} (${number(latest.headcount)}, ${latest.basis})`
}

/** One sentence of what the audience should see for a step, from its captured figure. */
export const expectedSight = (journeyId, stepId, figures) => {
  const f = figureOf(figures, journeyId, stepId)
  if (!f) return ''
  if (stepId === 'enrollment-trend') return `Headcount by term: ${trendLine(f)}; as of ${String(f.asOf || '').slice(0, 10)}. Each figure is labelled observed or modeled.`
  if (stepId === 'curriculum-changes') return `${f.revisions} curriculum changes in flight (${Object.entries(f.byStatus || {}).map(([k, v]) => `${v} ${k}`).join(', ')}); for example ${f.example?.id}: ${f.example?.program}, ${f.example?.status}, reviewed by ${f.example?.reviewer}.`
  if (stepId === 'degree-progress') return `${f.major}, cohort ${f.cohortYear}: ${number(f.creditsEarned)} credits earned, ${number(f.creditsLeft)} left of ${number(f.creditsToGraduate)}; core courses ${f.coreDone} of ${f.coreRequired} done.`
  if (stepId === 'request-subscription') return `A proposal with status ${f.status}; the policy outcome is ${f.outcome} (${f.approvalPolicy}).`
  if (stepId === 'approve-the-request' || stepId === 'registrar-approves') return `The proposal's status becomes ${f.status}.`
  if (stepId === 'capacity-now') return `${f.term}: ${number(f.sections)} sections, ${number(f.assigned)} assigned, ${f.hardViolations} hard conflicts, seats ${pct(f.seatUtilisationPct)} full (${f.basis}).`
  if (stepId === 'capacity-under-pressure') return `At ${f.demandPct}% demand (${f.basis}): seats ${pct(f.seatUtilisationPct)} full, ${number(f.sectionsOverCapacity)} sections over capacity, ${number(f.seatsShort)} seats short.`
  if (stepId === 'propose-the-plan') return `A proposal with status ${f.status}; the required approver is the ${f.approverRole}.`
  if (stepId === 'self-approval-refused') return `The server answers ${f.status} ${f.code}.`
  return ''
}

export const renderPresenterGuide = (figures, journeys = JOURNEYS) => {
  const out = []
  out.push('# Provost demo: presenter guide', '')
  out.push('Generated from `src/provost-journeys.js` and the figures captured from a live demo server (`src/provost-pack.generated.json`). Do not edit by hand: run `npm run provost:build --workspace @highered/suite-showcase`.', '')
  out.push('## Before you start', '')
  out.push('1. Start the demo: `npm run demo:suite` (local only; it prints the suite address and the people you can sign in as).')
  out.push('2. Rehearse: `npm run provost:rehearse --workspace @highered/suite-showcase`. Every step should show a tick. It uses the same requests as the journeys below, so a failure here is a failure on stage, found early.')
  out.push('3. Sign in as each person in the browser as the journey asks (the simulated sign-in list is printed at startup). Use a separate browser profile or a private window per person if you want to keep several signed in at once.')
  out.push('4. To start clean at any time: stop the demo and run `npm run demo:suite -- --reset`.', '')
  out.push('The people: ' + Object.entries(DEMO_LOGINS).map(([login, who]) => `\`${login}\` (${who.label}, role ${who.role})`).join(', ') + '.', '')
  out.push('## What is real and what is not', '')
  out.push('- Every figure comes from the platform server on the demonstration dataset. Each says whether it is observed or modeled; say so out loud.')
  out.push('- The suite screens may show fixture names (for example the student in the shell); the server session is the dataset record for that role.')
  out.push('- Proposals are real server proposals with real approval rules. Nothing is sent to another system.')
  for (const journey of journeys) for (const limit of journey.limits) out.push(`- ${limit}`)
  out.push('')
  journeys.forEach((journey, index) => {
    out.push(`## Journey ${index + 1}: ${journey.title}`, '', journey.promise, '')
    journey.steps.forEach((step, stepIndex) => {
      const who = DEMO_LOGINS[step.actor]
      out.push(`### ${index + 1}.${stepIndex + 1} ${step.id.replaceAll('-', ' ')}`, '')
      out.push(`- **Who:** sign in as \`${step.actor}\` (${who.label}).`)
      out.push(`- **Say:** ${step.say}`)
      out.push(`- **Show:** ${step.screen ? `open \`${step.screen}\` in the suite.` : step.ask ? `ask in the suite: "${step.ask}".` : 'stay on the same screen and use the action shown.'}`)
      const sight = expectedSight(journey.id, step.id, figures)
      if (sight) out.push(`- **You should see:** ${sight}`)
      out.push(`- **If it goes wrong:** ${step.recovery}`, '')
    })
  })
  return `${out.join('\n')}\n`
}

const STYLE = `
:root { color-scheme: light dark; font-family: system-ui, sans-serif; line-height: 1.45 }
body { margin: 0 auto; max-width: 52rem; padding: 2rem 1.25rem; background: Canvas; color: CanvasText }
h1 { font-size: 1.9rem; margin: 0 0 .25rem }
h2 { font-size: 1.2rem; margin: 2rem 0 .25rem }
p.lede, p.note, small { color: GrayText }
section.card { border: 1px solid GrayText; border-radius: .6rem; padding: 1rem 1.25rem; margin: 1rem 0 }
table { border-collapse: collapse; width: 100%; margin: .5rem 0 }
th, td { text-align: left; padding: .25rem .5rem; border-bottom: 1px solid GrayText }
td.num { text-align: right; font-variant-numeric: tabular-nums }
.figures { display: flex; flex-wrap: wrap; gap: .75rem 2rem; margin: .5rem 0 }
.figures div strong { display: block; font-size: 1.5rem }
@media print { body { padding: 0 } section.card { break-inside: avoid } }
`

const figure = (value, label) => `<div><strong>${escapeHtml(value)}</strong><span>${escapeHtml(label)}</span></div>`

export const renderLeaveBehind = (figures, journeys = JOURNEYS) => {
  const trend = figureOf(figures, 'program-health', 'enrollment-trend')
  const revisions = figureOf(figures, 'program-health', 'curriculum-changes')
  const progress = figureOf(figures, 'program-health', 'degree-progress')
  const now = figureOf(figures, 'schedule-capacity', 'capacity-now')
  const pressure = figureOf(figures, 'schedule-capacity', 'capacity-under-pressure')
  const refusal = figureOf(figures, 'schedule-capacity', 'self-approval-refused')
  const proposal = figureOf(figures, 'enrollment-and-approval', 'request-subscription')
  const rows = (trend?.terms || []).map((t) => `<tr><td>${escapeHtml(t.term)}</td><td class="num">${escapeHtml(number(t.headcount))}</td><td>${escapeHtml(t.basis)}</td></tr>`).join('')
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>HigherEd for the provost: what you saw</title>
<style>${STYLE}</style>
</head>
<body>
<h1>HigherEd for the provost</h1>
<p class="lede">What you saw in the demo, with the same figures. Every number below was captured from the running platform on demonstration data, and says whether it is observed or modeled.</p>

<section class="card">
<h2>${escapeHtml(journeys[0].title)}</h2>
<p>${escapeHtml(journeys[0].promise)}</p>
<div class="figures">
${figure(`${(trend?.terms || []).length} terms`, 'of enrollment, each labelled observed or modeled')}
${figure(String(revisions?.revisions ?? '—'), 'curriculum changes in flight, each with a reviewer')}
${figure(`${number(progress?.creditsLeft)} credits`, `left for a student of ${progress?.major || ''}`)}
</div>
<table><thead><tr><th>Term</th><th>Headcount</th><th>Basis</th></tr></thead><tbody>${rows}</tbody></table>
<small>${escapeHtml(trend?.title || 'Enrollment dashboard')}, as of ${escapeHtml(String(trend?.asOf || '').slice(0, 10))}, dataset ${escapeHtml(trend?.dataset || '')}.</small>
</section>

<section class="card">
<h2>${escapeHtml(journeys[1].title)}</h2>
<p>${escapeHtml(journeys[1].promise)}</p>
<div class="figures">
${figure(proposal?.status || '—', 'status of the provost\'s request until a person decides')}
${figure(proposal?.approvalPolicy || '—', 'the policy that required the approval')}
</div>
</section>

<section class="card">
<h2>${escapeHtml(journeys[2].title)}</h2>
<p>${escapeHtml(journeys[2].promise)}</p>
<div class="figures">
${figure(number(now?.sections), `sections in ${now?.term || ''} (${now?.basis || ''})`)}
${figure(pct(now?.seatUtilisationPct), 'of seats full today')}
${figure(String(now?.hardViolations ?? '—'), 'hard scheduling conflicts today')}
</div>
<div class="figures">
${figure(pct(pressure?.seatUtilisationPct), `of seats full at ${pressure?.demandPct || ''}% demand (${pressure?.basis || ''})`)}
${figure(number(pressure?.sectionsOverCapacity), 'sections over capacity in that case')}
${figure(number(pressure?.seatsShort), 'seats short in that case')}
</div>
<p>The plan for that demand goes to a ${escapeHtml(figureOf(figures, 'schedule-capacity', 'propose-the-plan')?.approverRole || 'registrar')} for approval; the platform refuses the person who drafted it (${escapeHtml(String(refusal?.status || ''))} ${escapeHtml(refusal?.code || '')}).</p>
</section>

<p class="note">This is demonstration data on a local demo, not a customer's records. Figures marked modeled are scenarios, not forecasts. Agents draft proposals; people decide.</p>
</body>
</html>
`
  return html
}
