/**
 * Public commercial landing page — view layer.
 *
 * Pure string builders, no DOM access, so the page can be asserted in Node. The
 * page is deliberately static: it renders cards and in-page anchor navigation
 * only, and never launches, mounts or links into a live module runtime. The
 * interactive demo lives on its own entry (demo.html, served off /demo).
 *
 * The #platform showcase is generated from the in-repo design metadata
 * (MODULE_DESIGNS + DESIGN_FAMILIES), so a new module becomes a new card with
 * no hand-edited list here.
 */

import { MODULE_DESIGNS, DESIGN_FAMILIES } from './contracts/module-designs.js'

/** Escape everything that reaches innerHTML, even in-repo copy (G-010). */
export const escapeHtml = (value) =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

/** "schedule-optimizer" -> "Schedule optimizer". */
export const humanizeModuleId = (id) => {
  const words = String(id).split('-')
  return words
    .map((word, index) => (index === 0 ? word.charAt(0).toUpperCase() + word.slice(1) : word))
    .join(' ')
}

const TIER_LABEL = {
  public: 'Public',
  aggregate: 'Aggregate only',
  'person-level': 'Person-level',
  'status-only': 'Status only',
  restricted: 'Restricted',
}

const DEPTH_LABEL = {
  designed: 'Designed',
  outlined: 'Outlined',
}

/**
 * The platform's key concepts as static marketing copy. "Platform" itself is
 * the data-driven showcase section below; these are the remaining concepts.
 */
const CONCEPTS = Object.freeze([
  {
    id: 'ai',
    eyebrow: 'AI',
    title: 'AI that proposes, people who decide',
    body: 'Every consequential action arrives as a proposal with the plan, the evidence behind it, the policy that applies and its simulated impact. The agent prepares the work; a named person with the right role approves it.',
  },
  {
    id: 'design',
    eyebrow: 'Design',
    title: 'One design system, every surface',
    body: 'Colour, type, spacing and motion come from a single token contract. Every surface meets the same contrast and tap-target floors, so the platform feels like one product rather than a bundle of tools.',
  },
  {
    id: 'sustainability',
    eyebrow: 'Sustainability',
    title: 'Sustainable by default',
    body: 'Shared engines for policy, simulation, proposals and the institution twin mean capability is reused, not rebuilt. Less duplicated code and data is cheaper to run and lighter to maintain over a decade.',
  },
  {
    id: 'community',
    eyebrow: 'Community-driven development',
    title: 'Built with the community',
    body: 'Feedback from any screen returns to the plan as input, and the roadmap, module catalog and guardrails are open for institutions to shape. The platform grows from what colleges actually need next.',
  },
  {
    id: 'breadth',
    eyebrow: 'Depth and breadth',
    title: 'The whole student lifecycle, in depth',
    body: 'From the first recruiting touch to the final transcript, each module answers a real question for a real person — and goes deep on the decisions, evidence and approvals that question demands.',
  },
  {
    id: 'innovation',
    eyebrow: 'Innovations',
    title: 'What is genuinely new',
    body: 'Intent-first navigation instead of menus, policy stored as versioned data, impact simulated before any commitment, and a live institution twin folded from events — capabilities most systems simply do not have.',
  },
  {
    id: 'different',
    eyebrow: 'Difference',
    title: 'Not another legacy SIS',
    body: 'Traditional providers sell a system of record you work around. This is a system of decisions that works for you: it understands intent, prepares the work, shows the consequences and keeps every record honest.',
  },
])

const OUTCOMES = Object.freeze([
  { value: `${MODULE_DESIGNS.length}`, label: 'modules across the student lifecycle' },
  { value: `${DESIGN_FAMILIES.length}`, label: 'capability families, one design system' },
  { value: 'Proposal-first', label: 'every consequential action is reviewed' },
  { value: 'Policy-as-data', label: 'who approves is versioned, never hard-coded' },
])

/**
 * The marketing site's primary navigation, shared by every page. Each entry is
 * a static route Vercel can host (a built *.html entry); the links move between
 * marketing pages only and never point at a live module runtime.
 */
export const NAV_ITEMS = Object.freeze([
  { id: 'home', href: '/', label: 'Home' },
  { id: 'platform', href: '/platform.html', label: 'Platform' },
  { id: 'ai', href: '/ai.html', label: 'AI' },
  { id: 'policy', href: '/policy.html', label: 'Policy' },
  { id: 'workflow', href: '/workflow.html', label: 'Workflow' },
  { id: 'integration', href: '/integration.html', label: 'Integration' },
  { id: 'features', href: '/features.html', label: 'Features' },
])

/** Cards grouped by family, in family order, covering every design card once. */
export const showcaseByFamily = () =>
  DESIGN_FAMILIES.map((family) => ({
    family,
    cards: MODULE_DESIGNS.filter((card) => card.family === family.id),
  })).filter((group) => group.cards.length > 0)

