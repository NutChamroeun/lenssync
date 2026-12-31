import { useEffect, useRef, useState } from 'react'
import { Video, Mic, MicOff, SwitchCamera, Zap, Focus } from 'lucide-react'
import { frameCadence } from './frameCadence.js'
import worklet from './pcm-worklet.js?url&no-inline'

export const desktop = window.chrome?.webview && window.lensSync
const host = desktop && window.chrome.webview
export const post = (type, data) => host?.postMessage({ type, data })

export function cameraInfo(value) {
  const number = (v, min, max) => (Number.isFinite(v) && v >= min && v <= max ? v : undefined)
  const zoom = value.zoom
  const checked = zoom && number(zoom.min, 0, 100) != null && number(zoom.max, zoom.min, 100) != null
  return {
    remote: value.remote === true && !value.low,
    low: value.low === true,
    paused: value.paused === true,
    muted: value.muted === true,
    torch: value.torch === true,
    light: value.light === true,
    focus: value.focus === true,
    rotation: [0, 90, 180, 270].includes(value.rotation) ? value.rotation : 0,
    battery: number(value.battery, 0, 100),
    quality: number(value.quality, 480, 2160),
    fps: number(value.fps, 15, 120),
    zoom: checked ? { min: zoom.min, max: zoom.max, step: number(zoom.step, 0.001, 100) || 0.1 } : null,
    level: number(value.level, 0, 100),
  }
}

export function RemoteControls({ phone, send }) {
  if (phone?.low) return <small>Turn off low power on your phone to change formats.</small>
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
            {[480, 720, 1080, 1440, 2160].map((q) => (
              <option key={q} value={q}>
                {q === 2160 ? '4K' : q + 'p'}
              </option>
            ))}
          </select>
        </label>
        <label>
          Frame rate
          <select value={phone.fps} onChange={(e) => send('fps', +e.target.value)}>
            {[24, 30, 60, 120].map((f) => (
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
  const canPublish = frameCadence()
  while (!signal.aborted) {
    const { done, value: frame } = await reader.read()
    if (done) return
    try {
      if (signal.aborted || !ready.current || !canPublish(frame.timestamp)) continue
      const { rotation, mirror } = transform.current
      const turn = rotation % 180 !== 0
      const scale = Math.min(
        (turn ? 720 : 1280) / frame.displayWidth,
        (turn ? 1280 : 720) / frame.displayHeight,
      )
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.filter = 'none'
      ctx.fillStyle = 'black'
      ctx.fillRect(0, 0, 1280, 720)
      ctx.translate(640, 360)
      ctx.scale(mirror ? -1 : 1, 1)
      ctx.rotate((rotation * Math.PI) / 180)
      ctx.scale(scale, scale)
      ctx.filter = transform.current.filter || 'none'
      ctx.drawImage(frame, -frame.displayWidth / 2, -frame.displayHeight / 2)
      bytes.set(ctx.getImageData(0, 0, 1280, 720).data)
      ready.current = false
      post('frame')
    } finally {
      frame.close()
    }
  }
}

export function Outputs({ stream, mirror, rotation, filter, notify }) {
  const [devices, setDevices] = useState([])
  const [selected, select] = useState('')
  const [camera, setCamera] = useState(null)
  const [mic, setMic] = useState(false)
  const [bridgeFps, setBridgeFps] = useState(0)
  const acknowledged = useRef(0)
  const audio = useRef()
  const ready = useRef(true)
  const transform = useRef()
  transform.current = { mirror, rotation, filter }
  useEffect(() => {
    function receive({ data }) {
      switch (data.type) {
        case 'devices':
          setDevices(data.devices)
          break
        case 'ack':
          acknowledged.current++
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
    if (!camera) {
      setBridgeFps(0)
      return
    }
    acknowledged.current = 0
    let last = performance.now()
    const interval = setInterval(() => {
      const now = performance.now()
      setBridgeFps(Math.round(acknowledged.current * 1000 / (now - last)))
      acknowledged.current = 0
      last = now
    }, 1000)
    const abort = new AbortController()
    pumpFrames(stream.getVideoTracks()[0], camera, transform, ready, abort.signal).catch(() => {
      if (!abort.signal.aborted) {
        notify('Frame transfer failed. Update WebView2 and retry.')
        post('cameraOff')
      }
    })
    return () => {
      clearInterval(interval)
      abort.abort()
      host.releaseBuffer(camera)
    }
  }, [camera, stream])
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
        <div className="output-heading"><Video size={18} /><b>Virtual camera</b><span className={camera ? 'output-state on' : 'output-state'}>{camera ? 'ON' : 'OFF'}</span></div>
        <div className="output-readout">
          <div><small>Supported output</small><strong>720p / 60 FPS</strong></div>
          <div><small>Frames sent to PC</small><strong>{camera ? bridgeFps + ' FPS' : '—'}</strong></div>
        </div>
        <button
          className={camera ? 'secondary danger' : 'primary'}
          onClick={() => post(camera ? 'cameraOff' : 'cameraOn')}
        >
          <Video />
          {camera ? 'Stop virtual camera' : 'Start virtual camera'}
        </button>
        <small>In Google Meet, select LensSync Virtual Camera. Meet may choose 30 FPS or lower.</small>
      </div>
      <div className="stack">
        <div className="output-heading"><Mic size={18} /><b>Virtual microphone</b><span className={mic ? 'output-state on' : 'output-state'}>{mic ? 'ON' : 'OFF'}</span></div>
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
        <small>Optional audio cable; you can use your computer microphone instead.</small>
      </div>
    </div>
  )
}
