import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  RotateCcw,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { UsageResponse } from './types';
import { formatDateRange, shiftIsoDate } from './utils/format';
import { InsightBanner } from './components/InsightBanner';
import { KpiCards } from './components/KpiCards';
import { TrendChart } from './components/TrendChart';
import { ServiceComparisonChart } from './components/ServiceComparisonChart';
import { ServiceTable } from './components/ServiceTable';
import { RecordsAndQualityPanel } from './components/RecordsAndQualityPanel';

function readInitialFilters() {
  const params = new URLSearchParams(window.location.search);
  return {
    service: params.get('service') || 'all',
    from: params.get('from') || '',
    to: params.get('to') || '',
    q: params.get('q') || '',
  };
}

export function App() {
  const initial = useMemo(() => readInitialFilters(), []);
  const [service, setService] = useState(initial.service);
  const [from, setFrom] = useState(initial.from);
  const [to, setTo] = useState(initial.to);
  const [searchInput, setSearchInput] = useState(initial.q);
  const [debouncedQuery, setDebouncedQuery] = useState(initial.q);
  const [detailTab, setDetailTab] = useState<'records' | 'quality'>('records');

  const [data, setData] = useState<UsageResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
    }, 180);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Keep URL query string synced so filtered views can be refreshed or shared.
  useEffect(() => {
    const params = new URLSearchParams();
    if (service && service !== 'all') params.set('service', service);
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (debouncedQuery) params.set('q', debouncedQuery);
    const nextSearch = params.toString();
    const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}`;
    window.history.replaceState(null, '', nextUrl);
  }, [service, from, to, debouncedQuery]);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (service && service !== 'all') params.set('service', service);
        if (from) params.set('from', from);
        if (to) params.set('to', to);
        if (debouncedQuery) params.set('q', debouncedQuery);

        const res = await fetch(`/api/usage?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || `Request failed with status ${res.status}`);
        }
        const payload = (await res.json()) as UsageResponse;
        setData(payload);
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          setError((err as Error).message || 'Failed to load service usage data.');
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }
    load();
    return () => controller.abort();
  }, [service, from, to, debouncedQuery]);

  const minDate = data?.meta.minDate || '';
  const maxDate = data?.meta.maxDate || '';
  const effectiveFrom = from || minDate;
  const effectiveTo = to || maxDate;

  const hasActiveFilters =
    service !== 'all' ||
    Boolean(from && from !== minDate) ||
    Boolean(to && to !== maxDate) ||
    Boolean(debouncedQuery);

  const resetFilters = useCallback(() => {
    setService('all');
    setFrom('');
    setTo('');
    setSearchInput('');
    setDebouncedQuery('');
  }, []);

  const expectedDayCount = data?.meta.expectedDayCount || 0;
  const presets = useMemo(() => {
    const list: Array<{ key: 'all' | 14 | 7; label: string }> = [
      { key: 'all', label: expectedDayCount ? `All (${expectedDayCount}d)` : 'All' },
    ];
    if (expectedDayCount >= 14) list.push({ key: 14, label: '14d' });
    if (expectedDayCount >= 7) list.push({ key: 7, label: '7d' });
    return list;
  }, [expectedDayCount]);

  const applyPreset = (preset: 'all' | 14 | 7) => {
    if (!minDate || !maxDate) return;
    if (preset === 'all') {
      setFrom('');
      setTo('');
      return;
    }
    const start = shiftIsoDate(maxDate, -(preset - 1));
    setFrom(start < minDate ? minDate : start);
    setTo(maxDate);
  };

  const activePreset = useMemo(() => {
    if (!minDate || !maxDate) return null;
    if ((!from || from === minDate) && (!to || to === maxDate)) return 'all';
    if (to === maxDate || !to) {
      if (from === shiftIsoDate(maxDate, -6)) return 7;
      if (from === shiftIsoDate(maxDate, -13)) return 14;
    }
    return null;
  }, [from, to, minDate, maxDate]);

  const openQualityPanel = useCallback(() => {
    setDetailTab('quality');
    window.setTimeout(() => {
      document.getElementById('records-and-quality')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, 30);
  }, []);

  const handleInspectService = useCallback((svc: string) => {
    setService(svc);
  }, []);

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-slate-900">
      {/* Header */}
      <header className="border-b border-slate-200/80 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-xs font-bold tracking-tight text-white">
                OP
              </div>
              <div>
                <h1 className="text-lg font-bold leading-tight tracking-tight text-slate-900">
                  Service Ops Brief
                </h1>
                <p className="text-xs text-slate-500">
                  {data
                    ? `${formatDateRange(data.meta.minDate, data.meta.maxDate)} · ${data.meta.services.length} services · ${data.meta.cleanRowCount} clean rows`
                    : 'Loading usage telemetry…'}
                </p>
              </div>
            </div>
          </div>

          {data && (
            <button
              type="button"
              onClick={openQualityPanel}
              className="inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50/90 px-3 py-1.5 text-xs font-semibold text-amber-900 transition hover:bg-amber-100/80"
            >
              <ShieldAlert className="h-3.5 w-3.5 text-amber-700" />
              <span>
                {data.dataQuality.totalIssues} data caveats handled
              </span>
            </button>
          )}
        </div>
      </header>

      {/* Sticky Filter Bar */}
      <div className="sticky top-0 z-20 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-2.5 sm:px-6 lg:px-8">
          {/* Service filter */}
          <div className="flex items-center gap-2">
            <label htmlFor="service-filter" className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Service
            </label>
            <select
              id="service-filter"
              value={service}
              onChange={(e) => setService(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 pr-7 text-xs font-medium text-slate-900 shadow-xs transition hover:border-slate-300 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            >
              <option value="all">
                {data ? `All services (${data.meta.services.length})` : 'All services'}
              </option>
              {(data?.meta.services || []).map((svc) => {
                const st = data?.meta.serviceStatuses[svc];
                const prefix = st === 'degrading' ? '● ' : st === 'watch' ? '◐ ' : '';
                return (
                  <option key={svc} value={svc}>
                    {prefix}
                    {svc}
                  </option>
                );
              })}
            </select>
          </div>

          {/* Date range presets + inputs */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
              {presets.map((preset) => (
                <button
                  key={String(preset.key)}
                  type="button"
                  onClick={() => applyPreset(preset.key)}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
                    activePreset === preset.key
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1 shadow-xs">
              <Calendar className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              <input
                type="date"
                aria-label="From date"
                min={minDate}
                max={effectiveTo || maxDate}
                value={effectiveFrom}
                onChange={(e) => setFrom(e.target.value)}
                className="bg-transparent font-mono text-xs text-slate-800 focus:outline-none"
              />
              <span className="text-slate-300">→</span>
              <input
                type="date"
                aria-label="To date"
                min={effectiveFrom || minDate}
                max={maxDate}
                value={effectiveTo}
                onChange={(e) => setTo(e.target.value)}
                className="bg-transparent font-mono text-xs text-slate-800 focus:outline-none"
              />
            </div>
          </div>

          {/* Search */}
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              aria-label="Search service, region, date, or flag"
              placeholder="Search service, region, date, flag…"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-8 pr-8 text-xs text-slate-900 shadow-xs transition placeholder:text-slate-400 hover:border-slate-300 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
            {searchInput && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  setSearchInput('');
                  setDebouncedQuery('');
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 shadow-xs transition hover:bg-slate-50"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Main Content */}
      <main className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6 lg:px-8">
        {error && (
          <div className="flex items-center gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
        )}

        {!data && loading && (
          <div className="space-y-4">
            <div className="h-20 animate-pulse rounded-xl bg-slate-200/70" />
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="h-36 animate-pulse rounded-xl bg-slate-200/70" />
              <div className="h-36 animate-pulse rounded-xl bg-slate-200/70" />
              <div className="h-36 animate-pulse rounded-xl bg-slate-200/70" />
            </div>
            <div className="h-80 animate-pulse rounded-xl bg-slate-200/70" />
          </div>
        )}

        {data && (
          <div className={`space-y-5 transition-opacity duration-150 ${loading ? 'opacity-70' : 'opacity-100'}`}>
            {/* Auto-surfaced operational insights */}
            <InsightBanner
              alerts={data.alerts}
              selectedService={service}
              onInspectService={handleInspectService}
              onOpenQuality={openQualityPanel}
            />

            {/* 3 Decision-Ready KPIs */}
            <KpiCards
              summary={data.summary}
              delta={data.summaryDelta}
              services={data.services}
              onInspectService={handleInspectService}
            />

            {/* Main Visualizations */}
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div className="lg:col-span-2">
                <TrendChart
                  timeseries={data.timeseries}
                  seriesByService={data.seriesByService}
                  services={data.services}
                  selectedService={service}
                  baselineRef={data.baselineRef}
                />
              </div>
              <div>
                <ServiceComparisonChart
                  services={data.services}
                  selectedService={service}
                  onSelectService={handleInspectService}
                />
              </div>
            </div>

            {/* Sortable Service Triage Table */}
            <ServiceTable
              services={data.services}
              selectedService={service}
              onSelectService={handleInspectService}
            />

            {/* Detailed Records & Data Quality Audit */}
            <RecordsAndQualityPanel
              records={data.records}
              dataQuality={data.dataQuality}
              serviceCount={data.meta.services.length}
              sourceFile={data.meta.sourceFile}
              activeTab={detailTab}
              onTabChange={setDetailTab}
            />

            {/* Footer */}
            <footer className="flex flex-wrap items-center justify-between gap-2 pb-4 pt-1 text-xs text-slate-500">
              <span>
                Showing {data.meta.filteredRowCount} of {data.meta.cleanRowCount} clean rows (from{' '}
                {data.meta.rawRowCount} raw records).
              </span>
              <button
                type="button"
                onClick={openQualityPanel}
                className="font-medium text-slate-600 underline decoration-slate-300 underline-offset-2 hover:text-slate-900"
              >
                Inspect data quality log
              </button>
            </footer>
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
