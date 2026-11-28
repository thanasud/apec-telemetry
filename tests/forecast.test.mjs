import test from 'node:test';
import assert from 'node:assert/strict';
import { forecastContextCalls, forecastQuotaRunOut } from '../core/forecast.mjs';

test('forecastContextCalls averages growth over the last 10 calls', () => {
  assert.equal(forecastContextCalls([100_000, 110_000, 120_000, 130_000], 130_000, 478_720), 35);
  // 12 calls: only the last 10 (indices 2..11, growth 20_000 each) should be averaged
  const twelve = [1_000, 2_000, 10_000, 30_000, 50_000, 70_000, 90_000, 110_000, 130_000, 150_000, 170_000, 190_000];
  assert.equal(forecastContextCalls(twelve, 190_000, 290_000), 5);
});

test('forecastContextCalls needs 3+ calls and positive growth', () => {
  assert.equal(forecastContextCalls([100_000, 110_000], 110_000, 478_720), null);
  assert.equal(forecastContextCalls([130_000, 120_000, 110_000], 110_000, 478_720), null);
  assert.equal(forecastContextCalls([100_000, 100_000, 100_000], 100_000, 478_720), null);
});

test('forecastContextCalls returns 0 when already over budget', () => {
  assert.equal(forecastContextCalls([400_000, 450_000, 500_000], 500_000, 478_720), 0);
});

test('forecastQuotaRunOut uses trailing 60 min', () => {
  const now = 10_000_000;
  const s = [
    { tMs: now - 1_800_000, remainingFraction: 0.40 },
    { tMs: now, remainingFraction: 0.30 },
  ];
  const r = forecastQuotaRunOut(s, now, 8_000); // 0.10 per 30 min -> 0.30 lasts 90 min
  assert.equal(r.runOutInSec, 5_400);
  assert.equal(r.beforeReset, true);
});

test('forecastQuotaRunOut ignores samples before a reset', () => {
  const now = 10_000_000;
  const s = [
    { tMs: now - 3_000_000, remainingFraction: 0.05 },
    { tMs: now - 900_000, remainingFraction: 1.0 },
    { tMs: now, remainingFraction: 0.95 },
  ];
  const r = forecastQuotaRunOut(s, now, 18_000); // 0.05 per 15 min
  assert.equal(r.runOutInSec, 17_100);
  assert.equal(r.beforeReset, true);
});

test('forecastQuotaRunOut needs 2 samples over 10 min and a positive rate', () => {
  const now = 10_000_000;
  assert.equal(
    forecastQuotaRunOut(
      [{ tMs: now - 300_000, remainingFraction: 0.5 }, { tMs: now, remainingFraction: 0.4 }],
      now,
      100
    ).runOutInSec,
    null
  );
  assert.equal(
    forecastQuotaRunOut(
      [{ tMs: now - 900_000, remainingFraction: 0.5 }, { tMs: now, remainingFraction: 0.5 }],
      now,
      100
    ).runOutInSec,
    null
  );
  assert.equal(forecastQuotaRunOut([], now, 100).beforeReset, false);
});
