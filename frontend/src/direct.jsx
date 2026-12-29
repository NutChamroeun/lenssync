import React, { useState } from 'react'

const defaults = { angle: 0, brightness: 100, contrast: 100, zoom: 1, fps: 30, fit: 'contain', scanner: '' }
export function preferences() {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem('lenssync-output')) }
  } catch {
    return defaults
  }
}

export function DeviceSettings({ save, close }) {
  const [value, set] = useState(preferences)
  const [cameras, list] = useState([])
  const [error, warn] = useState('')
  const change = (key, v) => set((old) => ({ ...old, [key]: v }))
  async function discover() {
    let camera
    try {
      camera = await navigator.mediaDevices.getUserMedia({ video: true })
      list((await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput'))
    } catch {
      warn('Allow camera access in Windows to list QR scanners.')
    } finally {
      camera?.getTracks().forEach((t) => t.stop())
    }
  }
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault()
        localStorage.setItem('lenssync-output', JSON.stringify(value))
        save(value)
        close()
      }}
    >
      <b>Virtual camera · 1280 × 720</b>
      <div className="row">
        <label>
          Rotation
          <select value={value.angle} onChange={(e) => change('angle', +e.target.value)}>
            {[0, 90, 180, 270].map((a) => (
              <option key={a} value={a}>
                {a}°
              </option>
            ))}
          </select>
        </label>
        <label>
          Frame limit
          <select value={value.fps} onChange={(e) => change('fps', +e.target.value)}>
            {[15, 30].map((f) => (
              <option key={f} value={f}>
                {f} fps
              </option>
            ))}
          </select>
        </label>
        <label>
          Framing
          <select value={value.fit} onChange={(e) => change('fit', e.target.value)}>
            <option value="contain">Fit</option>
            <option value="cover">Fill</option>
          </select>
        </label>
      </div>
      {['zoom', 'brightness', 'contrast'].map((key) => (
        <label key={key}>
          {key[0].toUpperCase() + key.slice(1)} · {value[key]}
          {key === 'zoom' ? '×' : '%'}
          <input
            type="range"
            min={key === 'zoom' ? 1 : 50}
            max={key === 'zoom' ? 3 : 150}
            step={key === 'zoom' ? 0.1 : 1}
            value={value[key]}
            onChange={(e) => change(key, +e.target.value)}
          />
        </label>
      ))}
      <small>Applies to preview and virtual camera. Recordings use the original stream.</small>
      <button type="button" className="secondary" onClick={discover}>
        Find PC cameras for scanning
      </button>
      {error && <p role="alert">{error}</p>}
      {!!cameras.length && (
        <select
          aria-label="QR scanner camera"
          value={value.scanner}
          onChange={(e) => change('scanner', e.target.value)}
        >
          <option value="">System default</option>
          {cameras.map((d) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.label}
            </option>
          ))}
        </select>
      )}
      <div className="row">
        <button type="button" className="secondary" onClick={() => set(defaults)}>
          Reset
        </button>
        <button className="primary">Save settings</button>
      </div>
    </form>
  )
}
export function phoneInvite(raw) {
  const match = /^LSP1\|([0-9.]+)\|[a-f0-9]{64}$/.exec(raw)
  if (!match) return null
  const octets = match[1].split('.')
  if (octets.length !== 4 || octets.some((s) => String(+s) !== s || +s > 255)) return null
  const [a, b] = octets.map(Number)
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ? raw : null
}
