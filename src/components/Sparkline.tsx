interface Props {
  values: (number | null)[]
  /** One label per value, used in the hover text. */
  labels: string[]
  format: (v: number) => string
  /** Lower edge of the scale is the smaller of this and the data minimum, so dips always show. */
  floor: number
  ceil: number
  width?: number
  height?: number
}

/** Tiny inline trend line. Gaps (null) break the line; the last point is marked. */
export function Sparkline({ values, labels, format, floor, ceil, width = 96, height = 22 }: Props) {
  const real = values.filter((v): v is number => v != null)
  if (real.length < 2) return <span className="text-faint">—</span>
  const lo = Math.min(floor, ...real)
  const hi = Math.max(ceil, ...real)
  const pad = 3
  const x = (i: number) => pad + (i * (width - 2 * pad)) / (values.length - 1)
  const y = (v: number) => pad + ((hi - v) * (height - 2 * pad)) / (hi - lo || 1)
  let d = ''
  let pen = false
  values.forEach((v, i) => {
    if (v == null) {
      pen = false
      return
    }
    d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)} `
    pen = true
  })
  const lastIdx = values.length - 1 - [...values].reverse().findIndex((v) => v != null)
  const lastVal = values[lastIdx] as number
  const label = `Trend, ${labels[values.findIndex((v) => v != null)]} ${format(real[0])} to ${labels[lastIdx]} ${format(lastVal)}`
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} className="block overflow-visible">
      <title>{values.map((v, i) => `${labels[i]}: ${v == null ? '—' : format(v)}`).join('\n')}</title>
      <path d={d} fill="none" stroke="var(--c-primary)" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(lastIdx)} cy={y(lastVal)} r="2.2" fill="var(--c-primary)" />
    </svg>
  )
}
