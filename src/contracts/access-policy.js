/** Institution access grants are distinct from identity and never override domain safety floors. */
export const ACCESS_POLICY_VERSION = '2026-12-07.access-policy.v1'
export const ACCESS_OPERATIONS = Object.freeze(['read','inspect','propose','approve','execute'])
export const ACCESS_SUBJECT_MODES = Object.freeze(['self','assigned','office','delegated','any'])
export const ACCESS_CONTROL_RESOURCES = Object.freeze([{id:'platform.audit-verify',workspaceId:'operations',effect:'read'},{id:'platform.events-unclassified',workspaceId:'operations',effect:'read'}])
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value)
const id=value=>typeof value==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.:|-]{0,199}$/.test(value)
const instant=value=>typeof value==='string'&&/^\d{4}-\d\d-\d\d(?:T.*)?$/.test(value)&&Number.isFinite(Date.parse(value))
const list=(value,allowed)=>Array.isArray(value)&&value.length<=500&&new Set(value).size===value.length&&value.every(entry=>allowed?allowed.includes(entry):id(entry))
const exact=(value,keys)=>object(value)&&Object.keys(value).every(key=>keys.includes(key))
export const accessPolicyErrors = policy => {
 const errors=[]
 if(!exact(policy,['schemaVersion','id','version','title','effectiveFrom','effectiveUntil','rules']))return['Access policy has unsupported fields.']
 if(policy.schemaVersion!==ACCESS_POLICY_VERSION||!id(policy.id)||!Number.isSafeInteger(policy.version)||policy.version<1)errors.push('A supported access policy identity/version is required.')
 if(typeof policy.title!=='string'||!policy.title.trim()||policy.title.length>200)errors.push('An access policy title is required.')
 if(!instant(policy.effectiveFrom)||(policy.effectiveUntil!=null&&(!instant(policy.effectiveUntil)||Date.parse(policy.effectiveUntil)<=Date.parse(policy.effectiveFrom))))errors.push('Access policy effective dates are invalid.')
 if(!Array.isArray(policy.rules)||policy.rules.length>1000||new Set(policy.rules.map(rule=>rule?.id)).size!==policy.rules.length)return [...errors,'Access rules must be a bounded distinct list.']
 for(const rule of policy.rules){
  if(!exact(rule,['id','effect','principals','scope','operations','subjects','identityNotBefore'])||!id(rule.id)||!['allow','deny'].includes(rule.effect)){errors.push('An access rule has invalid identity/effect or fields.');continue}
  if(!exact(rule.principals,['roles','actors'])||!list(rule.principals.roles)||!list(rule.principals.actors)||!rule.principals.roles.length&&!rule.principals.actors.length)errors.push('Access rules need explicit role or actor selectors.')
  if(!exact(rule.scope,['workspaces','workUnits'])||!list(rule.scope.workspaces)||!list(rule.scope.workUnits)||!rule.scope.workspaces.length&&!rule.scope.workUnits.length)errors.push('Access rules need explicit workspace or work-unit scope.')
  if(!list(rule.operations,ACCESS_OPERATIONS)||!rule.operations.length)errors.push('Access rule operations are invalid.')
  if(!exact(rule.subjects,['mode','ids'])||!ACCESS_SUBJECT_MODES.includes(rule.subjects.mode)||(rule.subjects.ids!==undefined&&!list(rule.subjects.ids)))errors.push('Access subject/context selection is invalid.')
  if(rule.identityNotBefore!==undefined&&!instant(rule.identityNotBefore))errors.push('Identity cutoff must be an authenticated issuance date.')
 }
 if(JSON.stringify(policy).length>1000000)errors.push('Access policy exceeds one megabyte.')
 return errors
}

/** Reviewed fixture grants for the local demonstration and its Atlas. A live institution publishes its own policy. */
export const DEMO_SERVICE_GRANTS = Object.freeze([
  { id: 'demo-student-room-information', roles: ['student'], workUnitId: 'highered.operations.space-availability' },
  { id: 'demo-executive-report-service', roles: ['provost', 'cfo'], workUnitId: 'highered.reports.metric' },
].map(({ id, roles, workUnitId }) => Object.freeze({
  id, effect: 'allow', principals: { roles, actors: [] }, scope: { workspaces: [], workUnits: [workUnitId] },
  operations: ['read'], subjects: { mode: 'self' },
})))
