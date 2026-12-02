function parseIsoMs(val) {
  if (typeof val !== 'string' || !val) return 0;
  const ms = Date.parse(val);
  return Number.isFinite(ms) ? ms : 0;
}

export function normalizeQuotaFraction(raw, nowMs = Date.now()) {
  if (!raw || typeof raw !== 'object') return null;
  let rem = null;
  if (raw.disabled === true) {
    rem = 0;
  } else if (raw.remainingFraction !== undefined && raw.remainingFraction !== null && Number.isFinite(Number(raw.remainingFraction))) {
    rem = Math.max(0, Math.min(1, Number(raw.remainingFraction)));
  } else if (typeof raw.resetTime === 'string' && raw.resetTime.trim()) {
    // Proto3 omits 0.0 floats; a future resetTime without remainingFraction indicates 0% left.
    if (parseIsoMs(raw.resetTime) > nowMs) {
      rem = 0;
    }
  }
  if (rem === null) return null;

  const remainingPct = +(rem * 100).toFixed(1);
  const usedPct = +((1 - rem) * 100).toFixed(1);
  const resetTime = raw.resetTime || null;
  const resetMs = parseIsoMs(resetTime);
  const resetInSec = resetMs > nowMs ? Math.ceil((resetMs - nowMs) / 1000) : null;

  return {
    remainingFraction: rem,
    remainingPct,
    usedPct,
    resetTime,
    resetInSec,
  };
}

export function classifyBucketWindow(bucket, nowMs = Date.now()) {
  const win = String(bucket?.window || '').trim().toLowerCase();
  const label = `${bucket?.bucketId || ''} ${bucket?.displayName || ''}`.toLowerCase();
  if (win === '5h' || /5h|five[-_\s]?hour/.test(win) || /5h|five[-_\s]?hour/.test(label)) {
    return '5h';
  }
  if (win === 'weekly' || win === '7d' || /week/.test(win) || /week/.test(label)) {
    return 'weekly';
  }
  const resetMs = parseIsoMs(bucket?.resetTime);
  if (resetMs > 0 && resetMs <= nowMs + 6 * 3600 * 1000) {
    return '5h';
  }
  return 'weekly';
}

function classifyPoolKey(groupName = '', groupDesc = '', bucketId = '', bucketName = '') {
  const primary = `${bucketId} ${bucketName} ${groupName}`;
  // A description naming other Gemini families (Antigravity 1.5.20+) is the shared pool, not a dedicated one.
  const sharedDesc = /\b(flash|neon|hydrogen)\b/i.test(groupDesc);
  if (/carbon/i.test(primary) || (/\bcarbon\b/i.test(groupDesc) && !sharedDesc)) {
    return { poolKey: 'carbon', label: 'Gemini 4 Carbon' };
  }
  if (/argon/i.test(primary) || (/\bargon\b/i.test(groupDesc) && !sharedDesc)) {
    return { poolKey: 'argon', label: 'Gemini 4 Argon' };
  }
  if (/3p|claude|anthropic|gpt|openai|sonnet|opus|haiku|third[-_\s]?party/i.test(`${primary} ${groupDesc}`)) {
    return { poolKey: 'claude-gpt', label: 'Claude & GPT' };
  }
  if (/gemini/i.test(`${primary} ${groupDesc}`)) {
    return { poolKey: 'gemini', label: 'Gemini' };
  }
  const clean = (groupName || bucketName || bucketId || 'Other').trim();
  return { poolKey: clean.toLowerCase().replace(/\s+/g, '-'), label: clean };
}

function isSameQuotaWindow(a, b) {
  if (!a || !b) return false;
  const fracClose = Math.abs(a.remainingFraction - b.remainingFraction) <= 0.005;
  if (!fracClose) return false;
  const resetA = parseIsoMs(a.resetTime);
  const resetB = parseIsoMs(b.resetTime);
  if (resetA > 0 && resetB > 0) {
    return Math.abs(resetA - resetB) <= 60_000;
  }
  if (resetA === 0 && resetB === 0) {
    return true;
  }
  return false;
}

