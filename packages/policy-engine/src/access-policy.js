import {accessPolicyErrors} from '../../../src/contracts/access-policy.js'
const principal=(rule,actor)=>rule.principals.actors.includes(actor.id)||rule.principals.roles.some(role=>actor.roles?.includes(role))
const scope=(rule,unit,operation)=>rule.operations.includes(operation)&&(!rule.scope.workspaces.length||rule.scope.workspaces.includes(unit.workspaceId))&&(!rule.scope.workUnits.length||rule.scope.workUnits.includes(unit.id))
/** Pure decision point; domain consent, protected-role, subject and independent-approval floors run in the owning service. */
export const evaluateAccessPolicy=({policy,actor,unit,operation,at,subject,assigned=false,delegated=false,purpose=false,issuedAt,capability=false}={})=>{
 const denied=code=>({allowed:false,code,policyVersion:policy?.version||null,ruleIds:[]})
 if(!policy)return denied('ACCESS_POLICY_MISSING')
 if(accessPolicyErrors(policy).length)return denied('ACCESS_POLICY_INVALID')
 if(!Number.isFinite(Date.parse(at))||Date.parse(policy.effectiveFrom)>Date.parse(at)||policy.effectiveUntil&&Date.parse(policy.effectiveUntil)<=Date.parse(at))return denied('ACCESS_POLICY_INACTIVE')
 if(actor?.kind!=='person'||!actor.id||!unit?.id||!unit.workspaceId)return denied('ACCESS_POLICY_DENIED')
 const context=rule=>{
  if(rule.identityNotBefore&&(!Number.isFinite(Date.parse(issuedAt))||Date.parse(issuedAt)<Date.parse(rule.identityNotBefore)))return false
  if(capability)return true
  if(typeof subject!=='string'||!subject)return false
  if(rule.subjects.ids?.length&&!rule.subjects.ids.includes(subject))return false
  return rule.subjects.mode==='any'||rule.subjects.mode==='self'&&subject===actor.id||rule.subjects.mode==='assigned'&&assigned&&purpose||rule.subjects.mode==='office'&&subject!==actor.id&&purpose||rule.subjects.mode==='delegated'&&delegated
 }
 const matched=policy.rules.filter(rule=>principal(rule,actor)&&scope(rule,unit,operation)&&context(rule))
 // A subject-specific deny cannot hide every service before a subject has been selected; it is mandatory on the final decision.
 const deny=matched.filter(rule=>rule.effect==='deny'&&(!capability||rule.subjects.mode==='any'&&!rule.subjects.ids?.length))
 if(deny.length)return{...denied('ACCESS_POLICY_DENIED'),ruleIds:deny.map(rule=>rule.id)}
 const allow=matched.filter(rule=>rule.effect==='allow')
 return allow.length?{allowed:true,code:'ACCESS_POLICY_ALLOWED',policyVersion:policy.version,ruleIds:allow.map(rule=>rule.id),serviceOnly:allow.every(rule=>rule.scope.workUnits.length>0),roles:[...new Set(allow.flatMap(rule=>rule.principals.actors.includes(actor.id)?actor.roles:rule.principals.roles.filter(role=>actor.roles.includes(role))))]}:denied('ACCESS_POLICY_DENIED')
}
