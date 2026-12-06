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

export const POLICY_ASSURANCE_VERSION = '2026-12-06.policy-assurance.v1'
export const POLICY_REMINDER_DESTINATIONS = Object.freeze(['policy-workspace-inbox'])
/** No external transport or raw credential is accepted by the inbox-only reminder configuration. */
export const policyAssuranceConfigurationErrors = config => {
 const errors=[],keys=['enabled','timezone','hour','leadDays','repeatDays','reminderRetentionDays','evidenceRetention','destination','routes']
 if(!config||typeof config!=='object'||Array.isArray(config))return ['An assurance configuration is required.']
 if(Object.keys(config).some(key=>!keys.includes(key)))errors.push('Unknown assurance configuration field.')
 if(typeof config.enabled!=='boolean')errors.push('Choose whether scheduled reminders are enabled.')
 try{new Intl.DateTimeFormat('en',{timeZone:config.timezone}).format()}catch{errors.push('Choose an IANA timezone.')}
 if(typeof config.timezone!=='string'||!config.timezone)errors.push('A timezone is required.')
 for(const[key,min,max]of[['hour',0,23],['leadDays',0,365],['repeatDays',1,30],['reminderRetentionDays',30,3650]])if(!Number.isInteger(config[key])||config[key]<min||config[key]>max)errors.push(`Invalid ${key}.`)
 if(config.evidenceRetention!=='retain-audit-history')errors.push('Finding and review evidence must retain its audit history.')
 if(!POLICY_REMINDER_DESTINATIONS.includes(config.destination))errors.push('Only the scoped workspace inbox is supported.')
 const id=value=>typeof value==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,119}$/.test(value)
 if(!Array.isArray(config.routes)||config.routes.length>100||(config.enabled&&!config.routes.length))errors.push('Record bounded organizational reviewer routes.')
 else for(const route of config.routes)if(!route||Object.keys(route).some(key=>!['organizationId','recipientIds'].includes(key))||!id(route.organizationId)||!Array.isArray(route.recipientIds)||!route.recipientIds.length||route.recipientIds.length>50||new Set(route.recipientIds).size!==route.recipientIds.length||route.recipientIds.some(value=>!id(value)))errors.push('A route needs an organization and distinct recipient identifiers.')
 return errors
}

export const policyReminderRecordErrors = row => {
 const keys=['id','policyId','version','title','reason','dueAt','ownerId','recipientId','destination','createdAt','status','attempts','attemptedAt','deliveredAt','error']
 if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).some(key=>!keys.includes(key)))return ['Invalid reminder record shape.']
 const valid=typeof row.policyId==='string'&&row.policyId.length>0&&Number.isSafeInteger(row.version)&&row.version>0&&typeof row.title==='string'&&typeof row.recipientId==='string'&&row.recipientId.length>0&&/^[a-f0-9]{64}$/.test(row.id)&&['overdue-review','approaching-expiry','expired-policy'].includes(row.reason)&&row.destination==='policy-workspace-inbox'&&['pending','delivered','failed'].includes(row.status)&&Number.isSafeInteger(row.attempts)&&row.attempts>=0&&Number.isFinite(Date.parse(row.createdAt))&&(!row.dueAt||Number.isFinite(Date.parse(row.dueAt)))&&(!row.attemptedAt||Number.isFinite(Date.parse(row.attemptedAt)))&&(row.status!=='delivered'||Number.isFinite(Date.parse(row.deliveredAt)))&&(row.status!=='failed'||row.error==='INBOX_DELIVERY_FAILED')
 return valid?[]:['Invalid reminder identity, status or delivery evidence.']
}
