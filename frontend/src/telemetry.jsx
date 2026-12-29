import React, { useEffect, useState } from 'react'
import { clock } from './captures'

export function Telemetry({ stream, link, video, quality, setQuality, side, fps, notify, flip, flipping }) {
  const track = stream.getVideoTracks()[0]
  const caps = track.getCapabilities?.() || {}
  const [paused, pause] = useState(!track.enabled)
  const [allowed, allow] = useState(false)
  const [angle, rotate] = useState(0)
  const [saving, save] = useState(false)
  const [stats, report] = useState('')
  const [battery, level] = useState('')
  useEffect(() => {
    let lock,
      closed = false
    async function wake() {
      if (saving || document.hidden || closed) return
      try {
        const current = await navigator.wakeLock?.request('screen')
        if (closed) current?.release()
        else lock = current
      } catch {}
    }
    wake()
    document.addEventListener('visibilitychange', wake)
    return () => {
      closed = true
      lock?.release()
      document.removeEventListener('visibilitychange', wake)
    }
  }, [saving])
  useEffect(() => {
    const start = Date.now()
    let power, lastLevel
    const timer = setInterval(async () => {
      const t = stream.getVideoTracks()[0].getSettings()
      let network = ''
      try {
        const reports = await link.current?.pc?.getStats()
        reports?.forEach((r) => {
          if (r.type === 'candidate-pair' && r.nominated && r.currentRoundTripTime != null)
            network = ' · ' + Math.round(r.currentRoundTripTime * 1000) + ' ms RTT'
        })
        power ||= await navigator.getBattery?.()
        if (power) {
          const value = Math.round(power.level * 100)
          level(' · ' + value + '% battery')
          const channel = link.current?.channel
          if (channel?.readyState === 'open' && value !== lastLevel) {
            channel.send('battery:' + value)
            lastLevel = value
          }
        }
      } catch {}
      report(
        clock(Math.floor((Date.now() - start) / 1000), true) +
          ' · ' +
          t.width +
          '×' +
          t.height +
          ' · ' +
          Math.round(t.frameRate || 0) +
          ' fps' +
          network,
      )
    }, 1000)
    return () => clearInterval(timer)
  }, [stream])
  function turn() {
    const next = (angle + 90) % 360
    video.current.style.rotate = next + 'deg'
    rotate(next)
    if (link.current.channel?.readyState === 'open') link.current.channel.send('rotate:' + next)
  }
  useEffect(() => {
    const peer = link.current
    const actions = {
      rotate: turn,
      flip: () => {
        if (!flipping && track.enabled) flip()
      },
    }
    if (caps.torch) actions.light = () => apply({ advanced: [{ torch: !track.getSettings().torch }] })
    if (caps.focusMode?.includes('continuous'))
      actions.focus = () => apply({ advanced: [{ focusMode: 'continuous' }] })
    if (caps.zoom) {
      const zoom = (direction) => {
        const { min, max, step } = caps.zoom
        const value = Math.max(min, Math.min(max, track.getSettings().zoom + direction * (step || 0.1)))
        apply({ advanced: [{ zoom: value }] })
      }
      actions.closer = () => zoom(1)
      actions.wider = () => zoom(-1)
    }
    peer.control = (key) => {
      if (!allowed || peer.done || !Object.hasOwn(actions, key) || Date.now() < (peer.nextControl || 0))
        return
      peer.nextControl = Date.now() + 500
      actions[key]()
    }
    peer.announceControls = () => {
      if (peer.channel?.readyState === 'open')
        peer.channel.send('controls:' + (allowed ? Object.keys(actions).join(',') : ''))
    }
    peer.announceControls()
    return () => {
      peer.control = null
      peer.announceControls = null
    }
  }, [allowed, track, angle, flipping, quality, side])
  function apply(options) {
    return track
      .applyConstraints({ ...track.getConstraints(), ...options })
      .catch(() => notify('Setting unavailable on this camera'))
  }
  function size(height, low) {
    setQuality(height)
    apply({
      height: { ideal: height },
      width: { ideal: Math.round((height * 16) / 9) },
      frameRate: { ideal: low ? 15 : fps },
    })
  }
  return (
    <section className="live-tools">
      <p>
        {stats}
        {battery}
      </p>
      <div>
        <button
          className="secondary"
          onClick={() => {
            track.enabled = paused
            pause(!paused)
          }}
        >
          {paused ? 'Resume' : 'Pause'} video
        </button>
        <button className="secondary" onClick={turn}>
          Rotate preview
        </button>
        <button className="secondary" aria-pressed={allowed} onClick={() => allow(!allowed)}>
          {allowed ? 'Revoke studio controls' : 'Allow studio lens, zoom, rotation and light controls'}
        </button>
        {document.fullscreenEnabled && (
          <button
            className="secondary"
            onClick={() =>
              video.current
                .closest('main')
                .requestFullscreen()
                .catch(() => notify('Fullscreen unavailable'))
            }
          >
            Fullscreen
          </button>
        )}
        {caps.focusMode?.includes('continuous') && (
          <button className="secondary" onClick={() => apply({ advanced: [{ focusMode: 'continuous' }] })}>
            Autofocus
          </button>
        )}
        {caps.torch && (
          <button
            className="secondary"
            onClick={() => apply({ advanced: [{ torch: !track.getSettings().torch }] })}
          >
            Flashlight
          </button>
        )}
        {document.pictureInPictureEnabled && (
          <button
            className="secondary"
            onClick={() =>
              video.current.requestPictureInPicture().catch(() => notify('Picture in picture unavailable'))
            }
          >
            PiP
          </button>
        )}
        <select aria-label="Resolution" value={quality} onChange={(e) => size(+e.target.value, saving)}>
          {[480, 720, 1080, 2160].map((n) => (
            <option key={n} value={n}>
              {n}p
            </option>
          ))}
        </select>
        <button
          className="secondary"
          aria-pressed={saving}
          onClick={() => {
            save(!saving)
            size(saving ? 720 : 480, !saving)
          }}
        >
          Low power {saving ? 'on' : 'off'}
        </button>
      </div>
      {caps.zoom && (
        <label>
          Zoom{' '}
          <input
            type="range"
            {...caps.zoom}
            defaultValue={track.getSettings().zoom}
            onChange={(e) => apply({ advanced: [{ zoom: +e.target.value }] })}
          />
        </label>
      )}
      <p>Keep this screen unlocked. Background apps and screen locking can interrupt sharing.</p>
    </section>
  )
}
