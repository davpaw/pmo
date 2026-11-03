import { validateAnnouncement } from './service.js'

/** Only a current server-issued approval reaches the GW MCP channel; reported messages are not publications. */
export const createCampusMessageDelivery = ({ send, now = Date.now } = {}) => async ({ proposal, grant } = {}) => {
  const step = proposal?.steps?.find((s) => s.workUnitId === 'highered.campus-life.campus-message')
  const message = step?.payload
  if (!step || !grant || grant.proposalId !== proposal.id || proposal.status !== 'approved' || grant.status !== 'approved' || !grant.approvedBy?.length || !grant.workUnitIds?.includes(step.workUnitId) || !grant.decision?.executable || !(Date.parse(grant.expiresAt) > now())) return { ok: false, code: 'approval_required' }
  if (message.action !== 'publish' || typeof message.title !== 'string' || typeof message.body !== 'string' || validateAnnouncement(message).length) return { ok: false, code: 'invalid_message' }
  const key = `${proposal.id}:${proposal.version || 1}:campus-message`
  return send('messages', { schema: 'highered.campus.delivery.v1', via: 'gw-mcp', workUnitId: step.workUnitId, approval: grant, message: { title: message.title, body: message.body, audience: message.audience } }, key)
}
