import type { UsageResponse } from '../types';

export interface UsageFilters {
  service: string;
  from: string;
  to: string;
  q: string;
}

const IS_STATIC_MODE = import.meta.env.VITE_STATIC_MODE === 'true';

let staticCachePromise: Promise<{
  processed: unknown;
  sourceFile: string;
}> | null = null;

async function loadStaticProcessed(signal: AbortSignal) {
  if (!staticCachePromise) {
    staticCachePromise = (async () => {
      const dataUrl = `${import.meta.env.BASE_URL}data/service-usage.json`;
      const res = await fetch(dataUrl, { cache: 'no-store', signal });
      if (!res.ok) {
        throw new Error(`Failed to load dataset (${res.status}) from ${dataUrl}`);
      }
      const rawRows = (await res.json()) as unknown[];
      const { processUsageData } = await import('../../server/dataPipeline.js');
      return {
        processed: processUsageData(rawRows),
        sourceFile: 'service-usage.json',
      };
    })().catch((err) => {
      staticCachePromise = null;
      throw err;
    });
  }
  return staticCachePromise;
}

/**
 * Fetch filtered usage telemetry from the Node API in full-stack mode,
 * or compute it client-side with the same shared pipeline modules on static hosts (GitHub Pages).
 */
export async function fetchUsage(
  filters: UsageFilters,
  signal: AbortSignal
): Promise<UsageResponse> {
  if (IS_STATIC_MODE) {
    const [{ processed, sourceFile }, { buildUsageResponse }] = await Promise.all([
      loadStaticProcessed(signal),
      import('../../server/analytics.js'),
    ]);
    return buildUsageResponse(
      processed,
      {
        service: filters.service || 'all',
        from: filters.from || undefined,
        to: filters.to || undefined,
        q: filters.q || '',
      },
      { sourceFile }
    );
  }

  const params = new URLSearchParams();
  if (filters.service && filters.service !== 'all') params.set('service', filters.service);
  if (filters.from) params.set('from', filters.from);
  if (filters.to) params.set('to', filters.to);
  if (filters.q) params.set('q', filters.q);

  const res = await fetch(`/api/usage?${params.toString()}`, { signal });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Request failed with status ${res.status}`);
  }
  return (await res.json()) as UsageResponse;
}
