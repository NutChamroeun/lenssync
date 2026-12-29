import { test, expect } from '@playwright/test'
import { fileURLToPath } from 'node:url'

test('simulated WebView2 frame acknowledgments, orientation and cable routing', async ({ page }) => {
  await page.goto('/camera')
  await page.evaluate(async () => {
    const deck = document.createElement('div')
    deck.className = 'deck'
    const video = document.createElement('video')
    video.muted = true
    deck.append(video)
    document.body.append(deck)
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 180
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = 'red'
    ctx.fillRect(0, 0, 320, 90)
    ctx.fillStyle = 'blue'
    ctx.fillRect(0, 90, 320, 90)
    const stream = canvas.captureStream(15)
    const mic = await navigator.mediaDevices.getUserMedia({ audio: true })
    stream.addTrack(mic.getAudioTracks()[0])
    video.srcObject = stream
    await video.play()
    const listeners = {}
    window.framesSent = 0
    window.pixels = new Uint8Array(1280 * 720 * 4)
    window.bridgeEvents = listeners
    window.chrome ||= {}
    window.chrome.webview = {
      addEventListener: (event, fn) => (listeners[event] = fn),
      postMessage: (msg) => {
        if (msg === 'frame') window.framesSent++
      },
      releaseBuffer: () => (window.released = true),
    }
    window.alert = () => {}
    navigator.mediaDevices.selectAudioOutput = async () => ({ deviceId: 'test-output', label: 'Cable' })
    window.Audio = class {
      async setSinkId(id) {
        window.device = id
      }
      async play() {
        window.routed =
          this.srcObject.getAudioTracks()[0] === stream.getAudioTracks()[0] &&
          !this.srcObject.getVideoTracks().length
      }
      pause() {
        window.routed = false
      }
    }
  })
  for (const path of ['../../desktop/LensSync.WebRTC/output.js', '../../native/virtual-microphone/route.js'])
    await page.addScriptTag({ path: fileURLToPath(new URL(path, import.meta.url)) })
  await page.evaluate(() =>
    window.bridgeEvents.sharedbufferreceived({ getBuffer: () => window.pixels.buffer }),
  )
  await expect.poll(() => page.evaluate(() => window.framesSent)).toBe(1)
  const [blue, red] = await page.evaluate(() => [window.pixels[2], window.pixels[700 * 1280 * 4]])
  expect(Math.min(blue, red)).toBeGreaterThan(220)
  await page.evaluate(() => window.bridgeEvents.message({ data: 'next' }))
  await expect.poll(() => page.evaluate(() => window.framesSent)).toBe(2)
  await page.evaluate(() => window.bridgeEvents.message({ data: 'stop' }))
  expect(await page.evaluate(() => window.released)).toBe(true)
  await page.evaluate(() => window.routeLensSyncAudio())
  expect(await page.evaluate(() => [window.device, window.routed])).toEqual(['test-output', true])
  await page.evaluate(() => window.routeLensSyncAudio())
  expect(await page.evaluate(() => window.routed)).toBe(false)
})
