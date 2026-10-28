import '@highered/shared-personalization/tokens.css'
import './style.css'
import { toHtml } from '@highered/shared-ui'
import { healthPart } from './index.js'
import { renderHealthPilot } from './views.js'
const root = document.querySelector('#app')
const workflow = healthPart.service().workflow
const render = (result) => { root.innerHTML = toHtml(renderHealthPilot(workflow.view(), result?.message ?? (result?.ok === false ? 'This action is not allowed.' : ''))) }
root.addEventListener('click', (event) => {
  const button = event.target.closest('button'); if (!button) return
  const data = button.dataset
  if (data.role) render(workflow.setRole(data.role))
  else if (data.book) render(workflow.request('appointment-request', { action:'book', slotId:data.book }))
  else if (data.message !== undefined) render(workflow.request('secure-message'))
  else if (data.request) render(workflow.request('accommodation-note', { kind:data.request }))
  else if (data.decide) render(workflow.decide(data.decide, data.decision, root.querySelector(`[data-reason="${data.decide}"]`)?.value))
})
root.addEventListener('change', (event) => {
  if (event.target.matches('[data-consent]')) render(workflow.setConsent(event.target.checked))
  if (event.target.matches('[data-purpose]')) render(workflow.setPurpose(event.target.value))
})
render()
