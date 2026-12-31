import { useState, useEffect } from 'react'
import { Activity, Download } from 'lucide-react'
const fixed = (n, d = 0, unit = '') => (Number.isFinite(n) ? n.toFixed(d) + unit : '—')
const fields = [
  ['bitrate', 'Video', (x) => fixed(x / 1000, 2, ' Mbps')],
  ['fps', 'Frame rate', (x) => fixed(x, 0, ' fps')],
  ['rtt', 'Round trip', (x) => fixed(x, 0, ' ms')],
  ['loss', 'Packet loss', (x) => fixed(x * 100, 2, '%')],
]
export default function Performance({ stats }) {
  const [history, setHistory] = useState([])
  useEffect(() => {
    if (!stats) return
    const { fps, bitrate, loss, rtt, audioRate, jitter, decoded, dropped, codec, path, width, height } =
      stats
    setHistory((rows) => [
      ...rows.slice(-59),
      {
        time: new Date().toISOString(),
        fps,
        bitrate,
        loss,
        rtt,
        audioRate,
        jitter,
        decoded,
        dropped,
        codec,
        path,
        width,
        height,
      },
    ])
  }, [stats])
  const last = history.at(-1) || {}
  function save() {
    const a = document.createElement('a')
    a.href = URL.createObjectURL(
      new Blob(
        [
          JSON.stringify(
            {
              units: { bitrate: 'kbps', audioRate: 'kbps', rtt: 'ms', jitter: 'ms', loss: 'fraction' },
              samples: history,
            },
            null,
            2,
          ),
        ],
        { type: 'application/json' },
      ),
    )
    a.download = 'LensSync-stats.json'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  }
  return (
    <details className="metrics card">
      <summary>
        <Activity size={17} />
        Connection details{' '}
        <span>
          {last.path} {last.codec}
        </span>
      </summary>
      <section>
        {fields.map(([key, name, format]) => {
          const max = Math.max(1, ...history.map((row) => row[key] || 0))
          return (
            <div key={key}>
              <small>{name}</small>
              <b>{format(last[key])}</b>
              <svg viewBox="0 0 180 34" aria-hidden="true" preserveAspectRatio="none">
                {history.map(
                  (row, i) =>
                    Number.isFinite(row[key]) && (
                      <rect
                        key={i}
                        x={180 - 3 * (history.length - i)}
                        width="2"
                        y={32 - (30 * row[key]) / max}
                        height={2 + (30 * row[key]) / max}
                        rx="1"
                      />
                    ),
                )}
              </svg>
            </div>
          )
        })}
      </section>
      <p>
        Audio {fixed(last.audioRate, 0, ' kbps')} · Jitter {fixed(last.jitter, 1, ' ms')} · Decoded{' '}
        {last.decoded ?? '—'} · Dropped {last.dropped ?? '—'}
      </p>
      <div className="row">
        <small>Last 60 samples · Missing values appear as —</small>
        <button className="text-button" disabled={!history.length} onClick={save}>
          <Download size={16} />
          Export JSON
        </button>
      </div>
    </details>
  )
}
