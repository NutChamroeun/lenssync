import { test, expect } from '@playwright/test'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { connect } from 'node:tls'
import { once } from 'node:events'
import { resolve } from 'node:path'
import jsQR from 'jsqr'
import { PNG } from 'pngjs'

test('packaged studio and real local TLS signaling with a simulated phone', async ({ page, browser }) => {
  test.skip(!process.env.LENSSYNC_DIRECT_TEST, 'Build DirectTest and the production frontend first')
  const app = spawn('dotnet', ['../tools/DirectTest/bin/Debug/net10.0/DirectTest.dll'])
  app.stderr.pipe(process.stderr)
  const output = createInterface({ input: app.stdout })
  const [config] = await once(output, 'line')
  const [port, code] = config.split(' ')
  const phone = await browser.newPage()
  let socket
  try {
    const external = []
    for (const tab of [page, phone])
      await tab.route('**/*', async (r) => {
        const url = new URL(r.request().url())
        if (url.hostname !== 'studio.lenssync.invalid') {
          external.push(url.href)
          return r.abort()
        }
        if (url.pathname === '/phone') return r.fulfill({ contentType: 'text/html', body: '<body></body>' })
        return r.fulfill({ path: resolve('dist', url.pathname.slice(1)) })
      })
    await page.exposeFunction('native', ({ direct, packet }) => {
      const post = (packet) => page.evaluate((data) => window.emit(data), { direct, packet })
      if (packet.type === 'create') {
        output.on('line', (line) => post(JSON.parse(line)).catch(() => {}))
        return post({ type: 'session', ticket: code, ttl: 300000, stun: '' })
      }
      app.stdin.write(JSON.stringify(packet) + '\n')
    })
    await page.addInitScript(() => {
      window.chrome ||= {}
      window.chrome.webview = {
        postMessage: window.native,
        addEventListener: (_, cb) => (window.emit = (data) => cb({ data })),
        removeEventListener: () => {},
      }
    })
    await page.goto('https://studio.lenssync.invalid/index.html?studio')
    const image = PNG.sync.read(await page.locator('.qr').screenshot())
    const decoded = jsQR(new Uint8ClampedArray(image.data), image.width, image.height).data
    expect(decoded).toBe(code)
    const [, ip, pin, ticket] = decoded.split('|')
    socket = connect({ host: ip, port: +port, rejectUnauthorized: false })
    await once(socket, 'secureConnect')
    expect(socket.getPeerCertificate().fingerprint256.replaceAll(':', '').toLowerCase()).toBe(pin)
    await phone.goto('https://studio.lenssync.invalid/phone')
    await phone.exposeFunction('send', (msg) => socket.write(JSON.stringify(msg) + '\n'))
    await phone.evaluate(() => {
      const pc = new RTCPeerConnection({ iceServers: [] })
      pc.onicecandidate = (e) => {
        if (e.candidate) window.send({ type: 'candidate', candidate: e.candidate.toJSON() })
      }
      pc.createDataChannel('session')
      const pending = []
      window.recv = async (msg) => {
        if (msg.type === 'ready') {
          const media = await navigator.mediaDevices.getUserMedia({ video: true, audio: true })
          for (const t of media.getTracks()) pc.addTrack(t, media)
          const offer = await pc.createOffer()
          await pc.setLocalDescription(offer)
          await window.send(offer)
        } else if (msg.type === 'answer') {
          await pc.setRemoteDescription(msg)
          for (const c of pending) await pc.addIceCandidate(c)
        } else if (msg.type === 'candidate') {
          if (pc.remoteDescription) await pc.addIceCandidate(msg.candidate)
          else pending.push(msg.candidate)
        }
      }
    })
    let chain = Promise.resolve()
    createInterface({ input: socket }).on('line', (line) => {
      chain = chain.then(() => phone.evaluate((msg) => window.recv(msg), JSON.parse(line)))
    })
    socket.write(JSON.stringify({ type: 'join', ticket }) + '\n')
    await expect(page.getByText('Phone connected')).toBeVisible()
    await expect.poll(() => page.locator('.deck video').evaluate((v) => v.videoWidth)).toBeGreaterThan(0)
    await expect(page.getByTitle('Hear microphone')).toBeEnabled()
    expect(external).toEqual([])
    socket.end()
    await expect(page.getByText('Session ended')).toBeVisible()
  } finally {
    socket?.destroy()
    app.stdin.end()
    await phone.close()
  }
})
