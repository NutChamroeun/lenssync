import { SlidersHorizontal } from 'lucide-react'
const presets = {
  Natural: [100, 100, 100],
  Document: [110, 135, 0],
  Whiteboard: [120, 160, 110],
  'Low light': [135, 105, 92],
}
export function imageFilter([brightness, contrast, saturation]) {
  return brightness === 100 && contrast === 100 && saturation === 100
    ? 'none'
    : 'brightness(' + brightness + '%) contrast(' + contrast + '%) saturate(' + saturation + '%)'
}
export function Adjustments({ values, change, expanded = false }) {
  return (
    <details className="metrics card" open={expanded || undefined}>
      <summary>
        <SlidersHorizontal size={17} />
        Image adjustments
        <span>
          {Object.keys(presets).find((k) => presets[k].every((n, i) => n === values[i])) || 'Custom'}
        </span>
      </summary>
      <div className="utilities">
        {Object.entries(presets).map(([name, v]) => (
          <button className="secondary" key={name} onClick={() => change(v)}>
            {name}
          </button>
        ))}
      </div>
      <div className="mix-options">
        {['Brightness', 'Contrast', 'Saturation'].map((label, i) => (
          <label key={label}>
            {label} · {values[i]}%
            <input
              min={i === 2 ? 0 : 40}
              max="200"
              type="range"
              value={values[i]}
              onChange={(e) => change(values.map((n, j) => (i === j ? +e.target.value : n)))}
            />
          </label>
        ))}
      </div>
      <p>
        Preview, virtual camera output and supported snapshots use these settings. Recordings and picture in
        picture use the original feed.
      </p>
    </details>
  )
}
