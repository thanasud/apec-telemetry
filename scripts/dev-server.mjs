import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createTelemetryService } from '../core/telemetry-service.mjs';

const port = Number(process.env.APEC_DEV_PORT || 4319);
const distHtml = resolve(import.meta.dirname, '../dist/index.html');
const service = createTelemetryService();

const server = createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://127.0.0.1:${port}`);

  if (url.pathname === '/api/telemetry' && req.method === 'GET') {
    const sinceRev = Number(url.searchParams.get('sinceRev') || 0);
    const waitMs = Number(url.searchParams.get('waitMs') || 0);
    if (sinceRev > 0 && waitMs > 0) {
      await service.waitForNextRevision(sinceRev, waitMs);
    }
    const snap = await service.getSnapshot({
      conversationId: url.searchParams.get('conversationId') || '',
      agentId: url.searchParams.get('agentId') || '',
      forceQuota: url.searchParams.get('force') === '1',
    });
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(snap));
    return;
  }

  if (url.pathname === '/api/settings' && req.method === 'POST') {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      try {
        const patch = body ? JSON.parse(body) : {};
        const next = service.updateSettings(patch);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(next));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: err.message }));
      }
    });
    return;
  }

  if (url.pathname === '/api/settings/reset' && req.method === 'POST') {
    const next = service.resetSettings();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(next));
    return;
  }

  if (url.pathname === '/' && req.method === 'GET') {
    const html = existsSync(distHtml)
      ? readFileSync(distHtml, 'utf8')
      : '<h3>Run npm run build first, or open Vite dev server on :5173</h3>';
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
    return;
  }

  res.writeHead(404);
  res.end('Not found');
});

server.listen(port, '127.0.0.1', () => {
  console.log(`[apec-telemetry] dev API server listening on http://127.0.0.1:${port}`);
});
