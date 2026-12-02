import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeQuotaFraction, parseQuotaPools } from '../core/quota-collector.mjs';

test('normalizeQuotaFraction handles proto3 omitted zero with future resetTime', () => {
  const now = Date.parse('2026-11-28T12:00:00Z');
  const norm = normalizeQuotaFraction({ resetTime: '2026-11-28T15:00:00Z' }, now);
  assert.equal(norm.remainingPct, 0);
  assert.equal(norm.usedPct, 100);
  assert.equal(norm.resetInSec, 10800);
});

test('parseQuotaPools extracts 5h and weekly buckets cleanly', () => {
  const now = Date.parse('2026-11-28T12:00:00Z');
  const pools = parseQuotaPools(
    {
      groups: [
        {
          displayName: 'Gemini Models',
          buckets: [
            { bucketId: 'gemini-5h', window: '5h', remainingFraction: 0.72, resetTime: '2026-11-28T16:00:00Z' },
            { bucketId: 'gemini-week', window: 'weekly', remainingFraction: 0.85, resetTime: '2026-12-01T00:00:00Z' },
          ],
        },
        {
          displayName: 'Claude & GPT',
          buckets: [
            { bucketId: '3p-5h', window: '5h', remainingFraction: 0.4, resetTime: '2026-11-28T15:00:00Z' },
          ],
        },
      ],
    },
    [{ label: 'Gemini 4 Neon (XHigh)', modelId: 'gemini-4-neon-xhigh' }],
    now
  );

  assert.equal(pools.length, 2);
  assert.equal(pools[0].poolKey, 'gemini');
  assert.equal(pools[0].fiveHour.remainingPct, 72);
  assert.equal(pools[0].weekly.remainingPct, 85);
  assert.equal(pools[1].poolKey, 'claude-gpt');
  assert.equal(pools[1].fiveHour.remainingPct, 40);
});

test('shared Carbon & Argon models fold into Gemini even when GetUserStatus lags RetrieveUserQuotaSummary', () => {
  const now = Date.parse('2026-11-28T12:00:00Z');
  const pools = parseQuotaPools(
    {
      groups: [
        {
          displayName: 'Gemini Models',
          buckets: [
            { bucketId: 'gemini-5h', window: '5h', remainingFraction: 0.391, resetTime: '2026-11-28T16:00:00Z' },
            { bucketId: 'gemini-week', window: 'weekly', remainingFraction: 0.779, resetTime: '2026-12-04T02:00:00Z' },
          ],
        },
        {
          displayName: 'Claude & GPT',
          buckets: [
            { bucketId: '3p-5h', window: '5h', remainingFraction: 1, resetTime: '2026-11-28T17:00:00Z' },
          ],
        },
      ],
    },
    [
      { label: 'Gemini 4 Neon (XHigh)', modelId: 'gemini-4-neon-xhigh', quotaInfo: { remainingFraction: 0.422, resetTime: '2026-11-28T16:00:00Z' } },
      { label: 'Gemini 4 Carbon (High)', modelId: 'gemini-4-carbon-high', quotaInfo: { remainingFraction: 0.422, resetTime: '2026-11-28T16:00:00Z' } },
      { label: 'Gemini 4 Argon (High)', modelId: 'gemini-4-argon-high', quotaInfo: { remainingFraction: 0.422, resetTime: '2026-11-28T16:00:00Z' } },
      { label: 'Claude Opus 5.5 (High)', modelId: 'claude-opus-5.5', quotaInfo: { remainingFraction: 1, resetTime: '2026-11-28T17:00:00Z' } },
    ],
    now
  );

  assert.equal(pools.length, 2);
  assert.equal(pools[0].poolKey, 'gemini');
  assert.equal(pools[0].fiveHour.remainingPct, 39.1);
  assert.ok(pools[0].models.includes('Gemini 4 Carbon (High)'));
  assert.ok(pools[0].models.includes('Gemini 4 Argon (High)'));
  assert.equal(pools[1].poolKey, 'claude-gpt');
});

