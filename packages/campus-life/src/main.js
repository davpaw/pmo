import './style.css'
import { html, raw, toHtml } from '@highered/shared-ui'
import { applyGlobalTheme, GLOBAL_THEME_STORAGE_KEY } from '@highered/shared-personalization'
import { resolveScreeningConfig } from './index.js'
import { publishCampusMessages } from '@highered/demo-state'

// The review bar is configuration, not a literal buried in the scan function.
const SCREENING = resolveScreeningConfig(import.meta.env.HIGHERED_CONDUCT_STANDARD)
const STORAGE_KEY = 'campus-life-messages-v1'

/** ISO date `days` after `isoDate`, used to default an open-ended message. */
const addDays = (isoDate, days = 0) => {
  const date = new Date(`${isoDate}T00:00:00`)
  if (Number.isNaN(date.getTime())) {
    return isoDate
  }
  date.setDate(date.getDate() + days)
  return date.toISOString().slice(0, 10)
}

const todayIso = (shiftDays = 0) => {
  const date = new Date()
  date.setHours(0, 0, 0, 0)
  date.setDate(date.getDate() + shiftDays)
  return date.toISOString().slice(0, 10)
}

const defaultMessages = [
  {
    id: 'msg-1',
    title: 'Friday Welcome Mixer',
    body: 'Join the Campus Life team for a student welcome mixer with snacks, music, and a chance to meet student org leaders for the semester.',
    type: 'event',
    source: 'campus-office',
    audience: 'all-students',
    startDate: todayIso(0),
    endDate: todayIso(14),
    status: 'approved',
    aiReview: { risk: 'low', summary: 'Clear and welcoming message with no inappropriate content.', requiresAdmin: false },
    createdAt: new Date().toISOString(),
  },
  {
    id: 'msg-2',
    title: 'Culture Night Ticket Sign-Up',
    body: 'Students can sign up for tickets before Friday. Bring your student ID and reserve a seat before we sell out.',
    type: 'announcement',
    source: 'student-org',
    audience: 'undergraduates',
    startDate: todayIso(-2),
    endDate: todayIso(7),
    status: 'pending_admin',
    aiReview: { risk: 'medium', summary: 'Contains a time-sensitive promotion and a payment cue; admin review recommended.', requiresAdmin: true },
    createdAt: new Date().toISOString(),
  },
  {
    id: 'msg-3',
    title: 'Late-Night Study Lounge Hours',
    body: 'The library lounge will stay open until 2:00 a.m. during finals week. Bring a student ID and a class sticker to check in.',
    type: 'service',
    source: 'library',
    audience: 'all-students',
    startDate: todayIso(-5),
    endDate: todayIso(3),
    status: 'approved',
    aiReview: { risk: 'low', summary: 'Informational and appropriate for campus communication.', requiresAdmin: false },
    createdAt: new Date().toISOString(),
  },
]

const state = {
  view: 'overview',
  messages: loadMessages(),
  form: {
    title: '',
    body: '',
    type: 'announcement',
    source: 'campus-office',
    audience: 'all-students',
    startDate: todayIso(0),
    endDate: todayIso(10),
  },
}

applyGlobalTheme()
window.addEventListener('storage', (event) => {
  if (event.key === GLOBAL_THEME_STORAGE_KEY) {
    applyGlobalTheme()
  }
})

const app = document.querySelector('#app')

function loadMessages() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) {
      return defaultMessages
    }
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : defaultMessages
  } catch {
    return defaultMessages
  }
}

function saveMessages() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state.messages))
  // Hand off to the student surfaces. Only approved messages cross, so an
  // unapproved draft can never reach a student — the publish boundary is the
  // approval decision, not the save.
  publishCampusMessages(state.messages)
}

function safeText(value = '', maxLength = 0) {
  const text = String(value || '').trim()
  return maxLength > 0 ? text.slice(0, maxLength) : text
}

