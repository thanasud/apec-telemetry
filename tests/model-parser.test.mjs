import test from 'node:test';
import assert from 'node:assert/strict';
import { computeCostUsd, extractEffortFromText, parseModelIdentity } from '../core/model-parser.mjs';

test('extractEffortFromText parses slug and parenthesized efforts', () => {
  assert.deepEqual(extractEffortFromText('gemini-4-neon-xhigh'), {
    effort: 'xhigh',
    effortLabel: 'XHigh',
    stripped: 'gemini-4-neon',
  });
  assert.deepEqual(extractEffortFromText('Gemini 4 Hydrogen (High)'), {
    effort: 'high',
    effortLabel: 'High',
    stripped: 'Gemini 4 Hydrogen',
  });
  assert.deepEqual(extractEffortFromText('claude-opus-5-5-max'), {
    effort: 'max',
    effortLabel: 'Max',
    stripped: 'claude-opus-5-5',
  });
});

test('parseModelIdentity resolves real model, effort, family, and pricing', () => {
  const neon = parseModelIdentity('gemini-4-neon-xhigh');
  assert.equal(neon.baseModel, 'Gemini 4 Neon');
  assert.equal(neon.effortLabel, 'XHigh');
  assert.equal(neon.family, 'Gemini');
  assert.ok(neon.pricing && neon.pricing.input === 3.0);

  const ph = parseModelIdentity('MODEL_PLACEHOLDER_M525');
  assert.equal(ph.baseModel, 'Gemini 4 Hydrogen');
  assert.equal(ph.effortLabel, 'High');
});

test('computeCostUsd calculates input, cache, and output accurately', () => {
  const cost = computeCostUsd(
    { inputTokens: 1_000_000, cacheReadTokens: 2_000_000, outputTokens: 500_000 },
    { input: 3.0, cache: 0.15, output: 15.0 }
  );
  // 3.0 + 0.30 + 7.5 = 10.80
  assert.equal(Number(cost.toFixed(2)), 10.8);
  assert.equal(computeCostUsd({ inputTokens: 1000 }, null), null);
});
