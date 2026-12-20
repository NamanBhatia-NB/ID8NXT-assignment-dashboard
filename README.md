# Service Ops Brief

A single-screen morning operations dashboard for 30 days of usage telemetry across eight services (`Oct 1–30, 2026`), built so an ops lead can spot what needs attention in under a minute.

## Run with one command

Requires Node.js 18.18+ (tested on Node 24.18). No database, Docker, or environment variables needed.

```bash
npm install
npm start
```

`npm start` builds the React frontend and starts the Node API + static server at **http://127.0.0.1:3000** (override with `PORT=xxxx`). Edits to `data/service-usage.json` reload automatically on the next API request without restarting, and you can point at another file matching the same schema with `DATA_PATH=/path/to/file.json npm start`.

### GitHub Pages deployment (GitHub Actions)

Because GitHub Pages serves static files only, [`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) builds the app with `VITE_STATIC_MODE=true` and `VITE_BASE_PATH="/<repo-name>/"`, copies `data/service-usage.json` into `dist/data/`, and runs the exact same shared `server/dataPipeline.js` and `server/analytics.js` modules in the browser. In GitHub **Settings → Pages → Build and deployment**, set **Source** to **GitHub Actions**.

To run the automated tests and typecheck:

```bash
npm test
npm run typecheck
```

## What's included

**Core**
- **API (`server/index.js`)**: zero-dependency `node:http` server serving `GET /api/usage` (with `service`, `from`, `to`, and `q` query filters), `GET /api/quality`, `GET /api/health`, and the built UI from `dist/`.
- **Three decision-ready numbers**:
  1. **Error rate (request-weighted)** — avoids skewing averages toward low-volume services like `reports`.
  2. **p95 latency (request-weighted)** — excludes `null` latency rows and displays how many were excluded.
  3. **Spend & unit cost (`$/1k req`)** — excludes negative billing rows and normalizes spend against traffic so weekend dips and missing days do not create false alarms.
- **Filter by service** (dropdown, clickable comparison bars, and clickable table rows).

**Stretches**
- **Date range filter & search**: `30d` / `14d` / `7d` presets, explicit `From` / `To` date inputs, and live search across service, region, date, and data-quality flags (e.g., `eu-west-1`, `missing`, `negative`). Filters stay synced in the URL query string.
- **Automatic operational callouts**:
  - Flags **`search` (`ap-southeast-1`)** as degrading since **`2026-10-21`** (error rate rose **4.4×**, `0.61% → 2.70%`, latest `3.59%`; p95 latency rose **4.5×**, `245 ms → 1,105 ms`, latest `1,389 ms`) while traffic and unit cost stayed flat — pointing to a deploy, query/index regression, or dependency issue rather than load growth.
  - Notes **`reports` (`eu-west-1`)** costs **12.0×** the fleet average per 1k requests (`$4.55` vs `$0.38`), steady across the month.
  - Surfaces missing/flagged rows directly on the charts (gaps + amber warning markers) and in the **Data quality audit** tab.
- **Tests (`tests/dataPipeline.test.js`)**: Node built-in test runner (`node --test`) verifying real dataset cleaning, degradation detection, synthetic malformed rows, and live HTTP API validation.

## Rough edges found & how they were handled

Raw data in `data/service-usage.json` (`241` rows) is never mutated. All cleaning happens deterministically in `server/dataPipeline.js` at startup, reconciling to **`239` clean rows** out of **`240` expected service-days** (`30 × 8`).

| Issue | Row(s) | What was done & why |
|---|---|---|
| **Exact duplicate** | `2026-10-12`, `payments-api` (rows 89 & 90) | Dropped the identical duplicate copy so volume, errors, and spend are not double-counted. Logged in the audit trail. |
| **Case-variant collision (likely mislabeled `web-gateway` row)** | `2026-10-19`, `"Payments-API"` (row 151) | **Did not blindly lowercase/merge** into `payments-api` (which already has a valid row that day) **and did not silently reassign** it without upstream confirmation. Quarantined the row and attached telemetry evidence: `588,035` req, `0.125%` error rate, `46 ms` p95, and `$0.250/1k req` match the missing `web-gateway` baseline (`~547k` avg req, `45 ms`, `$0.242/1k`), not `payments-api` (`~82k` avg req, `180 ms`, `$0.989/1k`). |
| **Missing latency (`p95_ms: null`)** | `2026-10-05` `media-resize`, `2026-10-15` `auth-api` | Kept both rows for valid requests, errors, and cost. Preserved `p95_ms` as `null` (never coerced to `0`), excluded them from latency averages, and rendered visible gaps/markers on the chart. |
| **Negative cost (`cost_usd: -130.28`)** | `2026-10-09`, `search` (row 66) | Kept the row for traffic, errors, and latency. Excluded `cost_usd` from spend totals rather than flipping the sign blindly — logged the raw value and noted that normal spend at `~$0.50/1k req` is `~$137`, close to `|$130.28|` (likely sign flip or credit pending billing verification). |

Also accounted for **weekend traffic dips** (~40–45% lower volume on Saturdays/Sundays across every service) by comparing rate-normalized metrics and multi-day windows rather than flagging weekends as incidents.

## How I checked my work

- Ran `npm test` (4 test suites covering real dataset reconciliation, `search` onset detection and no-`NaN` summary formatting, synthetic edge cases, and live HTTP routes/validation) — all pass.
- Ran `npm run typecheck` (`tsc --noEmit`) and `npm run build` (`vite build`) — zero errors.
- Smoke-tested the live running server against `/`, built JS/CSS assets, `/api/health`, `/api/usage` (fleet, `service=search`, 7-day range, `q=eu-west-1`, `q=missing`, `q=negative`), and verified encoded path traversal (`/%2e%2e/%2e%2e/package.json`) returns `404` without leaving `dist/`. That live check caught a property-name typo (`latestP95` vs `latestP95Ms`) that produced `latest NaN ms` in the `search` alert summary — fixed and locked down with a test assertion.
- Note on browser verification: headless Chrome remote debugging was unavailable in this environment, so I verified the API payloads, types, and bundle output programmatically rather than attaching to a live browser session.

## One thing I'd change

**Add a human-confirmed override workflow backed by a persistent store (e.g., SQLite or Postgres) instead of stateless startup cleaning.** Right now the pipeline responsibly quarantines the `2026-10-19` `"Payments-API"` collision and excludes `search`'s `-$130.28` billing entry, but an ops lead still can't click *"Confirm remap to `web-gateway`"* or *"Verify as billing credit"* with an auditable author/timestamp — and upstream ingestion keeps re-running from the flat JSON file. Persisting raw ingested batches, operator resolutions, and alert acknowledgments (alongside **day-of-week-aware baselines** so weekday/weekend mix never nudges short-window deltas) would turn this morning brief into a production operations tool.

## Project structure

```text
data/
  service-usage.json               # Unmodified source dataset (241 rows)
server/
  dataPipeline.js                  # Pure cleaning, dedup, quarantine & audit engine
  analytics.js                     # Filtering, KPI aggregation, trend & onset detection
  index.js                         # Zero-dep HTTP API + static file server
src/
  App.tsx                          # Header, sticky filters, layout & URL-synced state
  components/
    InsightBanner.tsx              # Auto-detected degradation & efficiency callouts
    KpiCards.tsx                   # 3 decision-ready KPI cards with data caveats
    TrendChart.tsx                 # Metric time-series chart with baseline, onset & gaps
    ServiceComparisonChart.tsx     # Clickable horizontal service comparison bars
    ServiceTable.tsx               # Sortable 8-service triage table with sparklines
    RecordsAndQualityPanel.tsx     # Paginated daily rows & full data quality audit
    Sparkline.tsx                  # Lightweight SVG sparkline with null-gap support
  utils/format.ts                  # Consistent number, currency, date & flag formatters
  types.ts                         # Shared API response types
tests/
  dataPipeline.test.js             # Unit + HTTP API integration tests
```
