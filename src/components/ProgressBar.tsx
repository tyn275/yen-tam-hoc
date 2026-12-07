export function ProgressBar({
  value,
  max = 100,
  compact = false,
  label,
}: {
  value: number
  max?: number
  compact?: boolean
  label?: string
}) {
  const safeMax = max > 0 ? max : 100
  const percent = Math.min(100, Math.max(0, Math.round((value / safeMax) * 100)))

  return (
    <div
      className={`progress-track ${compact ? 'progress-track-compact' : ''}`}
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={safeMax}
      aria-valuenow={Math.min(safeMax, Math.max(0, value))}
    >
      <div className="progress-fill" style={{ width: `${percent}%` }} />
    </div>
  )
}
