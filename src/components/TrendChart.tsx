import { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  ServiceDaySeriesPoint,
  ServiceStat,
  TimeseriesPoint,
} from '../types';
import {
  formatCompactNumber,
  formatCurrency,
  formatFlagLabel,
  formatMs,
  formatPct,
  formatShortDate,
} from '../utils/format';

type MetricKey = 'errorRate' | 'p95Ms' | 'requests' | 'costUsd';

const METRIC_OPTIONS: Array<{ key: MetricKey; label: string }> = [
  { key: 'errorRate', label: 'Error rate' },
  { key: 'p95Ms', label: 'p95 latency' },
  { key: 'requests', label: 'Requests' },
  { key: 'costUsd', label: 'Daily spend' },
];

interface TrendChartProps {
  timeseries: TimeseriesPoint[];
  seriesByService: Record<string, ServiceDaySeriesPoint[]>;
  services: ServiceStat[];
  selectedService: string;
  baselineRef: {
    label: string;
    errorRate: number | null;
    p95Ms: number | null;
    onsetDate: string | null;
  } | null;
}

interface ChartRow {
  date: string;
  primary: number | null;
  overlay: number | null;
  hasDataGap: boolean;
  flags: string[];
  serviceCount: number;
  expectedServiceCount: number;
  missingServices: number;
}

