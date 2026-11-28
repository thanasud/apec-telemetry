/**
 * Clean model identity, effort parser, and reference token pricing (USD per 1M tokens).
 */

const EFFORT_LABELS = {
  xhigh: 'XHigh',
  'extra-high': 'XHigh',
  'extra high': 'XHigh',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
  'extra-low': 'Extra Low',
  'extra low': 'Extra Low',
  max: 'Max',
  thinking: 'Thinking',
  tiered: 'Tiered',
};

const PLACEHOLDER_FALLBACKS = {
  MODEL_PLACEHOLDER_M535: { base: 'Gemini 4 Neon', family: 'Gemini', effort: 'XHigh', id: 'gemini-4-neon-xhigh' },
  MODEL_PLACEHOLDER_M534: { base: 'Gemini 4 Neon', family: 'Gemini', effort: 'High', id: 'gemini-4-neon-high' },
  MODEL_PLACEHOLDER_M533: { base: 'Gemini 4 Neon', family: 'Gemini', effort: 'Medium', id: 'gemini-4-neon-medium' },
  MODEL_PLACEHOLDER_M532: { base: 'Gemini 4 Neon', family: 'Gemini', effort: 'Low', id: 'gemini-4-neon-low' },
  MODEL_PLACEHOLDER_M525: { base: 'Gemini 4 Hydrogen', family: 'Gemini', effort: 'High', id: 'gemini-4-hydrogen-high' },
  MODEL_PLACEHOLDER_M526: { base: 'Gemini 4 Hydrogen', family: 'Gemini', effort: 'Medium', id: 'gemini-4-hydrogen-medium' },
  MODEL_PLACEHOLDER_M527: { base: 'Gemini 4 Hydrogen', family: 'Gemini', effort: 'Low', id: 'gemini-4-hydrogen-low' },
  MODEL_PLACEHOLDER_M528: { base: 'Gemini 4 Hydrogen', family: 'Gemini', effort: 'XHigh', id: 'gemini-4-hydrogen-xhigh' },
  MODEL_PLACEHOLDER_M669: { base: 'Gemini 4 Hydrogen', family: 'Gemini', effort: 'High', id: 'gemini-flash-worker-agy' },
  MODEL_PLACEHOLDER_M417: { base: 'Gemini 4 Argon', family: 'Gemini', effort: 'High', id: 'gemini-4-argon-high' },
  MODEL_PLACEHOLDER_M418: { base: 'Gemini 4 Argon', family: 'Gemini', effort: 'Medium', id: 'gemini-4-argon-medium' },
  MODEL_PLACEHOLDER_M419: { base: 'Gemini 4 Argon', family: 'Gemini', effort: 'Low', id: 'gemini-4-argon-low' },
  MODEL_PLACEHOLDER_M427: { base: 'Gemini 4 Carbon', family: 'Gemini', effort: 'High', id: 'gemini-4-carbon-high' },
  MODEL_PLACEHOLDER_M429: { base: 'Gemini 4 Carbon', family: 'Gemini', effort: 'Medium', id: 'gemini-4-carbon-medium' },
  MODEL_PLACEHOLDER_M667: { base: 'Orchestrator (Carbon)', family: 'Gemini', effort: '', id: 'gemini-pro-orchestrator' },
  MODEL_PLACEHOLDER_M681: { base: 'Orchestrator (Argon)', family: 'Gemini', effort: '', id: 'gemini-pro-orchestrator-argon' },
};

// USD per 1M tokens (input, cache read, output)
const PRICING_TABLE = [
  { match: /gemini-4-neon|neon/i, pricing: { input: 3.0, cache: 0.15, output: 15.0 } },
  { match: /gemini-4-carbon|carbon/i, pricing: { input: 2.0, cache: 0.1, output: 10.0 } },
  { match: /gemini-4-argon|argon/i, pricing: { input: 2.0, cache: 0.1, output: 10.0 } },
  { match: /gemini-4-hydrogen|gemini-flash-worker-agy|hydrogen/i, pricing: { input: 1.5, cache: 0.075, output: 7.5 } },
  { match: /gemini-4-helix|helix/i, pricing: { input: 0.3, cache: 0.015, output: 2.5 } },
  { match: /gemini-3\.8-flash|gemini-3\.7-flash|gemini-3\.6-flash/i, pricing: { input: 0.75, cache: 0.075, output: 3.75 } },
  { match: /gemini-3\.5-flash-lite|gemini-3\.1-flash-lite/i, pricing: { input: 0.25, cache: 0.025, output: 1.5 } },
  { match: /gemini-3\.5-flash|gemini-3-flash/i, pricing: { input: 0.5, cache: 0.05, output: 3.0 } },
  { match: /gemini-3\.1-pro|gemini-pro/i, pricing: { input: 2.0, cache: 0.2, output: 12.0 } },
  { match: /gemini-2\.5-pro/i, pricing: { input: 1.25, cache: 0.125, output: 10.0 } },
  { match: /gemini-2\.5-flash-lite/i, pricing: { input: 0.1, cache: 0.01, output: 0.4 } },
  { match: /gemini-2\.5-flash/i, pricing: { input: 0.3, cache: 0.03, output: 2.5 } },
  { match: /claude-.*opus/i, pricing: { input: 5.0, cache: 0.5, output: 25.0 } },
  { match: /claude-.*sonnet/i, pricing: { input: 3.0, cache: 0.3, output: 15.0 } },
  { match: /claude-.*haiku/i, pricing: { input: 1.0, cache: 0.1, output: 5.0 } },
  { match: /gpt-5|o3|o4/i, pricing: { input: 2.5, cache: 0.25, output: 10.0 } },
  { match: /gpt-4/i, pricing: { input: 2.5, cache: 1.25, output: 10.0 } },
];