const moduleCardHtml = (card) => {
  const name = escapeHtml(humanizeModuleId(card.moduleId))
  const headline = escapeHtml(card.headline)
  const tier = escapeHtml(TIER_LABEL[card.privacy?.tier] || card.privacy?.tier || 'Public')
  const depth = escapeHtml(DEPTH_LABEL[card.depth] || card.depth || '')
  const persona = escapeHtml(humanizeModuleId(card.persona?.primary || ''))
  return `
          <article class="module-card" data-module="${escapeHtml(card.moduleId)}">
            <header class="module-card__head">
              <h4 class="module-card__name">${name}</h4>
              <span class="module-card__depth">${depth}</span>
            </header>
            <p class="module-card__headline">${headline}</p>
            <footer class="module-card__meta">
              <span class="module-card__persona">For ${persona}</span>
              <span class="module-card__tier">${tier}</span>
            </footer>
          </article>`
}

const familyGroupHtml = (group) => `
        <div class="module-family" data-family="${escapeHtml(group.family.id)}">
          <h3 class="module-family__label">${escapeHtml(group.family.label)}</h3>
          <div class="module-grid">
            ${group.cards.map(moduleCardHtml).join('')}
          </div>
        </div>`

/** The data-driven #platform showcase: one card per design-metadata module. */
export const platformShowcaseHtml = () => `
      <section id="platform" class="section section--platform" aria-labelledby="platform-title">
        <div class="section__intro">
          <p class="eyebrow">Platform</p>
          <h2 id="platform-title">One platform, every part of the student lifecycle</h2>
          <p class="section__lead">Each capability answers a real question for a real person. The showcase below is generated from the platform's own design metadata, so every module it ships appears here automatically.</p>
        </div>
        ${showcaseByFamily().map(familyGroupHtml).join('')}
      </section>`

const conceptCardHtml = (concept) => `
          <article class="concept-card" id="${escapeHtml(concept.id)}">
            <p class="eyebrow">${escapeHtml(concept.eyebrow)}</p>
            <h3 class="concept-card__title">${escapeHtml(concept.title)}</h3>
            <p class="concept-card__body">${escapeHtml(concept.body)}</p>
          </article>`

const outcomeCardHtml = (outcome) => `
          <div class="stat-card">
            <p class="stat-card__value">${escapeHtml(outcome.value)}</p>
            <p class="stat-card__label">${escapeHtml(outcome.label)}</p>
          </div>`

const navLinkHtml = (item, active) =>
  `<a href="${escapeHtml(item.href)}"${item.id === active ? ' aria-current="page"' : ''}>${escapeHtml(item.label)}</a>`

/** The shared topbar. `active` marks the current page in the navigation. */
export const topbarHtml = (active = 'home') => `
      <header class="topbar">
        <a class="brand" href="/">highered</a>
        <nav class="topnav" aria-label="Primary">
          ${NAV_ITEMS.map((item) => navLinkHtml(item, active)).join('')}
        </nav>
      </header>`

const heroHtml = () => `
      <section id="top" class="hero">
        <p class="eyebrow">The student lifecycle platform</p>
        <h1 class="hero__title">Higher education, rebuilt around intent</h1>
        <p class="hero__lead">A single, sustainable platform for the whole student journey — community-driven, designed as one product, and built so AI prepares the work while people keep every decision.</p>
        <nav class="hero__cta" aria-label="Explore">
          <a class="cta cta--primary" href="#platform">Explore the platform</a>
          <a class="cta cta--ghost" href="#approach">How it works</a>
        </nav>
      </section>`

const approachHtml = () => `
      <section id="approach" class="section section--approach" aria-labelledby="approach-title">
        <div class="section__intro">
          <p class="eyebrow">Approach</p>
          <h2 id="approach-title">What makes it different</h2>
          <p class="section__lead">Eight ideas shape every module — from how AI is used to why it costs less to run.</p>
        </div>
        <div class="concept-grid">
          ${CONCEPTS.map(conceptCardHtml).join('')}
        </div>
      </section>`

const outcomesHtml = () => `
      <section id="outcomes" class="section section--outcomes" aria-labelledby="outcomes-title">
        <div class="section__intro">
          <p class="eyebrow">Outcomes</p>
          <h2 id="outcomes-title">Built to last, built to scale</h2>
        </div>
        <div class="stats-row">
          ${OUTCOMES.map(outcomeCardHtml).join('')}
        </div>
      </section>`

export const footerHtml = () => `
      <footer class="site-footer">
        <nav class="site-footer__nav" aria-label="Footer">
          ${NAV_ITEMS.map((item) => `<a href="${escapeHtml(item.href)}">${escapeHtml(item.label)}</a>`).join('')}
        </nav>
        <p>highered — a community-driven platform for the whole student lifecycle.</p>
      </footer>`

/** The full static landing page as one HTML string. */
export const renderLandingHtml = () => `
    <div class="landing">
      ${topbarHtml('home')}
      <main class="landing__main">
        ${heroHtml()}
        ${platformShowcaseHtml()}
        ${approachHtml()}
        ${outcomesHtml()}
      </main>
      ${footerHtml()}
    </div>`
