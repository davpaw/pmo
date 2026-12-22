import {createHash} from 'node:crypto'
import {POLICY_FINDING_VERSION,policyFindingActionErrors,policyFindingRecordErrors} from '../../../src/contracts/policy-assurance.js'
import {PolicyWorkflowError} from './policy-lifecycle.js'
import {validatePolicyScenarios} from './policy-simulation.js'
const PINS='policy-scenario-pins-v1'
const KEY='policy-findings-v1', copy=value=>structuredClone(value)
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
const fail=(code,message)=>{throw new PolicyWorkflowError(code,message)}
/** Durable assurance work only: this service never publishes policies or dispatches operational work. */
export const createPolicyFindings=({storage,policies,catalog,now=()=>new Date().toISOString(),audit=()=>{},proposalsFor=()=>[]})=>{
 const load=()=>{const raw=storage.getItem(KEY);if(!raw)return{version:1,rows:[],inputs:{}};let value;try{value=JSON.parse(raw)}catch{};if(value?.version!==1||!Array.isArray(value.rows)||!value.inputs||typeof value.inputs!=='object'||Array.isArray(value.inputs)||value.rows.some(row=>policyFindingRecordErrors(row).length))fail('POLICY_STORE_CORRUPT','Finding records are unreadable.');return value}
 const pins=()=>{const raw=storage.getItem(PINS);if(!raw)return{};let value;try{value=JSON.parse(raw)}catch{};if(!value||typeof value!=='object'||Array.isArray(value)||Object.values(value).some(pin=>!/^[a-f0-9]{64}$/.test(pin)))fail('POLICY_STORE_CORRUPT','Scenario evidence pins are unreadable.');return value}
 const transaction=fn=>{const run=()=>{const state=load(),before=JSON.stringify(state),result=fn(state),after=JSON.stringify(state);if(after!==before)storage.setItem(KEY,after);return copy(result)};return storage.withLock?storage.withLock(KEY,run):run()}
 const policyLock=fn=>storage.withLock?storage.withLock('policy-registry-v1',fn):fn()
 const person=(actor,role)=>{if(actor?.kind!=='person'||!actor.roles?.includes(role))fail('ROLE_REQUIRED','The current person does not hold the required policy role.')}
 const draft=(actor,id,action='read')=>{const row=policies.listDrafts().find(row=>row.id===id);if(!row||!catalog.can(actor,row.policy,action))fail('POLICY_SCOPE_REQUIRED','The draft is outside your assigned scope.');return row}
 const binding=row=>hash([policies.history(),catalog.revision(),row.policy,row.revision,row.simulation?.binding,row.simulation?.analysis,row.simulation?.at])
 const stale=(record,row)=>!row||row.assuranceStale||record.binding!==binding(row)
 const visible=(actor,record)=>{try{return draft(actor,record.draftId)}catch(error){if(error.code==='POLICY_SCOPE_REQUIRED')return null;throw error}}
 const actions=(actor,record,row)=>{
  const write=actor?.kind==='person'&&actor.roles?.includes('policy-author')&&catalog.can(actor,row.policy,'write')
  const review=actor?.kind==='person'&&actor.roles?.includes('policy-reviewer')&&actor.id!==row.author.id&&catalog.can(actor,row.policy,'review')&&!stale(record,row)
  return [...(write?['assign','link-draft']:[]),...(write&&actor.id===row.author.id&&['draft','in_review','approved'].includes(row.status)?['retest']:[]),...(review&&!record.blocking?['dismiss','accept-risk']:[])]
 }
 // The owner of a finding: a person holding the author role with write scope on its policy, and the assigned owner when one is recorded.
 const owns=(actor,record,row)=>Boolean(row)&&actor?.kind==='person'&&actor.roles?.includes('policy-author')&&catalog.can(actor,row.policy,'write')&&(!record.ownerId||record.ownerId===actor.id)
 const display=(actor,record,row)=>({...copy(record),status:stale(record,row)?'stale':record.status==='accepted'&&Date.parse(record.acceptance?.expiresAt)<=Date.parse(now())?'open':record.status,actions:actions(actor,record,row),canDecide:owns(actor,record,row)})
 const event=(type,actor,payload)=>audit(`policy.finding_${type}`,actor,payload)
 const api={
  reconcile(actor){return policyLock(()=>transaction(state=>{
   let reopened=0
   for(const record of state.rows){
    const row=policies.listDrafts().find(row=>row.id===record.draftId)
    if(actor&&(!row||!catalog.can(actor,row.policy)))continue
    const invalid=stale(record,row),expired=record.status==='accepted'&&Date.parse(record.acceptance?.expiresAt)<=Date.parse(now())
    const fingerprint=hash([invalid?binding(row||{policy:{},revision:0}):null,record.acceptance?.expiresAt&&Date.parse(record.acceptance.expiresAt)<=Date.parse(now())?record.acceptance.expiresAt:null])
    if((invalid||expired)&&record.invalidation!==fingerprint){
     record.status='open';record.revision++;record.invalidation=fingerprint
     record.history.push({action:invalid?'evidence-invalidated':'acceptance-expired',actorId:actor?.id||'policy-assurance-monitor',at:now()});reopened++
    }
   }
   if(reopened)event('reopened',actor||{id:'policy-assurance-monitor',kind:'system'},{reopened})
   return{reopened}
  }))},
  scenarioSummary(id){const saved=load().inputs[id];return{revision:saved?.revision||0}},
  scenarioPin(id){return pins()[id]||null},
  list(actor){const state=load(),rows=state.rows.flatMap(record=>{const row=visible(actor,record);return row?[display(actor,record,row)]:[]});return{schemaVersion:POLICY_FINDING_VERSION,rows,at:now(),assessedDrafts:new Set(rows.map(row=>row.draftId)).size,coverage:rows.length?'bounded-reports':'unassessed',truncated:false}},
  scenarios(actor,id){person(actor,'policy-author');const row=draft(actor,id,'write');if(row.author.id!==actor.id)fail('AUTHOR_ONLY','Only the author reads authored scenario inputs.');const saved=load().inputs[id];return {...copy(saved||{draftId:id,revision:0,scenarios:[],at:row.policy.effectiveFrom,replay:false}),pin:saved?hash(saved):null}},
  saveScenarios(actor,id,input){return policyLock(()=>{person(actor,'policy-author');const row=draft(actor,id,'write');if(row.author.id!==actor.id)fail('AUTHOR_ONLY','Only the author maintains scenario inputs.');validatePolicyScenarios(input.scenarios);if(Buffer.byteLength(JSON.stringify(input.scenarios))>1000000)fail('POLICY_INVALID','Scenario inputs exceed one megabyte.');catalog.validateSimulationScopes({actor,scenarios:input.scenarios});if(input.expectedDraftRevision!==row.revision)fail('REVISION_CONFLICT','The draft changed; reload it.');if(!Number.isFinite(Date.parse(input.at)))fail('POLICY_INVALID','Choose a valid simulation date.');const result=transaction(state=>{const old=state.inputs[id];if(input.expectedRevision!==(old?.revision||0))fail('REVISION_CONFLICT','Scenario inputs changed; reload them.');state.inputs[id]={draftId:id,revision:(old?.revision||0)+1,scenarios:copy(input.scenarios),at:input.at,replay:input.replay===true,authorId:actor.id,updatedAt:now()};
    const currentPins=pins();currentPins[id]=hash(state.inputs[id]);storage.setItem(PINS,JSON.stringify(currentPins));return state.inputs[id]});event('scenarios_saved',actor,{draftId:id,revision:result.revision});return {...result,pin:hash(result)}})},
  ingest(actor,id){person(actor,'policy-author');const row=draft(actor,id,'write');if(!row.simulation?.analysis)return{collected:0};return policyLock(()=>transaction(state=>{
   const current=draft(actor,id,'write'),pin=binding(current)
   if(current.assuranceStale||!current.simulation?.analysis||hash(current.simulation)!==hash(row.simulation))fail('ASSURANCE_STALE','Collect findings only from the current fresh report.')
   let collected=0
   for(const finding of current.simulation.analysis.findings||[]){
    const findingId=hash([id,finding.id]).slice(0,32),previous=state.rows.find(item=>item.id===findingId)
    if(previous&&previous.binding===pin)continue
    const record={schemaVersion:POLICY_FINDING_VERSION,id:findingId,draftId:id,sourceId:finding.id,type:finding.code,severity:finding.severity,blocking:finding.blocking===true||finding.severity==='blocking',policyVersions:finding.policyVersions||[`${current.policy.id}@${current.policy.version}`],scope:catalog.findingScope(current.policy),evidence:copy(finding),ownerId:previous?.ownerId||current.policy.metadata?.ownerId||null,dueAt:previous?.dueAt||null,status:previous&&previous.binding===pin?previous.status:'open',revision:(previous?.revision||0)+1,binding:pin,observedAt:now(),history:[...(previous?.history||[]),{action:'observed',actorId:actor.id,at:now()}]}
    if(previous)Object.assign(previous,record);else state.rows.push(record)
    collected++
   }
   return{collected}
  }))},
  refresh(actor){person(actor,'policy-author');let collected=0,staleReports=0;for(const row of policies.listDrafts())if(catalog.can(actor,row.policy,'write')){if(row.assuranceStale){staleReports++;continue}collected+=api.ingest(actor,row.id).collected}event('collected',actor,{collected,staleReports});return{collected,staleReports}},
  /**
   * The owner's decision on a finding: confirm it, dismiss it with a reason, or reopen it. The reason, who and when stay on the
   * record and in the ledger. A decision never clears a finding for another record, and a blocking finding can be confirmed but not dismissed.
   */
  decide(actor,id,input){const out=policyLock(()=>transaction(state=>{
   const record=state.rows.find(row=>row.id===id);if(!record)fail('POLICY_SCOPE_REQUIRED','The finding is outside your assigned scope.')
   const row=draft(actor,record.draftId)
   if(!['confirm','dismiss','reopen'].includes(input?.decision))fail('DECISION_INVALID','Decide confirm, dismiss or reopen.')
   if(!owns(actor,record,row))fail('ROLE_REQUIRED','Only the policy owner decides a finding.')
   if(!Number.isSafeInteger(input.expectedRevision)||record.revision!==input.expectedRevision)fail('REVISION_CONFLICT','The finding changed; reload it.')
   const reason=typeof input.reason==='string'?input.reason.trim():''
   if(input.decision!=='reopen'&&(reason.length<10||reason.length>2000))fail('RATIONALE_REQUIRED','Record a reason of at least ten characters.')
   if(stale(record,row))fail('ASSURANCE_STALE','The evidence changed; reassess before deciding.')
   const open=['open','assigned'].includes(record.status)&&!record.decision
   if(input.decision==='confirm'){if(!open)fail('INVALID_STATE','Only an open, undecided finding can be confirmed.');record.decision={outcome:'confirmed',reason,byId:actor.id,at:now()}}
   if(input.decision==='dismiss'){
    if(!open)fail('INVALID_STATE','Only an open, undecided finding can be dismissed.')
    if(record.blocking)fail('POLICY_INVALID','Blocking findings cannot be dismissed.')
    record.decision={outcome:'dismissed',reason,byId:actor.id,at:now()};record.status='dismissed'
   }
   if(input.decision==='reopen'){
    if(!(record.status==='dismissed'||(record.decision?.outcome==='confirmed'&&!record.correctiveDraftId)))fail('INVALID_STATE','Only a dismissed finding, or a confirmed one with no draft started, can be reopened.')
    delete record.decision;delete record.rationale;record.status='open'
   }
   record.revision++;record.history.push({action:`owner-${input.decision==='reopen'?'reopened':input.decision==='confirm'?'confirmed':'dismissed'}`,actorId:actor.id,at:now(),...(reason?{reason}:{})})
   const result=display(actor,record,row)
   return{result,payload:{findingId:id,draftId:record.draftId,decision:input.decision,revision:record.revision,status:result.status,policyVersions:record.policyVersions}}
  }));event('decision',actor,out.payload);return out.result},
  /** A confirmed finding starts a draft that links back to it. The draft is only a draft: a person simulates, reviews and publishes it. */
  startDraft(actor,id,input){
   const record0=load().rows.find(row=>row.id===id);if(!record0)fail('POLICY_SCOPE_REQUIRED','The finding is outside your assigned scope.')
   const row=draft(actor,record0.draftId)
   if(!owns(actor,record0,row))fail('ROLE_REQUIRED','Only the policy owner starts a draft from a finding.')
   if(!Number.isSafeInteger(input?.expectedRevision)||record0.revision!==input.expectedRevision)fail('REVISION_CONFLICT','The finding changed; reload it.')
   if(record0.decision?.outcome!=='confirmed')fail('INVALID_STATE','Confirm the finding before starting a draft from it.')
   if(record0.correctiveDraftId)fail('INVALID_STATE','A draft was already started from this finding.')
   if(stale(record0,row))fail('ASSURANCE_STALE','The evidence changed; reassess before starting a draft.')
   const note=typeof input.changeNote==='string'&&input.changeNote.trim()?input.changeNote.trim().slice(0,500):`Addresses finding ${record0.type} (${id.slice(0,8)}), confirmed by its owner.`
   const made=policies.draft({actor,policy:row.policy,changeNote:note,fromFinding:{id,draftId:record0.draftId}})
   const out=policyLock(()=>transaction(state=>{
    const record=state.rows.find(item=>item.id===id)
    if(!record||record.revision!==input.expectedRevision||record.correctiveDraftId)fail('REVISION_CONFLICT','The finding changed while the draft was started; open the new draft from the drafts list.')
    record.correctiveDraftId=made.id;record.revision++;record.history.push({action:'owner-draft-started',actorId:actor.id,at:now(),draftId:made.id})
    const result=display(actor,record,row)
    return{finding:result,draft:made,payload:{findingId:id,draftId:record.draftId,correctiveDraftId:made.id,revision:record.revision}}
   }))
   event('draft_started',actor,out.payload);return{finding:out.finding,draft:out.draft}
  },
  act(actor,id,input){
   let state=load(),record=state.rows.find(row=>row.id===id);if(!record)fail('POLICY_SCOPE_REQUIRED','The finding is outside your assigned scope.')
   let current=draft(actor,record.draftId)
   if(record.revision!==input.expectedRevision)fail('REVISION_CONFLICT','The finding changed; reload it.')
   const errors=policyFindingActionErrors(input,{at:now(),blocking:record.blocking});if(errors.length)fail('POLICY_INVALID',errors.join(' '))
   if(!actions(actor,record,current).includes(input.action))fail('ROLE_REQUIRED','This finding action is not authorized.')
   if(input.action==='retest'){
    const saved=api.scenarios(actor,record.draftId)
    policies.simulate(record.draftId,{actor,scenarios:saved.scenarios,at:saved.at,scenarioPin:saved.pin,expectedRevision:current.revision,proposals:saved.replay?proposalsFor(actor):[]})
   }
   const result=policyLock(()=>transaction(next=>{
    record=next.rows.find(row=>row.id===id);current=draft(actor,record.draftId)
    if(record.revision!==input.expectedRevision)fail('REVISION_CONFLICT','The finding changed during the action.')
    if(!actions(actor,record,current).includes(input.action))fail('ROLE_REQUIRED','Finding authority changed; reload it.')
    if(input.action==='assign'){
     if(!catalog.ownerAllowed(input.ownerId,current.policy))fail('POLICY_SCOPE_REQUIRED','The owner must have current read assignment for this policy scope.')
     Object.assign(record,{ownerId:input.ownerId,dueAt:input.dueAt,status:'assigned'})
    }
    if(input.action==='link-draft'){const corrective=draft(actor,input.draftId,'write');if(corrective.policy.id!==current.policy.id)fail('POLICY_INVALID','A corrective draft must retain the policy lineage.');record.correctiveDraftId=corrective.id}
    if(input.action==='dismiss')Object.assign(record,{status:'dismissed',rationale:input.rationale})
    if(input.action==='accept-risk')Object.assign(record,{status:'accepted',acceptance:{rationale:input.rationale,expiresAt:input.expiresAt,scope:copy(record.scope),reviewerId:actor.id}})
    if(input.action==='retest'){
     if(current.assuranceStale)fail('ASSURANCE_STALE','The new report is stale; retest against current inputs.')
     const remaining=current.simulation.analysis.findings.find(finding=>finding.id===record.sourceId)
     if(!remaining&&(current.simulation.analysis.bounds?.findingsTruncated||(record.evidence.scenarioId&&!current.simulation.analysis.results.some(result=>result.id===record.evidence.scenarioId))))fail('ASSURANCE_STALE','The original finding was not fully reassessed; retain its scenario and use an untruncated report.')
     Object.assign(record,{status:remaining?'open':'resolved',binding:binding(current),retestedAt:now(),...(remaining?{evidence:copy(remaining),blocking:remaining.blocking===true||remaining.severity==='blocking',severity:remaining.severity,type:remaining.code}:{})})
    }
    record.revision++;record.history.push({action:input.action,actorId:actor.id,at:now()});return display(actor,record,current)
   }))
   event(input.action,actor,{findingId:id,draftId:record.draftId,revision:result.revision,status:result.status});return result
  },
 }
 return api
}
