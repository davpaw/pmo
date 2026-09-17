/**
 * A consistent set of screen concepts for every root workspace.
 *
 * The existing workspace pages remain the source of detailed behavior. This
 * small, data-driven layer gives every module a tangible overview, queue, and
 * record-detail screen to review before those flows are implemented in depth.
 */

const STORAGE_KEY = 'highered-module-screen-mockups-v1'
const SCREEN_IDS = ['overview', 'queue', 'detail']

const SCREEN_META = {
  overview: {
    label: 'Overview',
    description: 'A decision-first workspace landing screen.',
  },
  queue: {
    label: 'Work queue',
    description: 'A prioritized list for the team that owns the next step.',
  },
  detail: {
    label: 'Record detail',
    description: 'A protected, audit-aware view of one active record.',
  },
}

const readState = () => {
  try {
    const stored = JSON.parse(globalThis.sessionStorage?.getItem(STORAGE_KEY) || '{}')
    return stored && typeof stored === 'object' ? stored : {}
  } catch {
    return {}
  }
}

const writeState = (next) => {
  try {
    globalThis.sessionStorage?.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // Screen selection is a presenter convenience, never a product dependency.
  }
}

const getScreen = (moduleId) => {
  const selected = readState()[moduleId]
  return SCREEN_IDS.includes(selected) ? selected : 'overview'
}

const setScreen = (moduleId, screen) => {
  if (!moduleId || !SCREEN_IDS.includes(screen)) return
  writeState({ ...readState(), [moduleId]: screen })
}

const statusFor = (index) => ['Needs review', 'Ready', 'Waiting'][index % 3]
const priorityFor = (index) => ['High', 'Normal', 'Watch'][index % 3]

export const getModuleScreenDefinitions = (item = {}) => SCREEN_IDS.map((id) => ({
  id,
  ...SCREEN_META[id],
  moduleId: item.id || '',
}))

const renderOverview = ({ item, user, escapeHtml }) => {
  const tasks = item.children.slice(0, 3)
  const activeRole = user.roles?.[0] || 'user'
  return `
    <div class="module-mockup-kpis">
      <article><span>Open work</span><strong>${tasks.length + 2}</strong><small>items assigned today</small></article>
      <article><span>Needs attention</span><strong>${Math.max(1, tasks.length - 1)}</strong><small>before the next handoff</small></article>
      <article><span>Current role</span><strong>${escapeHtml(activeRole)}</strong><small>scoped access</small></article>
    </div>
    <div class="module-mockup-columns">
      <section>
        <div class="module-mockup-section-head"><h4>Today’s decisions</h4><button type="button" class="inline-link">View all</button></div>
        <ul class="module-mockup-decision-list">
          ${tasks.map((task, index) => `
            <li><span class="module-mockup-status status-${index % 3}"></span><div><strong>${escapeHtml(task)}</strong><small>${escapeHtml(item.experience.interactionModel)}</small></div><button type="button" class="inline-link">Open</button></li>
          `).join('')}
        </ul>
      </section>
      <aside class="module-mockup-aside">
        <p class="eyebrow">Workspace intent</p>
        <strong>${escapeHtml(item.experience.intent)}</strong>
        <p>Shared shell, role-aware context, and an auditable next action appear before deeper tools.</p>
      </aside>
    </div>
  `
}

const renderQueue = ({ item, escapeHtml }) => {
  const rows = item.children.length ? item.children : ['New request', 'Pending review', 'Completed handoff']
  return `
    <div class="module-mockup-queue-head">
      <div><strong>${rows.length} active items</strong><span>Sorted by institutional impact and deadline</span></div>
      <button type="button" class="secondary-button">Filter queue</button>
    </div>
    <div class="module-mockup-table" role="table" aria-label="${escapeHtml(item.label)} sample work queue">
      <div class="module-mockup-table-row module-mockup-table-head" role="row"><span>Work item</span><span>Priority</span><span>Owner</span><span>Status</span></div>
      ${rows.map((task, index) => `
        <button type="button" class="module-mockup-table-row" role="row">
          <span><strong>${escapeHtml(task)}</strong><small>${escapeHtml(item.label)} workflow</small></span>
          <span class="module-mockup-priority priority-${index % 3}">${priorityFor(index)}</span>
          <span>Assigned team</span>
          <span class="module-mockup-status-label status-${index % 3}">${statusFor(index)}</span>
        </button>
      `).join('')}
    </div>
  `
}

