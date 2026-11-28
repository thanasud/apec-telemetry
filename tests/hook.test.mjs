import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const PLUGIN_DIR = resolve(import.meta.dirname, '..');
const HOOK_PATH = resolve(PLUGIN_DIR, 'hooks/telemetry-hook.mjs');

function runHook(payload, env) {
  const res = spawnSync('node', [HOOK_PATH], {
    input: typeof payload === 'string' ? payload : JSON.stringify(payload),
    encoding: 'utf8',
    env: { ...process.env, ...env },
  });
  assert.equal(res.status, 0);
  return JSON.parse(res.stdout.trim());
}

test('telemetry-hook emits 0-token user_markdown on phase/model change and deduplicates', () => {
  const dir = mkdtempSync(join(tmpdir(), 'apec-hook-'));
  try {
    const transcriptPath = join(dir, 'transcript.jsonl');
    writeFileSync(
      transcriptPath,
      JSON.stringify({ step_index: 1, type: 'PLANNER_RESPONSE', model: 'gemini-4-neon-xhigh', input_tokens: 20000, output_tokens: 500 }) + '\n'
    );

    const env = { APEC_PLUGIN_DATA: dir };

    // 0. Default settings (inlineBannerMode: 'off') emit {} cleanly without risking host panic
    const r0 = runHook({
      hookEventName: 'PreInvocation',
      conversationId: '11111111-1111-1111-1111-111111111111',
      modelName: 'gemini-4-neon-xhigh',
      transcriptPath,
    }, env);
    assert.deepEqual(r0, {});

    // Enable phase banner mode for explicit user_markdown emission assertions
    writeFileSync(join(dir, 'settings.json'), JSON.stringify({ inlineBannerMode: 'phase' }));

    // 1. First PreInvocation announces model + effort
    const r1 = runHook({
      hookEventName: 'PreInvocation',
      conversationId: '11111111-1111-1111-1111-111111111111',
      modelName: 'gemini-4-neon-xhigh',
      transcriptPath,
    }, env);
    assert.equal(r1.injectSteps.length, 1);
    assert.equal(r1.injectSteps[0].systemMessage.systemMessage, '');
    assert.match(r1.injectSteps[0].systemMessage.metadata.user_markdown, /Gemini 4 Neon/);
    assert.match(r1.injectSteps[0].systemMessage.metadata.user_markdown, /XHigh/);

    // 2. Repeated PreInvocation with same model/phase does not spam chat
    const r2 = runHook({
      hookEventName: 'PreInvocation',
      conversationId: '11111111-1111-1111-1111-111111111111',
      modelName: 'gemini-4-neon-xhigh',
      transcriptPath,
    }, env);
    assert.deepEqual(r2, {});

    // 3. Model switch to Executor announces new phase & model
    const r3 = runHook({
      hookEventName: 'PostToolUse',
      conversationId: '11111111-1111-1111-1111-111111111111',
      toolCall: { name: 'exit_plan_mode', args: {} },
      transcriptPath,
    }, env);
    assert.deepEqual(r3, {});

    const r4 = runHook({
      hookEventName: 'PreInvocation',
      conversationId: '11111111-1111-1111-1111-111111111111',
      modelName: 'gemini-4-hydrogen-high',
      transcriptPath,
    }, env);
    assert.equal(r4.injectSteps.length, 1);
    assert.match(r4.injectSteps[0].systemMessage.metadata.user_markdown, /Gemini 4 Hydrogen/);
    assert.match(r4.injectSteps[0].systemMessage.metadata.user_markdown, /High/);

    // 4. Off mode emits nothing
    writeFileSync(join(dir, 'settings.json'), JSON.stringify({ inlineBannerMode: 'off' }));
    const r5 = runHook({
      hookEventName: 'PreInvocation',
      conversationId: '11111111-1111-1111-1111-111111111111',
      modelName: 'gemini-4-neon-medium',
      transcriptPath,
    }, env);
    assert.deepEqual(r5, {});

    // 5. Malformed stdin degrades cleanly to {}
    const r6 = runHook('{invalid-json', env);
    assert.deepEqual(r6, {});
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('telemetry-hook runs cleanly when invoked via relative path inside a symlinked plugin', () => {
  const dir = mkdtempSync(join(tmpdir(), 'apec-hook-sym-'));
  try {
    const linkedPlugin = join(dir, 'apec-telemetry');
    symlinkSync(PLUGIN_DIR, linkedPlugin);
    const res = spawnSync('node', ['./hooks/telemetry-hook.mjs'], {
      cwd: linkedPlugin,
      input: JSON.stringify({ hookEventName: 'Stop', conversationId: '22222222-2222-2222-2222-222222222222' }),
      encoding: 'utf8',
      env: { ...process.env, APEC_PLUGIN_DATA: dir },
    });
    assert.equal(res.status, 0);
    assert.deepEqual(JSON.parse(res.stdout.trim()), {});
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
