import { useMemo, useState } from 'react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Database,
  FileWarning,
  ShieldCheck,
  Table2,
} from 'lucide-react';
import type { DataQualityIssue, DataQualitySummary, UsageRecord } from '../types';
import {
  formatCurrency,
  formatFlagLabel,
  formatMs,
  formatPct,
  formatUnitCost,
} from '../utils/format';

interface RecordsAndQualityPanelProps {
  records: UsageRecord[];
  dataQuality: DataQualitySummary;
  serviceCount: number;
  sourceFile: string;
  activeTab: 'records' | 'quality';
  onTabChange: (tab: 'records' | 'quality') => void;
}

const PAGE_SIZE = 20;

function severityBadge(severity: DataQualityIssue['severity']) {
  if (severity === 'high') {
    return 'bg-rose-50 text-rose-700 ring-1 ring-inset ring-rose-200';
  }
  if (severity === 'medium') {
    return 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200';
  }
  return 'bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-200';
}

export function RecordsAndQualityPanel({
  records,
  dataQuality,
  serviceCount,
  sourceFile,
  activeTab,
  onTabChange,
}: RecordsAndQualityPanelProps) {
  const [page, setPage] = useState(0);
  const [onlyFlagged, setOnlyFlagged] = useState(false);

  const visibleRecords = useMemo(
    () => (onlyFlagged ? records.filter((r) => r.flags.length > 0) : records),
    [records, onlyFlagged]
  );

  const pageCount = Math.max(1, Math.ceil(visibleRecords.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageSlice = visibleRecords.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  const flaggedCount = records.filter((r) => r.flags.length > 0).length;

  return (
    <section id="records-and-quality" className="card-surface overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
        <div
          className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5"
          role="tablist"
          aria-label="Detail view"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'records'}
            onClick={() => onTabChange('records')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
              activeTab === 'records'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Table2 className="h-3.5 w-3.5" />
            Daily records
            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600 tabular-nums">
              {records.length}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'quality'}
            onClick={() => onTabChange('quality')}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
              activeTab === 'quality'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Data quality audit
            <span className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] text-amber-800 tabular-nums">
              {dataQuality.totalIssues}
            </span>
          </button>
        </div>

        {activeTab === 'records' && flaggedCount > 0 && (
          <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600">
            <input
              type="checkbox"
              checked={onlyFlagged}
              onChange={(e) => {
                setOnlyFlagged(e.target.checked);
                setPage(0);
              }}
              className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            Show flagged rows only ({flaggedCount})
          </label>
        )}
      </div>

      {activeTab === 'records' ? (
        <div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-left text-xs">
              <thead className="border-b border-slate-200/80 bg-slate-50/70 text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">Service</th>
                  <th className="px-4 py-2.5">Region</th>
                  <th className="px-4 py-2.5 text-right">Requests</th>
                  <th className="px-4 py-2.5 text-right">Errors</th>
                  <th className="px-4 py-2.5 text-right">Error %</th>
                  <th className="px-4 py-2.5 text-right">p95 ms</th>
                  <th className="px-4 py-2.5 text-right">Spend (USD)</th>
                  <th className="px-4 py-2.5 text-right">$/1k req</th>
                  <th className="px-4 py-2.5">Flags</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pageSlice.map((r) => (
                  <tr
                    key={`${r.date}-${r.service}`}
                    className={
                      r.flags.length > 0
                        ? 'bg-amber-50/40 hover:bg-amber-50/70'
                        : 'hover:bg-slate-50/80'
                    }
                  >
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-slate-700">
                      {r.date}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 font-semibold text-slate-900">
                      {r.service}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-slate-500">
                      {r.region}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono text-slate-700 tabular-nums">
                      {r.requests.toLocaleString('en-US')}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono text-slate-700 tabular-nums">
                      {r.errors.toLocaleString('en-US')}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono text-slate-900 tabular-nums">
                      {formatPct(r.errorRate)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono text-slate-700 tabular-nums">
                      {r.p95_ms === null ? (
                        <span className="text-amber-700" title="Raw p95_ms was null — excluded from averages">
                          — (null)
                        </span>
                      ) : (
                        formatMs(r.p95_ms)
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono text-slate-700 tabular-nums">
                      {r.cost_usd === null ? (
                        <span
                          className="text-amber-800"
                          title={`Excluded from spend totals. Raw value: ${String(r.raw_cost_usd)}`}
                        >
                          — (raw {typeof r.raw_cost_usd === 'number' ? formatCurrency(r.raw_cost_usd, 2) : String(r.raw_cost_usd)})
                        </span>
                      ) : (
                        formatCurrency(r.cost_usd, 2)
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right font-mono text-slate-600 tabular-nums">
                      {formatUnitCost(r.costPer1k)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5">
                      {r.flags.length ? (
                        <div className="flex flex-wrap gap-1">
                          {r.flags.map((f) => (
                            <span
                              key={f}
                              className="rounded bg-amber-100/80 px-1.5 py-0.5 text-[10px] font-medium text-amber-900"
                            >
                              {formatFlagLabel(f)}
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                  </tr>
                ))}
                {pageSlice.length === 0 && (
                  <tr>
                    <td colSpan={10} className="px-4 py-10 text-center text-sm text-slate-500">
                      No daily records match the current filters.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {visibleRecords.length > PAGE_SIZE && (
            <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3 text-xs text-slate-600">
              <span className="tabular-nums">
                Showing {safePage * PAGE_SIZE + 1}–{Math.min((safePage + 1) * PAGE_SIZE, visibleRecords.length)} of{' '}
                {visibleRecords.length} rows
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage === 0}
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev
                </button>
                <span className="px-2 font-mono text-[11px] tabular-nums">
                  {safePage + 1} / {pageCount}
                </span>
                <button
                  type="button"
                  disabled={safePage >= pageCount - 1}
                  onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 font-medium text-slate-700 transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-5 p-5">
          {/* Reconciliation summary strip */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[
              { label: 'Raw input rows', value: dataQuality.rawRowCount, icon: Database },
              { label: 'Clean rows served', value: dataQuality.cleanRowCount, icon: ShieldCheck },
              { label: 'Exact duplicates dropped', value: dataQuality.duplicateCount, icon: FileWarning },
              { label: 'Collisions quarantined', value: dataQuality.quarantinedCount, icon: AlertCircle },
              { label: 'Null p95 excluded', value: dataQuality.missingP95Count, icon: AlertCircle },
              { label: 'Negative cost excluded', value: dataQuality.negativeCostCount, icon: AlertCircle },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-xl border border-slate-200/80 bg-slate-50/70 px-3.5 py-3"
              >
                <div className="text-[11px] font-medium text-slate-500">{stat.label}</div>
                <div className="mt-1 font-mono text-xl font-semibold text-slate-900 tabular-nums">
                  {stat.value}
                </div>
              </div>
            ))}
          </div>

          <p className="text-xs text-slate-600">
            Expected matrix: <span className="font-mono font-medium">{dataQuality.expectedCellCount}</span>{' '}
            service-days ({dataQuality.expectedDayCount}{' '}
            {dataQuality.expectedDayCount === 1 ? 'day' : 'days'} × {serviceCount}{' '}
            {serviceCount === 1 ? 'service' : 'services'}). Accepted rows:{' '}
            <span className="font-mono font-medium">{dataQuality.cleanRowCount}</span>. Missing service-days:{' '}
            <span className="font-mono font-medium">{dataQuality.missingCellCount}</span>. Raw data in{' '}
            <code className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[11px]">{sourceFile}</code>{' '}
            is never mutated; cleaning happens deterministically on load and reloads automatically when the file changes.
          </p>

          <div className="space-y-3">
            {dataQuality.issues.map((issue) => (
              <article
                key={issue.id}
                className="rounded-xl border border-slate-200 bg-white p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${severityBadge(
                          issue.severity
                        )}`}
                      >
                        {issue.severity}
                      </span>
                      <h3 className="text-sm font-semibold text-slate-900">{issue.title}</h3>
                    </div>
                    <p className="text-xs leading-relaxed text-slate-600">{issue.detail}</p>
                  </div>
                  <span className="rounded-md bg-slate-100 px-2 py-1 text-[11px] font-medium text-slate-700">
                    {issue.action}
                  </span>
                </div>

                {issue.evidence && (
                  <div className="mt-3 overflow-x-auto rounded-lg border border-slate-200 bg-slate-50/60">
                    <table className="w-full min-w-[520px] border-collapse text-left text-xs">
                      <thead className="border-b border-slate-200 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                        <tr>
                          <th className="px-3 py-2">Comparison</th>
                          <th className="px-3 py-2 text-right">Requests</th>
                          <th className="px-3 py-2 text-right">Error %</th>
                          <th className="px-3 py-2 text-right">p95 ms</th>
                          <th className="px-3 py-2 text-right">$/1k req</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200/60 font-mono tabular-nums">
                        <tr className="bg-amber-50/60 font-semibold text-slate-900">
                          <td className="px-3 py-1.5 font-sans">Quarantined row (&ldquo;{String(issue.raw.service)}&rdquo;)</td>
                          <td className="px-3 py-1.5 text-right">{issue.evidence.row.requests.toLocaleString('en-US')}</td>
                          <td className="px-3 py-1.5 text-right">{issue.evidence.row.errorRatePct?.toFixed(3)}%</td>
                          <td className="px-3 py-1.5 text-right">{issue.evidence.row.p95_ms} ms</td>
                          <td className="px-3 py-1.5 text-right">${issue.evidence.row.costPer1k?.toFixed(3)}</td>
                        </tr>
                        <tr className="text-emerald-900">
                          <td className="px-3 py-1.5 font-sans">
                            Missing median: <span className="font-semibold">{issue.evidence.suspectedMedian.service}</span>
                          </td>
                          <td className="px-3 py-1.5 text-right">{issue.evidence.suspectedMedian.requests.toLocaleString('en-US')}</td>
                          <td className="px-3 py-1.5 text-right">{issue.evidence.suspectedMedian.errorRatePct?.toFixed(3)}%</td>
                          <td className="px-3 py-1.5 text-right">{issue.evidence.suspectedMedian.p95_ms} ms</td>
                          <td className="px-3 py-1.5 text-right">${issue.evidence.suspectedMedian.costPer1k?.toFixed(3)}</td>
                        </tr>
                        <tr className="text-slate-500">
                          <td className="px-3 py-1.5 font-sans">
                            Colliding median: <span className="font-semibold">{issue.evidence.collidingMedian.service}</span>
                          </td>
                          <td className="px-3 py-1.5 text-right">{issue.evidence.collidingMedian.requests.toLocaleString('en-US')}</td>
                          <td className="px-3 py-1.5 text-right">{issue.evidence.collidingMedian.errorRatePct?.toFixed(3)}%</td>
                          <td className="px-3 py-1.5 text-right">{issue.evidence.collidingMedian.p95_ms} ms</td>
                          <td className="px-3 py-1.5 text-right">${issue.evidence.collidingMedian.costPer1k?.toFixed(3)}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                )}

                <pre className="mt-2.5 overflow-x-auto rounded-lg bg-slate-900 px-3 py-2 font-mono text-[11px] text-slate-200">
                  {JSON.stringify(issue.raw)}
                </pre>
              </article>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