export function detectFamily(text = '') {
  const s = String(text || '').toLowerCase();
  if (/claude|anthropic|sonnet|opus|haiku|fable/.test(s)) return 'Claude';
  if (/gpt|openai|\bo[134]\b/.test(s)) return 'GPT';
  if (/gemini|neon|hydrogen|argon|carbon|helix|flash|orchestrator/.test(s)) return 'Gemini';
  return 'Other';
}

function titleCaseWord(w) {
  if (!w) return '';
  if (/^(gpt|oss|ai)$/i.test(w)) return w.toUpperCase();
  if (/^o\d+$/i.test(w)) return w.toLowerCase();
  return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
}

function formatBaseSlug(slug) {
  const clean = String(slug || '').trim();
  if (!clean) return 'Unknown Model';
  if (/^gemini-flash-worker-agy$/i.test(clean)) return 'Gemini 4 Hydrogen (Worker)';
  if (/^gemini-pro-orchestrator$/i.test(clean)) return 'Orchestrator';
  return clean
    .split('-')
    .filter(Boolean)
    .map(titleCaseWord)
    .join(' ');
}

export function extractEffortFromText(text = '') {
  const raw = String(text || '').trim();
  if (!raw) return { effort: '', effortLabel: '', stripped: '' };

  const parenMatch = raw.match(/\s*\((extra[ -]?high|extra[ -]?low|xhigh|high|medium|low|max|thinking|tiered)\)\s*$/i);
  if (parenMatch) {
    const key = parenMatch[1].toLowerCase().replace(/\s+/g, '-');
    return {
      effort: key === 'extra-high' ? 'xhigh' : key,
      effortLabel: EFFORT_LABELS[key] || EFFORT_LABELS[parenMatch[1].toLowerCase()] || parenMatch[1],
      stripped: raw.slice(0, parenMatch.index).trim(),
    };
  }

  const slugMatch = raw.match(/-(extra-high|extra-low|xhigh|high|medium|low|max|thinking|tiered)$/i);
  if (slugMatch) {
    const key = slugMatch[1].toLowerCase();
    return {
      effort: key === 'extra-high' ? 'xhigh' : key,
      effortLabel: EFFORT_LABELS[key] || slugMatch[1],
      stripped: raw.slice(0, slugMatch.index).trim(),
    };
  }

  return { effort: '', effortLabel: '', stripped: raw };
}

export function lookupPricing(text = '') {
  const clean = String(text || '').trim();
  if (!clean) return null;
  for (const row of PRICING_TABLE) {
    if (row.match.test(clean)) return row.pricing;
  }
  return null;
}

export function parseModelIdentity(rawModel, options = {}) {
  const { displayName = '', responseModel = '', dynamicModels = null } = options;
  const raw = String(rawModel || '').trim();
  const resp = String(responseModel || '').trim();

  const dyn =
    dynamicModels instanceof Map
      ? dynamicModels.get(raw) || dynamicModels.get(resp)
      : dynamicModels?.[raw] || dynamicModels?.[resp] || null;
  const ph = PLACEHOLDER_FALLBACKS[raw] || null;

  const candidateSlug =
    (raw && !/^MODEL_/i.test(raw) && raw !== 'unknown' && raw !== 'auto' ? raw : '') ||
    (resp && !/^MODEL_/i.test(resp) && resp !== 'unknown' ? resp : '') ||
    dyn?.modelId ||
    ph?.id ||
    raw ||
    'unknown';

  const displayRaw = String(displayName || dyn?.label || '').trim();
  const slugEffort = extractEffortFromText(candidateSlug);
  const displayEffort = extractEffortFromText(displayRaw);

  const effort = slugEffort.effort || displayEffort.effort || (ph?.effort ? ph.effort.toLowerCase() : '');
  const effortLabel = slugEffort.effortLabel || displayEffort.effortLabel || ph?.effort || '';

  const baseModel =
    (displayEffort.stripped && !/^MODEL_/i.test(displayEffort.stripped) && !/orchestrator/i.test(displayEffort.stripped)
      ? displayEffort.stripped
      : '') ||
    ph?.base ||
    formatBaseSlug(slugEffort.stripped || candidateSlug);

  const resolvedDisplay = effortLabel ? `${baseModel} (${effortLabel})` : baseModel;
  const shortBase = baseModel.replace(/^Gemini\s+/i, 'G').replace(/\s+/g, ' ').trim();
  const shortName = effortLabel ? `${shortBase} · ${effortLabel}` : shortBase;

  const combined = `${candidateSlug} ${resp} ${baseModel} ${displayRaw}`;
  const family = ph?.family || detectFamily(combined);
  const pricing = lookupPricing(combined);

  return {
    id: candidateSlug,
    rawKey: raw || candidateSlug,
    baseModel,
    displayName: resolvedDisplay,
    shortName,
    family,
    effort: effort || 'default',
    effortLabel: effortLabel || 'Default',
    pricing,
  };
}

export function computeCostUsd(usage = {}, pricing = null) {
  if (!pricing) return null;
  const inTok = Math.max(0, Number(usage.inputTokens) || 0);
  const cacheTok = Math.max(0, Number(usage.cacheReadTokens) || 0);
  const outTok = Math.max(0, Number(usage.outputTokens) || 0);
  return (
    (inTok / 1_000_000) * pricing.input +
    (cacheTok / 1_000_000) * pricing.cache +
    (outTok / 1_000_000) * pricing.output
  );
}
