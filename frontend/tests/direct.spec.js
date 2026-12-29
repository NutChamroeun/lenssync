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

test('PC settings persist and scanner releases camera before sending phone invite', async ({ page }) => {
  test.skip(!process.env.LENSSYNC_DIRECT_TEST, 'Build production frontend first')
  await page.route('**/*', (r) =>
    r.fulfill({ path: resolve('dist', new URL(r.request().url()).pathname.slice(1)) }),
  )
  await page.addInitScript(() => {
    window.chrome ||= {}
    window.chrome.webview = {
      addEventListener: (_, cb) => (window.emit = cb),
      removeEventListener: () => {},
      postMessage: ({ direct, packet }) => {
        if (packet.type !== 'create') return
        if (packet.invite) window.invited = [packet.invite, window.camera.readyState]
        queueMicrotask(() =>
          window.emit({
            data: {
              direct,
              packet: packet.invite ? { type: 'invited' } : { type: 'session', ticket: 'local', ttl: 300000 },
            },
          }),
        )
      },
    }
    const get = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    navigator.mediaDevices.getUserMedia = async (request) => {
      const media = await get(request)
      window.camera = media.getVideoTracks()[0]
      return media
    }
    window.BarcodeDetector = class {
      static getSupportedFormats() {
        return Promise.resolve(['qr_code'])
      }
      detect() {
        return Promise.resolve([{ rawValue: window.code || 'https://example.com' }])
      }
    }
  })
  await page.goto('https://studio.lenssync.invalid/index.html?studio')
  await page.getByText('Settings', { exact: true }).click()
  await page.getByLabel('Rotation').selectOption('90')
  await page.getByLabel('Frame limit').selectOption('15')
  await page.getByText('Save settings').click()
  await page.reload()
  await expect(page.locator('.deck video')).toHaveCSS('rotate', '90deg')
  await expect(page.locator('.deck video')).toHaveAttribute('data-fps', '15')
  await page.getByText('Scan phone QR', { exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Show my QR code')
  const code = 'LSP1|192.168.1.32|' + 'a'.repeat(64)
  await page.evaluate((code) => (window.code = code), code)
  await expect(page.getByText('Confirm on your phone')).toBeVisible()
  expect(await page.evaluate(() => window.invited)).toEqual([code, 'ended'])
})

test('stock camera URL: browser phone starts Windows output without a companion', async ({
  page,
  browser,
}) => {
  test.skip(!process.env.LENSSYNC_DIRECT_TEST, 'Build DirectTest and production frontend first')
  const host = spawn('dotnet', ['../tools/DirectTest/bin/Debug/net10.0/DirectTest.dll', resolve('dist')])
  host.stderr.pipe(process.stderr)
  const lines = createInterface({ input: host.stdout })
  const [url] = await once(lines, 'line')
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, userAgent: 'iPhone Mobile' })
  let started = false,
    mode = false
  try {
    await page.route('**/*', (r) =>
      r.fulfill({ path: resolve('dist', new URL(r.request().url()).pathname.slice(1)) }),
    )
    await page.exposeFunction('native', ({ direct, packet }) => {
      const post = (packet) => page.evaluate((data) => window.emit({ data }), { direct, packet })
      if (packet.type === 'create') {
        mode = packet.browser
        lines.on('line', (line) => post(JSON.parse(line)).catch(() => {}))
        return post({ type: 'session', ticket: url, ttl: 300000, stun: '' })
      }
      if (packet.type === 'playing') {
        started = true
        return
      }
      host.stdin.write(JSON.stringify(packet) + '\n')
    })
    await page.addInitScript(() => {
      window.chrome ||= {}
      window.chrome.webview = {
        postMessage: window.native,
        addEventListener: (_, cb) => (window.emit = cb),
        removeEventListener: () => {},
      }
    })
    await page.goto('https://studio.lenssync.invalid/index.html?studio')
    const png = PNG.sync.read(await page.locator('.qr').screenshot())
    const link = jsQR(new Uint8ClampedArray(png.data), png.width, png.height).data
    expect(mode).toBe(true)
    expect(link).toBe(url)
    await phone.goto(link)
    await expect(phone.getByText('Start camera')).toBeVisible()
    expect(started).toBe(false)
    expect(phone.url()).toBe(url.split('#')[0])
    await phone.getByText('Start camera').click()
    await expect(page.getByText('Phone connected')).toBeVisible()
    await expect.poll(() => started).toBe(true)
    const replay = await browser.newPage()
    await replay.goto(link)
    await replay.getByText('Start camera').click()
    await expect(replay.getByRole('alert')).toContainText('already been used')
    await replay.close()
    await phone.getByText('Stop camera').click()
    await expect(page.getByText('Session ended')).toBeVisible()
  } finally {
    host.stdin.end()
    await phone.close()
  }
})

test('stock camera can decode long HTTPS tickets at laptop width', async ({ page }) => {
  test.skip(!process.env.LENSSYNC_DIRECT_TEST, 'Build production frontend first')
  await page.setViewportSize({ width: 1120, height: 740 })
  await page.route('**/*', (r) =>
    r.fulfill({ path: resolve('dist', new URL(r.request().url()).pathname.slice(1)) }),
  )
  await page.addInitScript(() => {
    window.chrome ||= {}
    window.chrome.webview = {
      addEventListener: (_, cb) => (window.emit = cb),
      removeEventListener: () => {},
      postMessage: ({ direct }) => {
        window.sendTicket = (ticket) =>
          window.emit({ data: { direct, packet: { type: 'session', ticket, ttl: 300000 } } })
      },
    }
  })
  await page.goto('https://studio.lenssync.invalid/index.html?studio')
  await page.waitForFunction(() => !!window.sendTicket)
  for (const name of [
    'example-temporary-session-qr',
    'longer-temporary-session-with-extra-characters',
    'a'.repeat(63),
    'one-two-three-four',
  ]) {
    const value = 'https://' + name + '.trycloudflare.com/camera#' + 'Z'.repeat(43)
    await page.evaluate((value) => window.sendTicket(value), value)
    await page.waitForTimeout(120)
    const image = PNG.sync.read(await page.locator('.qr').screenshot())
    expect(jsQR(new Uint8ClampedArray(image.data), image.width, image.height)?.data).toBe(value)
  }
})