function getVisibleMessages() {
  const now = new Date()
  const active = state.messages.filter((message) => {
    const endDate = message.endDate ? new Date(`${message.endDate}T23:59:59`) : null
    return !endDate || endDate >= now
  })
  state.messages = active
  saveMessages()
  return active
    .slice()
    .sort((a, b) => new Date(b.startDate || b.createdAt) - new Date(a.startDate || a.createdAt))
}

function scanForAppropriateness({ title, body, type, source }) {
  const text = `${title || ''} ${body || ''}`.toLowerCase()

  const flaggedTerms = SCREENING.riskTerms.filter((term) => text.includes(term))
  const alwaysReview = SCREENING.alwaysReview.some(
    (rule) => rule.source === source && rule.type === type
  )
  const isSuspicious = flaggedTerms.length > 0 || alwaysReview
  const risk = flaggedTerms.length > SCREENING.highRiskTermCount || alwaysReview
    ? 'high'
    : flaggedTerms.length > 0
      ? 'medium'
      : 'low'

  return {
    risk,
    summary: isSuspicious
      ? `AI review flagged this message for human follow-up. Risk terms: ${flaggedTerms.join(', ') || 'sensitive external source / safety context'}.`
      : 'AI review found no obvious appropriateness concerns.',
    requiresAdmin: isSuspicious,
    flaggedTerms,
  }
}


function createMessageFromForm(event) {
  event.preventDefault()

  const draft = { ...state.form }
  const title = safeText(draft.title, SCREENING.maxTitleLength)
  const body = safeText(draft.body, SCREENING.maxBodyLength)

  if (!title || !body) {
    window.alert('Please add both a title and message body before publishing.')
    return
  }

  // A message with no end date used to live in the feed forever. Rather than
  // asking the author to go back and set one, default it to the configured
  // visibility window — the feed still cleans itself up.
  const startDate = draft.startDate || todayIso(0)
  const endDate = draft.endDate || addDays(startDate, SCREENING.defaultVisibilityDays)

  if (new Date(endDate) < new Date(startDate)) {
    window.alert('The end date must be after the start date.')
    return
  }

  const aiReview = scanForAppropriateness({
    title,
    body,
    type: draft.type,
    source: draft.source,
  })

  const newMessage = {
    id: window.crypto?.randomUUID?.() || `msg-${Date.now()}`,
    title,
    body,
    type: draft.type,
    source: draft.source,
    audience: draft.audience,
    startDate,
    endDate,
    status: aiReview.requiresAdmin ? 'pending_admin' : 'approved',
    aiReview: {
      ...aiReview,
      reviewedBy: 'AI screening',
      reviewedAt: new Date().toISOString(),
    },
    createdAt: new Date().toISOString(),
  }

  state.messages = [newMessage, ...state.messages]
  state.form = {
    title: '',
    body: '',
    type: 'announcement',
    source: 'campus-office',
    audience: 'all-students',
    startDate: todayIso(0),
    endDate: todayIso(10),
  }
  saveMessages()
  render()
}

function updateMessageStatus(messageId, nextStatus) {
  state.messages = state.messages.map((message) => {
    if (message.id !== messageId) {
      return message
    }

    return {
      ...message,
      status: nextStatus,
      aiReview: {
        ...(message.aiReview || {}),
        finalReviewBy: nextStatus === 'approved' ? 'Portal Admin' : 'Portal Admin',
        finalReviewedAt: new Date().toISOString(),
      },
    }
  })
  saveMessages()
  render()
}

function deleteMessage(messageId) {
  state.messages = state.messages.filter((message) => message.id !== messageId)
  saveMessages()
  render()
}

