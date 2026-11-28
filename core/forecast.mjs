/**
 * Estimate how many model calls remain before context reaches effectiveLimitTokens.
 * Averages consecutive growth deltas over at most the last 10 calls since compaction.
 */
export function forecastContextCalls(contextSizes = [], usedTokens = 0, effectiveLimitTokens = 0) {
  if (!Array.isArray(contextSizes) || contextSizes.length < 3) return null;
  const tail = contextSizes.slice(-10);
  if (tail.length < 3) return null;

  let deltaSum = 0;
  for (let i = 1; i < tail.length; i++) {
    deltaSum += Number(tail[i] || 0) - Number(tail[i - 1] || 0);
  }
  const avg = deltaSum / (tail.length - 1);
  if (!Number.isFinite(avg) || avg <= 0) return null;

  return Math.max(0, Math.ceil((effectiveLimitTokens - usedTokens) / avg));
}

const ONE_HOUR_MS = 3_600_000;
const MIN_SPAN_MS = 600_000;

/**
 * Forecast seconds until the 5h quota pool runs out from recent remainingFraction samples.
 * Ignores samples prior to any quota reset (increase in remainingFraction).
 */
export function forecastQuotaRunOut(samples = [], nowMs = Date.now(), resetInSec = null) {
  const empty = { runOutInSec: null, beforeReset: false };
  if (!Array.isArray(samples) || samples.length < 2) return empty;

  const sorted = samples
    .filter((s) => s && Number.isFinite(Number(s.tMs)) && Number.isFinite(Number(s.remainingFraction)))
    .map((s) => ({ tMs: Number(s.tMs), remainingFraction: Number(s.remainingFraction) }))
    .sort((a, b) => a.tMs - b.tMs);

  if (sorted.length < 2) return empty;

  // Start after the last quota reset so prior-window exhaustion does not skew the rate.
  let startIdx = 0;
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].remainingFraction > sorted[i - 1].remainingFraction) {
      startIdx = i;
    }
  }

  const windowSamples = sorted
    .slice(startIdx)
    .filter((s) => s.tMs <= nowMs && nowMs - s.tMs <= ONE_HOUR_MS);

  if (windowSamples.length < 2) return empty;

  const first = windowSamples[0];
  const last = windowSamples[windowSamples.length - 1];
  const spanMs = last.tMs - first.tMs;
  if (spanMs < MIN_SPAN_MS) return empty;

  const spanSec = spanMs / 1000;
  const rate = (first.remainingFraction - last.remainingFraction) / spanSec;
  if (!Number.isFinite(rate) || rate <= 0) return empty;

  const runOutInSec = Math.max(0, Math.round(last.remainingFraction / rate));
  const beforeReset =
    resetInSec != null && Number.isFinite(Number(resetInSec)) && runOutInSec < Number(resetInSec);
  return { runOutInSec, beforeReset };
}
