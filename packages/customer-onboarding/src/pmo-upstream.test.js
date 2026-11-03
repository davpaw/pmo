import test from 'node:test'
import assert from 'node:assert/strict'
import { buildOnboardingPlan } from './plan.js'
test('onboarding covers PMO provenance, upstream contribution and safe finish',()=>{
 const plan=buildOnboardingPlan({})
 const source=JSON.stringify(plan)
 for(const term of ['davpaw/pmo','upstream check --verify-remote','vault://','revoke the old GitHub token','awaiting merge']) assert.ok(source.includes(term),term)
})