function renderMessageCard(message) {
  const isPending = message.status === 'pending_admin'

  return html`
    <article class="message-card">
      <div class="message-head">
        <div>
          <div class="badge-row">
            <span class="type-badge">${message.type}</span>
            <span class="source-badge">${message.source}</span>
            <span class="status-badge ${message.status}">${message.status.replace('_', ' ')}</span>
          </div>
          <h4>${message.title}</h4>
        </div>
      </div>

      <p>${message.body}</p>

      <div class="meta-row">
        <span>${message.audience}</span>
        <span>Starts ${formatDate(message.startDate)}</span>
        <span>Ends ${formatDate(message.endDate)}</span>
      </div>

      <div class="ai-scan">
        <strong>AI scan:</strong> ${message.aiReview?.summary || 'No review recorded.'}
      </div>

      ${isPending ? html`
        <div class="approval-actions">
          <button type="button" class="small-btn primary-btn" data-action="approve-message" data-message-id="${message.id}">Approve</button>
          <button type="button" class="small-btn warn-btn" data-action="reject-message" data-message-id="${message.id}">Reject</button>
        </div>
      ` : ''}

      <div class="message-actions">
        <button type="button" class="small-btn secondary-btn" data-action="delete-message" data-message-id="${message.id}">Remove</button>
      </div>
    </article>
  `
}

