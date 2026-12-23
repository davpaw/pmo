import { indexPlan, rollup } from './plan.js'
import { normalizedPrState } from './pull-requests.js'

const freezeTree = value => {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value
  for (const child of Object.values(value)) freezeTree(child)
  return Object.freeze(value)
}

const readonlyMap = map => new Proxy(map, {
  get(target, property) {
    if (property === 'set' || property === 'delete' || property === 'clear') return () => { throw new TypeError('roadmap snapshot maps are read-only') }
    const value = Reflect.get(target, property, target)
    return typeof value === 'function' ? value.bind(target) : value
  },
})

const freezeIndex = index => {
  for (const map of [index.steps, index.epics, index.workstreams, index.dependents]) {
    for (const value of map.values()) freezeTree(value)
  }
  freezeTree(index.pullRequests)
  freezeTree(index.claims)
  let prNow = index.prNow
  const snapshotIndex = { ...index, steps: readonlyMap(index.steps), epics: readonlyMap(index.epics), workstreams: readonlyMap(index.workstreams), dependents: readonlyMap(index.dependents) }
  // Rendering updates this clock for PR freshness; keep it mutable without allowing roadmap data to change.
  Object.defineProperty(snapshotIndex, 'prNow', { enumerable: true, get: () => prNow, set: value => { prNow = value } })
  return Object.freeze(snapshotIndex)
}

/** Build the immutable, full-plan generation shared by every status and rollup view. */
export const createRoadmapSnapshot = ({ plan, generatedAt, checkedAt, canonicalHead, pullRequests = null }) => {
  if (!Array.isArray(plan?.workstreams) || !Number.isFinite(Date.parse(generatedAt)) || typeof canonicalHead !== 'string' || !canonicalHead) throw Error('invalid canonical roadmap snapshot')
  const canonicalPlan = freezeTree(structuredClone(plan))
  const index = freezeIndex(indexPlan(canonicalPlan, { pullRequests }))
  const aggregates = freezeTree(rollup(index))
  return Object.freeze({
    plan: canonicalPlan,
    index,
    rollup: aggregates,
    generation: `${canonicalHead}:${generatedAt}`,
    canonicalHead,
    generatedAt,
    checkedAt,
  })
}

/** Coalesce duplicate refreshes; a manual force following a background read is never discarded. */
export const createRefreshTask = ({ ctx, name, run, render, now = () => new Date().toISOString() }) => {
  let active, activeForce = false, activeKey, queued
  const refresh = (force = false, key) => {
    if (active) {
      if ((force && !activeForce) || key !== activeKey) {
        if (queued) { queued.force ||= force; queued.key = key; return queued.promise }
        const job = { force, key }
        job.promise = active.catch(() => {}).then(() => { queued = null; return refresh(job.force, job.key) })
        queued = job
        return job.promise
      }
      return active
    }
    activeForce = force
    activeKey = key
    ctx.refresh ||= {}
    ctx.refresh[name] = { ...ctx.refresh[name], status: 'loading', message: `Refreshing ${name === 'prs' ? 'PR tracking' : 'facts'}…` }
    render()
    active = Promise.resolve().then(() => run(force, key)).then(message => {
      ctx.refresh[name] = { status: 'success', checkedAt: now(), message }
      return true
    }, () => {
      ctx.refresh[name] = { ...ctx.refresh[name], checkedAt: ctx.refresh[name]?.checkedAt || ctx.roadmapSnapshot?.checkedAt, status: 'error', message: name === 'prs' ? 'PR refresh failed. Check the local PMO and gh authentication; previous tracking is not newly verified.' : 'Roadmap/facts refresh failed. The last good roadmap snapshot is retained; check the local PMO server.' }
      if (name === 'facts') ctx.snapshotError = ctx.refresh[name].message
      else if (ctx.index.pullRequests) ctx.index = indexPlan(ctx.plan, { pullRequests: { ...ctx.index.pullRequests, ok: false, error: ctx.refresh[name].message } })
      return false
    }).finally(() => { active = null; render() })
    return active
  }
  return refresh
}

