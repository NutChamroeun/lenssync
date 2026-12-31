import { useEffect, useState } from 'react'

export function constraints(side, quality, fps, low) {
  const height = low ? 480 : quality
  const rate = low ? 15 : fps
  return {
    ...(['user', 'environment'].includes(side)
      ? { facingMode: { ideal: side } }
      : { deviceId: { exact: side } }),
    width: { ideal: Math.round((height * 16) / 9) },
    height: { ideal: height },
    frameRate: { ideal: rate, max: rate },
  }
}

export function useAwake(active) {
  useEffect(() => {
    if (!active) return
    let lock,
      gone = false
    async function acquire() {
      if (document.hidden || (lock && !lock.released)) return
      try {
        lock = await navigator.wakeLock?.request('screen')
        if (gone) await lock?.release()
      } catch {
        /* Battery saver or OS policies can deny wake locks. */
      }
    }
    acquire()
    document.addEventListener('visibilitychange', acquire)
    return () => {
      gone = true
      document.removeEventListener('visibilitychange', acquire)
      lock?.release()
    }
  }, [active])
}

export function useDevices() {
  const [devices, setDevices] = useState([])
  useEffect(() => {
    let gone = false
    const media = navigator.mediaDevices
    const refresh = () =>
      media
        ?.enumerateDevices?.()
        .then((list) => {
          if (!gone) setDevices(list.filter((d) => d.deviceId && d.label))
        })
        .catch(() => {})
    refresh()
    media?.addEventListener?.('devicechange', refresh)
    return () => {
      gone = true
      media?.removeEventListener?.('devicechange', refresh)
    }
  }, [])
  return devices
}

const samples = new WeakMap()

export function summarize(report, sending, previous = new Map()) {
  let rtt, fps, width, height, loss, audio, bitrate, audioRate, jitter, dropped, decoded, codec, path
  const active = [...report.values()].find(
    (row) => row.type === 'transport' && row.selectedCandidatePairId,
  )
  for (const row of report.values()) {
    if (
      row.type === 'candidate-pair' &&
      row.state === 'succeeded' &&
      (active ? active.selectedCandidatePairId === row.id : row.nominated)
    ) {
      if (row.currentRoundTripTime != null) rtt = Math.round(row.currentRoundTripTime * 1000)
      const types = [row.localCandidateId, row.remoteCandidateId].map(
        (id) => report.get(id)?.candidateType,
      )
      if (types.includes('relay')) path = 'TURN relay'
      else if (types.every(Boolean)) path = 'Direct'
    }
    if (row.type === 'remote-inbound-rtp' && row.kind === 'video') loss = row.fractionLost
    if (row.type !== (sending ? 'outbound-rtp' : 'inbound-rtp')) continue
    const old = previous.get(row.id)
    const bytes = sending ? 'bytesSent' : 'bytesReceived'
    const delta = row[bytes] - old?.[bytes]
    const elapsed = row.timestamp - old?.timestamp
    const rate = elapsed > 0 && delta >= 0 ? (delta * 8) / elapsed : undefined
    if (row.kind === 'audio') {
      audio = row.audioLevel
      audioRate = rate
    }
    if (row.kind === 'video') {
      fps = row.framesPerSecond
      width = row.frameWidth
      height = row.frameHeight
      bitrate = rate
      codec = report.get(row.codecId)?.mimeType?.split('/')[1]
      dropped = row.framesDropped
      decoded = row.framesDecoded
      if (row.jitter != null) jitter = row.jitter * 1000
      const lost = Math.max(0, row.packetsLost - old?.packetsLost)
      const received = row.packetsReceived - old?.packetsReceived
      if (received >= 0 && lost + received > 0) loss = lost / (received + lost)
    }
  }
  const quality =
    rtt > 220 || loss > 0.08
      ? 'Poor'
      : rtt > 100 || loss > 0.03
        ? 'Fair'
        : rtt != null
          ? 'Good'
          : 'Measuring'
  return {
    quality,
    rtt,
    fps,
    width,
    height,
    audio,
    loss,
    bitrate,
    audioRate,
    jitter,
    dropped,
    decoded,
    codec,
    path,
  }
}

export async function measure(pc, sending) {
  const report = await pc.getStats()
  const result = summarize(report, sending, samples.get(pc))
  samples.set(pc, report)
  return result
}

export async function adapt(pc, quality, low) {
  const sender = pc.getSenders().find((s) => s.track?.kind === 'video')
  if (!sender) return
  const param = sender.getParameters()
  const encoding = param.encodings?.[0]
  if (!encoding) return
  // Allow WebRTC's congestion controller to reduce bitrate further.
  const limit = low ? 600000 : quality === 'Poor' ? 750000 : quality === 'Fair' ? 1800000 : undefined
  if (encoding.maxBitrate === limit) return
  if (limit) encoding.maxBitrate = limit
  else delete encoding.maxBitrate
  await sender.setParameters(param)
}

export function formatStats({ width, height, fps, quality, rtt } = {}) {
  return [
    width && height && width + ' × ' + height,
    fps != null && Math.round(fps) + ' FPS',
    quality,
    rtt != null && rtt + ' ms RTT',
  ]
    .filter(Boolean)
    .join('  ·  ')
}
