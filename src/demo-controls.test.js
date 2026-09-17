import test from 'node:test'
import assert from 'node:assert/strict'

import { GUIDED_TOURS, NARRATIVE_B_BEATS, getTourProgress } from './demo-controls.js'

test('both approved narratives have presenter-ready beat sheets', () => {
  for (const [id, tour] of Object.entries(GUIDED_TOURS)) {
    assert.ok(tour.title && tour.summary, `${id} needs presenter context`)
    assert.ok(tour.beats.length >= 5, `${id} needs a complete cross-surface story`)
    for (const beat of tour.beats) {
      assert.ok(beat.persona && beat.surface && beat.action && beat.proof && beat.note)
      assert.match(beat.href, /^\/(?:#|portal\/|campus\/|ingest\/)/)
    }
  }
})

test('Narrative B tour actions map only to named, real state transitions', () => {
  const actionIds = new Set(NARRATIVE_B_BEATS.map((beat) => beat.id))
  for (const beat of GUIDED_TOURS['narrative-b'].beats) {
    if (beat.demoAction) assert.ok(actionIds.has(beat.demoAction))
  }
})

test('tour progress clamps out-of-range presenter state', () => {
  assert.deepEqual(getTourProgress('narrative-a', -20), { current: 1, total: 5, complete: false })
  assert.deepEqual(getTourProgress('narrative-b', 99), { current: 7, total: 7, complete: true })
  assert.deepEqual(getTourProgress('unknown', 0), { current: 0, total: 0, complete: false })
})
