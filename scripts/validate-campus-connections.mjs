import assert from 'node:assert/strict'
import { CAMPUS_CONNECTIONS, connectionEnvKeys, isConnectionUrl } from '../src/contracts/campus-connections.js'
assert.equal(Object.keys(CAMPUS_CONNECTIONS).length, 8)
for (const [id, item] of Object.entries(CAMPUS_CONNECTIONS)) {
  assert.ok(item.schema && ['read', 'write'].includes(item.direction))
  assert.equal(connectionEnvKeys(id).length, 3)
}
assert.equal(isConnectionUrl('https://user:secret@example.edu/feed'), false)
console.log('ok: campus connection contracts')
