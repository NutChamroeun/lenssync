import { test } from 'node:test'
import assert from 'node:assert/strict'
import { frameCadence } from '../src/frameCadence.js'

test('60 Hz desktop bridge passes native 30/60 fps and drops excess input', () => {
  for (const fps of [24, 30, 60, 90, 120]) {
    const accept = frameCadence()
    let count = 0
    for (let i = 0; i < fps * 5; ++i) {
      if (accept(Math.round(i * 1_000_000 / fps))) count++
    }
    assert.ok(Math.abs(count - Math.min(fps, 60) * 5) <= 1, `${fps}: ${count}`)
  }
})

test('cadence resumes after skipped frames or timestamp reset', () => {
  const accept = frameCadence()
  assert.equal(accept(0), true)
  assert.equal(accept(8000), false)
  assert.equal(accept(100000), true)
  assert.equal(accept(4000), true)
})
