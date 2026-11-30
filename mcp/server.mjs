import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createTelemetryService } from '../core/telemetry-service.mjs';

const MCP_DIR = dirname(fileURLToPath(import.meta.url));
const DIST_HTML_PATH = resolve(MCP_DIR, '../dist/index.html');
const UI_RESOURCE_URI = 'ui://apec-telemetry/dashboard.html';
const SUPPORTED_VERSIONS = new Set(['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']);

const TOOLS = [
  {
    name: 'open_telemetry',
    title: 'APEC Telemetry',
    description:
      'Open the APEC Telemetry dashboard (Model Orchestrator live tracker, Context Window breakdown, and Quota usage) and return a concise summary.',
    inputSchema: {
      type: 'object',
      properties: {
        conversationId: {
          type: 'string',
          description: 'Optional conversation UUID to inspect. Defaults to the active conversation.',
        },
      },
      additionalProperties: false,
    },
    _meta: {
      ui: { resourceUri: UI_RESOURCE_URI },
      'com.google.antigravity/ui': {
        entrypoints: [
          { type: 'global', title: 'APEC Telemetry' },
        ],
      },
    },
  },
  {
    name: 'apec_get_telemetry',
    title: 'Get APEC Telemetry Snapshot',
    description: 'App-only tool for live UI polling.',
    inputSchema: {
      type: 'object',
      properties: {
        conversationId: { type: 'string' },
        agentId: { type: 'string' },
        forceQuota: { type: 'boolean' },
      },
      additionalProperties: false,
    },
    _meta: {
      ui: { visibility: ['app'] },
    },
  },
  {
    name: 'apec_update_settings',
    title: 'Update APEC Telemetry Settings',
    description: 'App-only tool to update plugin preferences.',
    inputSchema: {
      type: 'object',
      properties: {
        inlineBannerMode: { type: 'string', enum: ['phase', 'every_step', 'off'] },
        compactWarnPct: { type: 'number' },
        compactDangerPct: { type: 'number' },
        autoFollowActive: { type: 'boolean' },
        quotaDisplayMode: { type: 'string', enum: ['remaining', 'used'] },
        language: { type: 'string', enum: ['th', 'en'] },
        checkForUpdates: { type: 'boolean' },
        reset: { type: 'boolean' },
      },
      additionalProperties: false,
    },
    _meta: {
      ui: { visibility: ['app'] },
    },
  },
];

function formatTextSummary(snapshot) {
  const orch = snapshot.orchestrator;
  const ctx = snapshot.context;
  const lines = [
    `APEC Telemetry (${snapshot.activeConversation?.title || 'No active conversation'})`,
    `- Active Model: ${orch.liveStatus.activeModel} | Effort: ${orch.liveStatus.activeEffort} | Phase: ${orch.liveStatus.activePhase.toUpperCase()}`,
    `- Context Window: ${ctx.usedPct}% (${Math.round(ctx.usedTokens / 1000)}K / ${Math.round((ctx.effectiveLimitTokens ?? ctx.limitTokens) / 1000)}K)`,
    `- Deferred MCP Tools: ${ctx.accordions.mcpTools.count} tools (~${Math.round(ctx.deferredMcpTokens / 1000)}K tokens)`,
  ];
  if (orch.isOrchestrated) {
    lines.push(
      `- Orchestrator Handoffs: ${orch.coldCacheTax.handoffCount} (Cold-Cache Misses: ${orch.coldCacheTax.coldCacheMissCount})`
    );
  }
  if (snapshot.quotas?.length) {
    for (const q of snapshot.quotas) {
      const p5 = q.fiveHour ? `5h: ${q.fiveHour.remainingPct}% left` : '';
      const pw = q.weekly ? `Wk: ${q.weekly.remainingPct}% left` : '';
      lines.push(`- Quota [${q.label}]: ${[p5, pw].filter(Boolean).join(' · ')}`);
    }
  }
  return lines.join('\n');
}

