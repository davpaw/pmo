/** Authoring assurance records do not confer runtime or publication authority. */
export const POLICY_FINDING_VERSION = '2026-12-05.policy-finding.v1'
export const POLICY_FINDING_ACTIONS = Object.freeze(['assign','link-draft','retest','dismiss','accept-risk'])
export const POLICY_FINDING_STATES = Object.freeze(['open','assigned','resolved','dismissed','accepted','stale'])
export const policyFindingActionErrors = (input, { at, blocking = false } = {}) => {
 const errors=[]
 if (!input || !POLICY_FINDING_ACTIONS.includes(input.action)) errors.push('Choose a supported finding action.')
 if (!Number.isSafeInteger(input?.expectedRevision) || input.expectedRevision<1) errors.push('A current finding revision is required.')
 const bounded=(value,max=120)=>typeof value==='string' && value.trim().length>0 && value.length<=max
 if(input?.action==='assign' && (!bounded(input.ownerId) || !Number.isFinite(Date.parse(input.dueAt)))) errors.push('Assignment requires an owner and due date.')
 if(input?.action==='link-draft' && !bounded(input.draftId)) errors.push('Choose an authorized corrective draft.')
 if(['dismiss','accept-risk'].includes(input?.action)) {
  if(!bounded(input.rationale,2000) || input.rationale.trim().length<10) errors.push('Record a substantive independent rationale.')
  if(blocking) errors.push('Blocking findings cannot be dismissed or risk-accepted.')
 }
 if(input?.action==='accept-risk') {
  const end=Date.parse(input.expiresAt), start=Date.parse(at)
  if(!Number.isFinite(end) || !Number.isFinite(start) || end<=start || end-start>90*86400000) errors.push('Acceptance must expire within ninety days.')
 }
 return errors
}

/** Persisted finding records are evidence, not permission grants. Expired acceptances remain valid historical records. */
export const policyFindingRecordErrors = record => {
 const errors=[],object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value),text=value=>typeof value==='string'&&value.trim().length>0
 if(!object(record))return['A finding record is required.']
 if(record.schemaVersion!==POLICY_FINDING_VERSION)errors.push('Unsupported finding schema.')
 if(!/^[a-f0-9]{32}$/.test(record.id)||!text(record.draftId)||!Number.isSafeInteger(record.revision)||record.revision<1)errors.push('Finding identity and revision are required.')
 if(!POLICY_FINDING_STATES.includes(record.status)||!['blocking','warning','info'].includes(record.severity)||typeof record.blocking!=='boolean'||!text(record.type))errors.push('Finding state and classification are invalid.')
 if(!Array.isArray(record.policyVersions)||record.policyVersions.some(v=>!text(v))||!object(record.scope)||!object(record.evidence))errors.push('Finding scope, affected versions and evidence are required.')
 if(!/^[a-f0-9]{64}$/.test(record.binding)||!Number.isFinite(Date.parse(record.observedAt))||!Array.isArray(record.history)||record.history.some(event=>!text(event.action)||!text(event.actorId)||!Number.isFinite(Date.parse(event.at))))errors.push('Finding evidence binding and history are required.')
 if(record.acceptance&&(!object(record.acceptance.scope)||!text(record.acceptance.rationale)||!text(record.acceptance.reviewerId)||!Number.isFinite(Date.parse(record.acceptance.expiresAt))))errors.push('Risk acceptance must retain its scope, reviewer, rationale and expiry.')
 return errors
}
