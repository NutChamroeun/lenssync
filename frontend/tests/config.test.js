import { test } from 'node:test'
import assert from 'node:assert/strict'
import { delayFor, endpoints, iceServers } from '../src/config.js'

test('same origin, split hosting, tunnel and TLS selection', () => {
  assert.deepEqual(endpoints('http://localhost:5173'), {
    health: 'http://localhost:5173/api/health',
    socket: 'ws://localhost:5173/ws',
  })
  assert.deepEqual(endpoints('https://my.trycloudflare.com'), {
    health: 'https://my.trycloudflare.com/api/health',
    socket: 'wss://my.trycloudflare.com/ws',
  })
  assert.deepEqual(
    endpoints('https://app.vercel.app', 'http://test.onrender.com/', 'ws://test.onrender.com/ws'),
    { health: 'https://test.onrender.com/api/health', socket: 'wss://test.onrender.com/ws' },
  )
  assert.equal(
    endpoints('https://app.vercel.app', 'https://test.onrender.com').socket,
    'wss://test.onrender.com/ws',
  )
  assert.throws(() => endpoints('https://app.vercel.app', 'file:///test'))
  assert.throws(() => endpoints('https://app.vercel.app', '', 'ws://example.org?secret=x'))
})
test('retries are exponential and capped', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map(delayFor), [1000, 2000, 4000, 8000, 12000, 12000, 12000])
})
test('TURN is optional and authenticated', () => {
  assert.deepEqual(iceServers(''), [])
  const relay = { urls: 'turns:relay.example.org:5349?transport=tcp', username: 'u', credential: 'p' }
  assert.deepEqual(iceServers('stun:example.org', relay), [{ urls: 'stun:example.org' }, relay])
  assert.throws(() => iceServers('', { urls: relay.urls }))
})

test('explicit local ws remains plaintext on loopback HTTP', () => {
  assert.equal(
    endpoints('http://localhost:4173', 'http://localhost:19000', 'ws://localhost:19000/ws').socket,
    'ws://localhost:19000/ws',
  )
})
