import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ServiceStat } from '../types';
import { formatMs, formatPct, formatUnitCost } from '../utils/format';

type CompareMetric = 'errorRate' | 'p95Ms' | 'costPer1k';

interface ServiceComparisonChartProps {
  services: ServiceStat[];
  selectedService: string;
  onSelectService: (service: string) => void;
}

const COMPARE_OPTIONS: Array<{ key: CompareMetric; label: string }> = [
  { key: 'errorRate', label: 'Error %' },
  { key: 'p95Ms', label: 'p95 ms' },
  { key: 'costPer1k', label: '$/1k req' },
];

export function ServiceComparisonChart({
  services,
  selectedService,
  onSelectService,
}: ServiceComparisonChartProps) {
  const [metric, setMetric] = useState<CompareMetric>('errorRate');

  const data = useMemo(() => {
    return [...services]
      .filter((s) => s[metric] !== null)
      .sort((a, b) => (b[metric] || 0) - (a[metric] || 0))
      .map((s) => ({
        service: s.service,
        region: s.region,
        status: s.status,
        value: s[metric] as number,
      }));
  }, [services, metric]);

  const formatMetric = (val: number) => {
    if (metric === 'errorRate') return formatPct(val, 2);
    if (metric === 'p95Ms') return formatMs(val);
    return formatUnitCost(val);
  };

  const formatTick = (val: number) => {
    if (metric === 'errorRate') return `${(val * 100).toFixed(1)}%`;
    if (metric === 'p95Ms') return `${Math.round(val)}`;
    return `$${val.toFixed(0)}`;
  };

  return (
    <section className="card-surface flex flex-col p-5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Service comparison</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Click a bar to focus that service.
          </p>
        </div>

        <div
          className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5"
          role="tablist"
          aria-label="Comparison metric"
        >
          {COMPARE_OPTIONS.map((opt) => (
            <button
              key={opt.key}
              type="button"
              role="tab"
              aria-selected={metric === opt.key}
              onClick={() => setMetric(opt.key)}
              className={
                metric === opt.key
                  ? 'rounded-md bg-white px-2 py-1 text-[11px] font-semibold text-slate-900 shadow-xs'
                  : 'rounded-md px-2 py-1 text-[11px] font-medium text-slate-600 transition hover:text-slate-900'
              }
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3 h-[300px] w-full">
        {data.length === 0 ? (
          <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-slate-200 text-sm text-slate-500">
            No services to compare.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={data}
              layout="vertical"
              margin={{ top: 4, right: 16, left: 6, bottom: 4 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
              <XAxis
                type="number"
                tickFormatter={formatTick}
                tick={{ fontSize: 11, fill: '#64748b' }}
                axisLine={{ stroke: '#e2e8f0' }}
                tickLine={false}
              />
              <YAxis
                type="category"
                dataKey="service"
                width={98}
                tick={{ fontSize: 11, fill: '#334155', fontWeight: 500 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                cursor={{ fill: '#f1f5f9' }}
                content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const item = payload[0].payload as (typeof data)[number];
                  return (
                    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-md">
                      <p className="font-semibold text-slate-900">{item.service}</p>
                      <p className="text-slate-500">{item.region}</p>
                      <p className="mt-1 font-mono font-semibold text-slate-900 tabular-nums">
                        {formatMetric(item.value)}
                        {metric === 'costPer1k' ? ' / 1k req' : ''}
                      </p>
                    </div>
                  );
                }}
              />
              <Bar
                dataKey="value"
                radius={[0, 6, 6, 0]}
                barSize={20}
                isAnimationActive={false}
                onClick={(_, index) => {
                  const item = data[index];
                  if (item?.service) {
                    onSelectService(item.service === selectedService ? 'all' : item.service);
                  }
                }}
              >
                {data.map((entry) => {
                  const isActive = selectedService === entry.service;
                  let fill = '#64748b';
                  if (entry.status === 'degrading') fill = '#e11d48';
                  else if (entry.status === 'watch') fill = '#d97706';
                  else if (metric === 'costPer1k' && entry.value === data[0]?.value && data.length > 2) {
                    fill = '#4f46e5';
                  } else if (isActive) {
                    fill = '#0f172a';
                  }
                  return (
                    <Cell
                      key={entry.service}
                      fill={fill}
                      fillOpacity={selectedService === 'all' || isActive ? 0.92 : 0.35}
                      style={{ cursor: 'pointer' }}
                    />
                  );
                })}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </section>
  );
}
