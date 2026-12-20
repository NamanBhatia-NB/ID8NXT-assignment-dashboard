import { Activity, DollarSign, Gauge, Info } from 'lucide-react';
import type { ServiceStat, SummaryDelta, SummaryMetrics } from '../types';
import {
  formatCompactNumber,
  formatCurrency,
  formatMs,
  formatPct,
  formatSignedPct,
  formatUnitCost,
} from '../utils/format';

interface KpiCardsProps {
  summary: SummaryMetrics;
  delta: SummaryDelta | null;
  services: ServiceStat[];
  onInspectService: (service: string) => void;
}

function DeltaPill({
  value,
  label,
  higherIsWorse = true,
  absoluteText,
}: {
  value: number | null;
  label: string;
  higherIsWorse?: boolean;
  absoluteText?: string;
}) {
  if (value === null || !Number.isFinite(value)) {
    return <span className="text-xs text-slate-400">Not enough days for trend</span>;
  }

  const isFlat = Math.abs(value) < 3;
  const isBad = !isFlat && (higherIsWorse ? value > 0 : value < 0);
  const pillClass = isFlat
    ? 'bg-slate-100 text-slate-600'
    : isBad
      ? 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200/80'
      : 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-200/80';

  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      <span className={`inline-flex items-center rounded-md px-1.5 py-0.5 font-semibold tabular-nums ${pillClass}`}>
        {formatSignedPct(value, 0)}
      </span>
      {absoluteText && <span className="text-slate-600 tabular-nums">{absoluteText}</span>}
      <span className="text-slate-400">{label}</span>
    </div>
  );
}

export function KpiCards({ summary, delta, services, onInspectService }: KpiCardsProps) {
  const isMulti = services.length > 1;
  const worstErrService = [...services]
    .filter((s) => s.errorRate !== null)
    .sort((a, b) => (b.errorRate || 0) - (a.errorRate || 0))[0];
  const slowestService = [...services]
    .filter((s) => s.p95Ms !== null)
    .sort((a, b) => (b.p95Ms || 0) - (a.p95Ms || 0))[0];
  const priciestService = [...services]
    .filter((s) => s.costPer1k !== null)
    .sort((a, b) => (b.costPer1k || 0) - (a.costPer1k || 0))[0];

  const errDiffText =
    delta?.errorRatePp !== null && delta?.errorRatePp !== undefined
      ? `(${delta.errorRatePp >= 0 ? '+' : ''}${delta.errorRatePp.toFixed(2)} pp)`
      : undefined;
  const p95DiffText =
    delta?.p95MsDiff !== null && delta?.p95MsDiff !== undefined
      ? `(${delta.p95MsDiff >= 0 ? '+' : ''}${Math.round(delta.p95MsDiff)} ms)`
      : undefined;

  return (
    <section
      aria-label="Key operational metrics"
      className="grid grid-cols-1 gap-4 md:grid-cols-3"
    >
      {/* 1. Error Rate */}
      <article className="card-surface flex flex-col justify-between p-5">
        <div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Error Rate (weighted)
            </span>
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
              <Activity className="h-3.5 w-3.5" />
            </span>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2.5">
            <span className="text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
              {formatPct(summary.errorRate)}
            </span>
            <span className="text-xs font-medium text-slate-500 tabular-nums">
              {formatCompactNumber(summary.totalErrors)} / {formatCompactNumber(summary.totalRequests)} req
            </span>
          </div>
          <div className="mt-2.5">
            {delta ? (
              <DeltaPill
                value={delta.errorRatePct}
                label={delta.label}
                higherIsWorse
                absoluteText={errDiffText}
              />
            ) : (
              <span className="text-xs text-slate-400">Select ≥4 days for period delta</span>
            )}
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
          {isMulti && worstErrService ? (
            <button
              type="button"
              onClick={() => onInspectService(worstErrService.service)}
              className="truncate text-left hover:text-indigo-700"
            >
              Highest: <span className="font-semibold text-slate-900">{worstErrService.service}</span>{' '}
              <span className="tabular-nums text-rose-700">({formatPct(worstErrService.errorRate)})</span>
            </button>
          ) : (
            <span>Weighted by daily request volume</span>
          )}
        </div>
      </article>

      {/* 2. p95 Latency */}
      <article className="card-surface flex flex-col justify-between p-5">
        <div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              p95 Latency (weighted)
            </span>
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
              <Gauge className="h-3.5 w-3.5" />
            </span>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2.5">
            <span className="text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
              {formatMs(summary.p95Ms)}
            </span>
            <span className="text-xs font-medium text-slate-500 tabular-nums">
              {summary.validP95Count} valid rows
            </span>
          </div>
          <div className="mt-2.5">
            {delta ? (
              <DeltaPill
                value={delta.p95Pct}
                label={delta.label}
                higherIsWorse
                absoluteText={p95DiffText}
              />
            ) : (
              <span className="text-xs text-slate-400">Select ≥4 days for period delta</span>
            )}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
          {isMulti && slowestService ? (
            <button
              type="button"
              onClick={() => onInspectService(slowestService.service)}
              className="truncate text-left hover:text-indigo-700"
            >
              Slowest: <span className="font-semibold text-slate-900">{slowestService.service}</span>{' '}
              <span className="tabular-nums text-slate-700">({formatMs(slowestService.p95Ms)})</span>
            </button>
          ) : (
            <span>Excludes null latency readings</span>
          )}
          {summary.excludedP95Count > 0 && (
            <span
              className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 ring-1 ring-inset ring-amber-200/80"
              title="Null p95 readings are excluded from averages rather than coerced to 0 ms."
            >
              <Info className="h-3 w-3" />
              {summary.excludedP95Count} null excl.
            </span>
          )}
        </div>
      </article>

      {/* 3. Spend & Unit Cost */}
      <article className="card-surface flex flex-col justify-between p-5">
        <div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
              Spend & Unit Cost
            </span>
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
              <DollarSign className="h-3.5 w-3.5" />
            </span>
          </div>
          <div className="mt-2.5 flex items-baseline gap-2.5">
            <span className="text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
              {formatCurrency(summary.totalCost, 0)}
            </span>
            <span className="text-xs font-medium text-slate-500 tabular-nums">
              {formatUnitCost(summary.costPer1k)} / 1k req · {formatCurrency(summary.avgDailyCost, 0)}/day
            </span>
          </div>
          <div className="mt-2.5">
            {delta ? (
              <DeltaPill
                value={delta.costPer1kPct}
                label={`unit cost, ${delta.label}`}
                higherIsWorse
              />
            ) : (
              <span className="text-xs text-slate-400">Select ≥4 days for period delta</span>
            )}
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-600">
          {isMulti && priciestService ? (
            <button
              type="button"
              onClick={() => onInspectService(priciestService.service)}
              className="truncate text-left hover:text-indigo-700"
            >
              Priciest /1k: <span className="font-semibold text-slate-900">{priciestService.service}</span>{' '}
              <span className="tabular-nums text-slate-700">({formatUnitCost(priciestService.costPer1k)})</span>
            </button>
          ) : (
            <span>Based on {summary.validCostCount} valid billing rows</span>
          )}
          {summary.excludedCostCount > 0 && (
            <span
              className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 ring-1 ring-inset ring-amber-200/80"
              title="Negative cost rows are excluded from spend totals pending billing verification."
            >
              <Info className="h-3 w-3" />
              {summary.excludedCostCount} neg. excl.
            </span>
          )}
        </div>
      </article>
    </section>
  );
}
