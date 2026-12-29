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
  await expect.poll(() => page.locator('.monitor video').evaluate((el) => el.videoWidth)).toBeGreaterThan(0)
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
      window.setTimeout = (job, ms, ...args) => timeout(job, [16000, 18000].includes(ms) ? 950 : ms, ...args)
    })
  }
  await page.goto('/')
  await phone.goto(await readQR(page))
  await phone.getByText('Start camera').click()
  for (const tab of [page, phone]) await expect(tab.getByText(/authenticated TURN/)).toBeVisible()
  await expect.poll(() => phone.evaluate(() => window.pc?.connectionState)).toBe('closed')
  await phone.close()
})

test('mobile home avoids sessions and decodes studio pixels before consent', async ({ page, browser }) => {
  await page.goto('/')
  await readQR(page)
  const png = (await page.locator('.qr').screenshot()).toString('base64')
  const phone = await browser.newPage({ userAgent: 'iPhone Mobile', viewport: { width: 390, height: 844 } })
  let sessions = 0
  phone.on('websocket', (s) => {
    if (s.url().endsWith('/ws')) sessions++
  })
  await phone.addInitScript((data) => {
    delete window.BarcodeDetector
    navigator.mediaDevices.getUserMedia = async () => {
      const c = document.createElement('canvas')
      c.width = c.height = 480
      const img = new Image()
      img.src = 'data:image/png;base64,' + data
      await img.decode()
      const draw = () => c.getContext('2d').drawImage(img, 0, 0, 480, 480)
      draw()
      const media = c.captureStream(10)
      window.scanner = media.getTracks()[0]
      setTimeout(draw, 100)
      return media
    }
  }, png)
  await phone.goto('/')
  await phone.locator('main').getByText('Scan QR Code').click()
  await expect(phone.getByText('Start camera')).toBeVisible()
  expect(await phone.evaluate(() => window.scanner.readyState)).toBe('ended')
  expect(sessions).toBe(0)
  await phone.close()
})

test('manual link requires matching confirmation', async ({ page, browser }) => {
  await page.goto('/')
  const code = await page.locator('.pairing strong').innerText()
  const phone = await browser.newPage()
  await phone.goto('/camera')
  await phone.getByLabel('Code or pairing link').fill(code)
  await phone.getByText('Continue').click()
  await phone.getByText('Start camera').click()
  const approve = page.getByText(/Approve only/)
  const digits = (await approve.innerText()).slice(-6)
  await expect(phone.getByText(new RegExp(digits))).toBeVisible()
  await approve.click()
  await expect(approve).toHaveCount(0)
  await phone.close()
})

test('scanner handles denied permission and untrusted pasted URLs', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('Denied', 'NotAllowedError'))
  })
  await page.goto('/camera')
  await page.locator('main').getByText('Scan QR Code').click()
  await expect(page.getByRole('alert')).toContainText('Allow camera')
  await page.getByText('Cancel').click()
  await page.getByLabel('Code or pairing link').fill('https://other.example/camera#' + 'x'.repeat(43))
  await page.getByText('Continue').click()
  await expect(page.getByRole('alert')).toContainText('from this site')
  await expect(page).toHaveURL(/\/camera$/)
})

test('studio controls require revocable phone consent', async ({ page, browser }) => {
  await page.goto('/')
  const link = await readQR(page)
  await page.getByLabel('Computer name').fill('Editing workstation')
  const phone = await browser.newPage()
  await phone.goto(link)
  await phone.getByText('Start camera').click()
  await expect(phone.getByText('Connected to Editing workstation')).toBeVisible()
  await expect(page.getByText('Switch lens')).toHaveCount(0)
  await phone.getByText(/Allow studio lens/).click()
  await page.getByText('Rotate', { exact: true }).click()
  await expect(page.locator('.deck video')).toHaveCSS('rotate', '90deg')
  await phone.getByText('Revoke studio controls').click()
  await expect(page.getByText('Switch lens')).toHaveCount(0)
  await phone.close()
})
