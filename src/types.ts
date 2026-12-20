export type ServiceStatus = 'degrading' | 'watch' | 'stable';

export type DataFlag = 'missing_p95' | 'negative_cost_excluded' | 'missing_cost' | 'missing_day';

export interface MissingCell {
  date: string;
  service: string;
  suspectedQuarantinedRow: {
    rawService: string;
    rowIndex: number;
  } | null;
}

export interface DataQualityIssue {
  id: string;
  type: string;
  severity: 'high' | 'medium' | 'low';
  date: string | null;
  service: string | null;
  suspectedService?: string | null;
  rowIndices: number[];
  title: string;
  detail: string;
  action: string;
  evidence?: {
    suspectedService: string;
    row: {
      requests: number;
      errorRatePct: number | null;
      p95_ms: number | null;
      cost_usd: number | null;
      costPer1k: number | null;
    };
    collidingMedian: {
      service: string;
      requests: number;
      errorRatePct: number | null;
      p95_ms: number | null;
      costPer1k: number | null;
    };
    suspectedMedian: {
      service: string;
      requests: number;
      errorRatePct: number | null;
      p95_ms: number | null;
      costPer1k: number | null;
    };
  } | null;
  raw: Record<string, unknown>;
}

export interface DataQualitySummary {
  rawRowCount: number;
  cleanRowCount: number;
  expectedDayCount: number;
  expectedCellCount: number;
  duplicateCount: number;
  quarantinedCount: number;
  negativeCostCount: number;
  missingP95Count: number;
  missingCostCount: number;
  missingCellCount: number;
  totalIssues: number;
  issues: DataQualityIssue[];
  quarantinedRows: Array<{
    index: number;
    reason: string;
    suspectedService?: string | null;
    evidence?: DataQualityIssue['evidence'];
    raw: Record<string, unknown>;
  }>;
  missingCells: MissingCell[];
}

export interface SummaryMetrics {
  dayCount: number;
  rowCount: number;
  totalRequests: number;
  totalErrors: number;
  errorRate: number | null;
  p95Ms: number | null;
  validP95Count: number;
  excludedP95Count: number;
  totalCost: number | null;
  avgDailyCost: number | null;
  costPer1k: number | null;
  validCostCount: number;
  excludedCostCount: number;
}

export interface SummaryDelta {
  label: string;
  errorRatePct: number | null;
  errorRatePp: number | null;
  p95Pct: number | null;
  p95MsDiff: number | null;
  avgDailyCostPct: number | null;
  costPer1kPct: number | null;
  requestsPct: number | null;
}

export interface AlertItem {
  id: string;
  kind: 'incident' | 'watch' | 'efficiency' | 'data';
  severity: 'critical' | 'warning' | 'info';
  service: string;
  region: string | null;
  onsetDate: string | null;
  title: string;
  summary: string;
  metrics: Record<string, number | null> | null;
}

export interface SparklinePoint {
  date: string;
  errorRate: number | null;
  p95Ms: number | null;
  requests: number;
  costUsd: number | null;
}

export interface ServiceTrend {
  status: ServiceStatus;
  errorDeltaPct: number | null;
  p95DeltaPct: number | null;
  baselineErrorRate: number | null;
  recentErrorRate: number | null;
  baselineP95: number | null;
  recentP95: number | null;
  priorErrorRate: number | null;
  priorP95: number | null;
  onsetDate: string | null;
  trafficDeltaPct: number | null;
  unitCostDeltaPct: number | null;
  compareLabel: string | null;
}

export interface ServiceStat {
  service: string;
  region: string;
  status: ServiceStatus;
  requests: number;
  errors: number;
  errorRate: number | null;
  p95Ms: number | null;
  latestDate: string | null;
  latestErrorRate: number | null;
  latestP95Ms: number | null;
  latestP95IsStale: boolean;
  totalCost: number | null;
  avgDailyCost: number | null;
  costPer1k: number | null;
  validDays: number;
  validP95Days: number;
  validCostDays: number;
  missingDays: number;
  flaggedDays: number;
  flagTypes: DataFlag[];
  trend: ServiceTrend;
  sparkline: SparklinePoint[];
}

export interface TimeseriesPoint {
  date: string;
  requests: number | null;
  errors: number | null;
  errorRate: number | null;
  p95Ms: number | null;
  costUsd: number | null;
  costPer1k: number | null;
  serviceCount: number;
  expectedServiceCount: number;
  validP95Count: number;
  validCostCount: number;
  hasDataGap: boolean;
  flags: DataFlag[];
  missingServices: number;
}

export interface ServiceDaySeriesPoint {
  date: string;
  requests: number | null;
  errors: number | null;
  errorRate: number | null;
  p95Ms: number | null;
  costUsd: number | null;
  costPer1k: number | null;
  flags: DataFlag[];
}

export interface UsageRecord {
  date: string;
  service: string;
  region: string;
  requests: number;
  errors: number;
  p95_ms: number | null;
  cost_usd: number | null;
  errorRate: number | null;
  costPer1k: number | null;
  flags: DataFlag[];
  raw_cost_usd?: number;
  raw_p95_ms?: unknown;
}

export interface UsageResponse {
  meta: {
    minDate: string;
    maxDate: string;
    services: string[];
    serviceStatuses: Record<string, ServiceStatus>;
    regions: string[];
    filters: {
      service: string;
      from: string;
      to: string;
      q: string;
    };
    rawRowCount: number;
    cleanRowCount: number;
    filteredRowCount: number;
    expectedDayCount: number;
    expectedCellCount: number;
    sourceFile: string;
    missingCells: MissingCell[];
  };
  summary: SummaryMetrics;
  summaryDelta: SummaryDelta | null;
  baselineRef: {
    label: string;
    errorRate: number | null;
    p95Ms: number | null;
    onsetDate: string | null;
  } | null;
  alerts: AlertItem[];
  services: ServiceStat[];
  timeseries: TimeseriesPoint[];
  seriesByService: Record<string, ServiceDaySeriesPoint[]>;
  records: UsageRecord[];
  dataQuality: DataQualitySummary;
}
