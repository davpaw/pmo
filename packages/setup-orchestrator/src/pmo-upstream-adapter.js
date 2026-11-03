/** Developer tooling setup. GitHub credentials stay in gh/CI; only references enter this run. */
import { checkCredentialReference, revocationFindings, revocationPrompts, rotationSummary } from './credential-references.js'
export const PMO_UPSTREAM_REPOSITORY = 'davpaw/pmo'
export const PMO_UPSTREAM_ROTATION = 'For local authentication, renew gh authentication and revoke the old GitHub token. CI uses a short-lived GitHub Actions token with contents:read and pull-requests:read. If a vault-backed token is used, issue a replacement, record its new vault reference, verify upstream access, revoke the old token at GitHub and confirm revocation. Never record token values.'
const CREDENTIALS = [{ id: 'pmo_upstream_token_reference', envKey: 'GH_TOKEN', label: 'PMO upstream GitHub token' }]
export const pmoUpstreamSetupAdapter = {
  id: 'pmo-upstream', title: 'PMO upstream contribution',
  detect({ pmoUpstream } = {}) {
    return { detections: pmoUpstream ? { pmoUpstream: { repository: pmoUpstream.repository, revision: pmoUpstream.revision } } : {}, suggestions: [] }
  },
  getPrompts(run) {
    const a=run.answers || {}, prompts=[]
    if (!a.pmo_upstream_revision) prompts.push({ id:'pmo_upstream_revision', label:'Which verified PMO main commit is pinned in packages/pmo/data/upstream.json?',kind:'text',required:true,placeholder:'Full 40-character commit SHA' })
    if (!a.pmo_upstream_auth) prompts.push({id:'pmo_upstream_auth',label:'How will upstream PRs be verified?',kind:'choice',required:true,options:[{value:'gh',label:'Existing local GitHub CLI authentication'},{value:'actions',label:'Short-lived GitHub Actions token'},{value:'vault',label:'Vault-backed GitHub token reference'}]})
    if (a.pmo_upstream_auth==='vault' && !a.pmo_upstream_token_reference) prompts.push({id:'pmo_upstream_token_reference',label:'What vault reference holds the GitHub token?',kind:'text',required:true,placeholder:'vault://institution/pmo/github-token'})
    return [...prompts,...(a.pmo_upstream_auth==='vault'?revocationPrompts(run,CREDENTIALS):[])]
  },
  buildConfig(run) {
    const a=run.answers || {}
    return { repository:PMO_UPSTREAM_REPOSITORY,revision:a.pmo_upstream_revision || '',authentication:a.pmo_upstream_auth || '',...(a.pmo_upstream_auth==='vault'?{tokenReference:a.pmo_upstream_token_reference || ''}:{}) }
  },
  validate(run) {
    const c=run.moduleConfig?.[this.id] || this.buildConfig(run), errors=[]
    if (c.repository!==PMO_UPSTREAM_REPOSITORY) errors.push('PMO source must be davpaw/pmo')
    if (!/^[a-f0-9]{40}$/.test(c.revision || '')) errors.push('A full verified PMO main commit is required')
    if (!['gh','actions','vault'].includes(c.authentication)) errors.push('Choose existing GitHub CLI, Actions or a vault reference')
    if (c.authentication==='vault') {
      if (checkCredentialReference(c.tokenReference)) errors.push('GitHub token must be a vault reference')
      errors.push(...revocationFindings(run,CREDENTIALS))
    }
    return errors
  },
  install(run) {
    const errors=this.validate(run);if(errors.length)return {errors}
    const c=run.moduleConfig?.[this.id] || this.buildConfig(run)
    return {resources:{repository:c.repository,revision:c.revision,authentication:c.authentication,connectionState:'configured_not_verified',verifyCommand:'npm run pmo -- upstream check --verify-remote',credentialReferences:c.tokenReference?{GH_TOKEN:c.tokenReference}:{},rotation:rotationSummary(run,c.authentication==='vault'?CREDENTIALS:[]),rotationInstructions:PMO_UPSTREAM_ROTATION}}
  },
}
