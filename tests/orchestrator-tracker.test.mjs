import test from 'node:test';
import assert from 'node:assert/strict';
import { parseTranscriptLines } from '../core/transcript-analyzer.mjs';
import { analyzeOrchestrator } from '../core/orchestrator-tracker.mjs';

test('analyzeOrchestrator tracks Plan -> Execute -> Review phases, Cold-Cache Tax, and delegations', () => {
  const { steps } = parseTranscriptLines([
    { step_index: 0, type: 'USER_INPUT', source: 'USER_EXPLICIT', content: '<USER_REQUEST>Build feature X</USER_REQUEST>' },
    {
      step_index: 1,
      type: 'PLANNER_RESPONSE',
      source: 'MODEL',
      model: 'gemini-4-neon-xhigh',
      input_tokens: 20000,
      cache_read_tokens: 0,
      output_tokens: 1200,
      thinking: 'Planning architecture carefully',
      content: 'Let me inspect the codebase',
      tool_calls: [{ name: 'exit_plan_mode', args: { plan: '# Step 1: Implement auth module\nDetails...' } }],
    },
    {
      step_index: 2,
      type: 'PLANNER_RESPONSE',
      source: 'MODEL',
      model: 'gemini-4-hydrogen-high',
      input_tokens: 120000,
      cache_read_tokens: 0,
      output_tokens: 600,
      thinking: '',
      content: 'Implementing step 1',
      tool_calls: [{ name: 'invoke_subagent', args: { Role: 'Code Researcher', TypeName: 'research', Model: 'flash', Prompt: 'Check files' } }],
    },
    {
      step_index: 3,
      type: 'PLANNER_RESPONSE',
      source: 'MODEL',
      model: 'gemini-4-hydrogen-high',
      input_tokens: 3000,
      cache_read_tokens: 118000,
      output_tokens: 500,
      thinking: 'Verifying test results',
      content: 'Done',
      tool_calls: [{ name: 'swarm', args: { action: 'add', name: 'worker-1', model: 'flash', brief: 'Run tests' } }],
    },
    {
      step_index: 4,
      type: 'SYSTEM_MESSAGE',
      source: 'SYSTEM',
      content: '[plan review due]',
    },
    {
      step_index: 5,
      type: 'PLANNER_RESPONSE',
      source: 'MODEL',
      model: 'gemini-4-neon-xhigh',
      input_tokens: 135000,
      cache_read_tokens: 0,
      output_tokens: 1000,
      thinking: 'Reviewing execution output',
      content: 'Looks solid.',
    },
  ]);

  const orch = analyzeOrchestrator(steps);

  assert.equal(orch.isOrchestrated, true);
  assert.equal(orch.liveStatus.activeModel, 'Gemini 4 Neon');
  assert.equal(orch.liveStatus.activeEffort, 'XHigh');
  assert.equal(orch.liveStatus.activePhase, 'review');

  assert.equal(orch.phases.length, 3);
  assert.equal(orch.phases[0].phase, 'plan');
  assert.equal(orch.phases[1].phase, 'execute');
  assert.equal(orch.phases[1].calls, 2);
  assert.equal(orch.phases[2].phase, 'review');

  assert.equal(orch.coldCacheTax.handoffCount, 2);
  assert.equal(orch.coldCacheTax.coldCacheMissCount, 2);
  assert.equal(orch.coldCacheTax.coldCacheFreshTokens, 120000 + 135000);
  assert.ok(orch.coldCacheTax.estimatedTaxUsd > 0);

  assert.equal(orch.modelSplit.length, 2);
  assert.equal(orch.delegations.length, 2);
  assert.equal(orch.delegations[0].kind, 'subagent');
  assert.equal(orch.delegations[1].kind, 'swarm');
});

