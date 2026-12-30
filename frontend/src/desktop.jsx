import { useEffect, useRef, useState } from 'react'
import { Video, Mic, MicOff, SwitchCamera, Zap, Focus } from 'lucide-react'
import worklet from './pcm-worklet.js?url&no-inline'

export const desktop = window.chrome?.webview && window.lensSync
const host = desktop && window.chrome.webview
export const post = (type, data) => host?.postMessage({ type, data })

export function cameraInfo(value) {
  const number = (v, min, max) => (Number.isFinite(v) && v >= min && v <= max ? v : undefined)
  const zoom = value.zoom
  const checked = zoom && number(zoom.min, 0, 100) != null && number(zoom.max, zoom.min, 100) != null
  return {
    remote: value.remote === true,
    paused: value.paused === true,
    muted: value.muted === true,
    torch: value.torch === true,
    light: value.light === true,
    focus: value.focus === true,
    rotation: [0, 90, 180, 270].includes(value.rotation) ? value.rotation : 0,
    battery: number(value.battery, 0, 100),
    quality: number(value.quality, 480, 2160),
    fps: number(value.fps, 30, 60),
    zoom: checked ? { min: zoom.min, max: zoom.max, step: number(zoom.step, 0.001, 100) || 0.1 } : null,
    level: number(value.level, 0, 100),
  }
}

