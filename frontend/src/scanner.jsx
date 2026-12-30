import { useEffect, useRef, useState } from 'react'
import { SwitchCamera, Zap, ZapOff, X } from 'lucide-react'
import { pairingTicket } from './config.js'

async function decoder() {
  let detector
  try {
    if ((await window.BarcodeDetector?.getSupportedFormats())?.includes('qr_code')) {
      detector = new BarcodeDetector({ formats: ['qr_code'] })
    }
  } catch {
    /* Some WebViews expose an incomplete BarcodeDetector. */
  }
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  let decode
  return async (video) => {
    if (detector) {
      try {
        return (await detector.detect(video))[0]?.rawValue
      } catch {
        detector = null
      }
    }
    decode ??= (await import('jsqr')).default
    const { videoWidth: w, videoHeight: h } = video
    if (!w || !h) return
    const scale = Math.min(1, 960 / Math.max(w, h))
    canvas.width = Math.round(w * scale)
    canvas.height = Math.round(h * scale)
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height)
    return decode(data, width, height, { inversionAttempts: 'dontInvert' })?.data
  }
}

export default function Scanner({ accept, cancel, manual }) {
  const video = useRef()
  const [side, setSide] = useState('environment')
  const [error, setError] = useState('')
  const [bad, setBad] = useState(false)
  const [track, setTrack] = useState(null)
  const [torch, setTorch] = useState(false)
  const [retry, setRetry] = useState(0)
  const success = useRef(accept)
  success.current = accept

  useEffect(() => {
    let stopped = false,
      media,
      timer
    const preview = video.current
    function release() {
      stopped = true
      clearTimeout(timer)
      media?.getTracks().forEach((t) => t.stop())
      if (preview.srcObject === media) preview.srcObject = null
    }
    function fail(message) {
      if (stopped) return
      release()
      setTrack(null)
      setError(message)
    }
    async function begin() {
      setError('')
      setBad(false)
      setTrack(null)
      setTorch(false)
      if (!navigator.mediaDevices?.getUserMedia)
        return fail('Open LensSync over HTTPS in Chrome or Safari to use the scanner.')
      try {
        media = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: side }, width: { ideal: 1280 } },
          audio: false,
        })
        if (stopped) return release()
        const camera = media.getVideoTracks()[0]
        camera.onended = () => fail('Camera disconnected. Try again.')
        preview.srcObject = media
        await preview.play()
        if (stopped) return
        setTrack(camera)
        const read = await decoder()
        async function scan() {
          if (stopped) return
          try {
            if (preview.readyState >= 2) {
              const raw = await read(preview)
              if (stopped) return
              const ticket = pairingTicket(raw, location.origin)
              if (ticket) {
                release()
                navigator.vibrate?.(60)
                success.current(ticket)
                return
              }
              setBad(!!raw)
            }
            timer = setTimeout(scan, 150)
          } catch {
            fail('Could not read camera frames. Try again or enter the code.')
          }
        }
        scan()
      } catch (e) {
        fail(
          e.name === 'NotAllowedError'
            ? 'Camera access denied. Allow the camera in site settings, then try again.'
            : 'Could not open the camera. Close other camera apps and try again.',
        )
      }
    }
    const hidden = () => {
      if (document.hidden) fail('Scanner paused. Tap retry to reopen the camera.')
    }
    document.addEventListener('visibilitychange', hidden)
    window.addEventListener('pagehide', release)
    begin()
    return () => {
      release()
      document.removeEventListener('visibilitychange', hidden)
      window.removeEventListener('pagehide', release)
    }
  }, [side, retry])

  async function light() {
    try {
      await track.applyConstraints({ advanced: [{ torch: !torch }] })
      setTorch(!torch)
    } catch {
      setError('Flash unavailable. Retry or cancel to enter the code.')
    }
  }
  return (
    <section className="scanner" aria-label="QR scanner">
      <video ref={video} muted autoPlay playsInline />
      <div className="row">
        <h2>Scan QR Code</h2>
        <button onClick={cancel}>
          <X />
          Cancel
        </button>
      </div>
      {!error && (
        <div className={'viewfinder' + (bad ? ' invalid' : '')}>
          <div className="corners" />
          <i />
        </div>
      )}
      <div className="scan-footer stack">
        {error || bad ? (
          <p role="alert">{error || 'Use the LensSync code from this site’s studio.'}</p>
        ) : (
          <p>
            {track ? 'Center the code from your computer in the frame.' : 'Allow camera access to scan.'}
          </p>
        )}
        <div className="group">
          {error ? (
            <>
              <button onClick={manual}>Enter pairing code</button>
              <button className="primary" onClick={() => setRetry(retry + 1)}>
                Retry
              </button>
            </>
          ) : (
            <>
              {track?.getCapabilities?.().torch && (
                <button aria-label="Flashlight" aria-pressed={torch} onClick={light}>
                  {torch ? <ZapOff /> : <Zap />}
                </button>
              )}
              <button
                disabled={!track}
                onClick={() => setSide(side === 'user' ? 'environment' : 'user')}
              >
                <SwitchCamera />
                Switch camera
              </button>
            </>
          )}
        </div>
      </div>
    </section>
  )
}
