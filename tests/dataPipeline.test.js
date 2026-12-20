import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { processUsageData } from '../server/dataPipeline.js';
import { buildUsageResponse } from '../server/analytics.js';
import { createApiServer } from '../server/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REAL_DATA_PATH = path.resolve(__dirname, '..', 'data', 'service-usage.json');

test('handles all rough edges in real service-usage.json without corrupting metrics', () => {
  const raw = JSON.parse(fs.readFileSync(REAL_DATA_PATH, 'utf8'));
  const processed = processUsageData(raw);

  assert.equal(processed.dataQuality.rawRowCount, 241);
  assert.equal(processed.dataQuality.duplicateCount, 1);
  assert.equal(processed.dataQuality.quarantinedCount, 1);
  assert.equal(processed.dataQuality.missingP95Count, 2);
  assert.equal(processed.dataQuality.negativeCostCount, 1);
  assert.equal(processed.dataQuality.cleanRowCount, 239);
  assert.equal(processed.dataQuality.expectedCellCount, 240);
  assert.equal(processed.dataQuality.missingCellCount, 1);
  assert.equal(processed.canonicalServices.length, 8);

  // Exact duplicate on 2026-10-12 for payments-api is removed once.
  const oct12Payments = processed.rows.filter(
    (r) => r.date === '2026-10-12' && r.service === 'payments-api'
  );
  assert.equal(oct12Payments.length, 1);
  assert.equal(oct12Payments[0].requests, 92895);

  // Mis-cased colliding Payments-API on 2026-10-19 is quarantined, not merged into payments-api.
  const oct19Payments = processed.rows.filter(
    (r) => r.date === '2026-10-19' && r.service === 'payments-api'
  );
  assert.equal(oct19Payments.length, 1);
  assert.equal(oct19Payments[0].requests, 95398);

  const quarantined = processed.dataQuality.quarantinedRows[0];
  assert.equal(quarantined.raw.service, 'Payments-API');
  assert.equal(quarantined.suspectedService, 'web-gateway');

  // Missing cell points cleanly to web-gateway on 2026-10-19.
  assert.deepEqual(
    processed.dataQuality.missingCells.map((c) => `${c.date}|${c.service}`),
    ['2026-10-19|web-gateway']
  );

  // Null p95_ms stays null (never coerced to 0).
  const mediaOct5 = processed.rows.find(
    (r) => r.date === '2026-10-05' && r.service === 'media-resize'
  );
  assert.equal(mediaOct5.p95_ms, null);
  assert.ok(mediaOct5.flags.includes('missing_p95'));

  const authOct15 = processed.rows.find(
    (r) => r.date === '2026-10-15' && r.service === 'auth-api'
  );
  assert.equal(authOct15.p95_ms, null);
  assert.ok(authOct15.flags.includes('missing_p95'));

  // Negative cost for search on 2026-10-09 is excluded from spend while traffic/errors remain.
  const searchOct9 = processed.rows.find(
    (r) => r.date === '2026-10-09' && r.service === 'search'
  );
  assert.equal(searchOct9.cost_usd, null);
  assert.equal(searchOct9.raw_cost_usd, -130.28);
  assert.equal(searchOct9.requests, 273809);
  assert.ok(searchOct9.flags.includes('negative_cost_excluded'));
});

test('auto-detects search degradation starting 2026-10-21 and excludes bad values from aggregates', () => {
  const raw = JSON.parse(fs.readFileSync(REAL_DATA_PATH, 'utf8'));
  const processed = processUsageData(raw);
  const full = buildUsageResponse(processed, {});

  const searchAlert = full.alerts.find(
    (a) => a.service === 'search' && a.kind === 'incident'
  );
  assert.ok(searchAlert, 'Expected a critical degradation alert for search');
  assert.equal(searchAlert.onsetDate, '2026-10-21');
  assert.ok(searchAlert.summary.includes('1,389 ms'), `Expected latest p95 in summary: ${searchAlert.summary}`);
  assert.ok(!searchAlert.summary.includes('NaN') && !searchAlert.summary.includes('undefined'));

  const reportsAlert = full.alerts.find(
    (a) => a.service === 'reports' && a.kind === 'efficiency'
  );
  assert.ok(reportsAlert, 'Expected a unit-cost efficiency insight for reports');

  // Filtering to search should exclude its negative cost from totalCost and keep $/1k req realistic (~$0.50).
  const searchOnly = buildUsageResponse(processed, { service: 'search' });
  assert.equal(searchOnly.summary.validCostCount, 29);
  assert.equal(searchOnly.summary.excludedCostCount, 1);
  assert.ok(searchOnly.summary.costPer1k > 0.45 && searchOnly.summary.costPer1k < 0.55);

  // Date range and search filters narrow records cleanly.
  const ranged = buildUsageResponse(processed, {
    from: '2026-10-26',
    to: '2026-10-30',
    q: 'eu-west-1',
  });
  assert.equal(ranged.records.length, 5);
  assert.ok(ranged.records.every((r) => r.service === 'reports'));
});

