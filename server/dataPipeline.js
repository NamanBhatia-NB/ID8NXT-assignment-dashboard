const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function isValidIsoDate(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  const match = DATE_RE.exec(trimmed);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

function isFiniteNonNegative(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

function enumerateDates(minDate, maxDate) {
  const result = [];
  const cursor = new Date(`${minDate}T00:00:00Z`);
  const end = new Date(`${maxDate}T00:00:00Z`);
  while (cursor <= end) {
    result.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return result;
}

function computeProfile(rows) {
  const reqs = rows.map((r) => r.requests).filter((v) => isFiniteNonNegative(v) && v > 0);
  const errRates = rows
    .filter((r) => r.requests > 0 && isFiniteNonNegative(r.errors))
    .map((r) => r.errors / r.requests);
  const p95s = rows.map((r) => r.p95_ms).filter((v) => isFiniteNonNegative(v));
  const cprs = rows
    .filter((r) => isFiniteNonNegative(r.cost_usd) && r.requests > 0)
    .map((r) => r.cost_usd / (r.requests / 1000));

  return {
    requests: median(reqs),
    errorRate: median(errRates),
    p95_ms: median(p95s),
    costPer1k: median(cprs),
  };
}

function profileDistance(row, profile) {
  const comparisons = [];
  const rowErrRate = row.requests > 0 ? row.errors / row.requests : null;
  const rowCostPer1k =
    isFiniteNonNegative(row.cost_usd) && row.requests > 0
      ? row.cost_usd / (row.requests / 1000)
      : null;

  const pairs = [
    [row.requests, profile.requests, 1],
    [rowErrRate, profile.errorRate, 0.0005],
    [row.p95_ms, profile.p95_ms, 1],
    [rowCostPer1k, profile.costPer1k, 0.01],
  ];

  for (const [actual, expected, eps] of pairs) {
    if (isFiniteNonNegative(actual) && isFiniteNonNegative(expected)) {
      comparisons.push(Math.abs(Math.log((actual + eps) / (expected + eps))));
    }
  }
  if (!comparisons.length) return Number.POSITIVE_INFINITY;
  return comparisons.reduce((sum, v) => sum + v, 0) / comparisons.length;
}

function pickCanonicalServiceNames(rawEntries) {
  const countsByKey = new Map();
  for (const entry of rawEntries) {
    const key = entry.serviceKey;
    const rawName = entry.rawService;
    if (!countsByKey.has(key)) countsByKey.set(key, new Map());
    const spellingCounts = countsByKey.get(key);
    spellingCounts.set(rawName, (spellingCounts.get(rawName) || 0) + 1);
  }

  const canonicalByKey = new Map();
  for (const [key, spellingCounts] of countsByKey.entries()) {
    let bestName = key;
    let bestCount = -1;
    for (const [name, count] of spellingCounts.entries()) {
      // Prefer highest frequency; break ties toward lowercase spelling.
      if (
        count > bestCount ||
        (count === bestCount && name === key)
      ) {
        bestName = name;
        bestCount = count;
      }
    }
    canonicalByKey.set(key, bestName);
  }
  return canonicalByKey;
}

function round(val, digits = 2) {
  if (val === null || val === undefined || !Number.isFinite(val)) return null;
  const factor = 10 ** digits;
  return Math.round(val * factor) / factor;
}

/**
 * Clean, validate, deduplicate, and audit raw service usage rows.
 * Never mutates input rows and never silently overwrites ambiguous identity or billing errors.
 */
export function processUsageData(rawRows) {
  if (!Array.isArray(rawRows)) {
    throw new Error('Expected raw service usage dataset to be a JSON array.');
  }

  const issues = [];
  const quarantinedRows = [];
  const validShapeEntries = [];

  rawRows.forEach((raw, index) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      quarantinedRows.push({ index, reason: 'invalid_row_type', raw });
      issues.push({
        id: `invalid-row-${index}`,
        type: 'invalid_row_quarantined',
        severity: 'high',
        date: null,
        service: null,
        rowIndices: [index],
        title: `Row ${index} is not an object`,
        detail: 'Quarantined malformed entry before aggregation.',
        action: 'Quarantined row',
        raw,
      });
      return;
    }

    const rawDate = typeof raw.date === 'string' ? raw.date.trim() : raw.date;
    const rawService = typeof raw.service === 'string' ? raw.service.trim() : '';
    const rawRegion = typeof raw.region === 'string' ? raw.region.trim() : '';

    if (!isValidIsoDate(rawDate) || !rawService || !rawRegion) {
      quarantinedRows.push({ index, reason: 'invalid_required_field', raw });
      issues.push({
        id: `invalid-field-${index}`,
        type: 'invalid_row_quarantined',
        severity: 'high',
        date: typeof rawDate === 'string' ? rawDate : null,
        service: rawService || null,
        rowIndices: [index],
        title: `Invalid required identifier at row ${index}`,
        detail: 'Missing or malformed date, service, or region.',
        action: 'Quarantined row',
        raw,
      });
      return;
    }

    if (!isFiniteNonNegative(raw.requests)) {
      quarantinedRows.push({ index, reason: 'invalid_requests', raw });
      issues.push({
        id: `invalid-req-${index}`,
        type: 'invalid_row_quarantined',
        severity: 'high',
        date: rawDate,
        service: rawService,
        rowIndices: [index],
        title: `Invalid request count for ${rawService} on ${rawDate}`,
        detail: `Expected a non-negative finite number, received ${JSON.stringify(raw.requests)}.`,
        action: 'Quarantined row',
        raw,
      });
      return;
    }

    if (!isFiniteNonNegative(raw.errors) || raw.errors > raw.requests) {
      quarantinedRows.push({ index, reason: 'invalid_errors', raw });
      issues.push({
        id: `invalid-err-${index}`,
        type: 'invalid_row_quarantined',
        severity: 'high',
        date: rawDate,
        service: rawService,
        rowIndices: [index],
        title: `Invalid error count for ${rawService} on ${rawDate}`,
        detail: `Errors (${JSON.stringify(raw.errors)}) must be a non-negative number <= requests (${raw.requests}).`,
        action: 'Quarantined row',
        raw,
      });
      return;
    }

    validShapeEntries.push({
      index,
      date: rawDate,
      rawService,
      serviceKey: rawService.toLowerCase(),
      region: rawRegion,
      requests: raw.requests,
      errors: raw.errors,
      p95_ms: raw.p95_ms,
      cost_usd: raw.cost_usd,
      raw,
    });
  });

  const canonicalByKey = pickCanonicalServiceNames(validShapeEntries);

  // Step 1: Remove exact duplicate rows (same date, canonical service, region, and metrics).
  const exactSeen = new Map();
  const dedupedEntries = [];
  let duplicateCount = 0;

  for (const entry of validShapeEntries) {
    const canonicalService = canonicalByKey.get(entry.serviceKey);
    const sig = [
      entry.date,
      canonicalService,
      entry.region,
      entry.requests,
      entry.errors,
      entry.p95_ms === undefined ? 'undef' : String(entry.p95_ms),
      entry.cost_usd === undefined ? 'undef' : String(entry.cost_usd),
    ].join('|');

    if (exactSeen.has(sig)) {
      duplicateCount += 1;
      const first = exactSeen.get(sig);
      issues.push({
        id: `dup-${entry.index}`,
        type: 'duplicate_removed',
        severity: 'medium',
        date: entry.date,
        service: canonicalService,
        rowIndices: [first.index, entry.index],
        title: `Exact duplicate removed for ${canonicalService} (${entry.date})`,
        detail: `Row ${entry.index} is identical to row ${first.index} (${entry.requests.toLocaleString('en-US')} req, ${entry.errors} err, ${entry.p95_ms ?? 'null'} ms, $${entry.cost_usd}).`,
        action: 'Dropped duplicate copy',
        raw: entry.raw,
      });
      continue;
    }

    exactSeen.set(sig, entry);
    dedupedEntries.push({ ...entry, service: canonicalService });
  }

  // Step 2: Detect same-(date, canonicalService) collisions (e.g., casing variants with conflicting telemetry).
  const byDateService = new Map();
  for (const entry of dedupedEntries) {
    const key = `${entry.date}|${entry.service}`;
    if (!byDateService.has(key)) byDateService.set(key, []);
    byDateService.get(key).push(entry);
  }

  const unambiguousEntries = [];
  const pendingCollisions = [];

  for (const group of byDateService.values()) {
    if (group.length === 1) {
      const only = group[0];
      if (only.rawService !== only.service) {
        issues.push({
          id: `case-norm-${only.index}`,
          type: 'service_case_normalized',
          severity: 'low',
          date: only.date,
          service: only.service,
          rowIndices: [only.index],
          title: `Normalized service casing on ${only.date}`,
          detail: `Mapped "${only.rawService}" to "${only.service}" (no conflicting row on that date).`,
          action: `Normalized to ${only.service}`,
          raw: only.raw,
        });
      }
      unambiguousEntries.push(only);
      continue;
    }

    const canonicalMatches = group.filter((e) => e.rawService === e.service);
    const nonCanonical = group.filter((e) => e.rawService !== e.service);

    if (canonicalMatches.length >= 1) {
      unambiguousEntries.push(canonicalMatches[0]);
      for (const extra of canonicalMatches.slice(1)) {
        pendingCollisions.push({ entry: extra, reason: 'conflicting_duplicate_quarantined' });
      }
      for (const variant of nonCanonical) {
        pendingCollisions.push({ entry: variant, reason: 'service_collision_quarantined' });
      }
    } else {
      unambiguousEntries.push(group[0]);
      for (const extra of group.slice(1)) {
        pendingCollisions.push({ entry: extra, reason: 'service_collision_quarantined' });
      }
    }
  }

  // Build baseline profiles from unambiguous entries so diagnostics are data-driven.
  const canonicalServices = [...new Set(unambiguousEntries.map((e) => e.service))].sort();
  const entriesByService = new Map();
  for (const s of canonicalServices) entriesByService.set(s, []);
  for (const e of unambiguousEntries) entriesByService.get(e.service).push(e);

  const profiles = new Map();
  for (const [service, list] of entriesByService.entries()) {
    profiles.set(service, computeProfile(list));
  }

  const datesPresentByDate = new Map();
  for (const e of unambiguousEntries) {
    if (!datesPresentByDate.has(e.date)) datesPresentByDate.set(e.date, new Set());
    datesPresentByDate.get(e.date).add(e.service);
  }

  // Record quarantined collisions with telemetry profile matching against missing services on that date.
  const suspectedByMissingCell = new Map();
  for (const { entry, reason } of pendingCollisions) {
    const presentOnDate = datesPresentByDate.get(entry.date) || new Set();
    const missingOnDate = canonicalServices.filter((s) => !presentOnDate.has(s));
    const collidingProfile = profiles.get(entry.service);
    const collidingDistance = collidingProfile
      ? profileDistance(entry, collidingProfile)
      : Number.POSITIVE_INFINITY;

    let suspectedService = null;
    let suspectedDistance = Number.POSITIVE_INFINITY;
    for (const candidate of missingOnDate) {
      const dist = profileDistance(entry, profiles.get(candidate));
      if (dist < suspectedDistance) {
        suspectedDistance = dist;
        suspectedService = candidate;
      }
    }

    const rowErrPct = entry.requests > 0 ? round((entry.errors / entry.requests) * 100, 3) : null;
    const rowCpr =
      isFiniteNonNegative(entry.cost_usd) && entry.requests > 0
        ? round(entry.cost_usd / (entry.requests / 1000), 3)
        : null;

    let evidence = null;
    if (
      suspectedService &&
      suspectedDistance < 0.35 &&
      suspectedDistance * 2 < collidingDistance
    ) {
      const suspectProfile = profiles.get(suspectedService);
      evidence = {
        suspectedService,
        row: {
          requests: entry.requests,
          errorRatePct: rowErrPct,
          p95_ms: entry.p95_ms,
          cost_usd: entry.cost_usd,
          costPer1k: rowCpr,
        },
        collidingMedian: {
          service: entry.service,
          requests: Math.round(collidingProfile.requests),
          errorRatePct: round(collidingProfile.errorRate * 100, 3),
          p95_ms: Math.round(collidingProfile.p95_ms),
          costPer1k: round(collidingProfile.costPer1k, 3),
        },
        suspectedMedian: {
          service: suspectedService,
          requests: Math.round(suspectProfile.requests),
          errorRatePct: round(suspectProfile.errorRate * 100, 3),
          p95_ms: Math.round(suspectProfile.p95_ms),
          costPer1k: round(suspectProfile.costPer1k, 3),
        },
      };
      suspectedByMissingCell.set(`${entry.date}|${suspectedService}`, {
        rawService: entry.rawService,
        rowIndex: entry.index,
      });
    } else {
      suspectedService = null;
    }

    quarantinedRows.push({
      index: entry.index,
      reason,
      suspectedService,
      evidence,
      raw: entry.raw,
    });

    const title =
      reason === 'service_collision_quarantined'
        ? `Quarantined "${entry.rawService}" collision on ${entry.date}`
        : `Quarantined conflicting duplicate for ${entry.service} on ${entry.date}`;

    const detail = suspectedService
      ? `"${entry.rawService}" collides with an existing "${entry.service}" row on ${entry.date}, while "${suspectedService}" is missing that same day. Telemetry (${entry.requests.toLocaleString('en-US')} req, ${entry.p95_ms ?? 'null'} ms p95, $${rowCpr}/1k) closely matches "${suspectedService}" (~${Math.round(evidence.suspectedMedian.requests).toLocaleString('en-US')} req, ${evidence.suspectedMedian.p95_ms} ms, $${evidence.suspectedMedian.costPer1k}/1k), not "${entry.service}" (~${Math.round(evidence.collidingMedian.requests).toLocaleString('en-US')} req, ${evidence.collidingMedian.p95_ms} ms, $${evidence.collidingMedian.costPer1k}/1k).`
      : `Multiple conflicting entries share (${entry.date}, ${entry.service}). Held out so neither volume nor latency is corrupted.`;

    issues.push({
      id: `quarantine-${entry.index}`,
      type: reason,
      severity: 'high',
      date: entry.date,
      service: entry.service,
      suspectedService,
      rowIndices: [entry.index],
      title,
      detail,
      action: suspectedService
        ? `Quarantined — confirm whether this belongs to ${suspectedService}`
        : 'Quarantined pending verification',
      evidence,
      raw: entry.raw,
    });
  }

  // Step 3: Field-level sanitization (never coerce null p95 to 0; exclude negative costs from spend sums).
  let negativeCostCount = 0;
  let missingP95Count = 0;
  let missingCostCount = 0;

  const cleanRows = unambiguousEntries.map((entry) => {
    const flags = [];
    const profile = profiles.get(entry.service);

    let p95Ms = entry.p95_ms;
    let rawP95Ms = undefined;
    if (!isFiniteNonNegative(p95Ms)) {
      rawP95Ms = p95Ms;
      p95Ms = null;
      missingP95Count += 1;
      flags.push('missing_p95');
      issues.push({
        id: `missing-p95-${entry.index}`,
        type: 'missing_p95',
        severity: 'medium',
        date: entry.date,
        service: entry.service,
        rowIndices: [entry.index],
        title: `Missing p95 latency for ${entry.service} (${entry.date})`,
        detail: `Raw p95_ms was ${JSON.stringify(rawP95Ms)}. Preserved requests, errors, and cost while excluding this day from latency averages and rendering a chart gap instead of 0 ms.`,
        action: 'Kept row; excluded from latency metrics',
        raw: entry.raw,
      });
    }

    let costUsd = entry.cost_usd;
    let rawCostUsd = undefined;
    if (typeof costUsd === 'number' && Number.isFinite(costUsd) && costUsd < 0) {
      rawCostUsd = costUsd;
      costUsd = null;
      negativeCostCount += 1;
      flags.push('negative_cost_excluded');

      const implied =
        profile && isFiniteNonNegative(profile.costPer1k)
          ? round((entry.requests / 1000) * profile.costPer1k, 2)
          : null;
      const signFlipNote =
        implied !== null
          ? ` Normal cost at ~$${round(profile.costPer1k, 2)}/1k req would be ~$${implied.toFixed(2)}, close to |${rawCostUsd.toFixed(2)}| (likely sign flip or credit).`
          : '';

      issues.push({
        id: `neg-cost-${entry.index}`,
        type: 'negative_cost_excluded',
        severity: 'high',
        date: entry.date,
        service: entry.service,
        rowIndices: [entry.index],
        title: `Negative cost excluded for ${entry.service} (${entry.date})`,
        detail: `Raw cost_usd was ${rawCostUsd.toFixed(2)}.${signFlipNote} Excluded from spend totals rather than flipping the sign without billing confirmation.`,
        action: 'Kept traffic/error metrics; excluded from spend',
        raw: entry.raw,
      });
    } else if (!isFiniteNonNegative(costUsd)) {
      rawCostUsd = costUsd;
      costUsd = null;
      missingCostCount += 1;
      flags.push('missing_cost');
      issues.push({
        id: `missing-cost-${entry.index}`,
        type: 'missing_cost',
        severity: 'medium',
        date: entry.date,
        service: entry.service,
        rowIndices: [entry.index],
        title: `Missing cost for ${entry.service} (${entry.date})`,
        detail: `Raw cost_usd was ${JSON.stringify(rawCostUsd)}. Excluded from spend totals.`,
        action: 'Kept traffic/error metrics; excluded from spend',
        raw: entry.raw,
      });
    }

    const row = {
      date: entry.date,
      service: entry.service,
      region: entry.region,
      requests: entry.requests,
      errors: entry.errors,
      p95_ms: p95Ms,
      cost_usd: costUsd,
      errorRate: entry.requests > 0 ? entry.errors / entry.requests : null,
      costPer1k:
        costUsd !== null && entry.requests > 0
          ? costUsd / (entry.requests / 1000)
          : null,
      flags,
    };
    if (rawCostUsd !== undefined) row.raw_cost_usd = rawCostUsd;
    if (rawP95Ms !== undefined) row.raw_p95_ms = rawP95Ms;
    return row;
  });

  cleanRows.sort((a, b) =>
    a.date === b.date ? a.service.localeCompare(b.service) : a.date.localeCompare(b.date)
  );

  // Step 4: Completeness check across expected date × service matrix.
  const allDates = cleanRows.map((r) => r.date);
  const minDate = allDates.length ? allDates[0] : null;
  const maxDate = allDates.length ? allDates[allDates.length - 1] : null;
  const expectedDates = minDate && maxDate ? enumerateDates(minDate, maxDate) : [];

  const presentCells = new Set(cleanRows.map((r) => `${r.date}|${r.service}`));
  const missingCells = [];
  for (const date of expectedDates) {
    for (const service of canonicalServices) {
      const key = `${date}|${service}`;
      if (!presentCells.has(key)) {
        const suspect = suspectedByMissingCell.get(key) || null;
        missingCells.push({
          date,
          service,
          suspectedQuarantinedRow: suspect,
        });
      }
    }
  }

  const severityOrder = { high: 0, medium: 1, low: 2 };
  issues.sort((a, b) => {
    const sevDiff = (severityOrder[a.severity] ?? 3) - (severityOrder[b.severity] ?? 3);
    if (sevDiff !== 0) return sevDiff;
    return (a.date || '').localeCompare(b.date || '');
  });

  const regions = [...new Set(cleanRows.map((r) => r.region))].sort();

  return {
    rows: cleanRows,
    canonicalServices,
    regions,
    minDate,
    maxDate,
    expectedDates,
    dataQuality: {
      rawRowCount: rawRows.length,
      cleanRowCount: cleanRows.length,
      expectedDayCount: expectedDates.length,
      expectedCellCount: expectedDates.length * canonicalServices.length,
      duplicateCount,
      quarantinedCount: quarantinedRows.length,
      negativeCostCount,
      missingP95Count,
      missingCostCount,
      missingCellCount: missingCells.length,
      totalIssues: issues.length,
      issues,
      quarantinedRows,
      missingCells,
    },
  };
}
