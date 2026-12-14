import { indexPlan } from './plan.js'
import { normalizedPrState } from './pull-requests.js'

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
      ctx.refresh[name] = { ...ctx.refresh[name], status: 'error', message: name === 'prs' ? 'PR refresh failed. Check the local PMO and gh authentication; previous tracking is not newly verified.' : 'Facts refresh failed. Check the local PMO server; current machine facts are unavailable.' }
      if (name === 'facts') { ctx.live = null; ctx.snapshotError = ctx.refresh[name].message }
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
  if (!live || typeof live !== 'object' || typeof live.generatedAt !== 'string') throw Error('invalid snapshot')
  if (Date.parse(ctx.live?.generatedAt) > Date.parse(live.generatedAt)) return 'Newer local facts retained.'
  // A local ref never overrides a differently verified canonical PR snapshot.
  const prs = ctx.index.pullRequests
  const mayApply = !prs?.ok || !prs.approvedPlan || live.canonicalHead === prs.mainOid
  const plan = mayApply && live.approvedPlan ? normalizePlan(live.approvedPlan) : ctx.plan
  const index = indexPlan(plan, { pullRequests: prs })
  ctx.plan = plan; ctx.index = index
  if (live.catalog?.modules && live.catalog?.capabilities) ctx.catalog = live.catalog
  ctx.live = { ...ctx.live, ...live }; ctx.snapshotError = ''
  return 'Local facts refreshed. Remote refs are not fetched by this action.'
} })
 return () => task(false, stepId())
}

export const createPrRefresher = ({ ctx, fetcher, render, normalizePlan = plan => plan, now }) => createRefreshTask({ ctx, name: 'prs', render, now, run: async force => {
  const response = await fetcher('/api/pmo/prs', { method: force ? 'POST' : 'GET', ...(force ? { headers: { 'content-type': 'application/json' }, body: '{}' } : {}), cache: 'no-store', signal: AbortSignal.timeout(250000) })
  if (!response.ok) throw Error('unavailable')
  const state = normalizedPrState((await response.json()).pullRequests)
  if (!state) throw Error('invalid tracking')
  if (Date.parse(ctx.index.pullRequests?.checkedAt) > Date.parse(state.checkedAt)) return 'Newer PR tracking retained.'
  const plan = state.approvedPlan ? normalizePlan(state.approvedPlan) : ctx.plan
  ctx.plan = plan; ctx.index = indexPlan(plan, { pullRequests: state })
  ctx.prMessage = state.ok ? 'PR tracking refreshed.' : state.error
  if (!state.ok) throw Error('discovery unavailable')
  return force ? 'PR tracking synced with GitHub.' : 'PR tracking checked.'
} })

export const refreshMessage = state => state ? `${state.message || ''}${state.status === 'success' && state.checkedAt ? ` Checked ${state.checkedAt}.` : ''}` : ''
export const updateRefreshControls = (root, ctx) => {
  for (const [name, selector] of [['facts', '[data-refresh]'], ['prs', '[data-pr-refresh]']]) {
    const state = ctx.refresh?.[name]
    for (const button of root.querySelectorAll(selector)) { button.disabled = state?.status === 'loading'; button.setAttribute('aria-busy', String(state?.status === 'loading')) }
    const status = root.querySelector(`[data-refresh-status="${name}"]`)
    if (status) status.textContent = refreshMessage(state)
  }
}
