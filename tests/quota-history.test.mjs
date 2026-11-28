import test from 'node:test';
import assert from 'node:assert/strict';
import { createQuotaHistory } from '../core/quota-history.mjs';
import { resolveApecPaths } from '../core/paths.mjs';

test('resolveApecPaths includes quotaHistoryFile', () => {
  const paths = resolveApecPaths({ APEC_PLUGIN_DATA: '/tmp/apec-test-data' });
  assert.equal(paths.quotaHistoryFile, '/tmp/apec-test-data/quota-history.json');
});

test('createQuotaHistory dedupes unchanged samples within 5 min, refreshes after 5 min, and prunes >24h', () => {
  const store = new Map();
  let writes = 0;
  const readJson = (filePath, fallback) => (store.has(filePath) ? structuredClone(store.get(filePath)) : fallback);
  const writeJson = (filePath, data) => {
    writes += 1;
    store.set(filePath, structuredClone(data));
    return true;
  };

  const history = createQuotaHistory('/mem/quota-history.json', { readJson, writeJson });
  const t0 = 100_000_000;
  const pool = (frac) => [{ poolKey: 'gemini', fiveHour: { remainingFraction: frac }, weekly: { remainingFraction: 0.9 } }];

  // Initial record
  history.record(pool(0.8), t0);
  assert.equal(history.samples('gemini').length, 1);
  assert.equal(writes, 1);

  // Same fraction within 5 min -> deduped (still 1 sample, no extra write)
  history.record(pool(0.8), t0 + 299_999);
  assert.equal(history.samples('gemini').length, 1);
  assert.equal(writes, 1);

  // Same fraction at 5 min -> refreshed (2 samples)
  history.record(pool(0.8), t0 + 300_000);
  assert.equal(history.samples('gemini').length, 2);
  assert.equal(writes, 2);

  // Changed fraction within 5 min -> appended (3 samples)
  history.record(pool(0.75), t0 + 360_000);
  assert.equal(history.samples('gemini').length, 3);
  assert.equal(writes, 3);

  // Advance > 24h from t0 and t0+300_000, but < 24h from t0+360_000
  const tOldPruned = t0 + 86_400_000 + 300_001;
  history.record(pool(0.7), tOldPruned);
  const kept = history.samples('gemini');
  assert.equal(kept.length, 2);
  assert.deepEqual(
    kept.map((s) => s.remainingFraction),
    [0.75, 0.7]
  );

  // Re-reading from persisted store sees the pruned list
  const history2 = createQuotaHistory('/mem/quota-history.json', { readJson, writeJson });
  assert.equal(history2.samples('gemini').length, 2);
});
