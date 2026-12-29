import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pairingTicket } from '../src/pair.js'
test('only canonical local pairing links', () => {
  const origin = 'https://studio.example',
    token = 'a'.repeat(43)
  assert.equal(pairingTicket(origin + '/camera#' + token, origin), token)
  for (const prefix of [
    'javascript:',
    origin + '.evil/camera#',
    origin + '@evil/camera#',
    origin + '/camera?x#',
    origin + '/camera#x',
    'http://studio.example/camera#',
  ])
    assert.equal(pairingTicket(prefix + token, origin), null)
})
