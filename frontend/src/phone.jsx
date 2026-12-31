import { useEffect, useRef, useState } from 'react'
import {
  Camera,
  Mic,
  MicOff,
  SwitchCamera,
  Video,
  ShieldCheck,
  CameraOff,
  Zap,
  Pause,
  Play,
  RotateCw,
  PictureInPicture2,
  SlidersHorizontal,
  BatteryCharging,
  Focus,
} from 'lucide-react'
import { Link } from './link.js'
import { constraints, formatStats, useAwake, useDevices } from './media.js'
import { clock } from './captures.jsx'

const formats = [480, 720, 1080, 1440, 2160]
const rates = [24, 30, 60, 120]

function Format({ quality, fps, change }) {
  return (
    <div className="formats">
      <label>
        Resolution
        <select value={quality} onChange={(e) => change(+e.target.value, fps)}>
          {formats.map((q) => (
            <option key={q} value={q}>
              {q === 2160 ? '4K' : q + 'p'}
            </option>
          ))}
        </select>
      </label>
      <label>
        Frame rate
        <select value={fps} onChange={(e) => change(quality, +e.target.value)}>
          {rates.map((f) => (
            <option key={f} value={f}>
              {f} FPS
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}

export default function CameraPage({ ticket, turn, notify, cancel, scanned }) {
  const [state, setState] = useState({ phase: 'idle' })
  const [side, setSide] = useState('environment')
  const [voice, setVoice] = useState(true)
  const [mic, setMic] = useState(false)
  const [source, setSource] = useState('')
  const [muted, setMuted] = useState(false)
  const [paused, setPaused] = useState(false)
  const [quality, setQuality] = useState(1080)
  const [fps, setFps] = useState(60)
  const [low, setLow] = useState(false)
  const [stream, setStream] = useState(null)
  const [busy, setBusy] = useState(false)
  const [options, setOptions] = useState(false)
  const [rotation, setRotation] = useState(0)
  const [battery, setBattery] = useState(null)
  const [seconds, setSeconds] = useState(0)
  const [name, setName] = useState('LensSync Studio')
  const [remote, setRemote] = useState(false)
  const [torch, setTorch] = useState(false)
  const [zoom, setZoom] = useState(1)
  const video = useRef()
  const link = useRef()
  const request = useRef(0)
  const devices = useDevices()
  const track = stream?.getVideoTracks()[0]
  const caps = track?.getCapabilities?.() || {}
  const live = state.phase === 'live'
  useAwake(!!stream)

  function release() {
    request.current++
    link.current?.close()
    setStream(null)
  }
  function stop() {
    release()
    setState({ phase: 'ended', error: 'Camera stopped. Scan a new code to start again.' })
  }
  useEffect(() => {
    window.addEventListener('pagehide', stop)
    return () => {
      window.removeEventListener('pagehide', stop)
      release()
    }
  }, [])
  useEffect(() => {
    if (!stream) return
    video.current.srcObject = stream
    let batteryInfo,
      gone = false
    const read = () => setBattery(Math.round(batteryInfo.level * 100))
    navigator
      .getBattery?.()
      .then((b) => {
        if (gone) return
        batteryInfo = b
        read()
        b.addEventListener('levelchange', read)
      })
      .catch(() => {})
    return () => {
      gone = true
      batteryInfo?.removeEventListener('levelchange', read)
    }
  }, [stream])
  const started = useRef()
  useEffect(() => {
    if (!live) return
    started.current ??= Date.now()
    const timer = setInterval(() => setSeconds(Math.floor((Date.now() - started.current) / 1000)), 500)
    return () => clearInterval(timer)
  }, [live])
  useEffect(() => {
    if (!stream) return
    const connection = link.current
    connection.low = low
    const send = () =>
      connection.signal({
        type: 'phone',
        battery,
        paused,
        muted: !mic || muted,
        rotation,
        remote: remote && !paused,
        torch: !!caps.torch,
        light: torch,
        focus: caps.focusMode?.includes('continuous'),
        zoom: caps.zoom,
        level: zoom,
        quality: low ? 480 : quality,
        fps: low ? 15 : fps,
        low,
      })
    connection.onOpen = send
    send()
    connection.onData = (msg) => {
      if (msg?.type === 'studio' && typeof msg.name === 'string') setName(msg.name.slice(0, 48))
      // No peer command can start a session, enable audio or unpause capture.
      if (!remote || paused || busy || !live || msg?.type !== 'control') return
      switch (msg.key) {
        case 'flip':
          return flip()
        case 'torch':
          if (caps.torch) return adjust('torch', !torch)
          break
        case 'focus':
          if (caps.focusMode?.includes('continuous')) return adjust('focusMode', 'continuous')
          break
        case 'zoom':
          if (
            caps.zoom &&
            Number.isFinite(msg.value) &&
            msg.value >= caps.zoom.min &&
            msg.value <= caps.zoom.max
          )
            return adjust('zoom', msg.value)
          break
        case 'quality':
          if (formats.includes(msg.value)) return change(msg.value, fps)
          break
        case 'fps':
          if (rates.includes(msg.value)) return change(quality, msg.value)
      }
    }
  }, [
    live,
    stream,
    track,
    low,
    battery,
    paused,
    muted,
    rotation,
    remote,
    torch,
    zoom,
    quality,
    fps,
    busy,
  ])

  async function start() {
    if (!navigator.mediaDevices?.getUserMedia)
      return setState({
        phase: 'idle',
        error: 'Camera access needs HTTPS. Open the secure link in Safari or Chrome.',
      })
    const current = ++request.current
    setState({ phase: 'permission' })
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        video: constraints(side, quality, fps, low),
        audio: mic && {
          ...(source ? { deviceId: { exact: source } } : {}),
          noiseSuppression: { ideal: voice },
          echoCancellation: { ideal: voice },
          autoGainControl: { ideal: voice },
        },
      })
      if (current !== request.current) return media.getTracks().forEach((t) => t.stop())
      setStream(media)
      const first = media.getVideoTracks()[0]
      setZoom(first.getSettings().zoom || 1)
      first.onended = stop
      link.current = new Link({
        stream: media,
        ticket,
        turn,
        update: (patch) => setState((old) => ({ ...old, ...patch })),
        onStop: release,
      })
    } catch (err) {
      if (current === request.current)
        setState({
          phase: 'idle',
          error:
            err.name === 'NotAllowedError'
              ? 'Permission denied. Allow camera and requested microphone access in site settings, then retry.'
              : 'No available camera. Close other camera apps or try disabling the microphone.',
        })
    }
  }
  async function flip() {
    const current = request.current
    const next = (track.getSettings().facingMode || side) === 'user' ? 'environment' : 'user'
    setBusy(true)
    let fresh
    try {
      const spec = constraints(next, quality, fps, low)
      spec.facingMode = { exact: next }
      const acquire = () => navigator.mediaDevices.getUserMedia({ video: spec, audio: false })
      let media
      try {
        media = await acquire()
      } catch (e) {
        if (e.name !== 'NotReadableError' || current !== request.current) throw e
        // Some phones release the other lens only after stopping the track.
        track.stop()
        media = await acquire()
      }
      fresh = media.getVideoTracks()[0]
      if (current !== request.current) return fresh.stop()
      fresh.enabled = !paused
      await link.current.replaceVideo(fresh)
      if (current !== request.current) return fresh.stop()
      track.onended = null
      track.stop()
      stream.removeTrack(track)
      stream.addTrack(fresh)
      fresh.onended = stop
      setTorch(false)
      setZoom(fresh.getSettings().zoom || 1)
      setSide(next)
      video.current.srcObject = stream
    } catch {
      fresh?.stop()
      if (current === request.current && track.readyState === 'ended') stop()
      notify('Could not switch cameras. Try choosing the other camera before pairing.')
    } finally {
      setBusy(false)
    }
  }
  async function change(q, f, power = low) {
    try {
      if (track) {
        const { width, height, frameRate } = constraints(side, q, f, power)
        await track.applyConstraints({ width, height, frameRate })
      }
      setQuality(q)
      setFps(f)
      setLow(power)
    } catch {
      notify('This camera cannot use those settings.')
    }
  }
  async function adjust(key, value) {
    try {
      await track.applyConstraints({ ...track.getConstraints(), advanced: [{ [key]: value }] })
      if (key === 'zoom') setZoom(track.getSettings().zoom ?? value)
      if (key === 'torch') setTorch(track.getSettings().torch ?? value)
    } catch {
      notify('Camera setting unavailable.')
    }
  }
  function toggleMic() {
    stream.getAudioTracks().forEach((t) => {
      t.enabled = muted
    })
    setMuted(!muted)
  }

  if (stream)
    return (
      <section className="broadcast">
        <video
          ref={video}
          muted
          autoPlay
          playsInline
          style={{ transform: 'rotate(' + rotation + 'deg) ' + (side === 'user' ? 'scaleX(-1)' : '') }}
        />
        <div className="telemetry">
          <div className="row">
            <span className={'badge ' + (live ? 'live' : '')}>
              <i />
              {live ? 'LIVE' : state.phase === 'reconnecting' ? 'Reconnecting' : 'Connecting'} ·{' '}
              {clock(seconds, true)}
            </span>
            {battery != null && <span>{battery}%</span>}
          </div>
          <b>{name}</b>
          <small>
            {state.attempt
              ? 'Waking the server. This can take a minute.'
              : formatStats(state.stats) || 'Connecting to your studio…'}
          </small>
        </div>
        {paused && <h2>Video paused</h2>}
        <div className="broadcast-tools stack">
          {options && (
            <div className="adjust stack">
              <Format {...{ quality, fps, change }} />
              <div className="group">
                <button
                  aria-label="Low power mode"
                  aria-pressed={low}
                  onClick={() => change(quality, fps, !low)}
                >
                  <BatteryCharging />
                  Low power
                </button>
                <button aria-label="Rotate camera" onClick={() => setRotation((rotation + 90) % 360)}>
                  <RotateCw />
                </button>
                {caps.focusMode?.includes('continuous') && (
                  <button aria-label="Autofocus" onClick={() => adjust('focusMode', 'continuous')}>
                    <Focus />
                  </button>
                )}
                {document.pictureInPictureEnabled && (
                  <button
                    aria-label="Picture in picture"
                    onClick={() =>
                      (document.pictureInPictureElement
                        ? document.exitPictureInPicture()
                        : video.current.requestPictureInPicture()
                      ).catch(() => notify('Picture in picture unavailable.'))
                    }
                  >
                    <PictureInPicture2 />
                  </button>
                )}
              </div>
              <small>
                Low power requests 480p at 15 FPS. Keep the screen unlocked and this app open.
              </small>
            </div>
          )}
          {caps.zoom && (
            <label className="zoom">
              Zoom{' '}
              <input
                type="range"
                {...caps.zoom}
                value={zoom}
                onChange={(e) => adjust('zoom', +e.target.value)}
              />
              {zoom.toFixed(1)}×
            </label>
          )}
          <div className="group">
            <button aria-label="Switch camera" disabled={busy || !live} onClick={flip}>
              <SwitchCamera />
            </button>
            <button
              aria-label="Toggle microphone"
              disabled={!mic}
              aria-pressed={mic && !muted}
              onClick={toggleMic}
            >
              {mic && !muted ? <Mic /> : <MicOff />}
            </button>
            <button
              aria-label={paused ? 'Resume video' : 'Pause video'}
              disabled={busy}
              onClick={() => {
                track.enabled = paused
                setPaused(!paused)
              }}
            >
              {paused ? <Play /> : <Pause />}
            </button>
            {caps.torch && (
              <button
                aria-label="Flashlight"
                aria-pressed={torch}
                onClick={() => adjust('torch', !torch)}
              >
                <Zap />
              </button>
            )}
            <button
              aria-label="Camera controls"
              aria-expanded={options}
              onClick={() => setOptions(!options)}
            >
              <SlidersHorizontal />
            </button>
          </div>
          <button className="primary stop" onClick={stop}>
            <CameraOff />
            Stop camera
          </button>
        </div>
      </section>
    )
  return (
    <main className="phone">
      <section className="card stack">
        <div className="bubble">
          <Camera size={34} />
        </div>
        <h1>Phone camera</h1>
        {scanned && state.phase === 'idle' && (
          <small role="status" className="recognised-code">
            QR code scanned · Camera off
          </small>
        )}
        {state.error && <p role="alert">{state.error}</p>}
        {state.phase === 'idle' && (
          <>
            <p>
              Only start for your own computer. It can view and record your stream. Locking the screen or
              switching apps may interrupt it.
            </p>
            <label>
              Camera
              <select value={side} onChange={(e) => setSide(e.target.value)}>
                <option value="environment">Rear camera</option>
                <option value="user">Front camera</option>
                {devices
                  .filter((d) => d.kind === 'videoinput')
                  .map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label}
                    </option>
                  ))}
              </select>
            </label>
            <Format {...{ quality, fps, change }} />
            <label className="row">
              Share microphone
              <input type="checkbox" checked={mic} onChange={(e) => setMic(e.target.checked)} />
            </label>
            {mic && (
              <label>
                Microphone processing
                <select
                  value={voice ? 'voice' : 'raw'}
                  onChange={(e) => setVoice(e.target.value === 'voice')}
                >
                  <option value="voice">Speech · reduce noise and echo</option>
                  <option value="raw">Original · request no processing</option>
                </select>
              </label>
            )}
            {mic && (
              <label>
                Microphone
                <select value={source} onChange={(e) => setSource(e.target.value)}>
                  <option value="">System default</option>
                  {devices
                    .filter((d) => d.kind === 'audioinput')
                    .map((d) => (
                      <option key={d.deviceId} value={d.deviceId}>
                        {d.label}
                      </option>
                    ))}
                </select>
              </label>
            )}
            <label className="row">
              Studio camera controls
              <select
                className="remote"
                value={remote ? 'on' : 'off'}
                onChange={(e) => setRemote(e.target.value === 'on')}
              >
                <option value="off">Off</option>
                <option value="on">Allow</option>
              </select>
            </label>
            {remote && (
              <small>Allows lens, flashlight, focus, zoom and format changes during this stream.</small>
            )}
            <button className="primary" onClick={start}>
              <Video />
              Start camera
            </button>
          </>
        )}
        {state.phase === 'permission' && <p>Allow access in the browser prompt.</p>}
        <button className="secondary" onClick={cancel}>
          {state.phase === 'permission' ? 'Cancel' : 'Back to pairing'}
        </button>
        <small>
          <ShieldCheck size={16} />
          Encrypted WebRTC video
        </small>
      </section>
    </main>
  )
}
