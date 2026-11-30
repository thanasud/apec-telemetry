import { readJsonSafe, writeJsonAtomic } from './paths.mjs';

const RELEASES_LATEST_URL = 'https://api.github.com/repos/thanasud/apec-telemetry/releases/latest';
const CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
const RETRY_INTERVAL_MS = 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 4000;

function normalizeVersion(raw) {
  return String(raw || '').trim().replace(/^v/i, '');
}

function parseVersionParts(raw) {
  const core = normalizeVersion(raw).split(/[-+]/)[0];
  const segments = core.split('.');
  return [0, 1, 2].map((index) => {
    const token = segments[index] || '';
    return /^\d+$/.test(token) ? Number(token) : 0;
  });
}

/**
 * Compare two semver-like strings (`major.minor.patch`, optional leading `v`).
 */
export function compareVersions(a, b) {
  const pa = parseVersionParts(a);
  const pb = parseVersionParts(b);
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] > pb[i]) return 1;
    if (pa[i] < pb[i]) return -1;
  }
  return 0;
}

/**
 * Create a cached daily GitHub Releases update checker that never throws on network errors.
 */
export function createUpdateChecker({
  currentVersion,
  cacheFile,
  fetchImpl = fetch,
  readJson = readJsonSafe,
  writeJson = writeJsonAtomic,
  now = Date.now,
  onChange = () => {},
}) {
  const current = normalizeVersion(currentVersion) || '0.0.0';
  const cached = cacheFile ? readJson(cacheFile, null) : null;
  let state = {
    checkedAt: typeof cached?.checkedAt === 'number' && Number.isFinite(cached.checkedAt) ? cached.checkedAt : null,
    failedAt: null,
    latest: typeof cached?.latest === 'string' && cached.latest.trim() ? normalizeVersion(cached.latest) : null,
    url: typeof cached?.url === 'string' && cached.url.trim() ? cached.url.trim() : null,
  };
  let inFlight = null;

  function status() {
    return {
      available: Boolean(state.latest && compareVersions(state.latest, current) > 0),
      current,
      latest: state.latest,
      url: state.url,
      checkedAt: state.checkedAt,
    };
  }

  async function refreshIfDue(enabled) {
    if (!enabled) return;
    if (inFlight) return inFlight;

    const currentTime = now();
    if (state.checkedAt !== null && currentTime - state.checkedAt < CHECK_INTERVAL_MS) {
      return;
    }
    if (state.failedAt !== null && currentTime - state.failedAt < RETRY_INTERVAL_MS) {
      return;
    }

    inFlight = (async () => {
      try {
        const res = await fetchImpl(RELEASES_LATEST_URL, {
          headers: {
            Accept: 'application/vnd.github+json',
            'User-Agent': 'apec-telemetry',
          },
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
        if (!res || !res.ok) {
          state.failedAt = now();
          return;
        }
        const payload = await res.json();
        const tag = typeof payload?.tag_name === 'string' ? normalizeVersion(payload.tag_name) : '';
        if (!tag) {
          state.failedAt = now();
          return;
        }
        const url =
          typeof payload?.html_url === 'string' && /^https?:\/\//i.test(payload.html_url.trim())
            ? payload.html_url.trim()
            : 'https://github.com/thanasud/apec-telemetry/releases/latest';
        const prevLatest = state.latest;
        const checkedAt = now();
        state = {
          checkedAt,
          failedAt: null,
          latest: tag,
          url,
        };
        if (cacheFile) {
          writeJson(cacheFile, { checkedAt, latest: tag, url });
        }
        if (prevLatest !== tag) {
          try {
            onChange();
          } catch {
            // ignore onChange listener failures
          }
        }
      } catch {
        state.failedAt = now();
      } finally {
        inFlight = null;
      }
    })();

    return inFlight;
  }

  return { status, refreshIfDue };
}
