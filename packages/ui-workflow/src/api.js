import { html, raw } from '@highered/shared-ui'
import { renderApiRecord } from '@highered/ui-kernel'
import { addFlowNode, updateFlowNode, removeFlowNode, connectFlowNodes, disconnectFlowNodes } from '@highered/flow-designer'
import { WORKFLOW_CONTRACT_VERSION, WORKFLOW_DICTIONARY } from '../../../src/contracts/workflow.js'
import { say, changeText, formatWhen } from './messages.js'

export const workflowResources = Object.freeze({
  drafts: { id: 'workflow-drafts', label: 'Your workflow drafts', path: '/v1/platform/workflows/drafts' },
  elements: { id: 'workflow-elements', label: 'Registered work units', path: '/v1/platform/work-units' },
})
export const WORKFLOW_API_GAPS = Object.freeze([])
const root = '/v1/platform/workflows/drafts'
const aiRoute = '/v1/platform/ai/route'
const path = id => `${root}/${encodeURIComponent(id)}`
const field = (form, name) => String(form.elements.namedItem(name)?.value ?? '').trim()
const current = store => store.getState().detail?.data?.draft || store.getState().detail?.body?.draft
const selected = store => store.getState().detail?.data?.selectedNodeId || store.getState().detail?.body?.selectedNodeId
const voice = (state) => state.viewState?.wfVoice || { status: 'idle', message: '' }
const voiceSessions = new WeakMap()
const label = (name, value = '', type = 'input', options = [], scope = '') => html`<label for="wf-api-${scope}${name}">${WORKFLOW_DICTIONARY.fields[name]}</label>${type === 'select' ? html`<select id="wf-api-${scope}${name}" name="${name}">${options.map(option => html`<option value="${option}" ${option === value ? raw('selected') : ''}>${say(`kind.${option}`) === `kind.${option}` ? option : say(`kind.${option}`)}</option>`)}</select>` : type === 'textarea' ? html`<textarea id="wf-api-${scope}${name}" name="${name}" maxlength="${name === 'request' ? 280 : 1000}">${value}</textarea>` : html`<input id="wf-api-${scope}${name}" name="${name}" value="${value}" maxlength="${name === 'title' ? 160 : 120}" ${['title', 'label'].includes(name) ? raw('required') : ''} />`}`
const button = (action, id, text) => html`<button type="button" class="btn" data-action="api-wf-${action}" data-id="${id}">${text}</button>`
const list = body => html`<form data-form="api-wf-create">${label('title')}<button type="submit" class="btn">${say('platform.create')}</button></form><ul>${(body.drafts || []).map(draft => html`<li>${button('open', draft.id, draft.title)} <span>${say(`review.${draft.status}`)}</span></li>`)}</ul>`
const detail = (body, state) => {
  if (body.dictionary?.version !== WORKFLOW_CONTRACT_VERSION) return html`<p role="status">${say('platform.refresh')}</p>`
  const d = body.draft, w = d.workspace, node = w.graph.nodes.find(n => n.id === body.selectedNodeId) || w.graph.nodes[0]
  const units = state.resources?.['workflow-elements']?.data?.workUnits || state.resources?.['workflow-elements']?.body?.workUnits || []
  const wfVoice = voice(state)
  const locked = d.status === 'in_review'
  return html`<section aria-labelledby="wf-api-heading"><h2 id="wf-api-heading">${w.title}</h2><p>${say(`review.${d.status}`)}</p><p>${say('platform.configuration')}</p>
    ${!locked ? html`<section aria-labelledby="wf-api-intent"><h3 id="wf-api-intent">${say('platform.intent')}</h3><form data-form="api-wf-propose">${label('request', '', 'textarea')}<div class="row"><button type="button" class="btn" data-action="api-wf-voice">Use GW-MCP voice</button><button type="submit" class="btn">${say('platform.propose')}</button></div></form><p role="status" aria-live="polite"><strong>${wfVoice.status === 'listening' ? 'Listening' : wfVoice.status === 'transcribing' ? 'Transcribing' : wfVoice.status === 'proposed' ? 'Proposed' : wfVoice.status === 'error' ? 'Voice issue' : 'Voice idle'}</strong>${wfVoice.message ? html` ${wfVoice.message}` : ''}</p><p>${say('platform.grammar')}</p>
    ${d.pendingChange ? html`<h4>${say('platform.diff')}</h4><ul>${d.pendingChange.changes.map(change => html`<li>${changeText(change)}</li>`)}</ul>${renderApiRecord(d.pendingChange.checks)}${!d.pendingChange.blocked ? button('apply', d.pendingChange.id, say('platform.apply')) : ''}${button('discard', d.pendingChange.id, say('platform.discard'))}` : ''}</section>` : html`<p role="status">${say('platform.locked')}</p>`}
    <details ${body.structureOpen ? raw('open') : ''}><summary>${say('platform.structure')}</summary><p>${say('platform.structureReason')}</p><div class="grid grid--3"><section aria-labelledby="wf-api-outline"><h3 id="wf-api-outline">${say('platform.outline')}</h3><ol>${w.graph.nodes.map(n => html`<li><button type="button" class="btn" data-action="api-wf-select" data-id="${d.id}" data-node="${n.id}" aria-current="${n.id === node.id}">${n.label}</button></li>`)}</ol></section>
    <section aria-labelledby="wf-api-canvas"><h3 id="wf-api-canvas">${say('platform.paths')}</h3><ul>${w.graph.edges.map(e => html`<li>${w.graph.nodes.find(n => n.id === e.source)?.label} → ${w.graph.nodes.find(n => n.id === e.target)?.label} (${e.label || ''}) ${!locked ? button('unlink', e.id, say('platform.unlink')) : ''}</li>`)}</ul></section>
    <section aria-labelledby="wf-api-inspector"><h3 id="wf-api-inspector">${say('platform.inspector')}</h3>${!locked ? html`<form data-form="api-wf-node" data-id="${node.id}">${label('label', node.label)}${label('kind', node.kind, 'select', WORKFLOW_DICTIONARY.kinds)}${label('owner', node.owner)}${label('description', node.description, 'textarea')}${label('elementId', node.elementId || '', 'select', ['', ...units.map(unit => unit.id)])}<button type="submit" class="btn">${say('platform.save')}</button></form>${button('remove', node.id, say('platform.remove'))}<form data-form="api-wf-link" data-id="${node.id}">${label('target', '', 'select', w.graph.nodes.filter(n => n.id !== node.id).map(n => n.id))}<button type="submit" class="btn">${say('platform.link')}</button></form>` : renderApiRecord(node)}</section></div>
    ${!locked ? html`<form data-form="api-wf-add">${label('label', '', 'input', [], 'add-')}${label('kind', 'task', 'select', WORKFLOW_DICTIONARY.kinds.filter(kind => !['start', 'end'].includes(kind)), 'add-')}<button type="submit" class="btn">${say('platform.add')}</button></form><form data-form="api-wf-title">${label('title', w.title, 'input', [], 'edit-')}<button type="submit" class="btn">${say('platform.rename')}</button></form>` : ''}</details>
    <section aria-labelledby="wf-api-checks"><h3 id="wf-api-checks">${say('platform.checks')}</h3>${renderApiRecord(d.checks)}${!locked ? html`<form data-form="api-wf-simulate">${label('scenario', 'approve', 'select', WORKFLOW_DICTIONARY.scenarios)}<button type="submit" class="btn">${say('platform.simulate')}</button></form>` : ''}${d.simulation ? renderApiRecord(d.simulation) : ''}</section>
    <section aria-labelledby="wf-api-review"><h3 id="wf-api-review">${say('platform.review')}</h3>${!locked && !['approved', 'active'].includes(d.status) ? button('submit', d.id, say('platform.submit')) : ''}${d.review?.decision ? html`<p>${d.review.decision.rationale}</p>` : ''}${d.status === 'approved' ? html`<p>${say('platform.stepUp')}</p>${button('activate', d.id, say('platform.activate'))}` : ''}${d.activeVersions.map(version => html`<p>${say('platform.active', { version: version.version, when: formatWhen(version.activatedAt) })}</p>`)}</section>
  </section>`
}
/** Reload only within the identity and route which initiated a command. No optimistic graph mutations. */
const send = async (store, endpoint, body, method = 'POST') => {
  const before = store.getState(), identity = before.actor?.id, role = before.role, route = before.route
  const response = await store.change(endpoint, body, method)
  const after = store.getState(), id = response?.body?.draft?.id
  if (id && identity === after.actor?.id && role === after.role && route === after.route) {
    const previous = before.detail?.data
    const node = previous?.structureOpen && response.body.draft.workspace.graph.nodes.some(n => n.id === previous.selectedNodeId) ? previous.selectedNodeId : null
    await store.loadDetail(`${path(id)}${node ? `?node=${encodeURIComponent(node)}` : ''}`)
  }
  return response
}
const command = (store, suffix, extra = {}) => {
  const draft = current(store)
  if (!draft) return
  return send(store, `${path(draft.id)}/${suffix}`, { baseRevision: draft.revision, ...extra })
}
const setVoice = (store, status, message = '') => store.setViewState?.({ wfVoice: { status, message } })
const toBase64 = async (blob) => {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}
const stopVoice = (store) => {
  const active = voiceSessions.get(store)
  if (!active) return false
  try { active.recorder.stop() } catch {}
  voiceSessions.delete(store)
  return true
}
const edit = (store, transform) => {
  const draft = current(store)
  if (!draft) return
  const result = transform(draft.workspace)
  if (result.errors?.length) return { ok: false, errors: result.errors }
  return send(store, path(draft.id), { baseRevision: draft.revision, workspace: result.workspace }, 'PUT')
}
export const workflowApi = Object.freeze({
  viewState: true,
  allows: (url, method) => (url === root && method === 'POST') || (url === aiRoute && method === 'POST') || (new RegExp(`^${root}/[A-Za-z0-9_.-]{1,120}(?:\\?node=[A-Za-z0-9_.-]{1,120})?$`).test(url) && method === 'GET') || (new RegExp(`^${root}/[A-Za-z0-9_.-]{1,120}$`).test(url) && method === 'PUT') || (new RegExp(`^${root}/[A-Za-z0-9_.-]{1,120}/(?:changes|simulate|submit|activate|changes/[A-Za-z0-9_.-]{1,120}/(?:apply|discard))$`).test(url) && method === 'POST'),
  render(id, body, state) {
    if (id === 'workflow-drafts') return list(body)
    if (id === 'workflow-elements') return html`<details><summary>${say('platform.units')}</summary><ul>${(body.workUnits || []).map(unit => html`<li>${unit.label || unit.id}</li>`)}</ul></details>`
    if (id === 'detail' && body.draft) return detail(body, state)
  },
  bindings: {
    keyAttrs: ['node'],
    click: {
      'api-wf-open': (s, e) => s.loadDetail(path(e.dataset.id)),
      'api-wf-select': (s, e) => s.loadDetail(`${path(e.dataset.id)}?node=${encodeURIComponent(e.dataset.node)}`),
      'api-wf-apply': (s, e) => command(s, `changes/${encodeURIComponent(e.dataset.id)}/apply`),
      'api-wf-discard': (s, e) => command(s, `changes/${encodeURIComponent(e.dataset.id)}/discard`),
      'api-wf-submit': s => command(s, 'submit'),
      'api-wf-activate': s => command(s, 'activate', { digest: current(s)?.digest }),
      'api-wf-remove': (s, e) => edit(s, w => removeFlowNode(w, e.dataset.id)),
      'api-wf-unlink': (s, e) => edit(s, w => disconnectFlowNodes(w, e.dataset.id)),
      'api-wf-voice': async (store) => {
        if (typeof globalThis.window === 'undefined' || typeof globalThis.navigator === 'undefined' || !globalThis.navigator.mediaDevices?.getUserMedia || typeof globalThis.MediaRecorder === 'undefined' || typeof globalThis.document === 'undefined') {
          setVoice(store, 'error', 'Voice capture needs browser media support.')
          return { ok: false, code: 'VOICE_NOT_AVAILABLE' }
        }
        if (stopVoice(store)) {
          setVoice(store, 'idle', 'Voice capture stopped.')
          return { ok: true, code: 'VOICE_STOPPED' }
        }
        try {
          const stream = await globalThis.navigator.mediaDevices.getUserMedia({ audio: true })
          const recorder = new globalThis.MediaRecorder(stream)
          const chunks = []
          recorder.ondataavailable = (event) => { if (event.data?.size) chunks.push(event.data) }
          recorder.onstart = () => setVoice(store, 'listening', 'Speak your workflow change request, then press the voice button again to stop.')
          recorder.onerror = () => {
            setVoice(store, 'error', 'Voice capture failed.')
            stream.getTracks().forEach(track => track.stop())
            voiceSessions.delete(store)
          }
          recorder.onstop = async () => {
            try {
              setVoice(store, 'transcribing', 'Sending audio to GW-MCP for transcription and routing...')
              stream.getTracks().forEach(track => track.stop())
              const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' })
              const audio = await toBase64(blob)
              const routed = await store.change(aiRoute, { audio, mime: blob.type || 'audio/webm', language: globalThis.document.documentElement?.lang || 'en', catalogScope: 'all-workspaces' })
              if (!routed?.ok || routed.status !== 200 || !routed.body?.transcript) {
                setVoice(store, 'error', routed?.body?.error?.message || 'GW-MCP could not transcribe this audio.')
                voiceSessions.delete(store)
                return
              }
              const text = String(routed.body.transcript).trim()
              const input = globalThis.document.querySelector('#wf-api-request')
              if (input) {
                input.value = text
                input.dispatchEvent(new Event('input', { bubbles: true }))
                input.focus()
              }
              const proposal = await command(store, 'changes', { text })
              setVoice(store, proposal?.ok ? 'proposed' : 'error', proposal?.ok ? `Transcribed and proposed via GW-MCP: ${text}` : 'Transcribed text was captured, but proposal generation failed.')
            } catch {
              setVoice(store, 'error', 'Voice request failed before proposal generation.')
            } finally {
              voiceSessions.delete(store)
            }
          }
          voiceSessions.set(store, { recorder })
          recorder.start()
          return { ok: true }
        } catch {
          setVoice(store, 'error', 'Microphone permission was denied or unavailable.')
          return { ok: false, code: 'VOICE_PERMISSION_REQUIRED' }
        }
      },
    },
    submit: {
      'api-wf-create': (s, f) => send(s, root, { title: field(f, 'title') }),
      'api-wf-propose': (s, f) => command(s, 'changes', { text: field(f, 'request') }),
      'api-wf-simulate': (s, f) => command(s, 'simulate', { scenario: field(f, 'scenario') }),
      'api-wf-title': (s, f) => edit(s, w => ({ workspace: { ...w, title: field(f, 'title') } })),
      'api-wf-node': (s, f) => edit(s, w => updateFlowNode(w, f.dataset.id, Object.fromEntries(['label', 'kind', 'owner', 'description', 'elementId'].map(key => [key, field(f, key)])))),
      'api-wf-add': (s, f) => edit(s, w => addFlowNode(w, { label: field(f, 'label'), kind: field(f, 'kind'), after: selected(s) || w.graph.nodes[0].id })),
      'api-wf-link': (s, f) => edit(s, w => connectFlowNodes(w, { source: f.dataset.id, target: field(f, 'target') })),
    },
  },
})
