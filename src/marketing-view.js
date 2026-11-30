/**
 * Public marketing site — dedicated topic pages (view layer).
 *
 * Each page is a pure string builder with no DOM access, so it can be asserted
 * in Node. Like the home landing (src/landing-view.js), every page is static:
 * it renders cards and navigation between marketing pages only, and never
 * launches, mounts or links into a live module runtime.
 *
 * The Platform and Features pages generate their module and capability content
 * from the in-repo design metadata (MODULE_DESIGNS + DESIGN_FAMILIES), so a new
 * module sweeps into both pages with no hand-edited list here.
 */

import { MODULE_DESIGNS, DESIGN_FAMILIES } from './contracts/module-designs.js'
import {
  escapeHtml,
  humanizeModuleId,
  topbarHtml,
  footerHtml,
  platformShowcaseHtml,
  showcaseByFamily,
} from './landing-view.js'

const TIER_LABEL = {
  public: 'Public',
  aggregate: 'Aggregate only',
  'person-level': 'Person-level',
  'status-only': 'Status only',
  restricted: 'Restricted',
}

/* Shared building blocks --------------------------------------------------- */

/** A page hero: eyebrow, two-line headline and a lead paragraph. */
const pageHeroHtml = ({ eyebrow, title, lead }) => `
      <section id="top" class="hero">
        <p class="eyebrow">${escapeHtml(eyebrow)}</p>
        <h1 class="hero__title">${escapeHtml(title)}</h1>
        <p class="hero__lead">${escapeHtml(lead)}</p>
      </section>`

/** A numbered marketing section, mirroring the reference site's "01 / …" rhythm. */
const sectionHtml = ({ num, eyebrow, title, lead, body = '' }) => `
      <section class="section" aria-labelledby="sec-${escapeHtml(num)}-title">
        <div class="section__intro">
          <p class="eyebrow eyebrow--num"><span class="eyebrow__num">${escapeHtml(num)}</span>${escapeHtml(eyebrow)}</p>
          <h2 id="sec-${escapeHtml(num)}-title">${escapeHtml(title)}</h2>
          ${lead ? `<p class="section__lead">${escapeHtml(lead)}</p>` : ''}
        </div>
        ${body}
      </section>`

/** A grid of concept cards (reuses the landing concept-card styles). */
const conceptGridHtml = (cards) => `
        <div class="concept-grid">
          ${cards
            .map(
              (card) => `
          <article class="concept-card">
            ${card.eyebrow ? `<p class="eyebrow">${escapeHtml(card.eyebrow)}</p>` : ''}
            <h3 class="concept-card__title">${escapeHtml(card.title)}</h3>
            <p class="concept-card__body">${escapeHtml(card.body)}</p>
          </article>`,
            )
            .join('')}
        </div>`

/** A vertical flow of numbered steps (proposal → … → execute). */
const flowStepsHtml = (steps) => `
        <ol class="flow-steps">
          ${steps
            .map(
              (step, index) => `
          <li class="flow-step">
            <span class="flow-step__num">${escapeHtml(String(index + 1))}</span>
            <div class="flow-step__text">
              <h3 class="flow-step__title">${escapeHtml(step.title)}</h3>
              <p class="flow-step__body">${escapeHtml(step.body)}</p>
            </div>
          </li>`,
            )
            .join('')}
        </ol>`

/** A closing call-to-action band that links to another marketing page. */
const ctaBandHtml = ({ title, lead, href, label }) => `
      <section class="section cta-band" aria-label="Keep exploring">
        <h2 class="cta-band__title">${escapeHtml(title)}</h2>
        <p class="cta-band__lead">${escapeHtml(lead)}</p>
        <a class="cta cta--primary" href="${escapeHtml(href)}">${escapeHtml(label)}</a>
      </section>`

/** Wrap page content in the shared topbar + footer shell. */
const shellHtml = (active, inner) => `
    <div class="landing">
      ${topbarHtml(active)}
      <main class="landing__main">
        ${inner}
      </main>
      ${footerHtml()}
    </div>`

/* Platform page ------------------------------------------------------------ */

