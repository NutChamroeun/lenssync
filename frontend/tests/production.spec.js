import { test, expect } from '@playwright/test'

test('production offline shell has no pairing, credential or signaling cache entries', async ({
  browser,
  baseURL,
}) => {
  test.skip(!process.env.LENSSYNC_PRODUCTION, 'Requires the production bundle served with Spring')
  const phone = await browser.newPage({
    isMobile: true,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  })
  await phone.goto('/')
  await phone.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await phone.goto('/camera#' + 'x'.repeat(43))
  await expect(phone.getByText('Start camera')).toBeVisible()
  await phone.evaluate(async () => {
    await fetch('/api/health')
    await fetch('/icons/lenssync.svg?nocache=test')
  })
  const paths = await phone.evaluate(async () => {
    const urls = []
    for (const name of await caches.keys())
      for (const req of await (await caches.open(name)).keys()) urls.push(req.url)
    return urls
  })
  expect(paths.length).toBeGreaterThan(3)
  expect(
    paths.every(
      (url) =>
        url.startsWith(baseURL) &&
        /^\/(assets\/|icons\/|index.html$|manifest.webmanifest$|pair.svg$)/.test(
          new URL(url).pathname,
        ) &&
        !url.includes('?') &&
        !url.includes('#'),
    ),
  ).toBe(true)
  await phone.context().setOffline(true)
  await phone.goto('/')
  await expect(phone.locator('.scan-action')).toBeVisible()
  await expect(phone.getByRole('alert')).toContainText('offline')
  await phone.close()
})

// Both browser contexts use the same system clock. Each video frame carries
// its creation time in 24 binary bars so RTC round-trip time isn't mistaken
// for presentation delay. No real camera or Windows driver is involved.
test('timestamped synthetic video and audio traverse WebRTC and the desktop bridge', async ({
  page,
  browser,
  baseURL,
}) => {
  await page.addInitScript((server) => {
    window.lensSync = { server, name: 'Test studio' }
    window.chrome ??= {}
    const host = (window.chrome.webview = new EventTarget())
    window.framesRead = window.audioBlocks = 0
    const reply = (data) => host.dispatchEvent(new MessageEvent('message', { data }))
    host.releaseBuffer = () => {}
    host.postMessage = ({ type, data }) => {
      if (!['/studio', '/library'].includes(location.pathname)) return
      if (type === 'cameraOn') {
        window.outputMode = data
        const event = new Event('sharedbufferreceived')
        const pixels = (window.pixels = new Uint8Array(1280 * 720 * 4))
        event.getBuffer = () => pixels.buffer
        host.dispatchEvent(event)
      }
      if (type === 'devices') reply({ type: 'devices', devices: [{ id: 'test', name: 'Test cable' }] })
      if (type === 'pcm' && atob(data).length === 960 && /[^\x00]/.test(atob(data))) window.audioBlocks++
      if (type === 'frame') {
        if (window.pixels.some((v) => v > 180)) window.framesRead++
        reply({ type: 'ack', reading: window.captureOpen })
      }
      if (type === 'cameraOff' || type === 'micOff') reply({ type })
    }
  }, baseURL)
  await page.goto('/studio')
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.getByText('Copy pairing link').click()
  const link = await page.evaluate(() => navigator.clipboard.readText())
  const phone = await browser.newPage()
  await phone.addInitScript(() => {
    const acquire = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    navigator.mediaDevices.getUserMedia = async () => {
      const canvas = document.createElement('canvas')
      canvas.width = 640
      canvas.height = 360
      const ctx = canvas.getContext('2d')
      const draw = () => {
        const stamp = Date.now()
        for (let i = 0; i < 24; i++) {
          ctx.fillStyle = stamp & (1 << i) ? 'white' : 'black'
          ctx.fillRect(i * 26, 0, 26, 360)
        }
      }
      draw()
      window.timer = setInterval(draw, 33)
      const stream = canvas.captureStream(30)
      const mic = await acquire({ audio: true })
      stream.addTrack(mic.getAudioTracks()[0])
      return stream
    }
  })
  await phone.goto(link)
  await phone.getByRole('checkbox').check()
  await phone.getByLabel('Studio camera controls').selectOption('on')
  await phone.getByText('Start camera').click()
  await expect(page.getByText('Phone connected')).toBeVisible()
  await expect(phone.getByText('Test studio')).toBeVisible()
  await expect(page.getByText('Switch lens')).toBeVisible()
  const delays = await page.locator('.monitor video').evaluate(
    (video) =>
      new Promise((resolve) => {
        const times = []
        const canvas = document.createElement('canvas')
        canvas.width = 640
        canvas.height = 1
        const ctx = canvas.getContext('2d', { willReadFrequently: true })
        const sample = () => {
          const present = Date.now()
          ctx.drawImage(video, 0, 0, 640, 1)
          const pixels = ctx.getImageData(0, 0, 640, 1).data
          let stamp = 0
          for (let i = 0; i < 24; i++) if (pixels[(i * 26 + 13) * 4] > 128) stamp |= 1 << i
          times.push((present - stamp) & 0xffffff)
          if (times.length === 100) resolve(times.slice(10).sort((a, b) => a - b))
          else video.requestVideoFrameCallback(sample)
        }
        video.requestVideoFrameCallback(sample)
      }),
  )
  console.log('Synthetic 640×360 browser loopback, 90 samples (ms)', {
    median: delays[45],
    p95: delays[85],
    max: delays.at(-1),
  })
  expect(delays[45]).toBeLessThan(5000)
  await page.getByText('View library').click()
  await expect(page).toHaveURL(/\/library$/)
  await page.getByText('Back to studio').click()
  await expect(page).toHaveURL(/\/studio$/)
  await page.getByText('Start virtual camera').click()
  await expect.poll(() => page.evaluate(() => window.framesRead)).toBeGreaterThan(2)
  const output = page.getByLabel('Virtual camera output')
  await expect(output).toBeDisabled()
  expect(await page.evaluate(() => window.outputMode)).toBe('meet')
  await expect(page.getByText(/select LensSync Virtual Camera \(Meet\)/)).toBeVisible()
  await page.evaluate(() => (window.captureOpen = true))
  await expect(page.getByText(/An app is receiving video/)).toBeVisible()
  await page.getByLabel('Virtual audio cable').selectOption('test')
  await page.getByText('Enable microphone').click()
  await expect.poll(() => page.evaluate(() => window.audioBlocks)).toBeGreaterThan(3)
  await page.getByText('Disable microphone').click()
  await page.getByText('Stop virtual camera').click()
  await expect(page.getByText(/Preview only/)).toBeVisible()
  await output.selectOption('windows')
  await page.getByText('Start virtual camera').click()
  await expect(page.getByText(/An app is receiving video/)).toBeVisible()
  expect(await page.evaluate(() => window.outputMode)).toBe('windows')
  await page.getByText('Stop virtual camera').click()
  await phone.getByText('Stop camera').click()
  await phone.close()
})
