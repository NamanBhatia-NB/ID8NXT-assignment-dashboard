const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatShortDate(isoDate: string | null | undefined): string {
  if (!isoDate) return '—';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  return `${MONTHS[monthIdx] || parts[1]} ${day}`;
}

export function formatDateRange(from: string, to: string): string {
  const f = from.split('-');
  const t = to.split('-');
  if (f.length !== 3 || t.length !== 3) return `${from} – ${to}`;
  if (f[0] === t[0] && f[1] === t[1]) {
    return `${MONTHS[Number(f[1]) - 1]} ${Number(f[2])}–${Number(t[2])}, ${f[0]}`;
  }
  return `${formatShortDate(from)} – ${formatShortDate(to)}, ${t[0]}`;
}

export function formatPct(rate: number | null | undefined, digits = 2): string {
  if (rate === null || rate === undefined || !Number.isFinite(rate)) return '—';
  return `${(rate * 100).toFixed(digits)}%`;
}

export function formatMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '—';
  return `${Math.round(ms).toLocaleString('en-US')} ms`;
}

export function formatCurrency(amount: number | null | undefined, digits = 0): string {
  if (amount === null || amount === undefined || !Number.isFinite(amount)) return '—';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(amount);
}

export function formatUnitCost(costPer1k: number | null | undefined): string {
  if (costPer1k === null || costPer1k === undefined || !Number.isFinite(costPer1k)) return '—';
  return `$${costPer1k.toFixed(2)}`;
}

export function formatCompactNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  if (Math.abs(value) >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (Math.abs(value) >= 10_000) return `${(value / 1_000).toFixed(1)}k`;
  if (Math.abs(value) >= 1_000) return `${(value / 1_000).toFixed(2)}k`;
  return Math.round(value).toLocaleString('en-US');
}

export function formatSignedPct(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  const sign = value > 0 ? '+' : '';
  return `${sign}${value.toFixed(digits)}%`;
}

export function formatFlagLabel(flag: string): string {
  switch (flag) {
    case 'missing_p95':
      return 'Null p95';
    case 'negative_cost_excluded':
      return 'Neg cost excl.';
    case 'missing_cost':
      return 'Missing cost';
    case 'missing_day':
      return 'Missing day';
    default:
      return flag;
  }
}

export function shiftIsoDate(isoDate: string, daysDelta: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + daysDelta);
  return d.toISOString().slice(0, 10);
}
