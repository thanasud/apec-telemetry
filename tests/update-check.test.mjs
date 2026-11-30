import test from 'node:test';
import assert from 'node:assert/strict';
import { compareVersions, createUpdateChecker } from '../core/update-check.mjs';

function makeMemoryStore(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    readJson(filePath, fallback = null) {
      return map.has(filePath) ? structuredClone(map.get(filePath)) : fallback;
    },
    writeJson(filePath, data) {
      map.set(filePath, structuredClone(data));
      return true;
    },
    map,
  };
}

test('compareVersions handles numeric segments, leading v, and pre-release/junk', () => {
  assert.equal(compareVersions('0.1.10', '0.1.2'), 1);
  assert.equal(compareVersions('v0.1.1', '0.1.1'), 0);
  assert.equal(compareVersions('0.1.1', '0.2.0'), -1);
  assert.equal(compareVersions('v1.2', '1.2.0'), 0);
  assert.equal(compareVersions('0.2.0-beta.1', '0.2.0'), 0);
  assert.equal(compareVersions('invalid', '0.0.1'), -1);
});

test('createUpdateChecker reports available: true for newer tag and false for equal tag', async () => {
  const store = makeMemoryStore();
  let calls = 0;
  let changes = 0;
  let seenHeaders = null;
  let seenUrl = null;
  let seenSignal = null;

  const checker = createUpdateChecker({
    currentVersion: '0.1.1',
    cacheFile: '/mem/update-check.json',
    readJson: store.readJson,
    writeJson: store.writeJson,
    now: () => 1_000_000,
    onChange: () => {
      changes += 1;
    },
    fetchImpl: async (url, init) => {
      calls += 1;
      seenUrl = url;
      seenHeaders = init?.headers;
      seenSignal = init?.signal;
      return {
        ok: true,
        async json() {
          return {
            tag_name: 'v0.2.0',
            html_url: 'https://github.com/thanasud/apec-telemetry/releases/tag/v0.2.0',
          };
        },
      };
    },
  });

  await checker.refreshIfDue(true);
  assert.equal(calls, 1);
  assert.equal(changes, 1);
  assert.equal(seenUrl, 'https://api.github.com/repos/thanasud/apec-telemetry/releases/latest');
  assert.equal(seenHeaders?.Accept, 'application/vnd.github+json');
  assert.equal(seenHeaders?.['User-Agent'], 'apec-telemetry');
  assert.ok(seenSignal instanceof AbortSignal);

  assert.deepEqual(checker.status(), {
    available: true,
    current: '0.1.1',
    latest: '0.2.0',
    url: 'https://github.com/thanasud/apec-telemetry/releases/tag/v0.2.0',
    checkedAt: 1_000_000,
  });

  const sameChecker = createUpdateChecker({
    currentVersion: '0.2.0',
    cacheFile: '/mem/update-check-same.json',
    readJson: store.readJson,
    writeJson: store.writeJson,
    now: () => 1_000_000,
    fetchImpl: async () => ({
      ok: true,
      async json() {
        return {
          tag_name: 'v0.2.0',
          html_url: 'https://github.com/thanasud/apec-telemetry/releases/tag/v0.2.0',
        };
      },
    }),
  });
  await sameChecker.refreshIfDue(true);
  assert.equal(sameChecker.status().available, false);
});

test('createUpdateChecker throttles within 24h and refreshes after 24h', async () => {
  const store = makeMemoryStore();
  let t = 10_000_000;
  let calls = 0;

  const checker = createUpdateChecker({
    currentVersion: '0.1.1',
    cacheFile: '/mem/update-check.json',
    readJson: store.readJson,
    writeJson: store.writeJson,
    now: () => t,
    fetchImpl: async () => {
      calls += 1;
      return {
        ok: true,
        async json() {
          return {
            tag_name: `v0.1.${calls + 1}`,
            html_url: `https://github.com/thanasud/apec-telemetry/releases/tag/v0.1.${calls + 1}`,
          };
        },
      };
    },
  });

  await checker.refreshIfDue(true);
  assert.equal(calls, 1);

  t += 23 * 60 * 60 * 1000;
  await checker.refreshIfDue(true);
  assert.equal(calls, 1);

  t += 60 * 60 * 1000;
  await checker.refreshIfDue(true);
  assert.equal(calls, 2);
});

test('createUpdateChecker shares one in-flight request across concurrent calls', async () => {
  const store = makeMemoryStore();
  let calls = 0;
  let resolveFetch;
  const pending = new Promise((resolve) => {
    resolveFetch = resolve;
  });

  const checker = createUpdateChecker({
    currentVersion: '0.1.1',
    cacheFile: '/mem/update-check.json',
    readJson: store.readJson,
    writeJson: store.writeJson,
    now: () => 1_000_000,
    fetchImpl: async () => {
      calls += 1;
      return pending;
    },
  });

  const p1 = checker.refreshIfDue(true);
  const p2 = checker.refreshIfDue(true);
  resolveFetch({
    ok: true,
    async json() {
      return {
        tag_name: 'v0.1.2',
        html_url: 'https://github.com/thanasud/apec-telemetry/releases/tag/v0.1.2',
      };
    },
  });
  await Promise.all([p1, p2]);
  assert.equal(calls, 1);
  assert.equal(checker.status().available, true);
});

test('createUpdateChecker swallows fetch failures and backs off for 1h', async () => {
  const store = makeMemoryStore();
  let t = 5_000_000;
  let calls = 0;

  const checker = createUpdateChecker({
    currentVersion: '0.1.1',
    cacheFile: '/mem/update-check.json',
    readJson: store.readJson,
    writeJson: store.writeJson,
    now: () => t,
    fetchImpl: async () => {
      calls += 1;
      throw new Error('network down');
    },
  });

  await checker.refreshIfDue(true);
  assert.equal(calls, 1);
  assert.equal(checker.status().available, false);

  t += 59 * 60 * 1000;
  await checker.refreshIfDue(true);
  assert.equal(calls, 1);

  t += 60 * 1000;
  await checker.refreshIfDue(true);
  assert.equal(calls, 2);
});

test('createUpdateChecker never fetches when disabled and reads cached status at creation', async () => {
  const store = makeMemoryStore({
    '/mem/update-check.json': {
      checkedAt: 9_000_000,
      latest: '0.3.0',
      url: 'https://github.com/thanasud/apec-telemetry/releases/tag/v0.3.0',
    },
  });
  let calls = 0;

  const checker = createUpdateChecker({
    currentVersion: '0.1.1',
    cacheFile: '/mem/update-check.json',
    readJson: store.readJson,
    writeJson: store.writeJson,
    now: () => 9_000_001,
    fetchImpl: async () => {
      calls += 1;
      return { ok: false };
    },
  });

  assert.deepEqual(checker.status(), {
    available: true,
    current: '0.1.1',
    latest: '0.3.0',
    url: 'https://github.com/thanasud/apec-telemetry/releases/tag/v0.3.0',
    checkedAt: 9_000_000,
  });

  await checker.refreshIfDue(false);
  assert.equal(calls, 0);
});
