// Track timestamps are in microseconds. Keep a 60 Hz deadline, drop excess
// frames without queuing them and reset on a discontinuity or slow input.
export function frameCadence(fps = 60) {
  const period = 1_000_000 / fps
  const tolerance = 1000
  let next = null
  let last = -Infinity
  return (timestamp) => {
    if (!Number.isFinite(timestamp)) return false
    if (timestamp < last) next = null
    last = timestamp
    if (next !== null && timestamp < next - tolerance) return false
    next = next === null || timestamp - next >= period ? timestamp + period : next + period
    return true
  }
}
