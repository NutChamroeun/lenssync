import React, { useEffect, useRef, useState } from 'react'
import { Camera, Mic, MicOff, SwitchCamera, Video, ShieldCheck, CameraOff } from 'lucide-react'
import { Link } from './link.js'

import { Telemetry } from './telemetry'
const constraints = (side, quality, fps) => ({
  facingMode: { ideal: side },
  width: { ideal: Math.round((quality * 16) / 9) },
  height: { ideal: quality },
  frameRate: { ideal: fps },
})

export default function CameraPage({ ticket, turn, notify }) {
  const quick = location.hostname.endsWith('.trycloudflare.com')
  const [fps, setFps] = useState(30)
  const valid = /^\d{8}$/.test(ticket) || /^[\w-]{43}$/.test(ticket)
  const [state, setState] = useState({ phase: 'idle' })
  const [side, setSide] = useState('environment')
  const [mic, setMic] = useState(false)
  const [inputs, setInputs] = useState([])
  const [input, setInput] = useState('')
  useEffect(() => {
    if (!mic || !navigator.mediaDevices?.enumerateDevices) return
    navigator.mediaDevices
      .enumerateDevices()
      .then((list) =>
        setInputs(
          list.filter(
            (device) => device.kind === 'audioinput' && device.deviceId && device.deviceId !== 'default',
          ),
        ),
      )
      .catch(() => {})
  }, [mic])
  const [muted, setMuted] = useState(false)
  const [quality, setQuality] = useState(720)
  const [stream, setStream] = useState(null)
  const [flipping, setFlipping] = useState(false)
  const video = useRef()
  const link = useRef()
  const request = useRef(0)

  function stop() {
    request.current++
    link.current?.close()
    setStream(null)
    setState({ phase: 'ended', error: 'Camera stopped. Scan a new code to start again.' })
  }
  useEffect(() => {
    window.addEventListener('pagehide', stop)
    return () => {
      window.removeEventListener('pagehide', stop)
      link.current?.close()
    }
  }, [])
  useEffect(() => {
    if (stream) video.current.srcObject = stream
  }, [stream])
  async function start() {
    if (!navigator.mediaDevices?.getUserMedia) {
      return setState({
        phase: 'idle',
        error: 'Camera access needs HTTPS. Open the secure link in Safari or Chrome.',
      })
    }
    const current = ++request.current
    setState({ phase: 'permission' })
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        video: constraints(side, quality, fps),
        audio: mic && input ? { deviceId: { exact: input } } : mic,
      })
      if (current !== request.current) return media.getTracks().forEach((t) => t.stop())
      setStream(media)
      media.getVideoTracks()[0].onended = stop
      link.current = new Link({
        stream: media,
        ticket,
        turn,
        update: (patch) => setState((old) => ({ ...old, ...patch })),
        onStop: () => setStream(null),
      })
    } catch (err) {
      if (current === request.current)
        setState({
          phase: 'idle',
          error:
            err.name === 'NotAllowedError'
              ? 'Permission denied. Allow camera access in site settings, then retry.'
              : 'No available camera. Close other camera apps or try disabling the microphone.',
        })
    }
  }
  async function flip() {
    const current = request.current
    const next = side === 'user' ? 'environment' : 'user'
    const old = stream.getVideoTracks()[0]
    let track
    setFlipping(true)
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        video: { ...constraints(next, quality, fps), facingMode: { exact: next } },
        audio: false,
      })
      track = media.getVideoTracks()[0]
      if (current !== request.current || link.current.done) return track.stop()
      track.enabled = old.enabled
      await link.current.replaceVideo(track)
      if (link.current.done) return track.stop()
      old.onended = null
      old.stop()
      stream.removeTrack(old)
      stream.addTrack(track)
      track.onended = stop
      setSide(next)
      video.current.srcObject = stream
    } catch {
      track?.stop()
      notify('Could not switch cameras. Try choosing the other camera before pairing.')
    } finally {
      setFlipping(false)
    }
  }
  function toggleMic() {
    stream.getAudioTracks().forEach((track) => {
      track.enabled = muted
    })
    setMuted(!muted)
  }
  const live = state.phase === 'live'
  return (
    <main className="phone">
      {stream ? (
        <>
          <section className="monitor phone-preview">
            <video
              ref={video}
              autoPlay
              muted
              playsInline
              style={{ transform: side === 'user' ? 'scaleX(-1)' : '' }}
            />
            <span className={'badge ' + (live ? 'live' : '')}>
              <i />
              {live ? 'Live' : 'Connecting…'}
            </span>
          </section>
          <p>
            {state.challenge
              ? 'Confirm ' + state.challenge + ' on your computer'
              : live
                ? 'Connected to ' + (state.studio || 'LensSync Studio')
                : state.attempt
                  ? 'Waking the server. This can take a minute.'
                  : 'Connecting to your studio…'}
          </p>
          <div className="group">
            <button className="icon" disabled={!mic} aria-label="Toggle microphone" onClick={toggleMic}>
              {mic && !muted ? <Mic /> : <MicOff />}
            </button>
            <button className="primary stop" onClick={stop}>
              <CameraOff />
              Stop camera
            </button>
            <button className="icon" disabled={flipping} aria-label="Switch camera" onClick={flip}>
              <SwitchCamera />
            </button>
          </div>
          <Telemetry {...{ stream, link, video, quality, setQuality, side, fps, notify, flip, flipping }} />
        </>
      ) : (
        <section className="card stack">
          <div className="bubble">
            <Camera size={34} />
          </div>
          <h1>Phone camera</h1>
          {state.error && <p role="alert">{state.error}</p>}
          {!valid ? (
            <p>Scan a new QR code from the LensSync studio on your computer.</p>
          ) : state.phase === 'idle' ? (
            <>
              <p>Only pair with your own computer. That device can view and record your stream.</p>
              {quick && (
                <button className="primary" onClick={start}>
                  <Video />
                  Start camera
                </button>
              )}
              <label>
                Camera
                <select value={side} onChange={(e) => setSide(e.target.value)}>
                  <option value="environment">Rear camera</option>
                  <option value="user">Front camera</option>
                </select>
              </label>
              <label>
                Preferred resolution
                <select value={quality} onChange={(e) => setQuality(+e.target.value)}>
                  <option value="480">480p</option>
                  <option value="720">720p HD</option>
                  <option value="1080">1080p Full HD</option>
                  <option value="2160">4K if supported</option>
                </select>
              </label>
              <label>
                Preferred frame rate
                <select value={fps} onChange={(e) => setFps(+e.target.value)}>
                  <option value="30">30 fps</option>
                  <option value="60">60 fps</option>
                </select>
              </label>
              <label className="row">
                Share microphone
                <input type="checkbox" checked={mic} onChange={(e) => setMic(e.target.checked)} />
              </label>
              {mic && inputs.length > 0 && (
                <label>
                  Microphone
                  <select value={input} onChange={(e) => setInput(e.target.value)}>
                    <option value="">System default</option>
                    {inputs.map((d, i) => (
                      <option key={d.deviceId} value={d.deviceId}>
                        {d.label || 'Microphone ' + (i + 1)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {!quick && (
                <button className="primary" onClick={start}>
                  <Video />
                  Start camera
                </button>
              )}
            </>
          ) : state.phase === 'permission' ? (
            <>
              <p>Allow access in the browser prompt.</p>
              <button className="secondary" onClick={stop}>
                Cancel
              </button>
            </>
          ) : null}
          {quick ? (
            <small>Scan a fresh code on your PC to pair again.</small>
          ) : (
            <a href="/camera">Back to pairing</a>
          )}
          <small>
            <ShieldCheck size={16} />
            Encrypted WebRTC video
          </small>
        </section>
      )}
    </main>
  )
}