export function createMcpHandler(service = createTelemetryService()) {
  return async function handleMessage(msg) {
    if (!msg || typeof msg !== 'object') return null;
    const hasId = Object.prototype.hasOwnProperty.call(msg, 'id') && msg.id !== undefined;
    if (!hasId) return null;
    const { id, method, params = {} } = msg;

    if (method === 'initialize') {
      const reqVer = String(params.protocolVersion || '');
      const protocolVersion = SUPPORTED_VERSIONS.has(reqVer) ? reqVer : '2025-03-26';
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion,
          capabilities: {
            tools: {},
            resources: {},
          },
          serverInfo: {
            name: 'apec-telemetry-dashboard',
            version: '0.1.1',
          },
        },
      };
    }

    if (method === 'ping') {
      return { jsonrpc: '2.0', id, result: {} };
    }

    if (method === 'tools/list') {
      return { jsonrpc: '2.0', id, result: { tools: TOOLS } };
    }

    if (method === 'resources/list') {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          resources: [
            {
              uri: UI_RESOURCE_URI,
              name: 'APEC Telemetry Dashboard',
              mimeType: 'text/html;profile=mcp-app',
              _meta: { ui: { prefersBorder: false } },
            },
          ],
        },
      };
    }

    if (method === 'resources/read') {
      if (params.uri !== UI_RESOURCE_URI) {
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32602, message: `Unknown resource URI: ${params.uri}` },
        };
      }
      const html = existsSync(DIST_HTML_PATH)
        ? readFileSync(DIST_HTML_PATH, 'utf8')
        : '<!doctype html><html><body>APEC Telemetry UI not built. Run npm run build.</body></html>';
      return {
        jsonrpc: '2.0',
        id,
        result: {
          contents: [
            {
              uri: UI_RESOURCE_URI,
              mimeType: 'text/html;profile=mcp-app',
              text: html,
              _meta: { ui: { prefersBorder: false } },
            },
          ],
        },
      };
    }

    if (method === 'tools/call') {
      const toolName = String(params.name || '');
      const args = params.arguments && typeof params.arguments === 'object' ? params.arguments : {};

      if (toolName === 'open_telemetry' || toolName === 'apec_get_telemetry') {
        const snapshot = await service.getSnapshot({
          conversationId: String(args.conversationId || ''),
          agentId: String(args.agentId || ''),
          forceQuota: Boolean(args.forceQuota),
        });
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: formatTextSummary(snapshot) }],
            structuredContent: snapshot,
          },
        };
      }

      if (toolName === 'apec_update_settings') {
        const nextSettings = args.reset
          ? service.resetSettings()
          : service.updateSettings(args);
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(nextSettings) }],
            structuredContent: nextSettings,
          },
        };
      }

      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Unknown tool: ${toolName}` },
      };
    }

    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32601, message: `Method not found: ${method}` },
    };
  };
}

function startStdioServer() {
  const service = createTelemetryService();
  const handleMessage = createMcpHandler(service);
  let framing = 'line';
  let buffer = Buffer.alloc(0);

  function writeMessage(payload) {
    const json = JSON.stringify(payload);
    if (framing === 'lsp') {
      const bytes = Buffer.byteLength(json, 'utf8');
      process.stdout.write(`Content-Length: ${bytes}\r\n\r\n${json}`);
    } else {
      process.stdout.write(`${json}\n`);
    }
  }

  async function processParsed(parsed) {
    if (Array.isArray(parsed)) {
      const out = (await Promise.all(parsed.map((item) => handleMessage(item)))).filter(Boolean);
      if (out.length) writeMessage(out);
      return;
    }
    const res = await handleMessage(parsed);
    if (res) writeMessage(res);
  }

  let processingChain = Promise.resolve();
  function enqueue(parsed) {
    processingChain = processingChain.then(() => processParsed(parsed)).catch(() => {});
  }

  function drain() {
    while (buffer.length > 0) {
      const head = buffer.subarray(0, Math.min(buffer.length, 64)).toString('utf8');
      if (/^Content-Length:/i.test(head.trimStart())) {
        framing = 'lsp';
        const crlfIdx = buffer.indexOf('\r\n\r\n');
        const lfIdx = crlfIdx < 0 ? buffer.indexOf('\n\n') : -1;
        const headerEnd = crlfIdx >= 0 ? crlfIdx : lfIdx;
        const sepLen = crlfIdx >= 0 ? 4 : 2;
        if (headerEnd < 0) return;

        const header = buffer.subarray(0, headerEnd).toString('utf8');
        const lenMatch = header.match(/Content-Length:\s*(\d+)/i);
        if (!lenMatch) {
          buffer = buffer.subarray(headerEnd + sepLen);
          continue;
        }
        const len = Number(lenMatch[1]);
        const total = headerEnd + sepLen + len;
        if (buffer.length < total) return;

        const body = buffer.subarray(headerEnd + sepLen, total).toString('utf8');
        buffer = buffer.subarray(total);
        try {
          enqueue(JSON.parse(body));
        } catch {
          // ignore malformed JSON
        }
        continue;
      }

      const nl = buffer.indexOf(0x0a);
      if (nl < 0) return;
      const line = buffer.subarray(0, nl).toString('utf8').trim();
      buffer = buffer.subarray(nl + 1);
      if (!line) continue;
      try {
        enqueue(JSON.parse(line));
      } catch {
        // ignore malformed JSON
      }
    }
  }

  process.stdin.on('data', (chunk) => {
    const b = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8');
    buffer = buffer.length === 0 ? b : Buffer.concat([buffer, b]);
    drain();
  });

  const shutdown = () => {
    service.close();
    process.exit(0);
  };
  process.stdin.on('end', shutdown);
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
  process.stdin.resume();
}

function isDirectEntrypoint(metaUrl) {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(metaUrl));
  } catch {
    return false;
  }
}

if (isDirectEntrypoint(import.meta.url)) {
  startStdioServer();
}