test('synthetic edge cases: unambiguous casing normalization, impossible errors, and invalid dates', () => {
  const synthetic = [
    { date: '2026-10-01', service: 'alpha', region: 'us-east-1', requests: 1000, errors: 10, p95_ms: 100, cost_usd: 10 },
    { date: '2026-10-02', service: 'Alpha', region: 'us-east-1', requests: 1100, errors: 12, p95_ms: 105, cost_usd: 11 },
    { date: '2026-10-02', service: 'alpha', region: 'us-east-1', requests: 500, errors: 600, p95_ms: 80, cost_usd: 5 },
    { date: '2026-02-30', service: 'alpha', region: 'us-east-1', requests: 500, errors: 1, p95_ms: 80, cost_usd: 5 },
    { date: '2026-10-03', service: 'alpha', region: 'us-east-1', requests: 1000, errors: 5, p95_ms: -20, cost_usd: -4 },
  ];

  const processed = processUsageData(synthetic);
  assert.equal(processed.dataQuality.cleanRowCount, 3);
  assert.equal(processed.dataQuality.quarantinedCount, 2);
  assert.equal(processed.rows.find((r) => r.date === '2026-10-02').service, 'alpha');
  assert.equal(processed.rows.find((r) => r.date === '2026-10-03').p95_ms, null);
  assert.equal(processed.rows.find((r) => r.date === '2026-10-03').cost_usd, null);
});

test('HTTP API serves health, filtered usage, quality report, and validates bad query dates', async () => {
  const server = createApiServer({ dataPath: REAL_DATA_PATH });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.status, 'ok');
    assert.equal(health.cleanRows, 239);

    const usageRes = await fetch(`${baseUrl}/api/usage?service=auth-api&from=2026-10-14&to=2026-10-16`);
    assert.equal(usageRes.status, 200);
    const usage = await usageRes.json();
    assert.equal(usage.records.length, 3);
    assert.equal(usage.summary.excludedP95Count, 1);

    const badDateRes = await fetch(`${baseUrl}/api/usage?from=not-a-date`);
    assert.equal(badDateRes.status, 400);

    const reversedRes = await fetch(`${baseUrl}/api/usage?from=2026-10-20&to=2026-10-10`);
    assert.equal(reversedRes.status, 400);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('HTTP API hot-reloads modified JSON files and exposes dynamic matrix counts', async () => {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'service-ops-test-'));
  const tempFile = path.join(tempDir, 'custom-usage.json');

  const initialRows = [
    { date: '2026-11-01', service: 'svc-a', region: 'us-west-2', requests: 1000, errors: 5, p95_ms: 90, cost_usd: 10 },
    { date: '2026-11-02', service: 'svc-a', region: 'us-west-2', requests: 1200, errors: 6, p95_ms: 95, cost_usd: 12 },
  ];
  fs.writeFileSync(tempFile, JSON.stringify(initialRows), 'utf8');

  const server = createApiServer({ dataPath: tempFile });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const first = await (await fetch(`${baseUrl}/api/usage`)).json();
    assert.equal(first.meta.sourceFile, 'custom-usage.json');
    assert.equal(first.meta.expectedDayCount, 2);
    assert.equal(first.meta.expectedCellCount, 2);
    assert.deepEqual(first.meta.services, ['svc-a']);

    const updatedRows = [
      ...initialRows,
      { date: '2026-11-03', service: 'svc-b', region: 'eu-central-1', requests: 500, errors: 2, p95_ms: 140, cost_usd: 8 },
    ];
    fs.writeFileSync(tempFile, JSON.stringify(updatedRows), 'utf8');

    const second = await (await fetch(`${baseUrl}/api/usage`)).json();
    assert.equal(second.meta.expectedDayCount, 3);
    assert.equal(second.meta.expectedCellCount, 6);
    assert.deepEqual(second.meta.services, ['svc-a', 'svc-b']);
    assert.equal(second.dataQuality.cleanRowCount, 3);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});
