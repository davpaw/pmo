/** Explicit synthetic access configuration for tests. Never installed by the production launcher or an authentication fallback. */
import fs from 'node:fs'
export const fixtureAccessPolicy=()=>JSON.parse(fs.readFileSync(new URL('./access-policy.test-fixture.json',import.meta.url),'utf8'))
export const installFixtureAccess=api=>{
 const admin={id:'fixture-access-author',kind:'person',roles:['institution-admin']},reviewer={id:'fixture-access-reviewer',kind:'person',roles:['policy-reviewer']}
 if(api.institutionAccess.list(admin).published.length)return
 const draft=api.institutionAccess.draft(admin,{policy:fixtureAccessPolicy(),changeNote:'Explicitly reviewed synthetic regression configuration.'})
 api.institutionAccess.review(reviewer,draft.id,{expectedRevision:draft.revision,rationale:'Independent synthetic fixture approval; not an institutional grant.'})
 api.institutionAccess.publish(admin,draft.id,{expectedRevision:draft.revision})
}
/** Real HTTP fixture bootstrap, using two independently authenticated fixture people. No ambient configuration is read. */
export const publishFixtureAccess=async({url,authorToken,reviewerToken,policy=fixtureAccessPolicy()})=>{
 const call=async(token,path,body)=>{const response=await fetch(`${url}/v1/platform/access-policy/${path}`,{method:'POST',headers:{authorization:`Bearer ${token}`,'content-type':'application/json'},body:JSON.stringify(body)});const result=await response.json();if(!response.ok)throw Error(`Synthetic access setup ${path}: ${response.status} ${result.error?.code}`);return result}
 const{draft}=await call(authorToken,'drafts',{policy,changeNote:'Explicit synthetic fixture policy with independent review.'})
 await call(reviewerToken,`drafts/${draft.id}/review`,{expectedRevision:draft.revision,rationale:'Independently reviewed the synthetic regression access matrix.'})
 await call(authorToken,`drafts/${draft.id}/publish`,{expectedRevision:draft.revision})
}