const ARCHITECTURE_LAYERS = Object.freeze([
  {
    meta: 'Provider sources',
    title: 'Where the facts come from',
    body: 'Banks, the Common App, federal aid, transcript exchanges and journals arrive as files — never retyped. Each source is a defined, versioned integration.',
  },
  {
    meta: 'Connection layer',
    title: 'Ingestion that stays honest',
    body: 'The File Ingestion Manager parses CSV, TSV, JSON and DIP archives, matches each record to its integration definition and stages it for review before anything lands.',
  },
  {
    meta: 'Shared context',
    title: 'One institution twin',
    body: 'Validated facts fold into a single live model of the institution, assembled from events. Every surface reads from the same state instead of its own private copy.',
  },
  {
    meta: 'Governed intelligence',
    title: 'AI and policy, together',
    body: 'Agents reason over the shared state; policy-as-data decides who may approve. Intelligence is always wrapped in the rules that govern it — never bolted on after.',
  },
  {
    meta: 'Experience layer',
    title: 'Every module, one product',
    body: 'Recruiting, admissions, aid, records, campus life and more are surfaces onto the same twin, built from one design system so they feel like a single product.',
  },
])

const architectureStackHtml = () => `
        <ol class="layer-stack">
          ${ARCHITECTURE_LAYERS.map(
            (layer) => `
          <li class="layer">
            <span class="layer__meta">${escapeHtml(layer.meta)}</span>
            <div class="layer__text">
              <h3 class="layer__title">${escapeHtml(layer.title)}</h3>
              <p class="layer__body">${escapeHtml(layer.body)}</p>
            </div>
          </li>`,
          ).join('')}
        </ol>`

const platformPageHtml = () =>
  [
    pageHeroHtml({
      eyebrow: 'Platform',
      title: 'One connected state. Every experience from it.',
      lead: 'highered is not a bundle of apps. It is a single live model of the institution, with intelligence and policy built in, surfaced as every experience across the student lifecycle.',
    }),
    sectionHtml({
      num: '01',
      eyebrow: 'Architecture',
      title: 'From source to experience, in five layers',
      lead: 'Facts enter once, are validated once, and are read everywhere. Each layer has a single job.',
      body: architectureStackHtml(),
    }),
    platformShowcaseHtml(),
    sectionHtml({
      num: '03',
      eyebrow: 'Principles',
      title: 'What makes the platform different',
      lead: 'Four ideas run through every module.',
      body: conceptGridHtml([
        {
          eyebrow: 'Intent-first',
          title: 'Navigation by intent, not menus',
          body: 'People say what they are trying to do; the platform assembles the right context, evidence and actions around that intent.',
        },
        {
          eyebrow: 'Policy-as-data',
          title: 'Rules are versioned data',
          body: 'Who may approve what is stored as data with authority and objectives — never hard-coded — so governance can change without a rebuild.',
        },
        {
          eyebrow: 'Simulation',
          title: 'See the impact before committing',
          body: 'Consequential actions are simulated first, so a decision shows its effect on the twin before anyone commits it.',
        },
        {
          eyebrow: 'Institution twin',
          title: 'A live model, folded from events',
          body: 'State is rebuilt from an event history, so the institution twin is always explainable and always auditable back to what happened.',
        },
      ]),
    }),
    ctaBandHtml({
      title: 'See the full capability set',
      lead: 'Every module the platform ships, by family.',
      href: '/features.html',
      label: 'Explore features & capabilities',
    }),
  ].join('')

/* AI page ------------------------------------------------------------------ */

