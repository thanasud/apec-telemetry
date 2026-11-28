import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Response, SidecarApp } from 'sidecar_sdk';
import { createTelemetryService } from '../../core/telemetry-service.mjs';

const SIDECAR_DIR = dirname(fileURLToPath(import.meta.url));
const DIST_HTML_PATH = resolve(SIDECAR_DIR, '../../dist/index.html');
const NO_STORE = { 'Cache-Control': 'no-store, no-cache, must-revalidate' };

const service = createTelemetryService();
const app = new SidecarApp();

function renderSidecarHtml() {
  if (!existsSync(DIST_HTML_PATH)) {
    return '<!doctype html><html><body style="font-family:system-ui;padding:24px;"><h3>APEC Telemetry UI not built</h3><p>Run <code>npm run build</code> in the plugin directory.</p></body></html>';
  }
  const rawHtml = readFileSync(DIST_HTML_PATH, 'utf8');
  if (rawHtml.includes('/preload.js')) return rawHtml;
  return rawHtml.replace('</head>', '  <script src="/preload.js"></script>\n</head>');
}

app.page('/', () => new Response(renderSidecarHtml(), {
  contentType: 'text/html; charset=utf-8',
  headers: NO_STORE,
}));

app.api('/api/telemetry', async (data) => {
  const sinceRev = Number(data?.sinceRev || 0);
  const waitMs = Number(data?.waitMs || 0);
  if (sinceRev > 0 && waitMs > 0) {
    await service.waitForNextRevision(sinceRev, waitMs);
  }
  const snapshot = await service.getSnapshot({
    conversationId: String(data?.conversationId || ''),
    agentId: String(data?.agentId || ''),
    forceQuota: data?.force === '1' || data?.force === true,
  });
  return new Response(JSON.stringify(snapshot), {
    contentType: 'application/json; charset=utf-8',
    headers: NO_STORE,
  });
}, 'GET');

app.api('/api/settings', (data) => {
  const updated = service.updateSettings(data || {});
  return new Response(JSON.stringify(updated), {
    contentType: 'application/json; charset=utf-8',
    headers: NO_STORE,
  });
}, 'POST');

app.api('/api/settings/reset', () => {
  const updated = service.resetSettings();
  return new Response(JSON.stringify(updated), {
    contentType: 'application/json; charset=utf-8',
    headers: NO_STORE,
  });
}, 'POST');

app.run();
