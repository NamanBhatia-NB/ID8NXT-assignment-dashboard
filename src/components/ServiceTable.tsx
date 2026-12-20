import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import type { ServiceStat, ServiceStatus } from '../types';
import {
  formatCompactNumber,
  formatCurrency,
  formatFlagLabel,
  formatMs,
  formatPct,
  formatSignedPct,
  formatUnitCost,
} from '../utils/format';
import { Sparkline } from './Sparkline';

type SortKey =
  | 'status'
  | 'service'
  | 'requests'
  | 'errorRate'
  | 'p95Ms'
  | 'totalCost'
  | 'costPer1k';

const STATUS_RANK: Record<ServiceStatus, number> = {
  degrading: 0,
  watch: 1,
  stable: 2,
};

function StatusBadge({ status }: { status: ServiceStatus }) {
  if (status === 'degrading') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 ring-1 ring-inset ring-rose-200">
        <span className="h-1.5 w-1.5 rounded-full bg-rose-600" />
        Degrading
      </span>
    );
  }
  if (status === 'watch') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">
        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
        Watch
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200/80">
      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
      Stable
    </span>
  );
}

interface ServiceTableProps {
  services: ServiceStat[];
  selectedService: string;
  onSelectService: (service: string) => void;
}

export function ServiceTable({
  services,
  selectedService,
  onSelectService,
}: ServiceTableProps) {
  const [sortKey, setSortKey] = useState<SortKey>('status');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'status' || key === 'service' ? 'asc' : 'desc');
    }
  };

  const sorted = useMemo(() => {
    return [...services].sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'status') {
        cmp = STATUS_RANK[a.status] - STATUS_RANK[b.status];
        if (cmp === 0) cmp = (b.errorRate || 0) - (a.errorRate || 0);
      } else if (sortKey === 'service') {
        cmp = a.service.localeCompare(b.service);
      } else {
        cmp = (a[sortKey] ?? -Infinity) - (b[sortKey] ?? -Infinity);
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [services, sortKey, sortDir]);

  const SortHeader = ({
    label,
    column,
    align = 'left',
  }: {
    label: string;
    column: SortKey;
    align?: 'left' | 'right';
  }) => {
    const active = sortKey === column;
    return (
      <th
        scope="col"
        className={`whitespace-nowrap px-4 py-3 text-[11px] font-semibold uppercase tracking-wide text-slate-500 ${
          align === 'right' ? 'text-right' : 'text-left'
        }`}
      >
        <button
          type="button"
          onClick={() => toggleSort(column)}
          className={`inline-flex items-center gap-1 transition hover:text-slate-900 ${
            align === 'right' ? 'flex-row-reverse' : ''
          }`}
        >
          <span>{label}</span>
          {active ? (
            sortDir === 'asc' ? (
              <ArrowUp className="h-3 w-3 text-slate-700" />
            ) : (
              <ArrowDown className="h-3 w-3 text-slate-700" />
            )
          ) : (
            <ArrowUpDown className="h-3 w-3 text-slate-300" />
          )}
        </button>
      </th>
    );
  };

  return (
    <section className="card-surface overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-3.5">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Service health summary</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Sorted with active issues first. Click any row to isolate its trend and daily log.
          </p>
        </div>
        <span className="text-xs font-medium text-slate-500 tabular-nums">
          {services.length} {services.length === 1 ? 'service' : 'services'}
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[780px] border-collapse text-left text-sm">
          <thead className="border-b border-slate-200/80 bg-slate-50/70">
            <tr>
              <SortHeader label="Service" column="service" />
              <SortHeader label="Status" column="status" />
              <SortHeader label="Requests" column="requests" align="right" />
              <SortHeader label="Error rate" column="errorRate" align="right" />
              <SortHeader label="p95 latency" column="p95Ms" align="right" />
              <SortHeader label="Spend" column="totalCost" align="right" />
              <SortHeader label="$/1k req" column="costPer1k" align="right" />
              <th
                scope="col"
                className="whitespace-nowrap px-4 py-3 text-right text-[11px] font-semibold uppercase tracking-wide text-slate-500"
              >
                Error trend
              </th>
              <th
                scope="col"
                className="whitespace-nowrap px-4 py-3 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500"
              >
                Notes
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {sorted.map((s) => {
              const isSelected = selectedService === s.service;
              const sparkColor =
                s.status === 'degrading'
                  ? '#e11d48'
                  : s.status === 'watch'
                    ? '#d97706'
                    : '#475569';
              return (
                <tr
                  key={s.service}
                  onClick={() => onSelectService(isSelected ? 'all' : s.service)}
                  className={`cursor-pointer transition ${
                    isSelected
                      ? 'bg-indigo-50/60'
                      : s.status === 'degrading'
                        ? 'bg-rose-50/25 hover:bg-rose-50/50'
                        : 'hover:bg-slate-50/90'
                  }`}
                >
                  <td className="whitespace-nowrap px-4 py-3">
                    <div className="font-semibold text-slate-900">{s.service}</div>
                    <div className="font-mono text-[11px] text-slate-500">{s.region}</div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <StatusBadge status={s.status} />
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-[13px] text-slate-700 tabular-nums">
                    {formatCompactNumber(s.requests)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                    <div
                      className={`font-mono text-[13px] font-medium ${
                        s.status === 'degrading' ? 'text-rose-700' : 'text-slate-900'
                      }`}
                    >
                      {formatPct(s.errorRate)}
                    </div>
                    {s.trend.errorDeltaPct !== null && Math.abs(s.trend.errorDeltaPct) >= 15 && (
                      <div
                        className={`text-[11px] font-medium ${
                          s.trend.errorDeltaPct > 0 ? 'text-rose-600' : 'text-emerald-600'
                        }`}
                      >
                        {formatSignedPct(s.trend.errorDeltaPct, 0)} vs base
                      </div>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                    <div className="font-mono text-[13px] text-slate-900">
                      {formatMs(s.p95Ms)}
                    </div>
                    {s.trend.p95DeltaPct !== null && Math.abs(s.trend.p95DeltaPct) >= 15 && (
                      <div
                        className={`text-[11px] font-medium ${
                          s.trend.p95DeltaPct > 0 ? 'text-rose-600' : 'text-emerald-600'
                        }`}
                      >
                        {formatSignedPct(s.trend.p95DeltaPct, 0)} vs base
                      </div>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-[13px] text-slate-700 tabular-nums">
                    <div>{formatCurrency(s.totalCost, 0)}</div>
                    <div className="text-[11px] text-slate-400">
                      {formatCurrency(s.avgDailyCost, 0)}/d
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-[13px] text-slate-700 tabular-nums">
                    {formatUnitCost(s.costPer1k)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    <div className="inline-flex justify-end">
                      <Sparkline
                        values={s.sparkline.map((pt) => pt.errorRate)}
                        color={sparkColor}
                        ariaLabel={`${s.service} error rate trend`}
                      />
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">
                    <div className="flex flex-wrap gap-1">
                      {s.missingDays > 0 && (
                        <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 ring-1 ring-inset ring-amber-200/80">
                          {s.missingDays}d missing
                        </span>
                      )}
                      {s.flagTypes.map((flag) => (
                        <span
                          key={flag}
                          className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 ring-1 ring-inset ring-amber-200/80"
                        >
                          {formatFlagLabel(flag)}
                        </span>
                      ))}
                      {s.missingDays === 0 && s.flagTypes.length === 0 && (
                        <span className="text-xs text-slate-300">—</span>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {sorted.length === 0 && (
              <tr>
                <td colSpan={9} className="px-4 py-10 text-center text-sm text-slate-500">
                  No services match the current filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
