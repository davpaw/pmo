import { CLASSIFICATIONS, SUPPLY_KINDS } from '../../../src/contracts/entity-design.js'
import { decisionCard, html, raw, button } from '@highered/shared-ui'
import { renderApiRecord } from '@highered/ui-kernel'

export const governanceResources = {
  policies: { id: 'policies', label: 'Published policies', path: '/v1/platform/policies?history=true' },
  drafts: { id: 'policy-drafts', label: 'Policy drafts', path: '/v1/platform/policies/drafts' },
  dictionary: { id: 'dictionary', label: 'Dictionary definitions', path: '/v1/platform/dictionary' },
  dictionaryDrafts: { id: 'dictionary-drafts', label: 'Dictionary drafts', path: '/v1/platform/dictionary/drafts' },
}
const field = (form, name) => String(form.elements.namedItem(name)?.value ?? '').trim()
/** The protection chosen in the guided draft form (step 3.10.16); the platform validates it against the dictionary contract. */
const protectionOf = (form) => {
  const kind = field(form, 'protection') || 'none'
  const unmaskedFor = [...new Set(field(form, 'unmaskedFor').split(',').map((role) => role.trim()).filter(Boolean))]
  if (kind === 'mask') return { kind, mask: { rule: 'full', unmaskedFor } }
  if (kind === 'encrypt') return { kind, algorithm: 'AES-256-GCM', keyRef: field(form, 'keyRef'), mask: { rule: 'full', unmaskedFor } }
  return null
}
const input = (name, label, value = '', type = 'text') => html`<label>${label}<input name="${name}" type="${type}" ${type === 'number' ? raw('step="any"') : ''} value="${value}" required /></label>`
const idPath = id => encodeURIComponent(id)
const held = new WeakMap()
const draftIds = new WeakMap()
// Retain uncertain outcomes for this identity and explicit intent. Never retry a write automatically.
const once = (store, path, body) => {
  let requests = held.get(store)
  if (!requests) { requests = new Map(); held.set(store, requests) }
  const key = JSON.stringify([store.getState().actor?.id, path, body])
  if (!requests.has(key)) requests.set(key, Promise.resolve(store.change(path, body)).then(result => {
    // A confirmed refusal made no change. A later explicit action may be eligible after review or sign-in.
    if (result?.status >= 400 && result.status < 500) requests.delete(key)
    return result
  }))
  return requests.get(key)
}
const values = state => state.resources.policies?.data?.active || []
const drafts = state => state.resources['policy-drafts']?.data?.drafts || []

