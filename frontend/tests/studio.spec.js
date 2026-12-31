import { test, expect } from '@playwright/test'
import jsQR from 'jsqr'
import { PNG } from 'pngjs'

async function readQR(page) {
  const qr = page.locator('.qr')
  await expect(qr).toBeVisible()
  const png = PNG.sync.read(await qr.screenshot())
  const result = jsQR(new Uint8ClampedArray(png.data), png.width, png.height)
  expect(result?.data).toMatch(/\/camera#[\w-]{43}$/)
  return result.data
}

test('two browsers, QR, real WebRTC, one-use link, local media and disconnect', async ({
  page,
  browser,
  baseURL,
}) => {
  const errors = []
  const phone = await browser.newPage({ viewport: { width: 390, height: 844 } })
  for (const tab of [page, phone]) {
    tab.on('pageerror', (error) => errors.push(error.message))
    await tab.addInitScript(() => {
      const Native = window.RTCPeerConnection
      window.RTCPeerConnection = class extends Native {
        constructor(...args) {
          super(...args)
          window.peer = this
        }
        restartIce() {
          window.iceRestarted = true
          return super.restartIce()
        }
      }
    })
  }
  await page.goto('/')
  const link = await readQR(page)
  await phone.goto(link)
  expect(phone.url()).toBe(new URL('/camera', baseURL).href)
  await phone.getByRole('checkbox').check()
  await phone.getByText('Start camera').click()
  await expect(page.getByText('Phone connected')).toBeVisible()
  await expect
    .poll(() => page.locator('.monitor video').evaluate((el) => el.videoWidth))
    .toBeGreaterThan(0)
  await expect(page.getByTitle('Hear microphone')).toBeEnabled()
  const replay = await browser.newPage()
  await replay.goto(link)
  await replay.getByText('Start camera').click()
  await expect(replay.getByRole('alert')).toContainText('already been used')
  await replay.close()
  await page.getByTitle('Take snapshot').click()
  await expect(page.locator('article')).toHaveCount(1)
  await page.getByTitle('Start recording').click()
  await expect(page.locator('.counter')).not.toHaveText('00:00:00')
  await page.getByTitle('Stop recording').click()
  await expect(page.locator('article')).toHaveCount(2)
  for (const item of await page.locator('article').all()) {
    const incoming = page.waitForEvent('download')
    await item.getByTitle('Download').click()
    const file = await incoming
    expect(file.suggestedFilename()).toMatch(/^LensSync-\d+\.(png|webm|mp4)$/)
    expect(await file.failure()).toBeNull()
  }
  await page.getByText('View library').click()
  await expect(page).toHaveURL(/\/library$/)
  await page.getByText('Back to studio').click()
  // Simulate an ICE failure event on an otherwise real peer. Verify that the
  // phone renegotiates, and a new ICE generation reaches the receiving peer.
  const old = await phone.evaluate(() => window.peer.localDescription.sdp.match(/a=ice-ufrag:(\S+)/)[1])
  await phone.evaluate(() => {
    const pc = window.peer
    Object.defineProperty(pc, 'connectionState', { value: 'failed', configurable: true })
    pc.dispatchEvent(new Event('connectionstatechange'))
    window.setTimeout(() => delete pc.connectionState, 700)
  })
  await expect.poll(() => phone.evaluate(() => window.iceRestarted)).toBe(true)
  await expect
    .poll(() => page.evaluate(() => window.peer.remoteDescription.sdp.match(/a=ice-ufrag:(\S+)/)[1]))
    .not.toBe(old)
  await phone.getByText('Stop camera').click()
  await expect(page.getByText('Session ended')).toBeVisible()
  await page.goto('/library')
  await expect(page.locator('article')).toHaveCount(2)
  await phone.close()
  expect(errors).toEqual([])
})

test('cold start retries, QR refresh, both themes and no idle health polls', async ({ page }) => {
  let checks = 0
  await page.route('**/api/health', (route) =>
    ++checks === 1 ? route.fulfill({ status: 503 }) : route.continue(),
  )
  await page.goto('/')
  await expect(page.getByText(/Waking the free server/)).toBeVisible()
  const first = await readQR(page)
  await page.getByTitle('Refresh pairing code').click()
  await expect.poll(() => readQR(page)).not.toBe(first)
  await page.getByTitle('Dark mode').click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.setViewportSize({ width: 360, height: 780 })
  await expect(page.getByText('Copy pairing link')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360)
  expect(checks).toBe(3)
})

test('a dropped signaling socket resumes the same unconsumed QR', async ({ page }) => {
  await page.addInitScript(() => {
    const Native = window.WebSocket
    window.WebSocket = class extends Native {
      constructor(...args) {
        super(...args)
        if (new URL(this.url).pathname === '/ws') window.signaling = this
      }
    }
  })
  await page.goto('/')
  const before = await readQR(page)
  await page.evaluate(() => window.signaling.close())
  await expect(page.getByText('Reconnecting', { exact: true })).toBeVisible()
  expect(await readQR(page)).toBe(before)
})

test('no viable ICE path surfaces the TURN guidance and stops the camera', async ({ page, browser }) => {
  const phone = await browser.newPage()
  for (const tab of [page, phone]) {
    await tab.addInitScript(() => {
      // Simulate a firewall with no usable candidates. Accelerate only ICE watchdogs.
      const Native = window.RTCPeerConnection
      window.RTCPeerConnection = class extends Native {
        constructor() {
          super({ iceTransportPolicy: 'relay', iceServers: [] })
          window.pc = this
        }
      }
      const timeout = window.setTimeout
      window.setTimeout = (job, ms, ...args) =>
        timeout(job, [16000, 18000].includes(ms) ? 950 : ms, ...args)
    })
  }
  await page.goto('/')
  await phone.goto(await readQR(page))
  await phone.getByText('Start camera').click()
  for (const tab of [page, phone]) await expect(tab.getByText(/authenticated TURN/)).toBeVisible()
  await expect.poll(() => phone.evaluate(() => window.pc?.connectionState)).toBe('closed')
  await phone.close()
})

test('desktop quick pairing presents a readable HTTPS QR without the private host key', async ({
  page,
}) => {
  const origin = 'https://purple-lens-studio-testing.trycloudflare.com'
  await page.addInitScript((server) => {
    window.lensSync = { server, name: 'Desktop', quickKey: 'B'.repeat(64) }
    window.chrome ??= {}
    window.chrome.webview = new EventTarget()
    window.messages = []
    window.chrome.webview.postMessage = ({ type }) => window.messages.push(type)
  }, origin)
  await page.route(origin + '/api/health', (route) => route.fulfill({ json: { status: 'ok' } }))
  await page.routeWebSocket(origin.replace('https:', 'wss:') + '/ws', (socket) => {
    socket.onMessage((message) => {
      const data = JSON.parse(message)
      if (data.type !== 'create') return
      expect(data.key).toBe('B'.repeat(64))
      socket.send(
        JSON.stringify({
          type: 'session',
          ticket: 'S'.repeat(43),
          code: '12345678',
          ttl: 300000,
          token: 'T'.repeat(43),
        }),
      )
    })
  })
  await page.goto('/studio')
  const link = origin + '/camera#' + 'S'.repeat(43)
  await page.setViewportSize({ width: 925, height: 700 })
  expect(await readQR(page)).toBe(link)
  await page.getByTitle('Enlarge QR code').click()
  const png = PNG.sync.read(await page.locator('.large-code').screenshot())
  expect(jsQR(new Uint8ClampedArray(png.data), png.width, png.height)?.data).toBe(link)
  await page.keyboard.press('Escape')
  await page.getByText('Close temporary link').click()
  await expect(page.getByText('Back to setup')).toBeVisible()
  expect(await page.evaluate(() => window.messages)).toContain('endQuick')
})

test('two independent phones, live diagnostics, clean output and a paused mix recording', async ({
  page,
  browser,
}) => {
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/')
  async function pair() {
    const phone = await browser.newPage({ viewport: { width: 390, height: 844 } })
    await phone.goto(await readQR(page))
    await phone.getByText('Start camera').click()
    return phone
  }
  const phone1 = await pair()
  await expect(page.getByText('Phone connected')).toBeVisible()
  await page.getByText('Clean output', { exact: true }).click()
  await expect(page.locator('.controls')).toBeHidden()
  await page.keyboard.press('Escape')
  await page.getByText('Connection details').click()
  await expect(page.locator('.metrics[open] section')).toContainText('Mbps')
  await page.getByText('Add camera').click()
  const phone2 = await pair()
  await expect(page.getByText('Phone connected')).toHaveCount(2)
  await expect
    .poll(() => page.locator('.mix-source video').evaluate((v) => v.videoWidth))
    .toBeGreaterThan(0)
  await page.getByLabel('Layout').selectOption('Inset')
  await page.getByLabel('Sound').selectOption('0')
  await page.getByText('Record mix').click()
  await expect(page.locator('.counter')).not.toHaveText('00:00:00')
  await page.getByText('Pause recording').click()
  await page.getByText('Resume recording').click()
  await page.getByText('Stop mix').click()
  await expect.poll(() => page.locator('article video').evaluate((v) => v.videoWidth)).toBe(1280)
  await phone2.getByText('Stop camera').click()
  await expect(page.getByText('Phone connected')).toHaveCount(1)
  await page.getByTitle('Remove camera').click()
  await page.getByTitle('Take snapshot').click()
  await expect(page.locator('article')).toHaveCount(2)
  await phone1.getByText('Stop camera').click()
  await expect(page.getByText('Session ended')).toBeVisible()
  await phone1.close()
  await phone2.close()
  expect(errors).toEqual([])
})

test('direct recording writes incremental chunks, audio-only capture and rename persist', async ({
  page,
  browser,
}) => {
  await page.addInitScript(() => {
    window.showSaveFilePicker = async () => {
      window.parts = []
      return {
        createWritable: async () => ({
          write: async (chunk) => window.parts.push(chunk),
          close: async () => {
            window.finished = true
          },
          abort: async () => {
            window.aborted = true
          },
        }),
      }
    }
  })
  await page.goto('/')
  const phone = await browser.newPage()
  await phone.goto(await readQR(page))
  await phone.getByRole('checkbox').check()
  await phone.getByText('Start camera').click()
  await page.getByText('Record to disk').click()
  await expect.poll(() => page.evaluate(() => window.parts.length)).toBeGreaterThan(0)
  await page.getByTitle('Stop recording').click()
  await expect.poll(() => page.evaluate(() => window.finished)).toBe(true)
  expect(await page.evaluate(() => window.parts[0].size)).toBeGreaterThan(0)
  await expect(page.locator('article')).toHaveCount(0)
  await page.getByText('Record audio', { exact: true }).click()
  await expect(page.locator('.counter')).toHaveText('00:00:01')
  await page.getByTitle('Stop recording').click()
  await expect(page.locator('article b')).toHaveText('Audio')
  page.once('dialog', (d) => d.accept('Voice note'))
  await page.getByTitle('Rename').click()
  await expect(page.locator('article b')).toHaveText(/^Voice note\.(webm|mp4)$/)
  await page.getByText('Image adjustments').click()
  await page.getByRole('button', { name: 'Whiteboard' }).click()
  await expect(page.locator('.monitor video')).toHaveCSS('filter', /contrast/)
  await phone.getByText('Stop camera').click()
  await page.goto('/library')
  await expect(page.locator('article b')).toHaveText(/^Voice note\.(webm|mp4)$/)
  await phone.close()
})