function formatDate(value) {
  if (!value) {
    return 'No date'
  }
  return new Date(`${value}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
}

function renderMessageComposer() {
  return html`
    <section class="panel">
      <h2>Create a message</h2>
      <form id="message-form">
        <div class="form-grid">
          <div class="field full">
            <label for="message-title">Title</label>
            <input id="message-title" name="title" value="${state.form.title}" data-form-field="title" maxlength="${SCREENING.maxTitleLength}" placeholder="Festival kickoff, staffing update, event reminder..." />
          </div>

          <div class="field full">
            <label for="message-body">Message body</label>
            <textarea id="message-body" name="body" data-form-field="body" maxlength="${SCREENING.maxBodyLength}" placeholder="Write the message students will see in the campus portal.">${state.form.body}</textarea>
          </div>

          <div class="field">
            <label for="message-type">Message type</label>
            <select id="message-type" name="type" data-form-field="type">
              <option value="announcement" ${state.form.type === 'announcement' ? 'selected' : ''}>Announcement</option>
              <option value="event" ${state.form.type === 'event' ? 'selected' : ''}>Event</option>
              <option value="service" ${state.form.type === 'service' ? 'selected' : ''}>Service</option>
              <option value="survey" ${state.form.type === 'survey' ? 'selected' : ''}>Survey</option>
              <option value="safety" ${state.form.type === 'safety' ? 'selected' : ''}>Safety</option>
            </select>
          </div>

          <div class="field">
            <label for="message-source">Source</label>
            <select id="message-source" name="source" data-form-field="source">
              <option value="campus-office" ${state.form.source === 'campus-office' ? 'selected' : ''}>Campus office</option>
              <option value="student-org" ${state.form.source === 'student-org' ? 'selected' : ''}>Student org</option>
              <option value="library" ${state.form.source === 'library' ? 'selected' : ''}>Library</option>
              <option value="faculty" ${state.form.source === 'faculty' ? 'selected' : ''}>Faculty</option>
              <option value="external" ${state.form.source === 'external' ? 'selected' : ''}>External partner</option>
            </select>
          </div>

          <div class="field">
            <label for="message-audience">Audience</label>
            <select id="message-audience" name="audience" data-form-field="audience">
              <option value="all-students" ${state.form.audience === 'all-students' ? 'selected' : ''}>All students</option>
              <option value="undergraduates" ${state.form.audience === 'undergraduates' ? 'selected' : ''}>Undergraduates</option>
              <option value="graduate-students" ${state.form.audience === 'graduate-students' ? 'selected' : ''}>Graduate students</option>
              <option value="residents" ${state.form.audience === 'residents' ? 'selected' : ''}>Residents</option>
            </select>
          </div>

          <div class="field">
            <label for="message-start-date">Start date</label>
            <input id="message-start-date" name="startDate" type="date" value="${state.form.startDate}" data-form-field="startDate" />
          </div>

          <div class="field">
            <label for="message-end-date">End date</label>
            <input id="message-end-date" name="endDate" type="date" value="${state.form.endDate}" data-form-field="endDate" />
          </div>
        </div>

        <div class="form-actions">
          <button type="button" class="secondary-btn" data-action="reset-form">Clear</button>
          <button type="submit" class="primary-btn">Publish message</button>
        </div>
      </form>
    </section>
  `
}

function renderOverview(messages, pendingReview) {
  const approvedCount = messages.filter((message) => message.status === 'approved').length
  const totalCount = messages.length

  return html`
    <div class="layout landing-layout">
      <section class="panel">
        <div class="overview-header">
          <div>
            <p class="eyebrow">Campus experience</p>
            <h2>Welcome to Campus Life</h2>
          </div>
          <button type="button" class="primary-btn" data-view="compose">Create message</button>
        </div>

        <div class="summary-grid">
          <article class="summary-card accent">
            <span>Live messages</span>
            <strong>${totalCount}</strong>
            <small>Current active student communications</small>
          </article>
          <article class="summary-card">
            <span>Approved</span>
            <strong>${approvedCount}</strong>
            <small>Publishing-ready today</small>
          </article>
          <article class="summary-card warn">
            <span>Pending review</span>
            <strong>${pendingReview.length}</strong>
            <small>Needs Portal Admin action</small>
          </article>
        </div>

        <div class="feature-grid">
          <article class="feature-tile">
            <h3>Community events</h3>
            <p>Promote programming, welcome events, public lectures, and student-life activities that need high visibility.</p>
          </article>
          <article class="feature-tile">
            <h3>Student org updates</h3>
            <p>Publish club events, reminder posts, and time-sensitive program notices with source and audience controls.</p>
          </article>
          <article class="feature-tile">
            <h3>Campus services</h3>
            <p>Broadcast service changes, deadlines, and hours-of-operation updates across the student communication surface.</p>
          </article>
        </div>
      </section>

      <aside class="panel message-panel">
        <div class="panel-head">
          <h2>Messages widget</h2>
          <button type="button" class="secondary-btn" data-view="messages">Open widget</button>
        </div>
        <div class="widget-list compact-list">
          ${messages.length ? messages.slice(0, 4).map(renderMessageCard) : raw('<div class="empty-state">No active messages in the widget feed.</div>')}
        </div>
      </aside>
    </div>
  `
}

function renderMessagesView(messages) {
  return html`
    <section class="panel">
      <div class="panel-head">
        <h2>Messages widget</h2>
        <button type="button" class="primary-btn" data-view="compose">New message</button>
      </div>
      <div class="widget-list">
        ${messages.length ? messages.map(renderMessageCard) : raw('<div class="empty-state">No active messages are available right now.</div>')}
      </div>
    </section>
  `
}

function renderApprovalsView(messages) {
  const pendingReview = messages.filter((message) => message.status === 'pending_admin')

  return html`
    <section class="panel">
      <div class="panel-head">
        <h2>Portal Admin approval queue</h2>
        <span class="hero-pill quiet">${pendingReview.length} pending</span>
      </div>
      <div class="approval-queue">
        ${pendingReview.length
          ? pendingReview.map((message) => html`
            <div class="approval-card">
              <strong>${message.title}</strong>
              <p>${message.body}</p>
              <div class="badge-row">
                <span class="type-badge">${message.type}</span>
                <span class="source-badge">${message.source}</span>
              </div>
              <div class="ai-scan">
                <strong>AI alert:</strong> ${message.aiReview?.summary || 'No alert.'}
              </div>
              <div class="approval-actions">
                <button type="button" class="small-btn primary-btn" data-action="approve-message" data-message-id="${message.id}">Approve</button>
                <button type="button" class="small-btn warn-btn" data-action="reject-message" data-message-id="${message.id}">Reject</button>
              </div>
            </div>
          `)
          : raw('<div class="empty-state">There are no messages waiting for Portal Admin review.</div>')}
      </div>
    </section>
  `
}

function render() {
  const messages = getVisibleMessages()
  const pendingReview = messages.filter((message) => message.status === 'pending_admin')

  app.innerHTML = toHtml(html`
    <div class="portal-shell">
      <header class="hero">
        <div>
          <p class="eyebrow">Campus Experience Workspace</p>
          <h1>Campus Life</h1>
          <p class="hero-subtitle">Create, review, and publish student-facing messages with AI screening and final Portal Admin approval for anything that looks suspect.</p>
        </div>
        <div class="hero-pill">${pendingReview.length} pending review</div>
      </header>

      <nav class="page-nav" aria-label="Campus Life navigation">
        <button type="button" class="nav-link ${state.view === 'overview' ? 'active' : ''}" data-view="overview"${state.view === 'overview' ? raw(' aria-current="page"') : ''}>Overview</button>
        <button type="button" class="nav-link ${state.view === 'messages' ? 'active' : ''}" data-view="messages"${state.view === 'messages' ? raw(' aria-current="page"') : ''}>Messages widget</button>
        <button type="button" class="nav-link ${state.view === 'approvals' ? 'active' : ''}" data-view="approvals"${state.view === 'approvals' ? raw(' aria-current="page"') : ''}>Approvals</button>
        <button type="button" class="nav-link ${state.view === 'compose' ? 'active' : ''}" data-view="compose"${state.view === 'compose' ? raw(' aria-current="page"') : ''}>Create message</button>
      </nav>

      <main id="main" tabindex="-1">
        ${state.view === 'overview' ? renderOverview(messages, pendingReview) : ''}
        ${state.view === 'messages' ? renderMessagesView(messages) : ''}
        ${state.view === 'approvals' ? renderApprovalsView(messages) : ''}
        ${state.view === 'compose' ? renderMessageComposer() : ''}
      </main>
    </div>
  `)

  document.querySelectorAll('[data-view]').forEach((button) => {
    button.addEventListener('click', () => {
      const nextView = button.dataset.view
      if (!nextView) {
        return
      }
      state.view = nextView
      render()
    })
  })

  document.querySelector('#message-form')?.addEventListener('submit', createMessageFromForm)

  document.querySelector('[data-action="reset-form"]')?.addEventListener('click', () => {
    state.form = {
      title: '',
      body: '',
      type: 'announcement',
      source: 'campus-office',
      audience: 'all-students',
      startDate: todayIso(0),
      endDate: todayIso(10),
    }
    render()
  })

  document.querySelectorAll('[data-form-field]').forEach((field) => {
    field.addEventListener('input', (event) => {
      const { formField } = event.target.dataset
      if (!formField) {
        return
      }
      state.form[formField] = event.target.value
    })
    field.addEventListener('change', (event) => {
      const { formField } = event.target.dataset
      if (!formField) {
        return
      }
      state.form[formField] = event.target.value
    })
  })

  document.querySelectorAll('[data-action="approve-message"]').forEach((button) => {
    button.addEventListener('click', () => {
      const messageId = button.dataset.messageId
      if (!messageId) {
        return
      }
      updateMessageStatus(messageId, 'approved')
    })
  })

  document.querySelectorAll('[data-action="reject-message"]').forEach((button) => {
    button.addEventListener('click', () => {
      const messageId = button.dataset.messageId
      if (!messageId) {
        return
      }
      updateMessageStatus(messageId, 'rejected')
    })
  })

  document.querySelectorAll('[data-action="delete-message"]').forEach((button) => {
    button.addEventListener('click', () => {
      const messageId = button.dataset.messageId
      if (!messageId) {
        return
      }
      deleteMessage(messageId)
    })
  })
}


render()
