import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

function isPidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err?.code === 'EPERM';
  }
}

function normalizeBaseUrl(rawAddr) {
  const clean = String(rawAddr || '').trim().replace(/\/+$/, '');
  if (!clean) return '';
  if (/^https?:\/\//i.test(clean)) return clean;
  return `http://${clean}`;
}

export function discoverLsEndpoint({ daemonDir, env = process.env } = {}) {
  const envAddr = String(env.ANTIGRAVITY_LS_ADDRESS || '').trim();
  const envToken = String(env.ANTIGRAVITY_CSRF_TOKEN || env.ANTIGRAVITY_SERVER_CSRF_TOKEN || '').trim();
  if (envAddr && envToken) {
    return {
      baseUrl: normalizeBaseUrl(envAddr),
      csrfToken: envToken,
      source: 'env',
    };
  }

  if (!daemonDir || !existsSync(daemonDir)) return null;
  let best = null;
  try {
    const files = readdirSync(daemonDir).filter((f) => /^hub_.*\.json$/i.test(f));
    for (const file of files) {
      const fullPath = join(daemonDir, file);
      try {
        const st = statSync(fullPath);
        const parsed = JSON.parse(readFileSync(fullPath, 'utf8'));
        const csrfToken = String(parsed?.csrfToken || parsed?.csrf_token || '').trim();
        const pid = Number(parsed?.pid) || 0;
        const port = Number(parsed?.httpPort || parsed?.port || parsed?.httpsPort || 0);
        const proto = parsed?.httpPort || parsed?.port ? 'http' : 'https';
        if (!csrfToken || !port || (pid > 0 && !isPidAlive(pid))) continue;
        const mtime = Number(st.mtimeMs || 0);
        if (!best || mtime > best.mtime) {
          best = {
            baseUrl: `${proto}://127.0.0.1:${port}`,
            csrfToken,
            source: file,
            mtime,
          };
        }
      } catch {
        // ignore unreadable hub file
      }
    }
  } catch {
    return null;
  }
  return best ? { baseUrl: best.baseUrl, csrfToken: best.csrfToken, source: best.source } : null;
}

export function createLsClient({ daemonDir, env = process.env, fetchImpl = globalThis.fetch } = {}) {
  let cachedEndpoint = null;
  let lastDiscoveryMs = 0;

  function getEndpoint(force = false) {
    const now = Date.now();
    if (!force && cachedEndpoint && now - lastDiscoveryMs < 10_000) {
      return cachedEndpoint;
    }
    lastDiscoveryMs = now;
    cachedEndpoint = discoverLsEndpoint({ daemonDir, env });
    return cachedEndpoint;
  }

  async function postRpc(servicePath, method, body = {}, headersExtra = {}, timeoutMs = 2500) {
    if (typeof fetchImpl !== 'function') return null;
    const ep = getEndpoint(false);
    if (!ep || ep.baseUrl.includes('test.invalid')) return null;

    const doFetch = async (endpoint) => {
      const res = await fetchImpl(`${endpoint.baseUrl}/${servicePath}/${method}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...headersExtra(endpoint.csrfToken),
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
      return res;
    };

    try {
      let res = await doFetch(ep);
      if (!res.ok && (res.status === 401 || res.status === 403)) {
        const refreshed = getEndpoint(true);
        if (refreshed && refreshed.csrfToken !== ep.csrfToken) {
          res = await doFetch(refreshed);
        }
      }
      if (!res || !res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  }

  return {
    getEndpoint,
    callLsService(method, body = {}, timeoutMs = 2500) {
      return postRpc(
        'exa.language_server_pb.LanguageServerService',
        method,
        body,
        (token) => ({ 'x-codeium-csrf-token': token }),
        timeoutMs
      );
    },
    callConversationService(method, body = {}, timeoutMs = 2500) {
      return postRpc(
        'product.v1.ConversationService',
        method,
        body,
        (token) => ({
          'Connect-Protocol-Version': '1',
          'x-antigravity-csrf-token': token,
        }),
        timeoutMs
      );
    },
  };
}
