import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { buildContextBreakdown, scanDeferredResources } from '../core/context-inspector.mjs';

test('scanDeferredResources scans MCP deferred tools, instructions, skills, rules, and custom agents', () => {
  const dir = mkdtempSync(join(tmpdir(), 'apec-ctx-'));
  try {
    const mcpDir = join(dir, 'mcp');
    const configDir = join(dir, 'config');
    mkdirSync(join(mcpDir, 'canva_canva'), { recursive: true });
    mkdirSync(join(configDir, 'skills', 'my-skill'), { recursive: true });
    mkdirSync(join(configDir, 'agents'), { recursive: true });
    mkdirSync(join(configDir, 'rules'), { recursive: true });

    writeFileSync(join(mcpDir, 'canva_canva', 'create-design.json'), JSON.stringify({ name: 'create-design', description: 'Create a design' }));
    writeFileSync(join(mcpDir, 'canva_canva', 'instructions.md'), 'Follow Canva brand rules strictly.');
    writeFileSync(join(configDir, 'skills', 'my-skill', 'SKILL.md'), '# My Skill\nDetails here');
    writeFileSync(join(configDir, 'agents', 'reviewer.md'), 'Review every PR carefully.');
    writeFileSync(join(configDir, 'rules', 'AGENTS.md'), 'Always write tests.');

    const res = scanDeferredResources({ mcpDir, configDir });
    assert.equal(res.mcpTools.length, 1);
    assert.equal(res.mcpTools[0].server, 'canva_canva');
    assert.ok(res.deferredMcpTotal > 0);
    assert.ok(res.mcpInstructionsTokens > 0);
    assert.equal(res.skills.length, 1);
    assert.equal(res.customAgents.length, 1);
    assert.equal(res.memoryFiles.length, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('buildContextBreakdown separates Custom agents, scales to exact tokens, and sets alertLevel', () => {
  const fakeChat = {
    chatStartMetadata: {
      contextWindowMetadata: {
        maxContextTokens: 512000,
        tokenBreakdown: {
          groups: [
            {
              type: 'TOKEN_TYPE_SYSTEM_PROMPT',
              numTokens: 20000,
              children: [
                { name: 'system_prompt', numTokens: 10000 },
                { name: 'skills', numTokens: 5000 },
                { name: 'user_rules', numTokens: 2000 },
                { name: 'subagents', numTokens: 1500 },
                { name: 'mcp_servers', numTokens: 1500 },
              ],
            },
            {
              type: 'TOKEN_TYPE_TOOLS',
              numTokens: 30000,
              children: [
                { name: 'read_file', source: 'SYSTEM', numTokens: 12000 },
                { name: 'mcp_canva_edit', source: 'MCP', numTokens: 18000 },
              ],
            },
            {
              type: 'TOKEN_TYPE_CHAT_MESSAGES',
              numTokens: 350000,
              children: [
                { name: 'USER_INPUT', numTokens: 50000 },
                { name: 'RUN_COMMAND', numTokens: 300000 },
              ],
            },
          ],
        },
      },
    },
  };

  const result = buildContextBreakdown({
    steps: [
      {
        stepIndex: 1,
        isModelStep: true,
        inputTokens: 100000,
        cacheReadTokens: 300000,
        outputTokens: 10000,
        maxContextTokens: 512000,
        tokenBreakdown: fakeChat,
      },
    ],
    deferredResources: {
      mcpTools: [{ name: 'rea · huge_tool', server: 'rea', tool: 'huge_tool', tokens: 200000 }],
      mcpServerTotals: [{ server: 'rea', tokens: 200000 }],
      deferredMcpTotal: 200000,
      mcpInstructionsTokens: 0,
      skills: [],
      memoryFiles: [],
      customAgents: [],
    },
    settings: { compactWarnPct: 70, compactDangerPct: 85 },
  });

  assert.equal(result.usedTokens, 410000);
  assert.equal(result.limitTokens, 512000);
  assert.equal(result.effectiveLimitTokens, result.limitTokens - result.autocompactBufferTokens);
  assert.equal(result.usedPct, Math.min(100, +((result.usedTokens / result.effectiveLimitTokens) * 100).toFixed(1)));
  assert.equal(result.alertLevel, 'danger'); // 85.6% >= 85 of effective 478720
  assert.deepEqual(result.groups.map((g) => g.key), [
    'messages',
    'skills',
    'systemTools',
    'systemPromptRules',
    'customAgents',
    'mcp',
  ]);
  assert.equal(result.groups.reduce((a, g) => a + g.tokens, 0), result.usedTokens);
  assert.equal(result.forecastCalls, null);

  const byKey = Object.fromEntries(result.categories.map((c) => [c.key, c]));
  assert.equal(byKey.customAgents.tokens, 1500);
  assert.equal(byKey.mcpTools.tokens, 18000);
  assert.equal(byKey.systemTools.tokens, 12000);
  assert.equal(byKey.skills.tokens, 5000);
  assert.equal(byKey.memoryFiles.tokens, 2000);
  assert.equal(byKey.mcpInstructions.tokens, 1500);
  assert.equal(byKey.messages.tokens, 360000);
  assert.ok(result.topOffenders.length > 0);
  assert.equal(result.topOffenders[0].label, 'RUN_COMMAND');
  assert.equal(result.topOffenders.some((o) => o.category === 'deferredMcp'), false);
});

test('buildContextBreakdown caps usedPct at 100 over budget and computes forecast after compaction', () => {
  const result = buildContextBreakdown({
    steps: [
      { stepIndex: 1, isModelStep: true, inputTokens: 800_000, cacheReadTokens: 0, outputTokens: 1000, maxContextTokens: 1_000_000 },
      { stepIndex: 2, isCompaction: true, isModelStep: false },
      { stepIndex: 3, isModelStep: true, inputTokens: 300_000, cacheReadTokens: 600_000, outputTokens: 1000, maxContextTokens: 1_000_000 },
      { stepIndex: 4, isModelStep: true, inputTokens: 310_000, cacheReadTokens: 610_000, outputTokens: 1000, maxContextTokens: 1_000_000 },
      { stepIndex: 5, isModelStep: true, inputTokens: 320_000, cacheReadTokens: 630_000, outputTokens: 10_000, maxContextTokens: 1_000_000 },
    ],
    settings: { compactWarnPct: 70, compactDangerPct: 85 },
  });

  assert.equal(result.limitTokens, 1_000_000);
  assert.equal(result.effectiveLimitTokens, 935_000);
  assert.equal(result.usedTokens, 960_000);
  assert.equal(result.usedPct, 100);
  assert.equal(result.alertLevel, 'danger');
  assert.equal(result.forecastCalls, 0);
});
