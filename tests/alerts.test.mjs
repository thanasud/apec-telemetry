import test from 'node:test';
import assert from 'node:assert/strict';
import {
  QUOTA_WARN_PCT,
  QUOTA_DANGER_PCT,
  REREAD_WARN_RATIO,
  STALL_MS,
  quotaWindowState,
  contextState,
  rereadCostState,
  agentState,
  LIVE_STALE_MS,
  isLiveFresh,
} from '../core/alerts.mjs';

test('alert constants match spec thresholds', () => {
  assert.equal(QUOTA_WARN_PCT, 30);
  assert.equal(QUOTA_DANGER_PCT, 10);
  assert.equal(REREAD_WARN_RATIO, 0.5);
  assert.equal(STALL_MS, 120_000);
});

test('quotaWindowState thresholds', () => {
  assert.equal(quotaWindowState(30.1), 'ok');
  assert.equal(quotaWindowState(30), 'warn');
  assert.equal(quotaWindowState(10), 'warn');
  assert.equal(quotaWindowState(9.9), 'danger');
  assert.equal(quotaWindowState(80, true), 'warn');
  assert.equal(quotaWindowState(5, true), 'danger');
});

test('contextState uses settings thresholds', () => {
  assert.equal(contextState(69.9), 'ok');
  assert.equal(contextState(70), 'warn');
  assert.equal(contextState(85), 'danger');
  assert.equal(contextState(60, 50, 80), 'warn');
});

test('rereadCostState', () => {
  assert.equal(rereadCostState(7.53, 18.29), 'ok');
  assert.equal(rereadCostState(9.2, 18.29), 'warn');
  assert.equal(rereadCostState(1, 0), 'ok');
});

test('isLiveFresh drops a running flag after 30 minutes of silence', () => {
  const now = 1_796_000_000_000;
  assert.equal(isLiveFresh(true, now - (LIVE_STALE_MS - 1), now), true);
  assert.equal(isLiveFresh(true, now - LIVE_STALE_MS, now), false);
  assert.equal(isLiveFresh(true, now - 35 * 3600_000, now), false); // a session that ended without a Stop hook
  assert.equal(isLiveFresh(false, now, now), false);
  assert.equal(isLiveFresh(true, 0, now), true); // no timestamp to judge by: trust the flag
});

test('agentState', () => {
  const now = 1_000_000;
  assert.equal(agentState({ status: 'running', lastActivityMs: now - 119_999 }, now), 'running');
  assert.equal(agentState({ status: 'running', lastActivityMs: now - 120_000 }, now), 'stalled');
  assert.equal(agentState({ status: 'running' }, now), 'running');
  assert.equal(agentState({ status: 'done', lastActivityMs: 0 }, now), 'done');
  assert.equal(agentState({ status: 'unknown' }, now), 'unknown');
});
