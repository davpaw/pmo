import {accessPolicyErrors,ACCESS_POLICY_VERSION} from '../src/contracts/access-policy.js'
const errors=accessPolicyErrors({schemaVersion:ACCESS_POLICY_VERSION,id:'institution-access',version:1,title:'Validator fixture',effectiveFrom:'2026-01-01',effectiveUntil:null,rules:[]})
if(errors.length)throw Error(errors.join(' '))
if(!accessPolicyErrors({schemaVersion:'unknown'}).length)throw Error('Unknown schema was accepted.')
console.log('Access-policy contract: explicit selectors and fail-closed schema checks pass.')
