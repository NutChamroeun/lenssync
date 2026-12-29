import React, { useEffect, useRef, useState } from 'react'
import { ScanLine, SwitchCamera, Flashlight } from 'lucide-react'
import { pairingTicket } from './pair'

export function Scanner({ cancel, accept, validate, device }) {
  const video = useRef()
  const [rear, flip] = useState(true)
  const [torch, setTorch] = useState(null)
  const [error, warn] = useState('')
  useEffect(() => {
    let stopped = false,
      media,
      timer
    const release = () => {
      stopped = true
      clearTimeout(timer)
      media?.getTracks().forEach((t) => t.stop())
    }
    async function run() {
      warn('')
      setTorch(null)
      media = await navigator.mediaDevices.getUserMedia({
        video: device
          ? { deviceId: { ideal: device } }
          : { facingMode: { ideal: rear ? 'environment' : 'user' } },
      })
      if (stopped) return release()
      const v = video.current
      v.srcObject = media
      await v.play()
      if (stopped) return
      if (media.getVideoTracks()[0].getCapabilities?.().torch) setTorch(false)
      let detector
      try {
        if ((await window.BarcodeDetector?.getSupportedFormats())?.includes('qr_code'))
          detector = new BarcodeDetector({ formats: ['qr_code'] })
      } catch {}
      const canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      async function scan() {
        if (stopped) return
        let value
        try {
          if (detector) value = (await detector.detect(v))[0]?.rawValue
          else {
            const { default: decode } = await import('jsqr')
            const size = (canvas.width = canvas.height = Math.min(800, v.videoWidth, v.videoHeight))
            const crop = Math.min(v.videoWidth, v.videoHeight)
            ctx.drawImage(
              v,
              (v.videoWidth - crop) / 2,
              (v.videoHeight - crop) / 2,
              crop,
              crop,
              0,
              0,
              size,
              size,
            )
            value = decode(ctx.getImageData(0, 0, size, size).data, size, size)?.data
          }
        } catch {
          if (detector) detector = null
          else warn('Cannot read camera. Try pasting the link.')
        }
        if (stopped) return
        if (value) {
          const token = validate ? validate(value) : pairingTicket(value, location.origin)
          if (token) {
            release()
            navigator.vibrate?.(60)
            accept(token)
            return
          }
          warn(
            validate
              ? 'Use Show my QR code in LensSync on your phone.'
              : 'Use a LensSync QR from this website.',
          )
        }
        timer = setTimeout(scan, 180)
      }
      scan()
    }
    run().catch(() => {
      if (!stopped) {
        release()
        warn(
          validate
            ? 'Allow the PC camera or scan the PC code with your phone.'
            : 'Allow camera access on HTTPS, then try again.',
        )
      }
    })
    window.addEventListener('pagehide', release)
    return () => {
      release()
      window.removeEventListener('pagehide', release)
    }
  }, [rear])
  async function light() {
    try {
      await video.current.srcObject.getVideoTracks()[0].applyConstraints({ advanced: [{ torch: !torch }] })
      setTorch(!torch)
    } catch {
      warn('Flashlight unavailable')
    }
  }
  return (
    <>
      <h1>Scan QR Code</h1>
      <div className="finder">
        <video ref={video} muted playsInline autoPlay />
        <div />
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="group">
        <button className="secondary" onClick={cancel}>
          Cancel
        </button>
        {!validate && (
          <button className="icon" aria-label="Switch camera" onClick={() => flip(!rear)}>
            <SwitchCamera />
          </button>
        )}
        {torch !== null && (
          <button className="icon" aria-label="Flashlight" aria-pressed={torch} onClick={light}>
            <Flashlight />
          </button>
        )}
      </div>
    </>
  )
}

export function Mobile({ scan, setScan, accept }) {
  const [input, set] = useState('')
  const [error, warn] = useState('')
  function submit(e) {
    e.preventDefault()
    const value = input.trim()
    const token = /^\d{8}$/.test(value) ? value : pairingTicket(value, location.origin)
    if (token) accept(token)
    else warn('Enter eight digits or a pairing link from this site.')
  }
  return (
    <main className="phone">
      <section className="card stack connect">
        {scan ? (
          <Scanner cancel={() => setScan(false)} accept={accept} />
        ) : (
          <>
            <img width="76" src="/icons/lenssync.svg" alt="" />
            <h1>
              Your phone.
              <br />
              Your webcam.
              <br />
              <span>Anywhere.</span>
            </h1>
            <p>Open LensSync on your computer, then scan the code on its screen.</p>
            <button className="primary" onClick={() => setScan(true)}>
              <ScanLine />
              Scan QR Code
            </button>
            <div className="or">or</div>
            <form className="stack" onSubmit={submit}>
              <input
                aria-label="Code or pairing link"
                placeholder="Enter code or paste pairing link"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                value={input}
                onChange={(e) => set(e.target.value)}
              />
              {error && <p role="alert">{error}</p>}
              <button className="secondary">Continue</button>
            </form>
            <a href="/?studio">Use this device as a studio</a>
          </>
        )}
      </section>
    </main>
  )
}