export function parseQuotaPools(quotaSummary, clientModelConfigs = [], nowMs = Date.now()) {
  const payload = quotaSummary?.response ?? quotaSummary ?? {};
  const groups = Array.isArray(payload.groups)
    ? [...payload.groups]
    : Array.isArray(payload.buckets) && payload.buckets.length > 0
      ? [{ displayName: '', description: '', buckets: payload.buckets }]
      : [];

  const pools = new Map();
  const hasSummaryGroups = groups.length > 0;
  const summaryPoolKeys = new Set();
  const ensurePool = ({ poolKey, label }) => {
    if (!pools.has(poolKey)) {
      pools.set(poolKey, {
        poolKey,
        label,
        models: [],
        fiveHour: null,
        weekly: null,
      });
    }
    return pools.get(poolKey);
  };

  for (const grp of groups) {
    for (const bucket of grp?.buckets || []) {
      const norm = normalizeQuotaFraction(bucket, nowMs);
      if (!norm) continue;
      const ident = classifyPoolKey(grp?.displayName, grp?.description, bucket?.bucketId, bucket?.displayName);
      const pool = ensurePool(ident);
      summaryPoolKeys.add(ident.poolKey);
      const win = classifyBucketWindow(bucket, nowMs);
      if (win === '5h') {
        if (!pool.fiveHour) pool.fiveHour = norm;
      } else if (!pool.weekly) {
        pool.weekly = norm;
      }
    }
  }

  let refGeminiCfgQuota = null;
  for (const cfg of Array.isArray(clientModelConfigs) ? clientModelConfigs : []) {
    const rawKey = cfg?.modelOrAlias?.model || cfg?.modelId || '';
    const label = String(cfg?.label || cfg?.modelId || rawKey).trim();
    const ident = classifyPoolKey(label, '', rawKey, cfg?.modelId);
    if (ident.poolKey === 'gemini') {
      const q = normalizeQuotaFraction(cfg?.quotaInfo, nowMs);
      if (q) {
        refGeminiCfgQuota = q;
        break;
      }
    }
  }

  for (const cfg of Array.isArray(clientModelConfigs) ? clientModelConfigs : []) {
    const rawKey = cfg?.modelOrAlias?.model || cfg?.modelId || '';
    const label = String(cfg?.label || cfg?.modelId || rawKey).trim();
    let ident = classifyPoolKey(label, '', rawKey, cfg?.modelId);
    const cfgQuota = normalizeQuotaFraction(cfg?.quotaInfo, nowMs);
    if ((ident.poolKey === 'carbon' || ident.poolKey === 'argon') && !summaryPoolKeys.has(ident.poolKey)) {
      const sharesGeminiQuota = !cfgQuota || !refGeminiCfgQuota || isSameQuotaWindow(cfgQuota, refGeminiCfgQuota);
      if (
        (hasSummaryGroups && pools.has('gemini') && sharesGeminiQuota) ||
        (!hasSummaryGroups && refGeminiCfgQuota && isSameQuotaWindow(cfgQuota, refGeminiCfgQuota))
      ) {
        ident = { poolKey: 'gemini', label: 'Gemini' };
      }
    }
    const pool = pools.get(ident.poolKey) || ensurePool(ident);
    if (label && !pool.models.includes(label)) {
      pool.models.push(label);
    }
    if (cfgQuota && !pool.fiveHour && !pool.weekly) {
      const resetMs = parseIsoMs(cfgQuota.resetTime);
      if (resetMs > 0 && resetMs > nowMs + 8 * 3600 * 1000) {
        pool.weekly = cfgQuota;
      } else {
        pool.fiveHour = cfgQuota;
      }
    }
  }

  return Array.from(pools.values()).filter((p) => p.fiveHour || p.weekly);
}

export function createQuotaCollector(lsClient) {
  let cache = { ts: 0, pools: [], availableModels: {}, clientModelConfigs: [], userEmail: '', source: 'unavailable' };

  return async function fetchQuotas({ force = false } = {}) {
    const now = Date.now();
    if (!force && cache.ts > 0 && now - cache.ts < 10_000) {
      return cache;
    }
    if (!lsClient) {
      return cache;
    }

    const [quotaRes, userRes, availRes] = await Promise.all([
      lsClient.callLsService('RetrieveUserQuotaSummary', { forceRefresh: Boolean(force) }, 3000),
      lsClient.callLsService('GetUserStatus', {}, 2500),
      lsClient.callLsService('GetAvailableModels', {}, 2500),
    ]);

    const userStatus = userRes?.userStatus || {};
    const clientModelConfigs = userStatus?.cascadeModelConfigData?.clientModelConfigs || [];
    const availableModels = availRes?.response?.models || {};
    const pools = parseQuotaPools(quotaRes, clientModelConfigs, now);

    if (quotaRes || userRes) {
      cache = {
        ts: now,
        pools,
        availableModels,
        clientModelConfigs,
        userEmail: userStatus?.email || userStatus?.name || '',
        source: quotaRes ? 'live' : 'user-status',
      };
    }
    return cache;
  };
}