test('dedicated Carbon group returned by RetrieveUserQuotaSummary remains a separate pool', () => {
  const now = Date.parse('2026-11-28T12:00:00Z');
  const pools = parseQuotaPools(
    {
      groups: [
        {
          displayName: 'Gemini Models',
          buckets: [{ bucketId: 'gemini-5h', window: '5h', remainingFraction: 0.5, resetTime: '2026-11-28T16:00:00Z' }],
        },
        {
          displayName: 'Gemini 4 Carbon',
          buckets: [{ bucketId: 'carbon-5h', window: '5h', remainingFraction: 0.8, resetTime: '2026-11-28T16:00:00Z' }],
        },
      ],
    },
    [
      { label: 'Gemini 4 Neon (XHigh)', modelId: 'gemini-4-neon-xhigh', quotaInfo: { remainingFraction: 0.5, resetTime: '2026-11-28T16:00:00Z' } },
      { label: 'Gemini 4 Carbon (High)', modelId: 'gemini-4-carbon-high', quotaInfo: { remainingFraction: 0.8, resetTime: '2026-11-28T16:00:00Z' } },
    ],
    now
  );

  assert.equal(pools.length, 2);
  assert.equal(pools[0].poolKey, 'gemini');
  assert.equal(pools[1].poolKey, 'carbon');
  assert.equal(pools[1].fiveHour.remainingPct, 80);
});

test('fallback mode keeps Carbon separate when quota differs and folds Argon when quota matches', () => {
  const now = Date.parse('2026-11-28T12:00:00Z');
  const pools = parseQuotaPools(
    { groups: [] },
    [
      { label: 'Gemini 4 Neon (XHigh)', modelId: 'gemini-4-neon-xhigh', quotaInfo: { remainingFraction: 0.6, resetTime: '2026-11-28T16:00:00Z' } },
      { label: 'Gemini 4 Carbon (High)', modelId: 'gemini-4-carbon-high', quotaInfo: { remainingFraction: 0.9, resetTime: '2026-11-28T17:00:00Z' } },
      { label: 'Gemini 4 Argon (High)', modelId: 'gemini-4-argon-high', quotaInfo: { remainingFraction: 0.6, resetTime: '2026-11-28T16:00:00Z' } },
    ],
    now
  );

  assert.equal(pools.length, 2);
  const gemini = pools.find((p) => p.poolKey === 'gemini');
  const carbon = pools.find((p) => p.poolKey === 'carbon');
  assert.ok(gemini);
  assert.ok(carbon);
  assert.ok(gemini.models.includes('Gemini 4 Argon (High)'));
  assert.equal(carbon.fiveHour.remainingPct, 90);
});

test('shared Gemini group whose description lists Carbon and Argon stays one pool (Antigravity 1.5.20 shape)', () => {
  const now = Date.parse('2026-12-02T12:00:00Z');
  const win = { remainingFraction: 0.99, resetTime: '2026-12-02T13:33:29Z' };
  const pools = parseQuotaPools(
    {
      groups: [
        {
          displayName: 'Gemini Models',
          description: 'Models within this group: Gemini 4 Neon, Gemini 4 Carbon, Gemini 4 Hydrogen, Orchestrator (Neon), Orchestrator (Carbon), Orchestrator (Argon)',
          buckets: [
            { bucketId: 'gemini-weekly', displayName: 'Weekly Limit Remaining', remainingFraction: 0.98, resetTime: '2026-12-08T15:42:35Z' },
            { bucketId: 'gemini-5h', displayName: 'Five Hour Limit Remaining', ...win },
          ],
        },
        {
          displayName: 'Claude and GPT models',
          description: 'Models within this group: Claude Opus 5.5, Claude Sonnet 5.5',
          buckets: [{ bucketId: '3p-5h', displayName: 'Five Hour Limit Remaining', remainingFraction: 1 }],
        },
      ],
    },
    [
      { label: 'Gemini 4 Neon (High)', modelId: 'gemini-4-neon-high', quotaInfo: win },
      { label: 'Gemini 4 Carbon (High)', modelId: 'gemini-4-carbon-high', quotaInfo: win },
      { label: 'Orchestrator (Argon)', modelId: 'gemini-pro-orchestrator-argon', quotaInfo: win },
    ],
    now
  );

  assert.deepEqual(pools.map((p) => p.poolKey), ['gemini', 'claude-gpt']);
  assert.ok(pools[0].models.includes('Gemini 4 Carbon (High)'));
  assert.ok(pools[0].weekly && pools[0].fiveHour);
});
