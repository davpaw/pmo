/** A minimal, AI-first finance cockpit: decisions and exceptions before ledgers. */
const STORAGE_KEY = 'highered-finance-studio-view-v1'

export const FINANCE_STUDIO_VIEWS = Object.freeze([
  { id: 'student', label: 'My next step', description: 'What changes my ability to stay enrolled?' },
  { id: 'exceptions', label: 'Exceptions', description: 'Only cases that cannot complete automatically.' },
  { id: 'operations', label: 'Automation', description: 'The traceable work behind a student-visible result.' },
])

const readView = () => {
  try {
    const stored = globalThis.localStorage?.getItem(STORAGE_KEY)
    return FINANCE_STUDIO_VIEWS.some((view) => view.id === stored) ? stored : 'student'
  } catch {
    return 'student'
  }
}

const writeView = (view) => {
  try { globalThis.localStorage?.setItem(STORAGE_KEY, view) } catch { /* presentation preference only */ }
}

export const renderFinanceStudio = ({ escapeHtml }) => {
  const view = readView()
  const student = `
    <div class="finance-studio-next"><div><p class="eyebrow">Your next best action</p><h4>Verify one aid document to protect your expected disbursement.</h4><p>Expected aid is not yet posted. Completing this step keeps the current plan on track; it does not commit you to borrowing.</p></div><button type="button" class="primary-button" data-finance-studio-action="verify">Review verification</button></div>
    <div class="finance-studio-timeline"><article><span>1</span><div><strong>Confirm aid checklist</strong><small>Due before disbursement window · student action</small></div><em>Needs you</em></article><article><span>2</span><div><strong>Review true term cost</strong><small>Compare grants, aid timing, payment plan, and borrowing</small></div><em>Ready</em></article><article><span>3</span><div><strong>Choose a payment route</strong><small>Only after you can see the full effect on your balance</small></div><em>Not started</em></article></div>
    <div class="finance-studio-promise"><strong>AI explanation, not pressure.</strong><span>Your assistant explains the balance, dates, and tradeoffs in plain language, then routes financial-aid or billing questions to a person when policy or confidence requires it.</span></div>
  `
  const exceptions = `
    <div class="finance-studio-exception-head"><div><p class="eyebrow">Exception-first queue</p><h4>Automation stops cleanly when a person needs to decide.</h4></div><span>3 active cases</span></div>
    <div class="finance-studio-exceptions">${[
      ['Aid verification incomplete', 'Student', 'Document reminder now · staff review after 48 hours', 'Disbursement held safely'],
      ['Payment posted, journal rejected', 'Finance analyst', 'Repair account mapping · retry with preserved evidence', 'No balance is silently changed'],
      ['Possible over-award', 'Aid compliance', 'Review rule trace and student impact before recalculation', 'Student receives plain-language notice'],
    ].map(([title, owner, next, promise]) => `<article><div><strong>${escapeHtml(title)}</strong><small>${escapeHtml(owner)} owns the next decision</small></div><p>${escapeHtml(next)}</p><em>${escapeHtml(promise)}</em></article>`).join('')}</div>
  `
  const operations = `
    <div class="finance-studio-next"><div><p class="eyebrow">Automation with an audit trail</p><h4>Routine work completes; meaningful changes notify; exceptions route.</h4><p>AI may classify, summarize, and prepare a case. Deterministic finance rules decide posting eligibility, and no action is final without an account and journal trace.</p></div><span class="finance-studio-status">Trace required</span></div>
    <div class="finance-studio-timeline"><article><span>1</span><div><strong>Validate</strong><small>Check aid, balance, eligibility, and account mapping</small></div><em>Rules</em></article><article><span>2</span><div><strong>Post or hold</strong><small>Write paired account and journal evidence, or create an exception</small></div><em>Automation</em></article><article><span>3</span><div><strong>Notify only on change</strong><small>Explain what changed, why, owner, and deadline in the student’s preferred channel</small></div><em>Student</em></article></div>
    <div class="finance-studio-promise"><strong>Departure from a transactional system:</strong><span>the ledger remains authoritative, but the experience is organized around decisions, commitments, deadlines, and recoverable exceptions—not account codes.</span></div>
  `
  const content = view === 'exceptions' ? exceptions : view === 'operations' ? operations : student
  return `
    <section class="panel finance-studio" data-finance-studio>
      <div class="section-heading"><div><p class="eyebrow">Money guidance</p><h3>Keep financial decisions clear, timely, and recoverable</h3><p>Start with the one action that protects a student’s path; expand to operational detail only when it is needed.</p></div></div>
      <div class="finance-studio-tabs" role="tablist" aria-label="Finance workspace views">${FINANCE_STUDIO_VIEWS.map((item) => `<button type="button" role="tab" class="${view === item.id ? 'is-active' : ''}" aria-selected="${view === item.id}" data-finance-studio-view="${item.id}"><strong>${item.label}</strong><small>${item.description}</small></button>`).join('')}</div>
      <div class="finance-studio-window" role="tabpanel">${content}</div>
    </section>
  `
}

export const bindFinanceStudio = (renderApp) => {
  document.querySelectorAll('[data-finance-studio-view]').forEach((button) => button.addEventListener('click', () => {
    writeView(button.dataset.financeStudioView)
    renderApp()
  }))
  document.querySelectorAll('[data-finance-studio-action]').forEach((button) => button.addEventListener('click', () => {
    writeView('exceptions')
    renderApp()
  }))
}