test('analyzeOrchestrator populates liveStatus relay info (Plan->Execute, user turn, parent) and subagent states', () => {
  const { steps } = parseTranscriptLines([
    { step_index: 0, type: 'USER_INPUT', source: 'USER_EXPLICIT', content: 'Build feature X' },
    {
      step_index: 1,
      type: 'PLANNER_RESPONSE',
      source: 'MODEL',
      model: 'gemini-4-neon-xhigh',
      input_tokens: 20000,
      cache_read_tokens: 0,
      output_tokens: 1200,
      tool_calls: [{ name: 'exit_plan_mode', args: { plan: '# \\"Implement **auth** `module`\\"\\n\\nWorkspace: /tmp/x\nDetails...' } }],
    },
    {
      step_index: 2,
      type: 'PLANNER_RESPONSE',
      source: 'MODEL',
      model: 'gemini-4-hydrogen-high',
      input_tokens: 120000,
      cache_read_tokens: 0,
      output_tokens: 600,
      tool_calls: [{ name: 'invoke_subagent', args: { Role: 'Code Researcher', TypeName: 'research', Model: 'flash', Prompt: 'Check files' } }],
    },
    {
      step_index: 3,
      type: 'PLANNER_RESPONSE',
      source: 'MODEL',
      model: 'gemini-4-hydrogen-high',
      input_tokens: 3000,
      cache_read_tokens: 118000,
      output_tokens: 500,
      tool_calls: [{ name: 'invoke_subagent', args: { Role: 'Missing Agent', TypeName: 'research', Model: 'flash_lite', Prompt: 'Unresolved task' } }],
    },
  ]);

  const nowMs = 1_000_000;
  const orchExec = analyzeOrchestrator(steps, {
    nowMs,
    subagentSnapshots: [
      {
        conversationId: 'sub-1',
        role: 'Code Researcher',
        typeName: 'research',
        activeModel: 'Gemini 4 Flash',
        activeEffort: 'Default',
        isRunning: true,
        lastActivityMs: nowMs - 180_000,
        contextUsedPct: 12,
        totalTokens: 5000,
        calls: 2,
      },
    ],
  });

  assert.deepEqual(orchExec.liveStatus.handoffFrom, {
    kind: 'model',
    displayName: 'Gemini 4 Neon (XHigh)',
    phase: 'plan',
  });
  assert.equal(orchExec.liveStatus.task, 'Implement auth module');
  assert.equal(orchExec.phases.at(-1).handoffNote, 'Implement auth module'); // History shows the same clean note
  assert.equal(orchExec.liveStatus.callsInPhase, 2);

  assert.equal(orchExec.subagents.length, 2);
  assert.equal(orchExec.subagents[0].conversationId, 'sub-1');
  assert.equal(orchExec.subagents[0].task, 'Check files');
  assert.equal(orchExec.subagents[0].state, 'stalled');
  assert.equal(orchExec.subagents[0].lastActivityMs, nowMs - 180_000);

  assert.equal(orchExec.subagents[1].conversationId, null);
  assert.equal(orchExec.subagents[1].role, 'Missing Agent');
  assert.equal(orchExec.subagents[1].model, 'flash_lite');
  assert.equal(orchExec.subagents[1].task, 'Unresolved task');
  assert.equal(orchExec.subagents[1].status, 'unknown');
  assert.equal(orchExec.subagents[1].state, 'unknown');

  // Fresh transcript: user input + one planner step -> { kind: 'user' }
  const fresh = parseTranscriptLines([
    { step_index: 0, type: 'USER_INPUT', source: 'USER_EXPLICIT', content: '<USER_REQUEST>Refactor login flow</USER_REQUEST> <ADDITIONAL_METADATA>The current local time is: 2026-11-29</ADDITIONAL_METADATA>' },
    {
      step_index: 1,
      type: 'PLANNER_RESPONSE',
      source: 'MODEL',
      model: 'gemini-4-neon-xhigh',
      input_tokens: 10000,
      cache_read_tokens: 0,
      output_tokens: 400,
    },
  ]);
  const orchFresh = analyzeOrchestrator(fresh.steps);
  assert.deepEqual(orchFresh.liveStatus.handoffFrom, { kind: 'user' });
  assert.equal(orchFresh.liveStatus.task, 'Refactor login flow');
  assert.equal(orchFresh.liveStatus.callsInPhase, 1);

  // Subagent conversation with parentTitle -> { kind: 'parent', title }
  const orchSub = analyzeOrchestrator(fresh.steps, { parentTitle: 'Main Feature Thread' });
  assert.deepEqual(orchSub.liveStatus.handoffFrom, { kind: 'parent', title: 'Main Feature Thread' });
});

test('analyzeOrchestrator keeps Hydrogen in execute phase when <plan> mentions [plan review]', () => {
  const { steps } = parseTranscriptLines([
    { step_index: 0, type: 'USER_INPUT', source: 'USER_EXPLICIT', content: '<USER_REQUEST>Build plugin</USER_REQUEST>' },
    {
      step_index: 1,
      type: 'PLANNER_RESPONSE',
      source: 'MODEL',
      model: 'gemini-4-neon-xhigh',
      input_tokens: 10000,
      cache_read_tokens: 0,
      output_tokens: 500,
      tool_calls: [{ name: 'exit_plan_mode', args: { plan: 'Handle [plan review] properly' } }],
    },
    {
      step_index: 2,
      type: 'SYSTEM_MESSAGE',
      source: 'SYSTEM',
      content:
        'Plan mode is off: this turn runs on the execution model.\n<plan>\nHandle [plan review] properly\n</plan>',
    },
    {
      step_index: 3,
      type: 'PLANNER_RESPONSE',
      source: 'MODEL',
      model: 'gemini-4-hydrogen-high',
      input_tokens: 15000,
      cache_read_tokens: 0,
      output_tokens: 300,
    },
  ]);

  const orch = analyzeOrchestrator(steps);
  assert.equal(orch.liveStatus.activeModel, 'Gemini 4 Hydrogen');
  assert.equal(orch.liveStatus.activePhase, 'execute');
  const hydrogen = orch.modelSplit.find((m) => m.model === 'Gemini 4 Hydrogen');
  assert.deepEqual(hydrogen.roles, ['execute']);
});
