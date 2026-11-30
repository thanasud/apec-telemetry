export const QUOTA_WARN_PCT = 30;
export const QUOTA_DANGER_PCT = 10;
export const REREAD_WARN_RATIO = 0.5;
export const STALL_MS = 120_000;

/**
 * Determine alert state for a quota window from remaining % and optional run-out forecast.
 */
export function quotaWindowState(remainingPct, runsOutBeforeReset = false) {
  if (remainingPct == null || !Number.isFinite(Number(remainingPct))) {
    return runsOutBeforeReset ? 'warn' : 'ok';
  }
  const pct = Number(remainingPct);
  if (pct < QUOTA_DANGER_PCT) return 'danger';
  if (pct <= QUOTA_WARN_PCT || runsOutBeforeReset) return 'warn';
  return 'ok';
}

/**
 * Determine alert state for context usage against warn and danger percentage thresholds.
 */
export function contextState(usedPct, warnPct = 70, dangerPct = 85) {
  const pct = Number(usedPct) || 0;
  if (pct >= dangerPct) return 'danger';
  if (pct >= warnPct) return 'warn';
  return 'ok';
}

/**
 * Determine alert state for cold-cache re-read tax relative to total session cost.
 */
export function rereadCostState(taxUsd, totalCostUsd) {
  if (!Number.isFinite(totalCostUsd) || totalCostUsd <= 0 || !Number.isFinite(taxUsd)) {
    return 'ok';
  }
  return taxUsd / totalCostUsd >= REREAD_WARN_RATIO ? 'warn' : 'ok';
}

/**
 * Determine live agent state; running agents without recent activity are marked stalled.
 */
export function agentState(agent, nowMs = Date.now()) {
  const status = agent?.status;
  if (status === 'done') return 'done';
  if (status !== 'running') return 'unknown';
  const last = agent?.lastActivityMs;
  if (last == null || !Number.isFinite(last)) return 'running';
  return nowMs - last >= STALL_MS ? 'stalled' : 'running';
}

// A session that ends without a Stop hook leaves isRunning=true forever; after 30 min of silence it is not live.
export const LIVE_STALE_MS = 30 * 60 * 1000;

export function isLiveFresh(isRunning, updatedAtMs, nowMs = Date.now()) {
  if (!isRunning) return false;
  const t = Number(updatedAtMs);
  if (!Number.isFinite(t) || t <= 0) return true;
  return nowMs - t < LIVE_STALE_MS;
}
