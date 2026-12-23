import {createHash,randomUUID} from 'node:crypto'
import {evaluateAccessPolicy} from '@highered/policy-engine'
import {accessPolicyErrors,ACCESS_CONTROL_RESOURCES} from '../../../src/contracts/access-policy.js'
import {PolicyWorkflowError} from './policy-lifecycle.js'
const DOCUMENT='institution-access-v1',copy=value=>structuredClone(value)
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
const publicationHash=row=>hash({id:row.id,status:row.status,policy:row.policy,authorId:row.authorId,revision:row.revision,reviews:row.reviews,base:row.base,changeNote:row.changeNote,publishedBy:row.publishedBy,publishedAt:row.publishedAt})
const fail=(code,message)=>{throw new PolicyWorkflowError(code,message)}
/** Versioned access at the existing service boundary. No missing-policy or role-table fallback. */
export const createInstitutionAccess=({storage,workUnits,knownRoles,now=()=>new Date().toISOString(),audit=()=>{},reviewerAuthorized=()=>true,publicationFacts=()=>[]})=>{
 const units=[...workUnits,...ACCESS_CONTROL_RESOURCES]
 const load=()=>{const raw=storage.getItem(DOCUMENT);if(raw==null)return{version:1,drafts:[],published:[]};let state;try{state=JSON.parse(raw)}catch{};if(state?.version!==1||!Array.isArray(state.drafts)||!Array.isArray(state.published)||[...state.drafts,...state.published].some(row=>!row?.id||accessPolicyErrors(row.policy).length||!row.authorId||!Array.isArray(row.reviews)||!Number.isSafeInteger(row.revision)||row.revision<1))fail('ACCESS_POLICY_CORRUPT','Institution access policy is unreadable.');return state}
 load()
 const transaction=fn=>{const run=()=>{const state=load(),result=fn(state);storage.setItem(DOCUMENT,JSON.stringify(state));return copy(result)};return storage.withLock?storage.withLock(DOCUMENT,run):run()}
 const requireRole=(actor,...roles)=>{if(actor?.kind!=='person'||!roles.some(role=>actor.roles?.includes(role)))fail('ROLE_REQUIRED','An authorized person must manage institution access policy.')}
 const record=(state,id)=>{const row=state.drafts.find(row=>row.id===id);if(!row)fail('ACCESS_POLICY_NOT_FOUND','No such access policy draft.');return row}
 const current=state=>{const facts=publicationFacts(),fact=facts.filter(row=>row.type==='published'&&Date.parse(row.effectiveFrom)<=Date.parse(now())).sort((a,b)=>b.policyVersion-a.policyVersion)[0];if(!fact)return null;const row=state.published.find(row=>row.policy.version===fact.policyVersion);if(!row||hash(row.policy)!==fact.binding||publicationHash(row)!==fact.receipt)fail('ACCESS_POLICY_CORRUPT','Published access policy does not match its signed receipt.');return{...row,revokedAt:facts.some(entry=>entry.type==='revoked'&&entry.policyVersion===row.policy.version)?'revoked':row.revokedAt}}
 const base=state=>hash(publicationFacts())
 const validate=policy=>{
  const errors=accessPolicyErrors(policy)
  if(policy?.id!=='institution-access')errors.push('Use the institution-access policy identity.')
  for(const rule of policy?.rules||[]){if(rule.principals?.roles?.some(role=>!knownRoles.includes(role)))errors.push('An access selector names an unknown role.');if(rule.scope?.workspaces?.some(id=>!units.some(unit=>unit.workspaceId===id))||rule.scope?.workUnits?.some(id=>!units.some(unit=>unit.id===id)))errors.push('An access selector names an unknown workspace or work unit.')}
  if(errors.length)fail('ACCESS_POLICY_INVALID',errors.join(' '))
 }
 const decision=(input,state=load())=>{const row=current(state);if(row?.revokedAt)return{allowed:false,code:'ACCESS_POLICY_REVOKED',policyVersion:row.policy.version,ruleIds:[]};return evaluateAccessPolicy({...input,policy:row?.policy,at:now()})}
 const emit=(type,actor,payload)=>audit(`access_policy.${type}`,actor,payload)
 const api={
  decide:input=>decision(input),
  capabilities(actor,unit,operation,context={}){return decision({...context,actor,unit,operation,capability:true})},
  scopes(actor, context = {}, allowed = result => result.allowed) {
    const state = load(), scopes = new Set()
    for (const unit of units) for (const operation of ['read', 'propose']) {
      const grant = decision({ ...context, actor, unit, operation, capability: true }, state)
      if (allowed(grant, unit, operation)) scopes.add(grant.serviceOnly
        ? `highered:service:${unit.id}:${operation}` : `highered:workspace:${unit.workspaceId}:${operation}`)
    }
    return [...scopes]
  },
  list(actor){requireRole(actor,'institution-admin','policy-reviewer','auditor');return copy(load())},
  draft(actor,{policy,changeNote,expectedRevision,id}={}){requireRole(actor,'institution-admin');if(typeof changeNote!=='string'||changeNote.trim().length<10||changeNote.length>2000)fail('ACCESS_POLICY_INVALID','Record a substantive access policy change reason.');return transaction(state=>{
   const existing=id?record(state,id):null
   if(existing&&(existing.status!=='draft'||existing.authorId!==actor.id))fail('ROLE_REQUIRED','Only the author edits an unpublished draft.')
   if(existing&&existing.revision!==expectedRevision)fail('REVISION_CONFLICT','The access draft changed; reload it.')
   const value={...copy(policy),id:'institution-access',version:existing?.policy.version||Math.max(0,...publicationFacts().map(row=>row.policyVersion),...state.published.map(row=>row.policy.version),...state.drafts.map(row=>row.policy.version))+1}
   validate(value)
   const row={id:existing?.id||randomUUID(),policy:value,authorId:actor.id,revision:(existing?.revision||0)+1,reviews:[],status:'draft',changeNote,base:base(state),createdAt:existing?.createdAt||now(),updatedAt:now()}
   if(existing)Object.assign(existing,row);else state.drafts.push(row)
   emit('drafted',actor,{draftId:row.id,revision:row.revision,policyVersion:row.policy.version});return row
  })},
  review(actor,id,{expectedRevision,rationale}={}){requireRole(actor,'institution-admin','policy-reviewer');return transaction(state=>{
   const row=record(state,id)
   if(row.status!=='draft'||row.revision!==expectedRevision||row.base!==base(state))fail('ASSURANCE_STALE','Review the current draft and policy baseline.')
   if(row.authorId===actor.id)fail('SEPARATION_OF_DUTIES','An access policy author cannot approve their own grant.')
   if(typeof rationale!=='string'||rationale.trim().length<10||rationale.length>2000)fail('ACCESS_POLICY_INVALID','Record an independent review rationale.')
   if(row.reviews.some(review=>review.actorId===actor.id))fail('REVISION_CONFLICT','This person already reviewed the revision.')
   row.reviews.push({actorId:actor.id,roles:[...actor.roles],revision:row.revision,binding:hash(row.policy),base:row.base,rationale,at:now()})
   emit('reviewed',actor,{draftId:id,revision:row.revision,policyVersion:row.policy.version});return row
  })},
  publish(actor,id,{expectedRevision}={}){requireRole(actor,'institution-admin');return transaction(state=>{
   const row=record(state,id)
   if(row.status!=='draft'||row.revision!==expectedRevision||row.base!==base(state))fail('ASSURANCE_STALE','The access draft or published baseline changed; obtain fresh review.')
   validate(row.policy)
   if(!row.reviews.some(review=>review.actorId!==row.authorId&&review.revision===row.revision&&review.binding===hash(row.policy)&&review.base===row.base&&reviewerAuthorized(review)))fail('SEPARATION_OF_DUTIES','A current independent access-policy approval is required.')
   if(state.published.some(previous=>previous.policy.version>=row.policy.version))fail('ASSURANCE_STALE','Publish a new policy version against the current baseline.')
   row.status='published';row.publishedAt=now();row.publishedBy=actor.id;state.published.push(copy(row))
   emit('published',actor,{draftId:id,policyVersion:row.policy.version,binding:hash(row.policy),receipt:publicationHash(row),effectiveFrom:row.policy.effectiveFrom,effectiveUntil:row.policy.effectiveUntil});return row
  })},
  revoke(actor,{version,rationale}={}){requireRole(actor,'institution-admin');return transaction(state=>{
   const row=state.published.find(row=>row.policy.version===version)
   if(!row)fail('ACCESS_POLICY_NOT_FOUND','No such published access policy.')
   if(typeof rationale!=='string'||rationale.trim().length<10||rationale.length>2000)fail('ACCESS_POLICY_INVALID','Record why access is revoked.')
   if(!row.revokedAt){row.revokedAt=now();row.revokedBy=actor.id;row.revocationReason=rationale;emit('revoked',actor,{policyVersion:version})}return row
  })},
 }
 return api
}
