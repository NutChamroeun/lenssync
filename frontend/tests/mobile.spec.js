import { test, expect } from '@playwright/test'

const mobile = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }

test('camera frame through jsQR releases scanner before consent, then streams audio and video', async ({
  page,
  browser,
}) => {
  await page.goto('/')
  const qr = await page.locator('.qr').screenshot()
  const phone = await browser.newPage(mobile)
  const sockets = []
  phone.on('websocket', (ws) => {
    if (ws.url().endsWith('/ws')) sockets.push(ws)
  })
  await phone.addInitScript((data) => {
    delete window.BarcodeDetector
    const acquire = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      if (window.scanner) return acquire(constraints)
      window.requested = constraints
      const image = new Image()
      image.src = 'data:image/png;base64,' + data
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = image.width * 3
      const ctx = canvas.getContext('2d')
      ctx.imageSmoothingEnabled = false
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
      window.scanner = canvas.captureStream(10)
      window.draw = setInterval(() => ctx.drawImage(image, 0, 0, canvas.width, canvas.height), 100)
      return window.scanner
    }
  }, qr.toString('base64'))
  await phone.goto('/')
  await phone.locator('.scan-action').click()
  await expect(phone.getByText('Start camera')).toBeVisible()
  expect(
    await phone.evaluate(() => [
      window.requested.audio,
      window.requested.video.facingMode.ideal,
      window.scanner.getTracks()[0].readyState,
    ]),
  ).toEqual([false, 'environment', 'ended'])
  expect(sockets).toHaveLength(0)
  await phone.getByRole('checkbox').check()
  await phone.getByText('Start camera').click()
  await expect(page.getByText('Phone connected')).toBeVisible()
  await expect
    .poll(() =>
      page.locator('.monitor video').evaluate((el) =>
        el.srcObject
          .getTracks()
          .map((t) => t.kind)
          .sort(),
      ),
    )
    .toEqual(['audio', 'video'])
  await expect(phone.getByText(/FPS/).first()).toBeVisible()
  await phone.getByLabel('Pause video').click()
  expect(await phone.locator('video').evaluate((v) => v.srcObject.getVideoTracks()[0].enabled)).toBe(
    false,
  )
  await phone.getByLabel('Toggle microphone').click()
  expect(await phone.locator('video').evaluate((v) => v.srcObject.getAudioTracks()[0].enabled)).toBe(
    false,
  )
  await phone.getByText('Stop camera').click()
  await expect(page.getByText('Session ended')).toBeVisible()
  await phone.close()
})

test('manual pairing waits for host approval and then explicit phone consent', async ({
  page,
  browser,
}) => {
  await page.goto('/')
  const code = await page.locator('.digits').innerText()
  const phone = await browser.newPage(mobile)
  await phone.goto('/')
  await phone.getByText('Enter pairing code').click()
  await phone.locator('input').fill(code)
  await phone.getByText('Request approval').click()
  await expect(page.getByText('Allow this phone?')).toBeVisible()
  await expect(phone.locator('.digits')).toHaveText(await page.locator('.digits').innerText())
  await expect(phone.getByText('Start camera')).toHaveCount(0)
  await page.getByText('Approve phone').click()
  await expect(phone.getByText('Start camera')).toBeVisible()
  await expect(page.getByText('Phone approved')).toBeVisible()
  await phone.getByText('Start camera').click()
  await expect(page.getByText('Phone connected')).toBeVisible()
  await phone.getByText('Stop camera').click()
  await phone.close()
})

test('untrusted scans, camera release on cancel, denial and mode switch', async ({ browser }) => {
  const phone = await browser.newPage(mobile)
  await phone.addInitScript(() => {
    window.BarcodeDetector = class {
      static getSupportedFormats() {
        return ['qr_code']
      }
      async detect() {
        return [{ rawValue: 'https://evil.example/camera#' + 'a'.repeat(43) }]
      }
    }
  })
  await phone.goto('/')
  await phone.locator('.mobile-nav').getByText('Scan QR Code').click()
  await expect(phone.getByRole('alert')).toContainText('LensSync code')
  await phone.locator('video').evaluate((v) => {
    window.t = v.srcObject.getTracks()[0]
  })
  await phone.getByText('Cancel').click()
  expect(await phone.evaluate(() => window.t.readyState)).toBe('ended')
  await phone.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException('blocked', 'NotAllowedError'))
  })
  await phone.locator('.scan-action').click()
  await expect(phone.getByRole('alert')).toContainText('denied')
  await phone.getByText('Cancel').click()
  await phone.getByText('Studio mode').click()
  await expect(phone.locator('.qr')).toBeVisible()
  await phone.close()
})

test('a denied scan offers manual entry directly and never requests a microphone', async ({
  browser,
}) => {
  const phone = await browser.newPage(mobile)
  await phone.addInitScript(() => {
    window.access = []
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      window.access.push(constraints.audio)
      throw new DOMException('blocked', 'NotAllowedError')
    }
  })
  await phone.goto('/')
  await phone.locator('.scan-action').click()
  await phone.getByText('Enter pairing code').click()
  await expect(phone.getByLabel('8-digit code on your computer')).toBeVisible()
  expect(await phone.evaluate(() => window.access)).toEqual([false])
  await phone.close()
})
