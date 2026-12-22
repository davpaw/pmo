import {createHash} from 'node:crypto'
import {POLICY_ASSURANCE_VERSION,policyAssuranceConfigurationErrors,policyReminderRecordErrors} from '../../../src/contracts/policy-assurance.js'
import {PolicyWorkflowError} from './policy-lifecycle.js'
const DOCUMENT='policy-assurance-v1',copy=value=>structuredClone(value)
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
const fail=(code,message)=>{throw new PolicyWorkflowError(code,message)}
const system={id:'policy-assurance-monitor',kind:'system'}
const localClock=(at,timezone)=>Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:timezone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'}).formatToParts(new Date(at)).map(part=>[part.type,part.value]))
/** Server-owned assurance and local inbox only. Never executes, publishes or renews a policy. */
export const createPolicyAssurance=({storage,policies,catalog,findings,now=()=>new Date().toISOString(),audit=()=>{},deliver=()=>{}})=>{
 let timer=null,lastError=null
 const load=()=>{const raw=storage.getItem(DOCUMENT);if(!raw)return{version:1,configuration:null,reminders:[],lastRun:null};let value;try{value=JSON.parse(raw)}catch{};if(value?.version!==1||!Array.isArray(value.reminders)||value.reminders.some(row=>policyReminderRecordErrors(row).length)||(value.lastRun&&!Number.isFinite(Date.parse(value.lastRun.at)))||(value.configuration&&policyAssuranceConfigurationErrors(value.configuration).length))fail('POLICY_STORE_CORRUPT','Assurance monitoring records are unreadable.');return value}
 const transaction=fn=>{const run=()=>{const state=load(),before=JSON.stringify(state),result=fn(state),after=JSON.stringify(state);if(after!==before)storage.setItem(DOCUMENT,after);return copy(result)};return storage.withLock?storage.withLock(DOCUMENT,run):run()}
 const policyLock=fn=>storage.withLock?storage.withLock('policy-registry-v1',fn):fn()
 const admin=actor=>{if(actor?.kind!=='person'||!actor.roles?.includes('institution-admin'))fail('ROLE_REQUIRED','An institution administrator must approve assurance configuration.')}
 const visible=(actor,policy)=>catalog.can(actor,policy)
 const relevant=(rows,at)=>rows.filter(p=>!rows.some(other=>other.id===p.id&&other.version>p.version&&Date.parse(other.effectiveFrom)<=Date.parse(at)))
 const queue=(rows,at,leadDays)=>rows.flatMap(policy=>{
  const m=policy.metadata,output=[],add=(reason,dueAt)=>output.push({policyId:policy.id,version:policy.version,title:policy.title,reason,dueAt:dueAt||null,ownerId:m?.ownerId||null})
  if(!m?.ownerId)add('missing-owner')
  if(!m?.sources?.length)add('missing-sources')
  if(m?.reviewBy&&Date.parse(m.reviewBy)<=Date.parse(at))add('overdue-review',m.reviewBy)
  const end=m?.exception?.expiresAt||policy.effectiveUntil
  if(end&&(m?.duration!=='ongoing'||m?.exception)&&Date.parse(end)-Date.parse(at)<=leadDays*86400000)add(Date.parse(end)<=Date.parse(at)?'expired-policy':'approaching-expiry',end)
  return output
 })
 const POLICY_LIST_LIMIT=50,CHANGES_PER_POLICY=2
 /** One bounded row per policy the caller may read: owner, effective date and the latest two published versions (who and when). Only identifiers and dates leave; the caller's grants were applied by the catalog. */
 const policyList=(rows,at)=>{
  const byId=new Map();for(const row of rows){if(!byId.has(row.id))byId.set(row.id,[]);byId.get(row.id).push(row)}
  const list=[...byId.values()].map(versions=>{
   const newest=versions.slice().sort((a,b)=>b.version-a.version),inForce=newest.find(p=>Date.parse(p.effectiveFrom)<=Date.parse(at))||newest[0]
   return{policyId:inForce.id,version:inForce.version,title:inForce.title,ownerId:inForce.metadata?.ownerId||null,effectiveFrom:inForce.effectiveFrom||null,changes:newest.slice(0,CHANGES_PER_POLICY).map(p=>({version:p.version,at:p.publication?.at||p.effectiveFrom||null,by:p.provenance?.authorId||null}))}
  }).sort((a,b)=>(a.title||a.policyId).localeCompare(b.title||b.policyId)||a.policyId.localeCompare(b.policyId))
  return{rows:list.slice(0,POLICY_LIST_LIMIT),total:list.length}
 }
 const remindersFor=(actor,state)=>state.reminders.filter(row=>row.recipientId===actor.id&&policies.history(row.policyId).some(p=>p.version===row.version&&visible(actor,p)))
 const api={
  configure(actor,configuration){admin(actor);const errors=policyAssuranceConfigurationErrors(configuration);if(errors.length)fail('POLICY_INVALID',errors.join(' '));return policyLock(()=>{
   for(const route of configuration.routes)for(const id of route.recipientIds){const context=catalog.context({id,kind:'person'});if(!context.organizations.some(o=>o.id===route.organizationId&&o.actions.includes('read')))fail('POLICY_SCOPE_REQUIRED','Reminder recipients need current read assignments for their routed organization.')}
   const result=transaction(state=>{state.configuration=copy(configuration);return{configured:true,configuration:state.configuration}})
   audit('policy.assurance_configured',actor,{destination:configuration.destination,routeCount:configuration.routes.length});return result
  })},
  configuration(actor){admin(actor);return{configuration:copy(load().configuration)}},
  overview(actor){
   const state=load(),at=now(),rows=catalog.list({actor,filters:{history:'true'}}).rows,selected=relevant(rows,at),drafts=policies.listDrafts().filter(d=>visible(actor,d.policy)),findingReport=findings.list(actor),leadDays=state.configuration?.leadDays??30,work=queue(selected,at,leadDays),policyView=policyList(rows,at)
   const requirements=new Map(catalog.scopedRequirements(actor).map(row=>[row.id,row]))
   const reports=drafts.filter(d=>d.simulation?.analysis).map(d=>({draftId:d.id,stale:d.assuranceStale,reportId:d.simulation.analysis.id,coverage:copy(d.simulation.analysis.coverage),bounds:copy(d.simulation.analysis.bounds),unassessed:copy(d.simulation.analysis.unassessed)}))
   const ownedFindings=findingReport.rows.filter(row=>row.ownerId===actor.id&&!['resolved','dismissed','accepted'].includes(row.status)).map(row=>{const d=drafts.find(d=>d.id===row.draftId);return{policyId:d?.policy.id,version:d?.policy.version,title:d?.policy.title,findingId:row.id,reason:row.type,dueAt:row.dueAt,ownerId:row.ownerId,status:row.status}}),ownerQueue=[...work.filter(row=>row.ownerId===actor.id),...ownedFindings],reminders=remindersFor(actor,state)
   return{schemaVersion:POLICY_ASSURANCE_VERSION,at,canReassess:actor?.kind==='person'&&actor.roles?.some(role=>['policy-author','policy-reviewer'].includes(role)),counts:{policies:new Set(rows.map(p=>p.id)).size,versions:rows.length,findings:findingReport.rows.length,conflicts:findingReport.rows.filter(f=>['incompatible-obligations','unauthorized-override','cyclic-dependency'].includes(f.type)).length,gaps:findingReport.rows.filter(f=>['missing-policy','unmapped-obligation','missing-test','missing-fact','uncovered-required-action'].includes(f.type)).length,openFindings:findingReport.rows.filter(f=>!['resolved','dismissed','accepted'].includes(f.status)).length,overdueReviews:new Set(work.filter(w=>w.reason==='overdue-review').map(w=>w.policyId)).size,approachingExpiry:new Set(work.filter(w=>w.reason==='approaching-expiry').map(w=>w.policyId)).size,expired:new Set(work.filter(w=>w.reason==='expired-policy').map(w=>w.policyId)).size,missingOwners:new Set(work.filter(w=>w.reason==='missing-owner').map(w=>w.policyId)).size,missingSources:new Set(work.filter(w=>w.reason==='missing-sources').map(w=>w.policyId)).size,staleSimulations:drafts.filter(d=>d.simulation&&d.assuranceStale).length,overdueDraftReviews:drafts.filter(d=>d.overdue).length},queues:work,policyList:policyView.rows,policyListTotal:policyView.total,ownerQueue,findings:findingReport.rows,staleDraftIds:drafts.filter(d=>d.simulation&&d.assuranceStale).map(d=>d.id),coverage:{universe:requirements.size?'approved-scoped-matrix':'unknown',denominator:requirements.size,requirementIds:[...requirements.keys()],reports,aggregation:'Report denominators overlap; do not sum them. No current institution-wide tested percentage is asserted.',exclusions:'Unassigned scopes and requirements outside the approved matrix are not assessed.'},monitor:{configured:Boolean(state.configuration),enabled:state.configuration?.enabled===true,timezone:state.configuration?.timezone||null,destination:state.configuration?.destination||null,lastRun:state.lastRun?{at:state.lastRun.at,delivered:reminders.filter(row=>row.deliveredAt===state.lastRun.at).length,failed:reminders.filter(row=>row.status==='failed'&&row.attemptedAt===state.lastRun.at).length}:null,lastError:lastError?'MONITOR_UNAVAILABLE':null},reminders,unassessed:['External source content changes require an owner-approved source mapping revision.','Bounded checks do not certify legal compliance.','A missing requirement universe is unknown, never zero gaps.']}
  },
  reassess(actor){if(actor?.kind!=='person'||!actor.roles?.some(role=>['policy-author','policy-reviewer'].includes(role)))fail('ROLE_REQUIRED','A policy author or reviewer must request reassessment.');return findings.reconcile(actor)},
  run(actor){admin(actor);return api.tick({force:true})},
  tick({force=false}={}){
   findings.reconcile()
   const result=policyLock(()=>{
    return transaction(state=>{
     const at=now(),config=state.configuration
     if(!config?.enabled)return{enabled:false,delivered:0,failed:0}
     const clock=localClock(at,config.timezone)
     if(!force&&Number(clock.hour)!==config.hour)return{enabled:true,scheduled:false,delivered:0,failed:0}
     const day=`${clock.year}-${clock.month}-${clock.day}`,bucket=Math.floor(Date.parse(day)/(86400000*config.repeatDays)),published=relevant(policies.history(),at),work=queue(published,at,config.leadDays).filter(row=>['overdue-review','approaching-expiry','expired-policy'].includes(row.reason))
     let delivered=0,failed=0,deferred=false
     for(const item of work){const policy=published.find(p=>p.id===item.policyId&&p.version===item.version)
      for(const route of config.routes){if(!catalog.matchesOrganization(policy,route.organizationId))continue
       for(const recipientId of route.recipientIds){const recipient={id:recipientId,kind:'person'};if(!catalog.can(recipient,policy)||!catalog.context(recipient).organizations.some(o=>o.id===route.organizationId&&o.actions.includes('read')))continue
        const latestDelivery=state.reminders.filter(row=>row.policyId===item.policyId&&row.version===item.version&&row.reason===item.reason&&row.dueAt===item.dueAt&&row.recipientId===recipientId&&row.status==='delivered').sort((a,b)=>Date.parse(b.deliveredAt)-Date.parse(a.deliveredAt))[0]
        if(latestDelivery){const prior=localClock(latestDelivery.deliveredAt,config.timezone),priorDay=Date.parse(`${prior.year}-${prior.month}-${prior.day}`)/86400000;if(Date.parse(day)/86400000-priorDay<config.repeatDays)continue}
        const id=hash([item.policyId,item.version,item.reason,item.dueAt,recipientId,bucket]),previous=state.reminders.find(row=>row.id===id)
        if(previous?.status==='delivered')continue
        if(delivered+failed>=500){deferred=true;continue}
        const reminder=previous||{id,...item,recipientId,destination:config.destination,createdAt:at,status:'pending',attempts:0}
        if(!previous)state.reminders.push(reminder)
        reminder.attempts++;reminder.attemptedAt=at
        // This local inbox is the delivery. An injected storage/delivery failure is recorded without private error text.
        try{deliver(copy(reminder));reminder.status='delivered';reminder.deliveredAt=at;delete reminder.error;delivered++}catch{reminder.status='failed';reminder.error='INBOX_DELIVERY_FAILED';failed++}
       }
      }
     }
     state.reminders=state.reminders.filter(row=>row.status!=='delivered'||Date.parse(row.createdAt)>=Date.parse(at)-config.reminderRetentionDays*86400000)
     state.lastRun={at,delivered,failed,deferred};audit('policy.reminders_processed',system,{delivered,failed});return{enabled:true,scheduled:true,delivered,failed,deferred}
    })
   });lastError=null;return result
  },
  startScheduler(){if(timer)return;const run=()=>{try{api.tick()}catch{lastError=true}};run();timer=setInterval(run,60000);timer.unref?.()},
  stopScheduler(){if(timer)clearInterval(timer);timer=null},
 }
 return api
}