export function RemoteControls({ phone, send }) {
  if (!phone?.remote)
    return (
      <small>
        Allow studio camera controls on your phone before starting to adjust its lens and format.
      </small>
    )
  return (
    <div className="remote-controls stack">
      <div className="group">
        <button className="secondary" onClick={() => send('flip')}>
          <SwitchCamera />
          Switch lens
        </button>
        {phone.torch && (
          <button
            className="icon"
            title="Flashlight"
            aria-pressed={phone.light}
            onClick={() => send('torch')}
          >
            <Zap />
          </button>
        )}
        {phone.focus && (
          <button className="icon" title="Autofocus" onClick={() => send('focus')}>
            <Focus />
          </button>
        )}
      </div>
      {phone.zoom && (
        <label>
          Zoom
          <input
            type="range"
            {...phone.zoom}
            value={phone.level ?? 1}
            onChange={(e) => send('zoom', +e.target.value)}
          />
        </label>
      )}
      <div className="formats">
        <label>
          Resolution
          <select value={phone.quality} onChange={(e) => send('quality', +e.target.value)}>
            {[480, 720, 1080, 2160].map((q) => (
              <option key={q} value={q}>
                {q === 2160 ? '4K' : q + 'p'}
              </option>
            ))}
          </select>
        </label>
        <label>
          Frame rate
          <select value={phone.fps} onChange={(e) => send('fps', +e.target.value)}>
            {[30, 60].map((f) => (
              <option key={f} value={f}>
                {f} FPS
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  )
}

// Read the receiver track directly. A hidden or minimized preview must not
// prevent frame delivery. Drop frames while the host owns the shared buffer.
export async function pumpFrames(track, buffer, transform, ready, signal) {
  const reader = new MediaStreamTrackProcessor({ track }).readable.getReader()
  signal.addEventListener('abort', () => reader.cancel().catch(() => {}), { once: true })
  const canvas = new OffscreenCanvas(1280, 720)
  const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true })
  const bytes = new Uint8Array(buffer)
  let previous = -Infinity
  while (!signal.aborted) {
    const { done, value: frame } = await reader.read()
    if (done) return
    try {
      if (
        signal.aborted ||
        !ready.current ||
        (frame.timestamp >= previous && frame.timestamp - previous < 31000)
      )
        continue
      previous = frame.timestamp
      const { rotation, mirror } = transform.current
      const turn = rotation % 180 !== 0
      const scale = Math.min(
        (turn ? 720 : 1280) / frame.displayWidth,
        (turn ? 1280 : 720) / frame.displayHeight,
      )
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.fillStyle = 'black'
      ctx.fillRect(0, 0, 1280, 720)
      ctx.translate(640, 360)
      ctx.scale(mirror ? -1 : 1, 1)
      ctx.rotate((rotation * Math.PI) / 180)
      ctx.scale(scale, scale)
      ctx.drawImage(frame, -frame.displayWidth / 2, -frame.displayHeight / 2)
      bytes.set(ctx.getImageData(0, 0, 1280, 720).data)
      ready.current = false
      post('frame')
    } finally {
      frame.close()
    }
  }
}

export function Outputs({ stream, mirror, rotation, notify }) {
  const [devices, setDevices] = useState([])
  const [selected, select] = useState('')
  const [camera, setCamera] = useState(null)
  const [mode, setMode] = useState('meet')
  const [status, setStatus] = useState('')
  const lastFrame = useRef(0)
  const [mic, setMic] = useState(false)
  const audio = useRef()
  const ready = useRef(true)
  const transform = useRef()
  transform.current = { mirror, rotation }
  useEffect(() => {
    function receive({ data }) {
      switch (data.type) {
        case 'devices':
          setDevices(data.devices)
          break
        case 'ack':
          lastFrame.current = performance.now()
          setStatus(data.reading ? 'reading' : 'ready')
          ready.current = true
          break
        case 'cameraOff':
          setCamera(null)
          break
        case 'micOff':
          setMic(false)
          audio.current?.close()
          audio.current = null
          break
        case 'error':
          notify(data.message)
          break
      }
    }
    function shared(event) {
      const buffer = event.getBuffer()
      ready.current = true
      lastFrame.current = performance.now()
      setStatus('starting')
      setCamera(buffer)
    }
    host.addEventListener('message', receive)
    host.addEventListener('sharedbufferreceived', shared)
    post('devices')
    return () => {
      host.removeEventListener('message', receive)
      host.removeEventListener('sharedbufferreceived', shared)
      audio.current?.close()
      audio.current = null
      post('stop')
    }
  }, [])
  useEffect(() => {
    if (!camera) return
    const timer = setInterval(() => {
      if (performance.now() - lastFrame.current > 1500) setStatus('stalled')
    }, 500)
    const abort = new AbortController()
    pumpFrames(stream.getVideoTracks()[0], camera, transform, ready, abort.signal).catch(() => {
      if (!abort.signal.aborted) {
        notify('Frame transfer failed. Update WebView2 and retry.')
        post('cameraOff')
      }
    })
    return () => {
      clearInterval(timer)
      abort.abort()
    }
  }, [camera, stream])
  useEffect(() => {
    if (camera) return () => host.releaseBuffer(camera)
  }, [camera])
  async function microphone() {
    if (audio.current) return post('micOff')
    const ctx = new AudioContext({ sampleRate: 48000, latencyHint: 'interactive' })
    audio.current = ctx
    try {
      await ctx.resume()
      await ctx.audioWorklet.addModule(worklet)
      if (audio.current !== ctx) return
      const node = new AudioWorkletNode(ctx, 'lenssync-mic', { numberOfOutputs: 0 })
      node.port.onmessage = ({ data }) => {
        if (audio.current === ctx) post('pcm', btoa(String.fromCharCode(...new Uint8Array(data))))
      }
      post('micOn', selected)
      ctx.createMediaStreamSource(stream).connect(node)
      setMic(true)
    } catch {
      notify('Audio capture failed. Check WebView2 and microphone permissions.')
      post('micOff')
    }
  }
  return (
    <div className="outputs card">
      <div className="stack">
        <b>LensSync Virtual Camera</b>
        <select
          aria-label="Virtual camera output"
          value={mode}
          disabled={!!camera}
          onChange={(e) => setMode(e.target.value)}
        >
          <option value="meet">Google Meet / Zoom · DirectShow</option>
          <option value="windows">Windows · Media Foundation</option>
        </select>
        <small role="status">
          {!camera
            ? 'Preview only. Start the camera to share this video with other apps.'
            : status === 'stalled'
              ? 'No new frames. Check that your phone is unlocked and streaming.'
              : status === 'starting'
                ? 'Waiting for phone video…'
                : status === 'reading'
                  ? 'An app is receiving video · 720p'
                  : mode === 'meet'
                    ? 'In Meet or Zoom, select LensSync Virtual Camera (Meet).'
                    : 'In your video app, select LensSync Virtual Camera.'}
        </small>
        <button
          className={camera ? 'secondary danger' : 'primary'}
          onClick={() => post(camera ? 'cameraOff' : 'cameraOn', mode)}
        >
          <Video />
          {camera ? 'Stop virtual camera' : 'Start virtual camera'}
        </button>
      </div>
      <div className="stack">
        <b>LensSync Virtual Microphone</b>
        <select
          aria-label="Virtual audio cable"
          disabled={mic}
          value={selected}
          onFocus={() => post('devices')}
          onChange={(e) => select(e.target.value)}
        >
          <option value="">
            {devices.length ? 'Choose a virtual cable' : 'Install a supported virtual cable'}
          </option>
          {devices.map((d) => (
            <option value={d.id} key={d.id}>
              {d.name}
            </option>
          ))}
        </select>
        <button
          className="secondary"
          disabled={!mic && (!selected || !stream.getAudioTracks().length)}
          onClick={microphone}
        >
          {mic ? <MicOff /> : <Mic />}
          {mic ? 'Disable microphone' : 'Enable microphone'}
        </button>
      </div>
    </div>
  )
}