export function TrendChart({
  timeseries,
  seriesByService,
  services,
  selectedService,
  baselineRef,
}: TrendChartProps) {
  const [metric, setMetric] = useState<MetricKey>('errorRate');

  // Auto-overlay the top degrading service when viewing all services for error rate / latency.
  const flaggedService = useMemo(() => {
    if (selectedService !== 'all') return null;
    return (
      services.find((s) => s.status === 'degrading') ||
      services.find((s) => s.status === 'watch') ||
      null
    );
  }, [selectedService, services]);

  const [showOverlay, setShowOverlay] = useState(true);
  const overlayActive =
    selectedService === 'all' &&
    flaggedService !== null &&
    showOverlay &&
    (metric === 'errorRate' || metric === 'p95Ms');

  const chartData: ChartRow[] = useMemo(() => {
    const overlaySeries = overlayActive && flaggedService ? seriesByService[flaggedService.service] : null;
    const overlayByDate = new Map(overlaySeries?.map((p) => [p.date, p]) || []);

    return timeseries.map((point) => {
      const ov = overlayByDate.get(point.date);
      return {
        date: point.date,
        primary: point[metric],
        overlay: ov ? ov[metric] : null,
        hasDataGap: point.hasDataGap,
        flags: point.flags,
        serviceCount: point.serviceCount,
        expectedServiceCount: point.expectedServiceCount,
        missingServices: point.missingServices,
      };
    });
  }, [timeseries, seriesByService, overlayActive, flaggedService, metric]);

  const formatValue = (val: number | null | undefined) => {
    if (val === null || val === undefined || !Number.isFinite(val)) return 'No valid reading';
    if (metric === 'errorRate') return formatPct(val, 2);
    if (metric === 'p95Ms') return formatMs(val);
    if (metric === 'requests') return Math.round(val).toLocaleString('en-US');
    return formatCurrency(val, 2);
  };

  const formatYAxis = (val: number) => {
    if (metric === 'errorRate') return `${(val * 100).toFixed(1)}%`;
    if (metric === 'p95Ms') return `${Math.round(val)}ms`;
    if (metric === 'requests') return formatCompactNumber(val);
    return `$${Math.round(val)}`;
  };

  const baselineValue =
    selectedService !== 'all' && baselineRef
      ? metric === 'errorRate'
        ? baselineRef.errorRate
        : metric === 'p95Ms'
          ? baselineRef.p95Ms
          : null
      : null;

  const onsetDate =
    selectedService !== 'all'
      ? baselineRef?.onsetDate || null
      : overlayActive
        ? flaggedService?.trend.onsetDate || null
        : null;

  const primaryLabel = selectedService === 'all' ? 'Fleet weighted' : selectedService;
  const primaryColor =
    selectedService !== 'all' && services[0]?.status === 'degrading' ? '#e11d48' : '#334155';

  const hasAnyGap = chartData.some((d) => d.hasDataGap || d.primary === null);

  return (
    <section className="card-surface flex flex-col p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">
            {selectedService === 'all' ? 'Fleet daily trend' : `${selectedService} daily trend`}
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            {metric === 'errorRate' && 'Request-weighted error rate across active days.'}
            {metric === 'p95Ms' && 'Request-weighted p95 latency; null readings render as gaps.'}
            {metric === 'requests' && 'Daily request volume (weekends dip naturally ~40–45%).'}
            {metric === 'costUsd' && 'Valid daily spend; excluded or missing days flagged on hover.'}
          </p>
        </div>

        <div
          className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5"
          role="tablist"
          aria-label="Chart metric"
        >
          {METRIC_OPTIONS.map((opt) => (
            <button
              key={opt.key}
              type="button"
              role="tab"
              aria-selected={metric === opt.key}
              onClick={() => setMetric(opt.key)}
              className={
                metric === opt.key
                  ? 'rounded-md bg-white px-2.5 py-1 text-xs font-semibold text-slate-900 shadow-xs'
                  : 'rounded-md px-2.5 py-1 text-xs font-medium text-slate-600 transition hover:text-slate-900'
              }
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Inline legend & overlay toggle */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-4 text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 rounded-full" style={{ backgroundColor: primaryColor }} />
            <span>{primaryLabel}</span>
          </span>
          {overlayActive && flaggedService && (
            <span className="inline-flex items-center gap-1.5">
              <span className="h-0.5 w-4 rounded-full bg-rose-600" />
              <span className="font-medium text-rose-700">{flaggedService.service} (flagged)</span>
            </span>
          )}
          {baselineValue !== null && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 border-t border-dashed border-slate-400" />
              <span>{baselineRef?.label}</span>
            </span>
          )}
          {hasAnyGap && (
            <span className="inline-flex items-center gap-1.5 text-amber-700">
              <span className="h-2 w-2 rounded-full border-2 border-amber-500 bg-white" />
              <span>Partial / excluded reading</span>
            </span>
          )}
        </div>

        {selectedService === 'all' &&
          flaggedService &&
          (metric === 'errorRate' || metric === 'p95Ms') && (
            <button
              type="button"
              onClick={() => setShowOverlay((v) => !v)}
              className="rounded-md border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-600 transition hover:bg-slate-50 hover:text-slate-900"
            >
              {showOverlay ? `Hide ${flaggedService.service}` : `Overlay ${flaggedService.service}`}
            </button>
          )}
      </div>

      <div className="mt-3 h-[280px] w-full">
        {chartData.length === 0 ? (
          <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-slate-200 text-sm text-slate-500">
            No data matches the current filters.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 14, right: 16, left: 0, bottom: 4 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis
                dataKey="date"
                tickFormatter={formatShortDate}
                tick={{ fontSize: 11, fill: '#64748b' }}
                axisLine={{ stroke: '#e2e8f0' }}
                tickLine={false}
                minTickGap={22}
              />
              <YAxis
                tickFormatter={formatYAxis}
                tick={{ fontSize: 11, fill: '#64748b' }}
                axisLine={false}
                tickLine={false}
                width={56}
              />
              <Tooltip
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null;
                  const row = payload[0].payload as ChartRow;
                  const dateLabel = formatShortDate(String(label));
                  return (
                    <div className="rounded-xl border border-slate-200 bg-white/95 p-3 text-xs shadow-lg backdrop-blur-xs">
                      <p className="font-semibold text-slate-900">
                        {dateLabel} <span className="font-mono font-normal text-slate-400">({String(label)})</span>
                      </p>
                      <div className="mt-2 space-y-1">
                        <div className="flex items-center justify-between gap-4">
                          <span className="inline-flex items-center gap-1.5 text-slate-600">
                            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: primaryColor }} />
                            {primaryLabel}
                          </span>
                          <span className="font-mono font-medium text-slate-900 tabular-nums">
                            {formatValue(row.primary)}
                          </span>
                        </div>
                        {overlayActive && flaggedService && (
                          <div className="flex items-center justify-between gap-4">
                            <span className="inline-flex items-center gap-1.5 text-rose-700">
                              <span className="h-2 w-2 rounded-full bg-rose-600" />
                              {flaggedService.service}
                            </span>
                            <span className="font-mono font-medium text-rose-700 tabular-nums">
                              {formatValue(row.overlay)}
                            </span>
                          </div>
                        )}
                      </div>
                      {(row.hasDataGap || row.missingServices > 0) && (
                        <div className="mt-2 border-t border-slate-100 pt-1.5 text-[11px] text-amber-800">
                          {row.missingServices > 0 && (
                            <p>
                              {row.serviceCount} of {row.expectedServiceCount} services reported ({row.missingServices} missing)
                            </p>
                          )}
                          {row.flags.length > 0 && (
                            <p>Flagged: {row.flags.map(formatFlagLabel).join(', ')}</p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                }}
              />

              {onsetDate && (
                <ReferenceLine
                  x={onsetDate}
                  stroke="#f43f5e"
                  strokeDasharray="4 4"
                  strokeOpacity={0.65}
                  label={{
                    value: `Onset ${formatShortDate(onsetDate)}`,
                    position: 'insideTopLeft',
                    fill: '#be123c',
                    fontSize: 10,
                    fontWeight: 600,
                  }}
                />
              )}

              {chartData
                .filter((d) => d.primary === null)
                .slice(0, 6)
                .map((gap) => (
                  <ReferenceLine
                    key={`gap-${gap.date}`}
                    x={gap.date}
                    stroke="#d97706"
                    strokeDasharray="2 3"
                    strokeOpacity={0.7}
                    label={{
                      value: 'Gap',
                      position: 'insideBottom',
                      fill: '#b45309',
                      fontSize: 9,
                      fontWeight: 600,
                    }}
                  />
                ))}

              {baselineValue !== null && (
                <ReferenceLine
                  y={baselineValue}
                  stroke="#64748b"
                  strokeDasharray="4 4"
                  strokeOpacity={0.8}
                />
              )}

              <Line
                type="monotone"
                dataKey="primary"
                name={primaryLabel}
                stroke={primaryColor}
                strokeWidth={2.25}
                connectNulls={false}
                isAnimationActive={false}
                activeDot={{ r: 4.5, strokeWidth: 2, stroke: '#ffffff' }}
                dot={(props: { cx?: number; cy?: number; payload?: ChartRow; index?: number }) => {
                  const { cx, cy, payload, index } = props;
                  if (cx === undefined || cy === undefined || !payload) return <g key={index} />;
                  if (!payload.hasDataGap) return <g key={index} />;
                  return (
                    <circle
                      key={index}
                      cx={cx}
                      cy={cy}
                      r={4}
                      fill="#ffffff"
                      stroke="#d97706"
                      strokeWidth={2}
                    />
                  );
                }}
              />

              {overlayActive && flaggedService && (
                <Line
                  type="monotone"
                  dataKey="overlay"
                  name={flaggedService.service}
                  stroke="#e11d48"
                  strokeWidth={2}
                  connectNulls={false}
                  isAnimationActive={false}
                  dot={false}
                  activeDot={{ r: 4.5, fill: '#e11d48', stroke: '#ffffff', strokeWidth: 2 }}
                />
              )}
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
    </section>
  );
}