const aiPageHtml = () =>
  [
    pageHeroHtml({
      eyebrow: 'AI',
      title: 'Ask naturally. Reason operationally.',
      lead: 'The platform runs on operational AI, not a chatbot. Agents work over the live institution twin to prepare real actions — and people keep every decision.',
    }),
    sectionHtml({
      num: '01',
      eyebrow: 'Operational AI, not a chatbot',
      title: 'Intelligence that acts on the real state',
      lead: 'Requests are routed through a model gateway (AIRouter) to the right model for the task, grounded in the institution twin rather than a detached conversation.',
      body: conceptGridHtml([
        {
          title: 'Grounded in the twin',
          body: 'Agents reason over the same validated state every surface reads, so a proposal reflects the institution as it actually is — not a stale snapshot.',
        },
        {
          title: 'Routed to the right model',
          body: 'The model gateway selects the appropriate model and context per task, so cost and capability match the question instead of a single one-size-fits-all call.',
        },
      ]),
    }),
    sectionHtml({
      num: '02',
      eyebrow: 'Proposal-first',
      title: 'AI proposes, people decide',
      lead: 'Every consequential action arrives as a proposal with the plan, the evidence behind it, the policy that applies and its simulated impact. A named person approves it.',
      body: flowStepsHtml([
        { title: 'The agent prepares', body: 'It drafts the action, gathers the supporting evidence and runs the simulation.' },
        { title: 'Policy is attached', body: 'The proposal carries the policy that governs it, so the reviewer sees who may approve and why.' },
        { title: 'A person decides', body: 'A reviewer with the right role adopts or rejects it. Automated actors only ever propose.' },
      ]),
    }),
    sectionHtml({
      num: '03',
      eyebrow: 'Role-aware',
      title: 'The right context for who is asking',
      lead: 'Each request carries a client profile — an identity, a persona and the roles it holds — so the AI reasons within the asker\u2019s permissions and never beyond them.',
      body: conceptGridHtml([
        { title: 'Persona', body: 'A student, an advisor and an auditor asking the same question get answers shaped to their role and their view of the data.' },
        { title: 'Roles', body: 'Permissions travel with the request, so the agent cannot surface or act on anything the person is not entitled to.' },
        { title: 'Accountable', body: 'Because proposals are reviewed and adopted by named people, every AI-prepared action has a human owner on the record.' },
      ]),
    }),
    ctaBandHtml({
      title: 'See how approvals are governed',
      lead: 'Policy-as-data decides who may adopt what.',
      href: '/policy.html',
      label: 'Read about policy',
    }),
  ].join('')

/* Policy page -------------------------------------------------------------- */

const policyPageHtml = () =>
  [
    pageHeroHtml({
      eyebrow: 'Policy',
      title: 'Who decides is data, not code.',
      lead: 'Governance lives as versioned policy data — authority, objective and dependencies — so the institution can change its rules without changing its software.',
    }),
    sectionHtml({
      num: '01',
      eyebrow: 'Policy-as-data',
      title: 'Rules you can read, version and audit',
      lead: 'Each policy records its authority, its objective and what it depends on. Because it is data, every change is versioned and explainable.',
      body: conceptGridHtml([
        { title: 'Authority', body: 'Every rule names where it comes from — a statute, a board decision or an operating policy — so a reviewer can trace it to its source.' },
        { title: 'Objective', body: 'A rule states what it is trying to protect or achieve, so its intent survives even as the people administering it change.' },
        { title: 'Dependencies', body: 'Policies declare what they depend on, so the platform can reason about the whole governance graph, not one rule at a time.' },
      ]),
    }),
    sectionHtml({
      num: '02',
      eyebrow: 'Human-in-the-loop',
      title: 'A person is always in the loop',
      lead: 'The platform will not quietly act on the consequential. Several guardrails are absolute.',
      body: conceptGridHtml([
        { title: 'No self-approval', body: 'No one can approve their own proposal. The person who prepares an action is never the person who adopts it.' },
        { title: 'Consent holds', body: 'When consent is required, a hold blocks the action until it is granted — the workflow cannot route around it.' },
        { title: 'Two reviewers', body: 'Actions originating from statute or from an automated actor require two reviewers, not one, before they take effect.' },
      ]),
    }),
    sectionHtml({
      num: '03',
      eyebrow: 'Automation boundary',
      title: 'Automated actors propose; people adopt',
      lead: 'There is no auto-promotion. An automated actor can only ever propose — it takes a person to adopt a proposal into effect.',
      body: flowStepsHtml([
        { title: 'Automated actor proposes', body: 'An agent or integration can prepare and submit a proposal, with its evidence and the policy that applies.' },
        { title: 'Policy gates the review', body: 'Policy-as-data decides who is eligible to adopt it, and how many reviewers are required.' },
        { title: 'A person adopts', body: 'Only a named, eligible person can promote the proposal into a committed action. Nothing self-promotes.' },
      ]),
    }),
    ctaBandHtml({
      title: 'See the workflow that carries it',
      lead: 'From proposal to execution, in the open.',
      href: '/workflow.html',
      label: 'Read about workflow',
    }),
  ].join('')

