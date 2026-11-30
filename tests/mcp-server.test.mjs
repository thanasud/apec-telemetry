import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createTelemetryService } from '../core/telemetry-service.mjs';
import { resolveApecPaths } from '../core/paths.mjs';

const PLUGIN_DIR = resolve(import.meta.dirname, '..');
const SERVER_PATH = resolve(PLUGIN_DIR, 'mcp/server.mjs');

function sendRpcSession(requests, serverPath = SERVER_PATH) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn('node', [serverPath], {
      env: {
        ...process.env,
        ANTIGRAVITY_LS_ADDRESS: 'test.invalid',
        APEC_DISABLE_UPDATE_CHECK: '1',
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    const responses = [];
    let buf = '';

    child.stdout.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      for (const line of lines) {
        if (line.trim()) responses.push(JSON.parse(line));
      }
      if (responses.length >= requests.length) {
        child.stdin.end();
      }
    });

    child.on('error', reject);
    child.on('close', () => resolvePromise(responses));

    for (const req of requests) {
      child.stdin.write(`${JSON.stringify(req)}\n`);
    }
  });
}

test('MCP server exposes initialize, tools/list with app-only visibility, resources/read, and tools/call', async () => {
  const responses = await sendRpcSession([
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    { jsonrpc: '2.0', id: 3, method: 'resources/list' },
    { jsonrpc: '2.0', id: 4, method: 'resources/read', params: { uri: 'ui://apec-telemetry/dashboard.html' } },
    { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'open_telemetry', arguments: {} } },
  ]);

  const byId = Object.fromEntries(responses.map((r) => [r.id, r]));

  assert.equal(byId[1].result.serverInfo.name, 'apec-telemetry-dashboard');
  assert.ok(byId[1].result.capabilities.resources);

  const tools = byId[2].result.tools;
  assert.equal(tools.length, 3);
  const openTool = tools.find((t) => t.name === 'open_telemetry');
  assert.equal(openTool._meta.ui.resourceUri, 'ui://apec-telemetry/dashboard.html');
  assert.deepEqual(openTool._meta['com.google.antigravity/ui'].entrypoints.map((e) => e.type), ['global']); // Side Panel comes from the sidecar only

  const appOnlyTools = tools.filter((t) => t._meta?.ui?.visibility?.includes('app'));
  assert.equal(appOnlyTools.length, 2);

  assert.equal(byId[3].result.resources[0].mimeType, 'text/html;profile=mcp-app');
  assert.equal(byId[4].result.contents[0].mimeType, 'text/html;profile=mcp-app');
  assert.ok(byId[4].result.contents[0].text.includes('<!doctype html>') || byId[4].result.contents[0].text.includes('<!DOCTYPE html>'));

  assert.ok(byId[5].result.content[0].text.includes('APEC Telemetry'));
  const snap = byId[5].result.structuredContent;
  assert.ok(snap.orchestrator);
  assert.ok(snap.context);
  assert.ok('update' in snap);
  assert.equal(typeof snap.session?.switches, 'number');
  assert.equal(typeof snap.session?.rereadUsd, 'number');
  assert.ok(snap.session?.rereadState === 'ok' || snap.session?.rereadState === 'warn');
  if (snap.context) {
    assert.equal(typeof snap.context.effectiveLimitTokens, 'number');
    assert.ok(Array.isArray(snap.context.groups));
  }
  for (const q of snap.quotas || []) {
    if (q.fiveHour) assert.ok(['ok', 'warn', 'danger'].includes(q.fiveHour.state));
    if (q.weekly) assert.ok(['ok', 'warn', 'danger'].includes(q.weekly.state));
  }
});

