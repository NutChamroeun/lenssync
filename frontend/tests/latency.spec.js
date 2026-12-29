import { test, expect } from '@playwright/test'
import { PNG } from 'pngjs'
import jsQR from 'jsqr'

// The two tabs share a wall clock. Stamp each synthetic frame before encoding
// and sample the decoded frame at presentation. No camera or display hardware.
test('synthetic frame age across the WebRTC studio', async ({ page, browser }) => {
  await page.goto('/')
  const png = PNG.sync.read(await page.locator('.qr').screenshot())
  const link = jsQR(new Uint8ClampedArray(png.data), png.width, png.height).data
  const phone = await browser.newPage()
  await phone.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const canvas = document.createElement('canvas')
      canvas.width = 640
      canvas.height = 360
      const ctx = canvas.getContext('2d')
      function tick() {
        const timestamp = Date.now() % 65536
        for (let bit = 0; bit < 16; bit++) {
          ctx.fillStyle = (timestamp >> bit) & 1 ? 'white' : 'black'
          ctx.fillRect(bit * 40, 0, 40, 360)
        }
      }
      tick()
      setInterval(tick, 33)
      return canvas.captureStream(30)
    }
  })
  await phone.goto(link)
  await phone.getByText('Start camera').click()
  await expect(page.getByText('Phone connected')).toBeVisible()
  const samples = await page.locator('.monitor video').evaluate(async (video) => {
    const canvas = document.createElement('canvas')
    canvas.width = 16
    canvas.height = 1
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    const ages = []
    for (let n = 0; n < 70; n++) {
      await new Promise((resolve) => video.requestVideoFrameCallback(resolve))
      const now = Date.now()
      ctx.drawImage(video, 0, 0, 16, 1)
      const row = ctx.getImageData(0, 0, 16, 1).data
      let stamp = 0
      for (let bit = 0; bit < 16; bit++) if (row[4 * bit] > 127) stamp |= 1 << bit
      if (n >= 10) ages.push((now - stamp) & 65535)
    }
    return ages.sort((a, b) => a - b)
  })
  console.log(
    'Synthetic 640x360 frame age (ms), n=60, median',
    (samples[29] + samples[30]) / 2,
    'p95',
    samples[56],
  )
  await phone.close()
  expect(samples[56]).toBeLessThan(5000)
})
