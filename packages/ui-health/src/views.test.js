import test from 'node:test'
import assert from 'node:assert/strict'
import { toHtml } from '@highered/shared-ui'
import { createHealthPilotWorkflow } from '@highered/student-health'
import { renderHealthPilot } from './views.js'

test('the pilot hides records until consent and renders the full workflow without unsafe markup', () => {
  const workflow=createHealthPilotWorkflow()
  let output=toHtml(renderHealthPilot(workflow.view()))
  assert.match(output,/Synthetic local pilot/); assert.match(output,/Access paused/)
  assert.doesNotMatch(output,/demo-visit|Synthetic Wellness Hall/)
  workflow.setConsent(true)
  output=toHtml(renderHealthPilot(workflow.view(),'<img src=x onerror=alert(1)>'))
  for (const heading of ['Immunization','Appointments','Available times','Accommodation requests']) assert.ok(output.includes(heading))
  assert.ok(output.includes('&lt;img'))
  assert.doesNotMatch(output,/<img|\[object Object\]|undefined/)
  workflow.setConsent(false)
  output=toHtml(renderHealthPilot(workflow.view()))
  assert.doesNotMatch(output,/Synthetic Wellness Hall|demo-request/)
})

test('the staff Purpose select offers both purposes with well-formed options and marks the chosen one', () => {
  const workflow=createHealthPilotWorkflow()
  workflow.setRole('health-staff')
  let output=toHtml(renderHealthPilot(workflow.view()))
  assert.match(output,/<option value="student-request">Following up on a student request<\/option>/)
  assert.match(output,/<option value="record-review">Reviewing status for the student<\/option>/)
  assert.doesNotMatch(output,/<\/option value=/)
  workflow.setPurpose('student-request')
  output=toHtml(renderHealthPilot(workflow.view()))
  assert.match(output,/<option value="student-request" selected>Following up on a student request<\/option>/)
  assert.doesNotMatch(output,/<option value="record-review" selected>/)
})