/* Workflow page ------------------------------------------------------------ */

const workflowPageHtml = () =>
  [
    pageHeroHtml({
      eyebrow: 'Workflow',
      title: 'From signal to action, in the open.',
      lead: 'Every consequential change moves through the same visible pipeline: a proposal, its evidence, a simulation, an approval, and only then execution.',
    }),
    sectionHtml({
      num: '01',
      eyebrow: 'The pipeline',
      title: 'Five stages, every time',
      lead: 'Nothing skips a stage. The path from a signal to a committed action is the same whether a person or an agent started it.',
      body: flowStepsHtml([
        { title: 'Proposal', body: 'An intended action is drafted — by a person or an agent — as a reviewable proposal rather than a silent change.' },
        { title: 'Evidence', body: 'The facts supporting the action are attached from the institution twin, so the reasoning is on the record.' },
        { title: 'Simulation', body: 'The proposal is simulated against the twin, so its impact is visible before anyone commits it.' },
        { title: 'Approval', body: 'A named person with the right role adopts it, within the policy that governs who may decide.' },
        { title: 'Execute', body: 'Only an adopted proposal takes effect, and it lands as an event the twin folds in.' },
      ]),
    }),
    sectionHtml({
      num: '02',
      eyebrow: 'Accountable by design',
      title: 'A trail you can follow',
      lead: 'Because every stage is recorded, the whole history of a decision is auditable.',
      body: conceptGridHtml([
        { title: 'Explainable', body: 'Each action carries the evidence and simulation that justified it, so "why did this happen?" always has an answer.' },
        { title: 'Reversible review', body: 'A proposal can be rejected or revised before it executes, so review is a real gate, not a rubber stamp.' },
        { title: 'Folded into the twin', body: 'Executed actions become events, so the institution twin and the audit trail never drift apart.' },
      ]),
    }),
    ctaBandHtml({
      title: 'See where the signals come from',
      lead: 'Every source, parsed into one honest record.',
      href: '/integration.html',
      label: 'Read about integration',
    }),
  ].join('')

/* Integration page --------------------------------------------------------- */

const PROVIDER_SOURCES = Object.freeze([
  { title: 'Banks', body: 'Disbursement and payment files reconcile against student accounts without manual re-keying.' },
  { title: 'Common App', body: 'Applicant data flows in as defined records, ready for admissions review.' },
  { title: 'Federal aid', body: 'Aid award and eligibility files land through a versioned, auditable definition.' },
  { title: 'Transcript DIP', body: 'Transcript exchange archives are parsed and matched to the right student record.' },
  { title: 'Journals', body: 'Financial journal files post into the institution twin as validated events.' },
])

const integrationPageHtml = () =>
  [
    pageHeroHtml({
      eyebrow: 'Integration',
      title: 'Every source, one honest record.',
      lead: 'External data arrives as files, is parsed against a versioned definition, and is staged for review before it ever touches the institution twin.',
    }),
    sectionHtml({
      num: '01',
      eyebrow: 'File Ingestion Manager',
      title: 'Parse, match, stage, then land',
      lead: 'The File Ingestion Manager reads CSV, TSV, JSON and DIP archives, matches each record to its integration definition, flags duplicates and errors, and stages everything for review before it is accepted.',
      body: conceptGridHtml([
        { title: 'Many formats', body: 'CSV, TSV, JSON and DIP-ZIP archives are handled by one manager, so every provider lands through the same reviewed path.' },
        { title: 'Staged, not silent', body: 'Records are staged and checked for duplicates and errors first; nothing is accepted into the twin without passing review.' },
      ]),
    }),
    sectionHtml({
      num: '02',
      eyebrow: 'Provider matrix',
      title: 'The sources, defined once',
      lead: 'Each provider is a defined, versioned integration — so a format change is a new version, not a broken import.',
      body: conceptGridHtml(PROVIDER_SOURCES),
    }),
    sectionHtml({
      num: '03',
      eyebrow: 'Governed',
      title: 'Versioned definitions, approved workflow',
      lead: 'Integration definitions are versioned, and bringing a new source or version online runs through the same governed approval workflow as any other consequential change.',
      body: conceptGridHtml([
        { title: 'Versioned definitions', body: 'Every integration is pinned to a version, so you always know exactly how a file was interpreted when it landed.' },
        { title: 'Approved to onboard', body: 'Adding or changing an integration is a reviewed, approved workflow — not an ad-hoc script run against production.' },
      ]),
    }),
    ctaBandHtml({
      title: 'See the whole platform',
      lead: 'One connected state, every experience from it.',
      href: '/platform.html',
      label: 'Read about the platform',
    }),
  ].join('')

