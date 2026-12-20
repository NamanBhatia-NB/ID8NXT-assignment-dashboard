import { AlertTriangle, ArrowRight, CheckCircle2, Info, TrendingUp } from 'lucide-react';
import type { AlertItem } from '../types';

interface InsightBannerProps {
  alerts: AlertItem[];
  selectedService: string;
  onInspectService: (service: string) => void;
  onOpenQuality: () => void;
}

export function InsightBanner({
  alerts,
  selectedService,
  onInspectService,
  onOpenQuality,
}: InsightBannerProps) {
  const incidents = alerts.filter((a) => a.kind === 'incident' || a.kind === 'watch');
  const secondary = alerts.filter((a) => a.kind === 'efficiency' || a.kind === 'data');

  if (incidents.length === 0 && secondary.length === 0) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-4 py-3 text-sm text-emerald-950">
        <div className="flex items-center gap-2.5">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <p className="font-medium">
            {selectedService !== 'all'
              ? `No degradation detected for ${selectedService} in the selected window.`
              : 'All services appear stable across the selected window.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {incidents.map((alert) => {
        const isCritical = alert.severity === 'critical';
        const isAlreadySelected = selectedService === alert.service;
        return (
          <div
            key={alert.id}
            className={
              isCritical
                ? 'flex flex-col gap-3 rounded-xl border border-rose-200 bg-rose-50/80 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between'
                : 'flex flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between'
            }
          >
            <div className="flex items-start gap-3">
              <div
                className={
                  isCritical
                    ? 'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-rose-100 text-rose-700'
                    : 'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700'
                }
              >
                <AlertTriangle className="h-4 w-4" />
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={
                      isCritical
                        ? 'inline-flex items-center rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-white'
                        : 'inline-flex items-center rounded-full bg-amber-600 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-white'
                    }
                  >
                    {isCritical ? 'Action needed' : 'Watch'}
                  </span>
                  <h2
                    className={
                      isCritical
                        ? 'text-sm font-semibold text-rose-950'
                        : 'text-sm font-semibold text-amber-950'
                    }
                  >
                    {alert.title}
                  </h2>
                </div>
                <p
                  className={
                    isCritical
                      ? 'text-[13px] leading-relaxed text-rose-900/90'
                      : 'text-[13px] leading-relaxed text-amber-900/90'
                  }
                >
                  {alert.summary}
                </p>
              </div>
            </div>

            {!isAlreadySelected && (
              <button
                type="button"
                onClick={() => onInspectService(alert.service)}
                className={
                  isCritical
                    ? 'inline-flex shrink-0 items-center gap-1.5 self-start rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-rose-700 sm:self-center'
                    : 'inline-flex shrink-0 items-center gap-1.5 self-start rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-amber-700 sm:self-center'
                }
              >
                Inspect {alert.service}
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        );
      })}

      {secondary.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {secondary.map((note) => {
            const isData = note.kind === 'data';
            return (
              <button
                key={note.id}
                type="button"
                onClick={() => (isData ? onOpenQuality() : onInspectService(note.service))}
                className="group inline-flex max-w-full items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-left text-xs text-slate-700 transition hover:border-slate-300 hover:bg-slate-50"
              >
                {isData ? (
                  <Info className="h-3.5 w-3.5 shrink-0 text-amber-600" />
                ) : (
                  <TrendingUp className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
                )}
                <span className="font-semibold text-slate-900">{note.title}</span>
                <span className="hidden text-slate-500 md:inline">
                  {isData ? '— View audit trail' : '— Inspect service'}
                </span>
                <ArrowRight className="h-3 w-3 shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-slate-600" />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