/** Capabilities describe controls; every authorization and lifecycle decision remains on the server. */
export const createGovernanceApi = ({ author = false, reviewer = false, dictionary = false } = {}) => {
  const allows = (path, method) => {
    if (method === 'GET') return dictionary && /^\/v1\/platform\/dictionary(?:\?(?:q|module|workspace)=[^#]*|\/entities\/[a-zA-Z0-9_.%-]+)?$/.test(path)
    if (method !== 'POST') return false
    if (dictionary && path === '/v1/platform/dictionary/drafts') return true
    if (author && path === '/v1/platform/policies/drafts') return true
    const action = /^\/v1\/platform\/policies\/drafts\/[a-zA-Z0-9_-]+\/(adopt|simulate|submit|review|publish)$/.exec(path)?.[1]
    return action === 'review' ? reviewer : Boolean(author && action)
  }
  const submit = (store, path, body) => allows(path, 'POST') ? once(store, path, body) : { ok: false, code: 'ROLE_REQUIRED' }
  return {
    allows, submit,
    render(id, body) {
      if (id === 'detail' && dictionary && body?.data?.entities) id = 'dictionary'
      if (id === 'policies') return html`${renderApiRecord(body)}${author ? (body.active || []).map(policy => html`<form data-form="api-policy-draft" data-id="${policy.id}" data-version="${policy.version}"><h3>Draft a new version of ${policy.title}</h3><p>Based on server version ${policy.version}. Authority and safeguards are preserved. Publication requires simulation and independent review.</p>${input('effectiveFrom', 'Effective date', '', 'date')}${input('changeNote', 'Reason for change')}${(policy.conditions || []).map((condition, index) => typeof condition.value === 'number' ? input(`condition-${index}`, `${condition.source.path} threshold`, condition.value, 'number') : '')}${button({ label: 'Create policy draft', type: 'submit' })}</form>`) : ''}`
      if (id === 'policy-drafts') return html`${(body.drafts || []).map(draft => decisionCard({
        id: `draft-${draft.id}`, title: draft.policy?.title || draft.id, headingLevel: 3,
        body: html`${renderApiRecord(draft)}${author ? html`<form data-form="api-policy-action" data-id="${draft.id}"><label>Next action<select name="action">${['adopt', 'simulate', 'submit', 'publish'].map(action => html`<option value="${action}">${action}</option>`)}</select></label>${button({ label: 'Ask server to proceed', type: 'submit' })}</form>` : ''}`,
        withForm: Boolean(reviewer), form: { kind: 'api-policy-review', data: { id: draft.id } }, reasonId: `review-${draft.id}`, reasonName: 'rationale', reasonLabel: 'Independent review reason',
        actions: [{ id: 'approve', label: 'Approve', kind: 'approve' }, { id: 'reject', label: 'Decline', kind: 'decline' }],
      }))}`
      if (id === 'dictionary' && dictionary) {
        const data = body.data || body
        return html`<p>Definitions only. No person or institutional record values are loaded.</p><form data-form="api-dictionary-search">${input('query', 'Find a definition')}${button({ label: 'Search definitions', type: 'submit' })}</form>${renderApiRecord(data)}${(data.entities || []).map(entity => html`${button({ label: html`Open ${entity.title || entity.id}`, type: 'submit', data: { action: 'api-dictionary-open', id: entity.id } })}`)}${Number.isInteger(data.version) ? html`<form data-form="api-dictionary-draft" data-version="${data.version}"><h3>Draft a dictionary definition</h3><label>Definition kind<select name="kind"><option value="extension">Extend attributes</option><option value="descendant">Create descendant</option><option value="entity">Create institution entity</option></select></label><p>Use the college's registered extension namespace. This saves a proposal definition; it does not apply a schema.</p>${input('id', 'Definition identifier')}<label>Existing entity identifier (extension or descendant)<input name="target" /></label><fieldset><legend>New entity or descendant details</legend>${['title', 'descriptionText', 'module', 'workspace', 'owner', 'source'].map(name => html`<label>${name === 'descriptionText' ? 'Description' : name}<input name="${name}" /></label>`)}<label>Supply<select name="supply">${SUPPLY_KINDS.map(value => html`<option>${value}</option>`)}</select></label></fieldset>${input('name', 'New attribute identifier')}${input('description', 'Attribute description')}<label>Data type<select name="type"><option>string</option><option>number</option><option>boolean</option><option>date</option></select></label><label>Classification<select name="classification">${[...CLASSIFICATIONS].reverse().map(value => html`<option>${value}</option>`)}</select></label><label>Contains personal data<select name="personalData"><option value="true">Yes</option><option value="false">No</option></select></label>${input('authority', 'Authority for collecting it')}${input('retention', 'Retention duration')}<fieldset><legend>Protection</legend><p>Sensitive and restricted personal values need a protection. A key is named by its secret reference, never pasted.</p><label>Protection<select name="protection"><option value="mask">Mask: stored as entered, shown masked</option><option value="encrypt">Encrypt: stored encrypted, shown masked</option><option value="none">None (public or identity values only)</option></select></label><label>Encryption key reference (vault://institution/keys/name)<input name="keyRef" /></label><label>Roles that may see it unmasked (comma separated)<input name="unmaskedFor" /></label></fieldset>${button({ label: 'Save definition draft', type: 'submit' })}</form>` : ''}`
      }
      return undefined
    },
    bindings: {
      click: { 'api-dictionary-open': (store, el) => store.loadDetail(`/v1/platform/dictionary/entities/${idPath(el.dataset.id)}`) },
      submit: {
        'api-policy-draft': (store, form) => {
          const policy = values(store.getState()).find(item => item.id === form.dataset.id)
          if (!policy || policy.version !== Number(form.dataset.version)) return { ok: false, code: 'STALE_POLICY' }
          const candidate = structuredClone(policy)
          candidate.effectiveFrom = field(form, 'effectiveFrom')
          for (let index = 0; index < candidate.conditions.length; index++) {
            if (typeof candidate.conditions[index].value !== 'number') continue
            const value = field(form, `condition-${index}`)
            if (!value || !Number.isFinite(Number(value))) return { ok: false, code: 'INVALID_THRESHOLD' }
            candidate.conditions[index].value = Number(value)
          }
          return submit(store, '/v1/platform/policies/drafts', { policy: candidate, changeNote: field(form, 'changeNote') })
        },
        'api-policy-action': (store, form) => {
          if (!drafts(store.getState()).some(item => item.id === form.dataset.id)) return { ok: false, code: 'DRAFT_NOT_LOADED' }
          return submit(store, `/v1/platform/policies/drafts/${idPath(form.dataset.id)}/${field(form, 'action')}`, {})
        },
        'api-policy-review': (store, form, event) => submit(store, `/v1/platform/policies/drafts/${idPath(form.dataset.id)}/review`, { decision: event?.submitter?.value || field(form, 'decision'), rationale: field(form, 'rationale') }),
        'api-dictionary-search': (store, form) => store.loadDetail(`/v1/platform/dictionary?q=${encodeURIComponent(field(form, 'query'))}`),
        'api-dictionary-draft': (store, form) => {
          const version = store.getState().resources.dictionary?.data?.data?.version
          if (!Number.isInteger(version) || version !== Number(form.dataset.version)) return { ok: false, code: 'STALE_DICTIONARY' }
          const kind = field(form, 'kind') || 'extension'
          if (!['extension', 'descendant', 'entity'].includes(kind)) return { ok: false, code: 'INVALID_KIND' }
          let definition = { id: field(form, 'id'), target: field(form, 'target'), attributes: [{ name: field(form, 'name'), type: field(form, 'type'), cardinality: 'optional', description: field(form, 'description'), classification: field(form, 'classification'), personalData: field(form, 'personalData') === 'true', authority: field(form, 'authority'), retention: field(form, 'retention'), ...(protectionOf(form) ? { protection: protectionOf(form) } : {}) }] }
          if (kind !== 'extension') {
            const attribute = { ...definition.attributes[0], cardinality: kind === 'entity' ? 'one' : 'optional' }
            definition = { id: definition.id, kind: kind === 'entity' ? 'institution' : 'descendant', title: field(form, 'title'), description: field(form, 'descriptionText'), module: field(form, 'module'), workspace: field(form, 'workspace'), version: 1, status: 'draft', attributes: [attribute], ...(kind === 'descendant' ? { extends: field(form, 'target') } : { owner: field(form, 'owner'), source: field(form, 'source'), supply: field(form, 'supply'), holdsPersonalData: attribute.personalData, changesOverTime: true, businessKeys: [attribute.name] }) }
          }
          // A stable request id survives rebuilt forms with the same content, including a lost response.
          let ids = draftIds.get(store)
          if (!ids) { ids = new Map(); draftIds.set(store, ids) }
          const key = JSON.stringify([store.getState().actor?.id, version, kind, definition])
          if (!ids.has(key)) ids.set(key, globalThis.crypto.randomUUID())
          const requestId = ids.get(key)
          return submit(store, '/v1/platform/dictionary/drafts', { requestId, expectedVersion: version, kind, definition })
        },
      },
    },
  }
}