/* Features page ------------------------------------------------------------ */

const capabilityItemHtml = (card) => {
  const name = escapeHtml(humanizeModuleId(card.moduleId))
  const headline = escapeHtml(card.headline)
  const tier = escapeHtml(TIER_LABEL[card.privacy?.tier] || card.privacy?.tier || 'Public')
  const persona = escapeHtml(humanizeModuleId(card.persona?.primary || ''))
  return `
            <li class="capability" data-module="${escapeHtml(card.moduleId)}">
              <div class="capability__head">
                <h4 class="capability__name">${name}</h4>
                <span class="capability__tier">${tier}</span>
              </div>
              <p class="capability__headline">${headline}</p>
              <p class="capability__persona">For ${persona}</p>
            </li>`
}

const capabilityCatalogHtml = () => `
        <div class="capability-catalog">
          ${showcaseByFamily()
            .map(
              (group) => `
          <section class="capability-family" data-family="${escapeHtml(group.family.id)}" aria-label="${escapeHtml(group.family.label)}">
            <h3 class="module-family__label">${escapeHtml(group.family.label)}</h3>
            <ul class="capability-list">
              ${group.cards.map(capabilityItemHtml).join('')}
            </ul>
          </section>`,
            )
            .join('')}
        </div>`

const featuresStatsHtml = () => {
  const designed = MODULE_DESIGNS.filter((card) => card.depth === 'designed').length
  const outlined = MODULE_DESIGNS.length - designed
  const stats = [
    { value: `${MODULE_DESIGNS.length}`, label: 'capabilities across the lifecycle' },
    { value: `${DESIGN_FAMILIES.length}`, label: 'capability families, one design system' },
    { value: `${designed}`, label: 'designed in depth' },
    { value: `${outlined}`, label: 'outlined and on the roadmap' },
  ]
  return `
        <div class="stats-row">
          ${stats
            .map(
              (stat) => `
          <div class="stat-card">
            <p class="stat-card__value">${escapeHtml(stat.value)}</p>
            <p class="stat-card__label">${escapeHtml(stat.label)}</p>
          </div>`,
            )
            .join('')}
        </div>`
}

const featuresPageHtml = () =>
  [
    pageHeroHtml({
      eyebrow: 'Features & capabilities',
      title: 'The whole lifecycle, capability by capability.',
      lead: 'From the first recruiting touch to the final transcript, every capability answers a real question for a real person. This catalog is generated from the platform\u2019s own design metadata.',
    }),
    sectionHtml({
      num: '01',
      eyebrow: 'At a glance',
      title: 'Breadth and depth, measured',
      body: featuresStatsHtml(),
    }),
    sectionHtml({
      num: '02',
      eyebrow: 'Capability catalog',
      title: 'Every capability, by family',
      lead: 'Each capability lists who it serves and the privacy tier that governs its data. New modules appear here automatically.',
      body: capabilityCatalogHtml(),
    }),
    ctaBandHtml({
      title: 'See how it fits together',
      lead: 'One connected state behind every capability.',
      href: '/platform.html',
      label: 'Read about the platform',
    }),
  ].join('')

/* Page registry ------------------------------------------------------------ */

const PAGES = Object.freeze({
  platform: platformPageHtml,
  ai: aiPageHtml,
  policy: policyPageHtml,
  workflow: workflowPageHtml,
  integration: integrationPageHtml,
  features: featuresPageHtml,
})

/** The ids this module can render as dedicated pages. */
export const MARKETING_PAGE_IDS = Object.freeze(Object.keys(PAGES))

/**
 * Render one marketing page, wrapped in the shared shell, as an HTML string.
 * Falls back to the Platform page for an unknown id.
 */
export const renderPage = (pageId) => {
  const id = Object.prototype.hasOwnProperty.call(PAGES, pageId) ? pageId : 'platform'
  return shellHtml(id, PAGES[id]())
}