test('telemetry service wires quota states, forecast, session rereadState, and subagent parentTitle', async () => {
  const prevDisableUpdate = process.env.APEC_DISABLE_UPDATE_CHECK;
  process.env.APEC_DISABLE_UPDATE_CHECK = '1';
  const dir = mkdtempSync(join(tmpdir(), 'apec-svc-'));
  try {
    const paths = resolveApecPaths({ ANTIGRAVITY_GEMINI_DIR: dir, APEC_PLUGIN_DATA: join(dir, 'data') });
    const mainCid = '11111111-1111-4111-8111-111111111111';
    const subCid = '22222222-2222-4222-8222-222222222222';
    const mainLogDir = join(paths.brainDir, mainCid, '.system_generated', 'logs');
    const subLogDir = join(paths.brainDir, subCid, '.system_generated', 'logs');
    mkdirSync(mainLogDir, { recursive: true });
    mkdirSync(subLogDir, { recursive: true });
    mkdirSync(paths.pluginDataDir, { recursive: true });

    writeFileSync(
      join(mainLogDir, 'transcript.jsonl'),
      [
        JSON.stringify({ step_index: 0, type: 'USER_INPUT', source: 'USER_EXPLICIT', content: 'Main task' }),
        JSON.stringify({
          step_index: 1,
          type: 'PLANNER_RESPONSE',
          source: 'MODEL',
          model: 'gemini-4-neon-xhigh',
          input_tokens: 10000,
          cache_read_tokens: 0,
          output_tokens: 200,
          tool_calls: [{ name: 'invoke_subagent', args: { Role: 'Helper', TypeName: 'research', Model: 'flash', Prompt: 'Inspect' } }],
        }),
      ].join('\n')
    );
    writeFileSync(
      join(subLogDir, 'transcript.jsonl'),
      [
        JSON.stringify({ step_index: 0, type: 'USER_INPUT', source: 'USER_EXPLICIT', content: 'Inspect' }),
        JSON.stringify({
          step_index: 1,
          type: 'PLANNER_RESPONSE',
          source: 'MODEL',
          model: 'gemini-4-hydrogen-high',
          input_tokens: 5000,
          cache_read_tokens: 0,
          output_tokens: 100,
        }),
      ].join('\n')
    );

    const nowMs = Date.now();
    writeFileSync(
      paths.liveStateFile,
      JSON.stringify({
        conversations: {
          [subCid]: { isRunning: true, updatedAtMs: nowMs - 150_000 },
        },
      })
    );

    const fakeLsClient = {
      getEndpoint: () => null,
      async callLsService(method, req) {
        if (method === 'RetrieveUserQuotaSummary') {
          return {
            response: {
              groups: [
                {
                  displayName: 'Gemini',
                  buckets: [
                    { window: '5h', remainingFraction: 0.25, resetTime: new Date(nowMs + 3600_000).toISOString() },
                    { window: 'weekly', remainingFraction: 0.08, resetTime: new Date(nowMs + 86400_000).toISOString() },
                  ],
                },
              ],
            },
          };
        }
        if (method === 'GetAllCascadeTrajectories') {
          return {
            trajectorySummaries: {
              [mainCid]: { annotations: { title: 'Main Feature Thread' } },
              [subCid]: {
                annotations: { title: 'Sub Thread' },
                trajectoryMetadata: { parentConversationId: mainCid },
              },
            },
          };
        }
        if (method === 'GetCascadeTrajectory' && req?.cascadeId === mainCid) {
          return {
            trajectory: {
              steps: [
                {
                  invokeSubagent: {
                    subagents: [{ conversationId: subCid, role: 'Helper', typeName: 'research' }],
                  },
                },
              ],
            },
          };
        }
        return null;
      },
    };

    const service = createTelemetryService({ paths, lsClient: fakeLsClient });
    try {
      const mainSnap = await service.getSnapshot({ conversationId: mainCid });
      assert.equal(mainSnap.quotas.length, 1);
      assert.equal(mainSnap.quotas[0].fiveHour.state, 'warn');
      assert.equal(mainSnap.quotas[0].fiveHour.runOutInSec, null);
      assert.equal(mainSnap.quotas[0].weekly.state, 'danger');
      assert.equal(typeof mainSnap.session.switches, 'number');
      assert.equal(mainSnap.session.rereadState, 'ok');
      assert.equal(mainSnap.orchestrator.subagents[0].state, 'stalled');

      const subSnap = await service.getSnapshot({ conversationId: subCid });
      assert.deepEqual(subSnap.orchestrator.liveStatus.handoffFrom, {
        kind: 'parent',
        title: 'Main Feature Thread',
      });
    } finally {
      service.close();
    }
  } finally {
    if (prevDisableUpdate === undefined) {
      delete process.env.APEC_DISABLE_UPDATE_CHECK;
    } else {
      process.env.APEC_DISABLE_UPDATE_CHECK = prevDisableUpdate;
    }
    rmSync(dir, { recursive: true, force: true });
  }
});

test('MCP server starts cleanly when invoked via a symlinked plugin directory', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'apec-mcp-sym-'));
  try {
    const linkedPlugin = join(dir, 'apec-telemetry');
    symlinkSync(PLUGIN_DIR, linkedPlugin);
    const linkedServer = join(linkedPlugin, 'mcp', 'server.mjs');
    const responses = await sendRpcSession(
      [{ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } }],
      linkedServer
    );
    assert.equal(responses.length, 1);
    assert.equal(responses[0].result.serverInfo.name, 'apec-telemetry-dashboard');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
