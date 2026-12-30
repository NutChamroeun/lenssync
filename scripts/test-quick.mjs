// Test the packaged runtime locally. No DNS lookup, public tunnel or real user session.
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { createInterface } from 'node:readline'
import { once } from 'node:events'
import { request } from 'node:http'
import { resolve } from 'node:path'
import { strict as assert } from 'node:assert'

const folder = resolve(process.argv[2] || 'artifacts/app')
const java = resolve(folder, process.platform === 'win32' ? 'runtime/bin/java.exe' : 'runtime/bin/java')
const jar = resolve(process.argv[3] || folder + '/lenssync-backend.jar')
const app = spawn(
  java,
  ['-Xms24m', '-Xmx160m', '-XX:+UseSerialGC', '-jar', jar, '--spring.profiles.active=quick'],
  { cwd: folder, stdio: ['pipe', 'pipe', 'inherit'] },
)
const exit = once(app, 'exit')
const lines = createInterface({ input: app.stdout })[Symbol.asyncIterator]()
const timeout = setTimeout(() => app.kill(), 45000)
async function waitFor(prefix) {
  for (;;) {
    const { done, value } = await lines.next()
    if (done) throw new Error('The local server exited before ' + prefix)
    if (value.startsWith(prefix)) return value.slice(prefix.length)
    console.log(value)
  }
}
function handshake(base, origin, path = '/ws') {
  return new Promise((pass, fail) => {
    const req = request(base + path, {
      headers: {
        Origin: origin,
        Upgrade: 'websocket',
        Connection: 'Upgrade',
        'Sec-WebSocket-Key': randomBytes(16).toString('base64'),
        'Sec-WebSocket-Version': '13',
      },
    })
    req.on('error', fail)
    req.on('upgrade', (res, socket) => {
      socket.destroy()
      pass(res.statusCode)
    })
    req.on('response', (res) => {
      res.resume()
      pass(res.statusCode)
    })
    req.end()
  })
}
try {
  const base = 'http://127.0.0.1:' + (await waitFor('LENSSYNC_PORT='))
  const phone = 'https://phone-lens-example.trycloudflare.com'
  const desktop = 'https://desktop.lenssync.invalid'
  assert.equal((await fetch(base + '/api/health')).status, 404)
  app.stdin.write(phone + '\n' + randomBytes(32).toString('hex').toUpperCase() + '\n')
  await waitFor('LENSSYNC_READY')
  const response = await fetch(base + '/api/health', { headers: { Origin: desktop } })
  assert.equal(response.headers.get('access-control-allow-origin'), desktop)
  assert.deepEqual(await response.json(), { status: 'ok' })
  for (const path of ['/', '/camera', '/icons/lenssync.svg']) {
    const page = await fetch(base + path)
    assert.equal(page.status, 200, path)
    assert.match(page.headers.get('cache-control'), /no-store/)
    await page.arrayBuffer()
  }
  for (const path of ['/sw.js', '/studio', '/library', '/camera?key=bad', '/runtime/release'])
    assert.equal((await fetch(base + path)).status, 404, path)
  assert.equal(await handshake(base, phone), 101)
  assert.equal(await handshake(base, desktop), 101)
  assert.equal(await handshake(base, 'https://other.trycloudflare.com'), 403)
  assert.equal(await handshake(base, phone + '.evil.test'), 403)
  assert.notEqual(await handshake(base, phone, '/ws?ticket=bad'), 101)
  app.stdin.end()
  assert.equal((await exit)[0], 0)
  console.log('Verified bundled Java, temporary site, scoped WebSockets and shutdown on pipe closure')
} finally {
  clearTimeout(timeout)
  if (app.exitCode === null) app.kill()
}
