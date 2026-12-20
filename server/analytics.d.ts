import type { UsageResponse } from '../src/types';

export function buildUsageResponse(
  processed: unknown,
  query?: { service?: string; from?: string; to?: string; q?: string },
  options?: { sourceFile?: string }
): UsageResponse;
