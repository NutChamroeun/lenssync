import test from 'node:test'
import assert from 'node:assert/strict'
import { summarize } from '../src/media.js'

test('rates use sample deltas and identify a selected relay without exposing addresses', () => {
  const report = new Map([
    [
      'v',
      {
        type: 'inbound-rtp',
        kind: 'video',
        id: 'v',
        bytesReceived: 1001000,
        timestamp: 2050,
        packetsReceived: 99,
        packetsLost: 1,
        jitter: 0.002,
        codecId: 'codec',
      },
    ],
    ['codec', { mimeType: 'video/VP8' }],
    [
      'pair',
      {
        type: 'candidate-pair',
        nominated: true,
        state: 'succeeded',
        remoteCandidateId: 'remote',
        currentRoundTripTime: 0.02,
      },
    ],
    ['remote', { candidateType: 'relay', address: '192.0.2.1' }],
  ])
  const first = summarize(report, false)
  assert.equal(first.bitrate, undefined)
  const stats = summarize(
    report,
    false,
    new Map([['v', { timestamp: 50, bytesReceived: 1000, packetsReceived: 0, packetsLost: 0 }]]),
  )
  assert.equal(stats.bitrate, 4000)
  assert.equal(stats.codec, 'VP8')
  assert.equal(stats.loss, 0.01)
  assert.equal(stats.path, 'TURN relay')
  assert.equal(stats.jitter, 2)
  assert.equal(stats.rtt, 20)
  assert.ok(!JSON.stringify(stats).includes('192.0.2.1'))
})
