import { useEffect, useState, useRef } from 'react'
import { Plus, X, Camera } from 'lucide-react'
import { Link } from './link.js'
import { cameraInfo } from './desktop.jsx'

function Source({ id, turn, notify, Pairing, remove, register, locked }) {
  const [state, setState] = useState({ phase: 'starting' })
  const [stream, setStream] = useState(null)
  const conn = useRef()
  const video = useRef()
  function reset() {
    conn.current?.close()
    setState({ phase: 'starting' })
    const link = (conn.current = new Link({
      turn,
      update: (p) => setState((s) => ({ ...s, ...p })),
      onStream: setStream,
      onStop: () => setStream(null),
    }))
    link.onData = (msg) => {
      if (msg?.type === 'phone' && !link.done) setState((s) => ({ ...s, phone: cameraInfo(msg) }))
    }
    link.onOpen = () => link.signal({ type: 'studio', name: 'Studio · Camera ' + id })
  }
  useEffect(() => {
    reset()
    return () => conn.current?.close()
  }, [])
  useEffect(() => {
    const el = video.current
    el.srcObject = stream
    if (stream) register.set(id, el)
    return () => {
      register.delete(id)
      el.srcObject = null
    }
  }, [stream])
  return (
    <div className="mix-source">
      <div className="row">
        <b>Camera {id}</b>
        <button disabled={locked} title="Remove camera" onClick={remove}>
          <X size={17} />
        </button>
      </div>
      <video ref={video} hidden={!stream} autoPlay muted playsInline />
      <Pairing
        state={state}
        stream={stream}
        reset={reset}
        notify={notify}
        disconnect={() => conn.current.finish('Create a new link to reconnect.', 'ended')}
        send={(key, value) => conn.current.signal({ type: 'control', key, value })}
        confirmCode={(allow) => conn.current.send({ type: 'confirm', allow, match: state.match })}
      />
    </div>
  )
}

function draw(ctx, el, x, y, w, h) {
  ctx.fillStyle = '#060911'
  ctx.fillRect(x, y, w, h)
  if (!el?.videoWidth || el.readyState < 2) return
  const k = Math.min(w / el.videoWidth, h / el.videoHeight)
  const width = el.videoWidth * k,
    height = el.videoHeight * k
  ctx.drawImage(el, x + (w - width) / 2, y + (h - height) / 2, width, height)
}

export default function Mixer({ turn, notify, Pairing, video, caps }) {
  const [ids, setIds] = useState([])
  const seq = useRef(1)
  const [layout, setLayout] = useState('Grid')
  const [main, setMain] = useState(1)
  const [audio, setAudio] = useState(0)
  const canvas = useRef()
  const sources = useRef(new Map())
  const [out, setOut] = useState(null)
  const [mixing, setMixing] = useState(false)
  const open = ids.length > 0
  const view = useRef()
  view.current = { main, layout }
  useEffect(() => {
    if (!open) return
    const el = canvas.current,
      ctx = el.getContext('2d', { alpha: false })
    const frames = el.captureStream?.(30)
    setOut(frames)
    const timer = setInterval(() => {
      const { main, layout } = view.current
      const map = new Map([[1, video.current], ...sources.current])
      const list = [main, ...[1, ...ids].filter((n) => n !== main)].map((n) => map.get(n))
      ctx.fillStyle = '#060911'
      ctx.fillRect(0, 0, 1280, 720)
      if (layout === 'Grid') {
        const cols = Math.ceil(Math.sqrt(list.length)),
          rows = Math.ceil(list.length / cols)
        const w = 1280 / cols,
          h = 720 / rows
        list.forEach((v, i) => draw(ctx, v, (i % cols) * w, Math.floor(i / cols) * h, w, h))
      } else {
        draw(ctx, list[0], 0, 0, 1280, 720)
        if (layout === 'Inset') {
          const h = Math.min(180, 680 / (list.length - 1))
          list.slice(1).forEach((v, i) => draw(ctx, v, 1260 - (h * 16) / 9, 20 + i * h, (h * 16) / 9, h))
        }
      }
    }, 1000 / 30)
    return () => {
      clearInterval(timer)
      frames?.getTracks().forEach((t) => t.stop())
    }
  }, [open, ids, video])
  // Read the selected layout on each frame without replacing the recording track.
  useEffect(() => {
    if (!caps.recording) setMixing(false)
  }, [caps.recording])
  function record() {
    const mic = audio === 1 ? video.current : sources.current.get(audio)
    const tracks = mic?.srcObject?.getAudioTracks() || []
    if (audio && !tracks.length) return notify('Choose a camera sharing audio or select Silent.')
    setMixing(true)
    caps.record(new MediaStream([...out.getVideoTracks(), ...tracks]))
  }
  const choices = [1, ...ids].map((id) => (
    <option key={id} value={id}>
      Camera {id}
    </option>
  ))
  return (
    <section className="mix card">
      <div className="row">
        <b>Multi-camera studio</b>
        <button
          className="text-button"
          disabled={mixing && caps.recording}
          onClick={() => {
            const id = ++seq.current
            setIds((old) => [...old, id])
          }}
        >
          <Plus size={16} />
          Add camera
        </button>
      </div>
      {open && (
        <>
          <canvas width="1280" height="720" ref={canvas} />
          <div className="mix-options">
            <label>
              Layout
              <select value={layout} onChange={(e) => setLayout(e.target.value)}>
                {['Grid', 'Inset', 'Solo'].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            </label>
            <label>
              Main
              <select value={main} onChange={(e) => setMain(+e.target.value)}>
                {choices}
              </select>
            </label>
            <label>
              Sound
              <select
                disabled={caps.recording}
                value={audio}
                onChange={(e) => setAudio(+e.target.value)}
              >
                <option value="0">Silent</option>
                {choices}
              </select>
            </label>
            <button
              className="secondary"
              onClick={() => canvas.current.toBlob((blob) => caps.save(blob, 'Snapshot'))}
            >
              <Camera size={17} />
              Snapshot mix
            </button>
            {out && (
              <button
                className="primary"
                disabled={caps.recording && !mixing}
                onClick={caps.recording ? caps.stop : record}
              >
                {mixing && caps.recording ? 'Stop mix' : 'Record mix'}
              </button>
            )}
          </div>
          <small>
            Camera 1 is the main studio feed. Mixes use raw frames at 720p. Keep this tab visible while
            recording.
          </small>
          <div className="mix-sources">
            {ids.map((id) => (
              <Source
                key={id}
                {...{ id, turn, notify, Pairing }}
                register={sources.current}
                locked={mixing && caps.recording}
                remove={() => {
                  if (main === id) setMain(1)
                  if (audio === id) setAudio(1)
                  setIds((list) => list.filter((n) => n !== id))
                }}
              />
            ))}
          </div>
        </>
      )}
    </section>
  )
}
