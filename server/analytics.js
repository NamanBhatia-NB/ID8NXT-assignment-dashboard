const FLAG_SEARCH_LABELS = {
  missing_p95: 'missing p95 null latency gap',
  negative_cost_excluded: 'negative cost excluded billing sign flip',
  missing_cost: 'missing cost null billing',
};

function sum(values) {
  return values.reduce((acc, v) => acc + v, 0);
}

function pctChange(current, previous) {
  if (
    current === null ||
    previous === null ||
    !Number.isFinite(current) ||
    !Number.isFinite(previous) ||
    previous === 0
  ) {
    return null;
  }
  return ((current - previous) / Math.abs(previous)) * 100;
}

function weightedErrorRate(rows) {
  const totalReq = sum(rows.map((r) => r.requests));
  if (totalReq <= 0) return null;
  return sum(rows.map((r) => r.errors)) / totalReq;
}

function weightedP95(rows) {
  const valid = rows.filter((r) => r.p95_ms !== null);
  const totalReq = sum(valid.map((r) => r.requests));
  if (totalReq <= 0) return null;
  return sum(valid.map((r) => r.p95_ms * r.requests)) / totalReq;
}

function unitCostPer1k(rows) {
  const valid = rows.filter((r) => r.cost_usd !== null && r.requests > 0);
  const totalReq = sum(valid.map((r) => r.requests));
  if (totalReq <= 0) return null;
  return sum(valid.map((r) => r.cost_usd)) / (totalReq / 1000);
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

function computeSummary(rows) {
  const totalRequests = sum(rows.map((r) => r.requests));
  const totalErrors = sum(rows.map((r) => r.errors));
  const validP95Rows = rows.filter((r) => r.p95_ms !== null);
  const validCostRows = rows.filter((r) => r.cost_usd !== null);
  const distinctDates = [...new Set(rows.map((r) => r.date))].sort();
  const distinctCostDates = new Set(validCostRows.map((r) => r.date)).size;
  const totalCost = validCostRows.length ? sum(validCostRows.map((r) => r.cost_usd)) : null;

  return {
    dayCount: distinctDates.length,
    rowCount: rows.length,
    totalRequests,
    totalErrors,
    errorRate: weightedErrorRate(rows),
    p95Ms: weightedP95(rows),
    validP95Count: validP95Rows.length,
    excludedP95Count: rows.length - validP95Rows.length,
    totalCost,
    avgDailyCost:
      totalCost !== null && distinctCostDates > 0 ? totalCost / distinctCostDates : null,
    costPer1k: unitCostPer1k(rows),
    validCostCount: validCostRows.length,
    excludedCostCount: rows.length - validCostRows.length,
  };
}

function splitRecentAndBaseline(sortedDates) {
  const n = sortedDates.length;
  if (n < 6) return null;
  const recentSize = Math.min(7, Math.max(3, Math.floor(n / 3)));
  const recentDates = new Set(sortedDates.slice(n - recentSize));
  const priorSize = Math.min(recentSize, n - recentSize);
  const priorDates = new Set(sortedDates.slice(n - recentSize - priorSize, n - recentSize));
  // Use a longer early baseline when at least 15 days exist so a slow ramp-up doesn't mask itself.
  const baselineEnd = n >= 15 ? n - Math.min(10, Math.floor(n / 3)) : n - recentSize;
  const baselineDates = new Set(sortedDates.slice(0, Math.max(5, baselineEnd)));
  return { recentSize, priorSize, recentDates, priorDates, baselineDates };
}

/**
 * Find the earliest day in a contiguous trailing run where error rate or p95 latency
 * rose meaningfully above the service's early baseline.
 */
function detectOnsetDate(serviceRows) {
  if (serviceRows.length < 10) return null;
  const sorted = [...serviceRows].sort((a, b) => a.date.localeCompare(b.date));
  const seedSize = Math.min(12, Math.max(5, Math.floor(sorted.length * 0.4)));
  const seed = sorted.slice(0, seedSize);

  const baseErr = median(seed.map((r) => r.errorRate).filter((v) => v !== null));
  const baseP95 = median(seed.map((r) => r.p95_ms).filter((v) => v !== null));
  if (baseErr === null && baseP95 === null) return null;

  let runStart = null;
  let runLength = 0;
  for (let i = sorted.length - 1; i >= seedSize; i -= 1) {
    const r = sorted[i];
    const errHigh = baseErr !== null && r.errorRate !== null && r.errorRate >= baseErr * 1.4;
    const p95High = baseP95 !== null && r.p95_ms !== null && r.p95_ms >= baseP95 * 1.3;
    if (errHigh || p95High) {
      runStart = r.date;
      runLength += 1;
    } else {
      break;
    }
  }
  return runLength >= 3 ? runStart : null;
}

function analyzeServiceTrend(serviceRows, sortedDates) {
  const sorted = [...serviceRows].sort((a, b) => a.date.localeCompare(b.date));
  const split = splitRecentAndBaseline(sortedDates);
  if (!split) {
    return {
      status: 'stable',
      errorDeltaPct: null,
      p95DeltaPct: null,
      baselineErrorRate: null,
      recentErrorRate: null,
      baselineP95: null,
      recentP95: null,
      priorErrorRate: null,
      priorP95: null,
      onsetDate: null,
      trafficDeltaPct: null,
      unitCostDeltaPct: null,
      compareLabel: null,
    };
  }

  const recentRows = sorted.filter((r) => split.recentDates.has(r.date));
  const priorRows = sorted.filter((r) => split.priorDates.has(r.date));
  const baselineRows = sorted.filter((r) => split.baselineDates.has(r.date));

  const recentErr = weightedErrorRate(recentRows);
  const priorErr = weightedErrorRate(priorRows);
  const baseErr = weightedErrorRate(baselineRows);

  const recentP95 = weightedP95(recentRows);
  const priorP95 = weightedP95(priorRows);
  const baseP95 = weightedP95(baselineRows);

  const errDiffPp =
    recentErr !== null && baseErr !== null ? (recentErr - baseErr) * 100 : 0;
  const p95DiffMs =
    recentP95 !== null && baseP95 !== null ? recentP95 - baseP95 : 0;

  const errorDeltaPct = pctChange(recentErr, baseErr);
  const p95DeltaPct = pctChange(recentP95, baseP95);

  const recentAvgReq = recentRows.length
    ? sum(recentRows.map((r) => r.requests)) / recentRows.length
    : null;
  const baseAvgReq = baselineRows.length
    ? sum(baselineRows.map((r) => r.requests)) / baselineRows.length
    : null;
  const trafficDeltaPct = pctChange(recentAvgReq, baseAvgReq);
  const unitCostDeltaPct = pctChange(unitCostPer1k(recentRows), unitCostPer1k(baselineRows));

  let status = 'stable';
  if (
    ((errorDeltaPct ?? 0) >= 100 && errDiffPp >= 0.5) ||
    ((p95DeltaPct ?? 0) >= 75 && p95DiffMs >= 100)
  ) {
    status = 'degrading';
  } else if (
    ((errorDeltaPct ?? 0) >= 40 && errDiffPp >= 0.25) ||
    ((p95DeltaPct ?? 0) >= 30 && p95DiffMs >= 40)
  ) {
    status = 'watch';
  }

  const onsetDate = status === 'stable' ? null : detectOnsetDate(sorted);
  const compareLabel =
    sortedDates.length >= 15
      ? `last ${split.recentSize}d vs baseline`
      : `last ${split.recentSize}d vs earlier`;

  return {
    status,
    errorDeltaPct,
    p95DeltaPct,
    baselineErrorRate: baseErr,
    recentErrorRate: recentErr,
    baselineP95: baseP95,
    recentP95,
    priorErrorRate: priorErr,
    priorP95,
    onsetDate,
    trafficDeltaPct,
    unitCostDeltaPct,
    compareLabel,
  };
}

function buildServiceStats(rows, sortedDates, missingCells) {
  const services = [...new Set(rows.map((r) => r.service))].sort();
  const missingByService = new Map();
  for (const cell of missingCells) {
    if (sortedDates.includes(cell.date)) {
      missingByService.set(cell.service, (missingByService.get(cell.service) || 0) + 1);
    }
  }

  return services.map((service) => {
    const svcRows = rows
      .filter((r) => r.service === service)
      .sort((a, b) => a.date.localeCompare(b.date));
    const summary = computeSummary(svcRows);
    const trend = analyzeServiceTrend(svcRows, sortedDates);
    const latest = svcRows[svcRows.length - 1];
    const latestValidP95 = [...svcRows].reverse().find((r) => r.p95_ms !== null);
    const flaggedDays = svcRows.filter((r) => r.flags.length > 0).length;
    const region = svcRows[0]?.region || '';
    const flagTypes = [...new Set(svcRows.flatMap((r) => r.flags))];

    return {
      service,
      region,
      status: trend.status,
      requests: summary.totalRequests,
      errors: summary.totalErrors,
      errorRate: summary.errorRate,
      p95Ms: summary.p95Ms,
      latestDate: latest?.date || null,
      latestErrorRate: latest?.errorRate ?? null,
      latestP95Ms: latestValidP95?.p95_ms ?? null,
      latestP95IsStale: latest?.p95_ms === null,
      totalCost: summary.totalCost,
      avgDailyCost: summary.avgDailyCost,
      costPer1k: summary.costPer1k,
      validDays: svcRows.length,
      validP95Days: summary.validP95Count,
      validCostDays: summary.validCostCount,
      missingDays: missingByService.get(service) || 0,
      flaggedDays,
      flagTypes,
      trend,
      sparkline: svcRows.map((r) => ({
        date: r.date,
        errorRate: r.errorRate,
        p95Ms: r.p95_ms,
        requests: r.requests,
        costUsd: r.cost_usd,
      })),
    };
  });
}

function buildTimeseries(rows, sortedDates, expectedServicesCount) {
  const byDate = new Map();
  for (const d of sortedDates) byDate.set(d, []);
  for (const r of rows) {
    if (!byDate.has(r.date)) byDate.set(r.date, []);
    byDate.get(r.date).push(r);
  }

  return sortedDates.map((date) => {
    const dayRows = byDate.get(date) || [];
    const requests = sum(dayRows.map((r) => r.requests));
    const errors = sum(dayRows.map((r) => r.errors));
    const validP95 = dayRows.filter((r) => r.p95_ms !== null);
    const validCost = dayRows.filter((r) => r.cost_usd !== null);
    const flags = [...new Set(dayRows.flatMap((r) => r.flags))];
    const missingServices = Math.max(0, expectedServicesCount - dayRows.length);

    return {
      date,
      requests: dayRows.length ? requests : null,
      errors: dayRows.length ? errors : null,
      errorRate: requests > 0 ? errors / requests : null,
      p95Ms: validP95.length ? weightedP95(validP95) : null,
      costUsd: validCost.length ? sum(validCost.map((r) => r.cost_usd)) : null,
      costPer1k: validCost.length ? unitCostPer1k(validCost) : null,
      serviceCount: dayRows.length,
      expectedServiceCount: expectedServicesCount,
      validP95Count: validP95.length,
      validCostCount: validCost.length,
      hasDataGap:
        missingServices > 0 ||
        validP95.length < dayRows.length ||
        validCost.length < dayRows.length,
      flags,
      missingServices,
    };
  });
}

function formatPct(rate) {
  return rate === null || rate === undefined || !Number.isFinite(rate)
    ? '—'
    : `${(rate * 100).toFixed(2)}%`;
}

function formatMs(ms) {
  return ms === null || ms === undefined || !Number.isFinite(ms)
    ? '—'
    : `${Math.round(ms).toLocaleString('en-US')} ms`;
}

function formatMoney(v) {
  return v === null || v === undefined || !Number.isFinite(v)
    ? '—'
    : `$${v.toFixed(2)}`;
}

function buildAlerts(serviceStats, fleetCostPer1k, missingCellsInRange) {
  const alerts = [];

  for (const s of serviceStats) {
    if (s.status === 'degrading' || s.status === 'watch') {
      const t = s.trend;
      const errMult =
        t.baselineErrorRate && t.recentErrorRate
          ? (t.recentErrorRate / t.baselineErrorRate).toFixed(1)
          : null;
      const p95Mult =
        t.baselineP95 && t.recentP95
          ? (t.recentP95 / t.baselineP95).toFixed(1)
          : null;

      const flatTraffic =
        t.trafficDeltaPct !== null && Math.abs(t.trafficDeltaPct) <= 20;
      const flatUnitCost =
        t.unitCostDeltaPct !== null && Math.abs(t.unitCostDeltaPct) <= 20;

      const causeHint =
        flatTraffic && flatUnitCost
          ? 'Traffic and unit cost stayed flat — points to a deploy, query/index regression, or upstream dependency issue rather than load growth.'
          : flatTraffic
            ? 'Traffic volume stayed flat while reliability degraded — investigate recent service or dependency changes.'
            : 'Check traffic surge alongside recent deploys or autoscaling limits.';

      const onsetPhrase = t.onsetDate ? ` since ${t.onsetDate}` : '';
      alerts.push({
        id: `trend-${s.service}`,
        kind: s.status === 'degrading' ? 'incident' : 'watch',
        severity: s.status === 'degrading' ? 'critical' : 'warning',
        service: s.service,
        region: s.region,
        onsetDate: t.onsetDate,
        title:
          s.status === 'degrading'
            ? `${s.service} (${s.region}) is degrading${onsetPhrase}`
            : `${s.service} (${s.region}) shows rising instability${onsetPhrase}`,
        summary: `Error rate ${errMult ? `rose ${errMult}×` : 'rose'} (${formatPct(t.baselineErrorRate)} → ${formatPct(t.recentErrorRate)}, latest ${formatPct(s.latestErrorRate)}) and p95 latency ${p95Mult ? `rose ${p95Mult}×` : 'rose'} (${formatMs(t.baselineP95)} → ${formatMs(t.recentP95)}, latest ${formatMs(s.latestP95Ms)}). ${causeHint}`,
        metrics: {
          baselineErrorRate: t.baselineErrorRate,
          recentErrorRate: t.recentErrorRate,
          latestErrorRate: s.latestErrorRate,
          baselineP95: t.baselineP95,
          recentP95: t.recentP95,
          latestP95: s.latestP95Ms,
          errorDeltaPct: t.errorDeltaPct,
          p95DeltaPct: t.p95DeltaPct,
        },
      });
    }
  }

  // Flag highest unit-cost outlier only when comparing multiple services.
  if (serviceStats.length >= 3 && fleetCostPer1k && fleetCostPer1k > 0) {
    const sortedByCpr = [...serviceStats]
      .filter((s) => s.costPer1k !== null)
      .sort((a, b) => b.costPer1k - a.costPer1k);
    const highest = sortedByCpr[0];
    if (highest && highest.costPer1k >= fleetCostPer1k * 3) {
      const ratio = (highest.costPer1k / fleetCostPer1k).toFixed(1);
      alerts.push({
        id: `cost-outlier-${highest.service}`,
        kind: 'efficiency',
        severity: 'info',
        service: highest.service,
        region: highest.region,
        onsetDate: null,
        title: `${highest.service} costs ${ratio}× the fleet average per 1k requests`,
        summary: `${formatMoney(highest.costPer1k)} / 1k req vs ${formatMoney(fleetCostPer1k)} / 1k req fleet-wide (${formatMs(highest.p95Ms)} avg p95 in ${highest.region}). Steady across the period — worth reviewing for caching or batching if spend matters.`,
        metrics: {
          serviceCostPer1k: highest.costPer1k,
          fleetCostPer1k,
          ratio: Number(ratio),
        },
      });
    }
  }

  // Also surface missing-day caveat only when a service actually has a gap in the window.
  if (missingCellsInRange.length > 0) {
    const cell = missingCellsInRange[0];
    const suspectNote = cell.suspectedQuarantinedRow
      ? ` A quarantined "${cell.suspectedQuarantinedRow.rawService}" row on ${cell.date} matches its profile.`
      : '';
    alerts.push({
      id: 'missing-cell-note',
      kind: 'data',
      severity: 'info',
      service: cell.service,
      region: null,
      onsetDate: cell.date,
      title: `${missingCellsInRange.length} missing service-day reading${missingCellsInRange.length === 1 ? '' : 's'} in range`,
      summary: `${cell.service} has no accepted row on ${cell.date}.${suspectNote} Daily averages adjust denominators automatically.`,
      metrics: null,
    });
  }

  return alerts;
}

function rowMatchesQuery(row, q) {
  if (!q) return true;
  const flagText = row.flags.map((f) => `${f} ${FLAG_SEARCH_LABELS[f] || ''}`).join(' ');
  const haystack = `${row.date} ${row.service} ${row.region} ${flagText}`.toLowerCase();
  return haystack.includes(q);
}

/**
 * Build the filtered dashboard payload consumed by GET /api/usage.
 */
export function buildUsageResponse(processed, query = {}, options = {}) {
  const serviceFilter =
    query.service && query.service !== 'all' ? String(query.service).trim().toLowerCase() : null;
  const fromFilter = query.from ? String(query.from).trim() : null;
  const toFilter = query.to ? String(query.to).trim() : null;
  const searchQuery = query.q ? String(query.q).trim().toLowerCase() : '';

  const filteredRows = processed.rows.filter((row) => {
    if (serviceFilter && row.service.toLowerCase() !== serviceFilter) return false;
    if (fromFilter && row.date < fromFilter) return false;
    if (toFilter && row.date > toFilter) return false;
    if (searchQuery && !rowMatchesQuery(row, searchQuery)) return false;
    return true;
  });

  // Use the selected date span (bounded by dataset min/max) so missing days stay visible on charts.
  const effectiveFrom = fromFilter && fromFilter >= processed.minDate ? fromFilter : processed.minDate;
  const effectiveTo = toFilter && toFilter <= processed.maxDate ? toFilter : processed.maxDate;
  const dateRangeDates = processed.expectedDates.filter(
    (d) => (!effectiveFrom || d >= effectiveFrom) && (!effectiveTo || d <= effectiveTo)
  );
  const activeDates =
    searchQuery && filteredRows.length
      ? [...new Set(filteredRows.map((r) => r.date))].sort()
      : dateRangeDates;

  const summary = computeSummary(filteredRows);

  // Period delta compares recent window vs immediately preceding equal window inside the active slice.
  let summaryDelta = null;
  const distinctFilteredDates = [...new Set(filteredRows.map((r) => r.date))].sort();
  if (distinctFilteredDates.length >= 4) {
    const windowSize = distinctFilteredDates.length >= 14 ? 7 : Math.floor(distinctFilteredDates.length / 2);
    const recentDates = new Set(distinctFilteredDates.slice(-windowSize));
    const priorDates = new Set(distinctFilteredDates.slice(-windowSize * 2, -windowSize));
    const recentRows = filteredRows.filter((r) => recentDates.has(r.date));
    const priorRows = filteredRows.filter((r) => priorDates.has(r.date));

    const recentSummary = computeSummary(recentRows);
    const priorSummary = computeSummary(priorRows);

    summaryDelta = {
      label: `last ${windowSize}d vs prior ${windowSize}d`,
      errorRatePct: pctChange(recentSummary.errorRate, priorSummary.errorRate),
      errorRatePp:
        recentSummary.errorRate !== null && priorSummary.errorRate !== null
          ? (recentSummary.errorRate - priorSummary.errorRate) * 100
          : null,
      p95Pct: pctChange(recentSummary.p95Ms, priorSummary.p95Ms),
      p95MsDiff:
        recentSummary.p95Ms !== null && priorSummary.p95Ms !== null
          ? recentSummary.p95Ms - priorSummary.p95Ms
          : null,
      avgDailyCostPct: pctChange(recentSummary.avgDailyCost, priorSummary.avgDailyCost),
      costPer1kPct: pctChange(recentSummary.costPer1k, priorSummary.costPer1k),
      requestsPct: pctChange(
        recentSummary.dayCount ? recentSummary.totalRequests / recentSummary.dayCount : null,
        priorSummary.dayCount ? priorSummary.totalRequests / priorSummary.dayCount : null
      ),
    };
  }

  // Always compute full-fleet service health for selector status dots & global degradation awareness.
  const fullServiceStats = buildServiceStats(
    processed.rows,
    processed.expectedDates,
    processed.dataQuality.missingCells
  );
  const serviceStatuses = Object.fromEntries(
    fullServiceStats.map((s) => [s.service, s.status])
  );

  const serviceStats = buildServiceStats(
    filteredRows,
    activeDates,
    processed.dataQuality.missingCells.filter(
      (c) => !serviceFilter || c.service.toLowerCase() === serviceFilter
    )
  );

  const expectedServicesCount = serviceFilter
    ? 1
    : searchQuery
      ? Math.max(1, new Set(filteredRows.map((r) => r.service)).size)
      : processed.canonicalServices.length;

  const timeseries = buildTimeseries(filteredRows, activeDates, expectedServicesCount);

  // Per-service compact daily series so the chart can overlay a focused/degraded service without extra requests.
  const seriesByService = {};
  for (const s of serviceStats) {
    const byDate = new Map(
      filteredRows.filter((r) => r.service === s.service).map((r) => [r.date, r])
    );
    seriesByService[s.service] = activeDates.map((date) => {
      const r = byDate.get(date);
      if (!r) {
        return {
          date,
          requests: null,
          errors: null,
          errorRate: null,
          p95Ms: null,
          costUsd: null,
          costPer1k: null,
          flags: ['missing_day'],
        };
      }
      return {
        date,
        requests: r.requests,
        errors: r.errors,
        errorRate: r.errorRate,
        p95Ms: r.p95_ms,
        costUsd: r.cost_usd,
        costPer1k: r.costPer1k,
        flags: r.flags,
      };
    });
  }

  const missingCellsInRange = processed.dataQuality.missingCells.filter((cell) => {
    if (serviceFilter && cell.service.toLowerCase() !== serviceFilter) return false;
    if (effectiveFrom && cell.date < effectiveFrom) return false;
    if (effectiveTo && cell.date > effectiveTo) return false;
    if (searchQuery && !`${cell.date} ${cell.service} missing`.toLowerCase().includes(searchQuery)) {
      return false;
    }
    return true;
  });

  const alerts = buildAlerts(serviceStats, summary.costPer1k, missingCellsInRange);
  const records = [...filteredRows].sort((a, b) =>
    a.date === b.date ? a.service.localeCompare(b.service) : b.date.localeCompare(a.date)
  );

  // Determine the single baseline reference value when focused on one service (or fleet).
  let baselineRef = null;
  if (serviceStats.length === 1) {
    const t = serviceStats[0].trend;
    baselineRef = {
      label: t.onsetDate ? `Baseline (pre-${t.onsetDate})` : 'Baseline',
      errorRate: t.baselineErrorRate,
      p95Ms: t.baselineP95,
      onsetDate: t.onsetDate,
    };
  }

  return {
    meta: {
      minDate: processed.minDate,
      maxDate: processed.maxDate,
      services: processed.canonicalServices,
      serviceStatuses,
      regions: processed.regions,
      filters: {
        service: serviceFilter || 'all',
        from: effectiveFrom,
        to: effectiveTo,
        q: query.q ? String(query.q).trim() : '',
      },
      rawRowCount: processed.dataQuality.rawRowCount,
      cleanRowCount: processed.dataQuality.cleanRowCount,
      filteredRowCount: filteredRows.length,
      expectedDayCount: processed.expectedDates.length,
      expectedCellCount: processed.dataQuality.expectedCellCount,
      sourceFile: options.sourceFile || 'service-usage.json',
      missingCells: missingCellsInRange,
    },
    summary,
    summaryDelta,
    baselineRef,
    alerts,
    services: serviceStats,
    timeseries,
    seriesByService,
    records,
    dataQuality: processed.dataQuality,
  };
}
