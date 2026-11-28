import { readJsonSafe, writeJsonAtomic } from './paths.mjs';

const REFRESH_MS = 300_000;
const RETENTION_MS = 86_400_000;

/**
 * Persist and query 24h rolling 5h-window quota samples per poolKey.
 */
// shortcut: the sidecar and MCP server each hold their own copy and the last writer wins; samples are near-identical, so lock the file only if forecasts start to jump.
export function createQuotaHistory(filePath, { readJson = readJsonSafe, writeJson = writeJsonAtomic } = {}) {
  const loaded = readJson(filePath, null);
  const store = {
    pools: loaded && typeof loaded.pools === 'object' && loaded.pools ? { ...loaded.pools } : {},
  };

  function record(pools = [], nowMs = Date.now()) {
    const cutoff = nowMs - RETENTION_MS;
    let dirty = false;

    for (const key of Object.keys(store.pools)) {
      const list = Array.isArray(store.pools[key]) ? store.pools[key] : [];
      const kept = list.filter((s) => s && Number(s.tMs) >= cutoff);
      if (kept.length !== list.length) {
        store.pools[key] = kept;
        dirty = true;
      }
    }

    for (const pool of Array.isArray(pools) ? pools : []) {
      const key = pool?.poolKey;
      if (!key || !pool?.fiveHour) continue;
      const frac = Number(pool.fiveHour.remainingFraction);
      if (!Number.isFinite(frac)) continue;

      const list = Array.isArray(store.pools[key]) ? store.pools[key] : [];
      const last = list[list.length - 1];
      if (!last || last.remainingFraction !== frac || nowMs - last.tMs >= REFRESH_MS) {
        list.push({ tMs: nowMs, remainingFraction: frac });
        store.pools[key] = list;
        dirty = true;
      }
    }

    if (dirty && filePath) {
      writeJson(filePath, store);
    }
  }

  function samples(poolKey) {
    const list = store.pools[poolKey];
    return Array.isArray(list) ? list.slice() : [];
  }

  return { record, samples };
}
