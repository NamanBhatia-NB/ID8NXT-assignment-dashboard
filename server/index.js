import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { processUsageData } from './dataPipeline.js';
import { buildUsageResponse } from './analytics.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DEFAULT_DATA_PATH = process.env.DATA_PATH
  ? path.resolve(process.env.DATA_PATH)
  : path.join(ROOT_DIR, 'data', 'service-usage.json');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function serveStaticFile(res, filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const stream = fs.createReadStream(filePath);
  stream.on('error', () => {
    if (!res.headersSent) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    }
    res.end('Not found');
  });
  res.writeHead(200, {
    'Content-Type': contentType,
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
    'X-Content-Type-Options': 'nosniff',
  });
  stream.pipe(res);
}

export function loadProcessedDataset(dataPath = DEFAULT_DATA_PATH) {
  const rawText = fs.readFileSync(dataPath, 'utf8');
  const rawRows = JSON.parse(rawText);
  return processUsageData(rawRows);
}

export function createApiServer({ dataPath = DEFAULT_DATA_PATH, distDir = DIST_DIR } = {}) {
  const resolvedDataPath = path.resolve(dataPath);
  const sourceFile = path.basename(resolvedDataPath);
  const resolvedDist = path.resolve(distDir);

  let cached = loadProcessedDataset(resolvedDataPath);
  let cachedStat = fs.statSync(resolvedDataPath);

  function getProcessedDataset() {
    const stat = fs.statSync(resolvedDataPath);
    if (stat.mtimeMs !== cachedStat.mtimeMs || stat.size !== cachedStat.size) {
      cached = loadProcessedDataset(resolvedDataPath);
      cachedStat = stat;
    }
    return cached;
  }

  return http.createServer((req, res) => {
    if (!req.url) {
      sendJson(res, 400, { error: 'Missing request URL.' });
      return;
    }

    const url = new URL(req.url, 'http://localhost');
    const pathname = url.pathname;

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendJson(res, 405, { error: 'Method not allowed.' });
      return;
    }

    if (pathname.startsWith('/api/')) {
      let processed;
      if (pathname === '/api/health' || pathname === '/api/usage' || pathname === '/api/quality') {
        try {
          processed = getProcessedDataset();
        } catch (err) {
          sendJson(res, 500, {
            error: `Failed to reload ${sourceFile}: ${err.message}`,
          });
          return;
        }
      }

      if (pathname === '/api/health') {
        sendJson(res, 200, {
          status: 'ok',
          sourceFile,
          rawRows: processed.dataQuality.rawRowCount,
          cleanRows: processed.dataQuality.cleanRowCount,
          services: processed.canonicalServices.length,
          minDate: processed.minDate,
          maxDate: processed.maxDate,
        });
        return;
      }

      if (pathname === '/api/usage') {
        const from = url.searchParams.get('from');
        const to = url.searchParams.get('to');
        if (from && !ISO_DATE_RE.test(from)) {
          sendJson(res, 400, { error: 'Invalid "from" date. Use YYYY-MM-DD.' });
          return;
        }
        if (to && !ISO_DATE_RE.test(to)) {
          sendJson(res, 400, { error: 'Invalid "to" date. Use YYYY-MM-DD.' });
          return;
        }
        if (from && to && from > to) {
          sendJson(res, 400, { error: '"from" date must be on or before "to" date.' });
          return;
        }

        const payload = buildUsageResponse(
          processed,
          {
            service: url.searchParams.get('service') || 'all',
            from: from || undefined,
            to: to || undefined,
            q: url.searchParams.get('q') || '',
          },
          { sourceFile }
        );
        sendJson(res, 200, payload);
        return;
      }

      if (pathname === '/api/quality') {
        sendJson(res, 200, processed.dataQuality);
        return;
      }

      sendJson(res, 404, { error: `Unknown API route: ${pathname}` });
      return;
    }

    // Serve built frontend assets from dist/ with path-traversal protection.
    if (!fs.existsSync(resolvedDist)) {
      res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Frontend build not found. Run "npm start" or "npm run build" first.');
      return;
    }

    let decodedPath;
    try {
      decodedPath = decodeURIComponent(pathname);
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad request');
      return;
    }

    const candidate = path.resolve(resolvedDist, `.${decodedPath}`);
    const isInsideDist =
      candidate === resolvedDist || candidate.startsWith(`${resolvedDist}${path.sep}`);

    if (!isInsideDist) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      serveStaticFile(res, candidate);
      return;
    }

    // SPA fallback for client routes without file extensions.
    const indexPath = path.join(resolvedDist, 'index.html');
    if (fs.existsSync(indexPath) && !path.extname(decodedPath)) {
      serveStaticFile(res, indexPath);
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  });
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === __filename;

if (isDirectRun) {
  const port = Number(process.env.PORT || 3000);
  const host = process.env.HOST || '127.0.0.1';
  const server = createApiServer();
  server.listen(port, host, () => {
    console.log(`Service Ops Brief running at http://${host}:${port}`);
    console.log(`  API: http://${host}:${port}/api/usage`);
  });
}
