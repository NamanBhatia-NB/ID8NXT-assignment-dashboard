interface SparklineProps {
  values: Array<number | null>;
  color: string;
  width?: number;
  height?: number;
  ariaLabel?: string;
}

export function Sparkline({
  values,
  color,
  width = 88,
  height = 26,
  ariaLabel,
}: SparklineProps) {
  const numeric = values.filter((v): v is number => v !== null && Number.isFinite(v));
  if (numeric.length < 2) {
    return <span className="text-xs text-slate-400">—</span>;
  }

  const min = Math.min(...numeric);
  const max = Math.max(...numeric);
  const range = max - min || 1;
  const padX = 2;
  const padY = 3;
  const innerW = width - padX * 2;
  const innerH = height - padY * 2;

  const segments: string[] = [];
  let currentPath: string[] = [];

  values.forEach((v, idx) => {
    if (v === null || !Number.isFinite(v)) {
      if (currentPath.length) {
        segments.push(currentPath.join(' '));
        currentPath = [];
      }
      return;
    }
    const x = padX + (values.length === 1 ? innerW / 2 : (idx / (values.length - 1)) * innerW);
    const y = padY + innerH - ((v - min) / range) * innerH;
    currentPath.push(`${currentPath.length === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
  });
  if (currentPath.length) {
    segments.push(currentPath.join(' '));
  }

  // Highlight last valid point.
  let lastX = 0;
  let lastY = 0;
  for (let i = values.length - 1; i >= 0; i -= 1) {
    const v = values[i];
    if (v !== null && Number.isFinite(v)) {
      lastX = padX + (values.length === 1 ? innerW / 2 : (i / (values.length - 1)) * innerW);
      lastY = padY + innerH - ((v - min) / range) * innerH;
      break;
    }
  }

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="overflow-visible"
      role="img"
      aria-label={ariaLabel || 'Trend sparkline'}
    >
      {segments.map((d, i) => (
        <path
          key={i}
          d={d}
          fill="none"
          stroke={color}
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}
      <circle cx={lastX} cy={lastY} r={2.3} fill={color} />
    </svg>
  );
}
