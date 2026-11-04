/** Durable delivery receipts. A crash after sending can be retried using the same provider idempotency key. */
export const createApprovedDelivery = ({ storage, proposals, handlers = {}, now = () => new Date().toISOString() } = {}) => {
  const key = 'campus-deliveries-v1'
  const raw = storage.getItem(key)
  const records = raw ? JSON.parse(raw) : {}
  const pending = new Map()
  const save = () => storage.setItem(key, JSON.stringify(records))
  const deliver = async (id) => {
    const proposal = proposals.get(id)
    if (records[id]?.status === 'accepted') return { ...records[id] }
    const grant = proposals.getExecutionGrant(id)
    if (!grant || !grant.approvedBy?.length) return { ok: false, code: 'approval_required' }
    if (proposal.steps.length !== 1) return { ok: false, code: 'unsupported_delivery' }
    const handler = handlers[proposal.steps[0].workUnitId]
    if (!handler) return { ok: false, code: 'not_configured' }
    records[id] = { status: 'pending', attemptedAt: now() }
    save() // Refuse to send if the pending attempt cannot be durably recorded.
    let result
    try { result = await handler({ proposal, grant }) } catch { result = { ok: false, code: 'connection_failed' } }
    records[id] = { status: result?.ok === true ? 'accepted' : 'failed', attemptedAt: records[id].attemptedAt, code: result?.ok ? null : 'delivery_not_accepted' }
    save()
    return { ...records[id] }
  }
  return {
    deliver: (id) => {
      if (!pending.has(id)) pending.set(id, deliver(id).finally(() => pending.delete(id)))
      return pending.get(id)
    },
    status: (id) => records[id] ? { ...records[id] } : null,
  }
}