export const createFactsRefresher = ({ ctx, fetcher, render, stepId = () => undefined, normalizePlan = plan => plan, now }) => {
 const task = createRefreshTask({ ctx, name: 'facts', render, now, run: async (_force, id) => {
  const response = await fetcher(`/api/pmo/snapshot${id ? `?step=${encodeURIComponent(id)}` : ''}`, { cache: 'no-store', signal: AbortSignal.timeout(15000) })
  if (!response.ok) throw Error('unavailable')
  const live = await response.json()
  if (!live || typeof live !== 'object' || typeof live.generatedAt !== 'string' || !live.approvedPlan?.workstreams) throw Error('invalid canonical roadmap snapshot')
  if (Date.parse(ctx.roadmapSnapshot?.generatedAt) > Date.parse(live.generatedAt)) throw Error('older roadmap snapshot')
  const checkedAt = now?.() ?? new Date().toISOString()
  const roadmapSnapshot = createRoadmapSnapshot({
   plan: normalizePlan(live.approvedPlan), generatedAt: live.generatedAt, checkedAt,
   canonicalHead: live.canonicalHead, pullRequests: ctx.index.pullRequests,
  })
  ctx.roadmapSnapshot = roadmapSnapshot
  ctx.plan = roadmapSnapshot.plan
  ctx.index = roadmapSnapshot.index
  if (live.catalog?.modules && live.catalog?.capabilities) ctx.catalog = live.catalog
  ctx.live = { ...ctx.live, ...live }; ctx.snapshotError = ''
  return `Roadmap snapshot ${roadmapSnapshot.canonicalHead.slice(0, 12)} generated ${roadmapSnapshot.generatedAt}; local facts refreshed. Remote refs are not fetched by this action.`
} })
 return () => task(false, stepId())
}

export const createPrRefresher = ({ ctx, fetcher, render, normalizePlan = plan => plan, now }) => createRefreshTask({ ctx, name: 'prs', render, now, run: async force => {
  const response = await fetcher('/api/pmo/prs', { method: force ? 'POST' : 'GET', ...(force ? { headers: { 'content-type': 'application/json' }, body: '{}' } : {}), cache: 'no-store', signal: AbortSignal.timeout(250000) })
  if (!response.ok) throw Error('unavailable')
  const state = normalizedPrState((await response.json()).pullRequests)
  if (!state) throw Error('invalid tracking')
  if (Date.parse(ctx.index.pullRequests?.checkedAt) > Date.parse(state.checkedAt)) return 'Newer PR tracking retained.'
  const plan = ctx.roadmapSnapshot?.plan ?? ctx.plan
  ctx.index = indexPlan(plan, { pullRequests: state })
  ctx.prMessage = state.ok ? 'PR tracking refreshed.' : state.error
  if (!state.ok) throw Error('discovery unavailable')
  return force ? 'PR tracking synced with GitHub.' : 'PR tracking checked.'
} })

export const refreshMessage = state => state ? `${state.message || ''}${state.status === 'success' && state.checkedAt ? ` Checked ${state.checkedAt}.` : state.status === 'error' && state.checkedAt ? ` Last successful check ${state.checkedAt}; retained data may be stale.` : ''}` : ''
export const updateRefreshControls = (root, ctx) => {
  for (const [name, selector] of [['facts', '[data-refresh]'], ['prs', '[data-pr-refresh]']]) {
    const state = ctx.refresh?.[name]
    for (const button of root.querySelectorAll(selector)) { button.disabled = state?.status === 'loading'; button.setAttribute('aria-busy', String(state?.status === 'loading')) }
    const status = root.querySelector(`[data-refresh-status="${name}"]`)
    if (status) status.textContent = refreshMessage(state)
  }
}