const renderDetail = ({ item, user, escapeHtml }) => {
  const recordName = item.children[0] || `${item.label} request`
  return `
    <div class="module-mockup-detail-head">
      <div><p class="eyebrow">Active record</p><h4>${escapeHtml(recordName)}</h4><span class="module-mockup-status-label status-1">Ready for review</span></div>
      <div class="module-mockup-detail-actions"><button type="button" class="secondary-button">Assign</button><button type="button" class="primary-button">Complete step</button></div>
    </div>
    <div class="module-mockup-columns">
      <dl class="module-mockup-properties">
        <div><dt>Module</dt><dd>${escapeHtml(item.label)}</dd></div>
        <div><dt>Audience</dt><dd>${escapeHtml(user.persona || 'Current user')}</dd></div>
        <div><dt>Interaction</dt><dd>${escapeHtml(item.experience.surface)}</dd></div>
        <div><dt>Data scope</dt><dd>${escapeHtml((item.objects || []).join(' and ') || 'Institutional record')}</dd></div>
      </dl>
      <section class="module-mockup-timeline">
        <h4>Activity trail</h4>
        <ol>
          <li><strong>Record opened</strong><span>Current workflow context loaded</span></li>
          <li><strong>Rules evaluated</strong><span>Policy and role checks complete</span></li>
          <li><strong>Next owner identified</strong><span>Ready for an accountable action</span></li>
        </ol>
      </section>
    </div>
  `
}

export const renderModuleScreenMockups = ({ section, item, user, escapeHtml }) => {
  const selected = getScreen(item.id)
  const screenDefinitions = getModuleScreenDefinitions(item)
  const renderArgs = { section, item, user, escapeHtml }
  const screen = selected === 'queue'
    ? renderQueue(renderArgs)
    : selected === 'detail'
      ? renderDetail(renderArgs)
      : renderOverview(renderArgs)

  return `
    <section class="panel module-screen-mockups" data-module-mockup="${escapeHtml(item.id)}">
      <div class="section-heading">
        <div>
          <p class="eyebrow">Screen concepts</p>
          <h3>${escapeHtml(item.label)} workspace mockups</h3>
          <p>Three reviewable screens tailored from this module’s real roles, entities, and workflow labels.</p>
        </div>
      </div>
      <div class="module-mockup-tabs" role="tablist" aria-label="${escapeHtml(item.label)} screen concepts">
        ${screenDefinitions.map((definition) => `
          <button type="button" role="tab" data-module-mockup-screen="${definition.id}" aria-selected="${definition.id === selected ? 'true' : 'false'}" class="${definition.id === selected ? 'is-active' : ''}">
            <strong>${escapeHtml(definition.label)}</strong><small>${escapeHtml(definition.description)}</small>
          </button>
        `).join('')}
      </div>
      <div class="module-mockup-window" role="tabpanel">${screen}</div>
    </section>
  `
}

export const bindModuleScreenMockups = (renderApp) => {
  document.querySelectorAll('[data-module-mockup]').forEach((mockup) => {
    const moduleId = mockup.dataset.moduleMockup
    mockup.querySelectorAll('[data-module-mockup-screen]').forEach((button) => {
      button.addEventListener('click', () => {
        setScreen(moduleId, button.dataset.moduleMockupScreen)
        renderApp()
      })
    })
  })
}
